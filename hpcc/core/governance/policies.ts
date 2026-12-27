import { createHash } from 'node:crypto';
import type { OrganizationGraph } from '../organization/registry.ts';
import {
  authorizeCapability,
  resolveEffectiveAuthority,
  type ApprovalRecord,
} from './authorization.ts';
import { resolveAuthorityConflicts, type ConflictDetection } from './conflicts.ts';
import { positionScopeMatches } from './jurisdiction.ts';

export interface GovernancePolicy {
  id: string;
  version: string;
  status: 'PROPOSED' | 'APPROVED' | 'REVOKED';
  action: string;
  capability: string;
  requiredCapabilities: readonly string[];
  approvalRequired: boolean;
  ownerPositionId: string;
  positionIds: readonly string[];
  jurisdictions: readonly string[];
  description: string;
  layer?: number;
  effectiveAt?: number;
  expiresAt?: number;
  revisedAt?: number;
  topic?: string;
  conflictsWith?: readonly string[];
}

export interface PolicyEvaluationRequest {
  organization: OrganizationGraph;
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  action: string;
  capability?: string;
  approvalRequired?: boolean;
  approvalScopeId?: string;
  approvals?: readonly ApprovalRecord[];
  now?: number;
}

export interface PolicyEvaluation {
  allowed: boolean;
  policyId?: string;
  policyVersion?: string;
  decisionId?: string;
  approvalId?: string;
  reasons: string[];
}

const VALID_STATUS = new Set(['PROPOSED', 'APPROVED', 'REVOKED']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const stringArray = (value: unknown): value is readonly string[] => Array.isArray(value) && value.every(nonEmpty);

function validatePolicy(value: unknown): asserts value is GovernancePolicy {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid governance policy');
  const policy = value as Partial<GovernancePolicy>;
  if (!nonEmpty(policy.id) || !nonEmpty(policy.version) || !nonEmpty(policy.action) ||
      !nonEmpty(policy.capability) || !nonEmpty(policy.ownerPositionId) || !nonEmpty(policy.description) ||
      !VALID_STATUS.has(String(policy.status)) || typeof policy.approvalRequired !== 'boolean' ||
      !stringArray(policy.requiredCapabilities) || !stringArray(policy.positionIds) ||
      !stringArray(policy.jurisdictions)) {
    throw new Error('invalid governance policy');
  }
  if (policy.layer !== undefined && (!Number.isInteger(policy.layer) || policy.layer < 0 || policy.layer > 6)) {
    throw new Error('invalid governance policy layer');
  }
  for (const timestamp of ['effectiveAt', 'expiresAt', 'revisedAt'] as const) {
    if (policy[timestamp] !== undefined && !Number.isFinite(policy[timestamp])) {
      throw new Error(`invalid governance policy ${timestamp}`);
    }
  }
  if (policy.topic !== undefined && !nonEmpty(policy.topic)) throw new Error('invalid governance policy topic');
  if (policy.conflictsWith !== undefined && !stringArray(policy.conflictsWith)) throw new Error('invalid governance policy conflicts');
}

function policyDigest(policy: GovernancePolicy): string {
  return createHash('sha256').update(JSON.stringify([
    policy.action, policy.capability, [...policy.requiredCapabilities].sort(),
    policy.approvalRequired, policy.positionIds, policy.jurisdictions,
  ])).digest('hex');
}

/** Default-deny action policy registry integrated with canonical capability authorization. */
export class PolicyRegistry {
  private readonly policies = new Map<string, GovernancePolicy>();

  constructor(definitions: readonly GovernancePolicy[]) {
    if (!Array.isArray(definitions)) throw new Error('governance policy definitions must be an array');
    for (const definition of definitions) {
      validatePolicy(definition);
      if (this.policies.has(definition.id)) throw new Error(`duplicate governance policy id: ${definition.id}`);
      this.policies.set(definition.id, structuredClone(definition));
    }
  }

  list(): GovernancePolicy[] {
    return [...this.policies.values()].sort((left, right) => left.id.localeCompare(right.id)).map((policy) => structuredClone(policy));
  }

  get(id: string): GovernancePolicy | null {
    if (!nonEmpty(id)) throw new Error('policy id is required');
    const policy = this.policies.get(id);
    return policy ? structuredClone(policy) : null;
  }

  evaluate(request: PolicyEvaluationRequest): PolicyEvaluation {
    if (!request || !request.organization || !nonEmpty(request.tenantId) || !nonEmpty(request.positionId) ||
        !nonEmpty(request.jurisdiction) || !nonEmpty(request.action)) {
      throw new Error('policy evaluation requires organization, tenant, position, jurisdiction and action');
    }
    const now = request.now ?? Date.now();
    if (!Number.isFinite(now)) throw new Error('policy clock is invalid');
    let authority;
    try {
      authority = resolveEffectiveAuthority(request.organization, request.positionId);
    } catch {
      return { allowed: false, reasons: ['position_unknown'] };
    }
    if (!authority.jurisdictions.includes(request.jurisdiction)) return { allowed: false, reasons: ['jurisdiction_denied'] };

    const applicable: Array<GovernancePolicy & { layer: number; digest: string }> = [];
    for (const policy of this.policies.values()) {
      if (policy.status !== 'APPROVED' || policy.action !== request.action) continue;
      if (policy.effectiveAt !== undefined && policy.effectiveAt > now) continue;
      if (policy.expiresAt !== undefined && policy.expiresAt <= now) continue;
      if (!positionScopeMatches(request.organization, request.positionId, policy.positionIds).applicable) continue;
      if (policy.jurisdictions.length > 0 &&
          !policy.jurisdictions.some((jurisdiction) => authority.jurisdictions.includes(jurisdiction))) continue;
      applicable.push({ ...structuredClone(policy), layer: policy.layer ?? 1, digest: policyDigest(policy) });
    }
    if (applicable.length === 0) return { allowed: false, reasons: ['no_applicable_policy'] };

    let resolved: ConflictDetection<GovernancePolicy & { layer: number; digest: string }>;
    try {
      resolved = resolveAuthorityConflicts(applicable);
    } catch {
      return { allowed: false, reasons: ['policy_conflict'] };
    }
    const policy = resolved.selected[0];
    if (!policy) return { allowed: false, reasons: ['no_applicable_policy'] };
    if (request.capability !== undefined && request.capability !== policy.capability) {
      return { allowed: false, policyId: policy.id, policyVersion: policy.version, reasons: ['policy_capability_mismatch'] };
    }
    const reasons: string[] = [];
    for (const capability of policy.requiredCapabilities) {
      if (!authority.capabilities.includes(capability)) reasons.push(`required_capability_denied:${capability}`);
    }
    const decision = authorizeCapability(request.organization, {
      tenantId: request.tenantId,
      positionId: request.positionId,
      jurisdiction: request.jurisdiction,
      capability: policy.capability,
      approvalRequired: policy.approvalRequired || request.approvalRequired === true,
      ...(request.approvalScopeId === undefined ? {} : { approvalScopeId: request.approvalScopeId }),
      ...(request.approvals === undefined ? {} : { approvals: request.approvals }),
      now,
    });
    reasons.push(...decision.reasons);
    const uniqueReasons = [...new Set(reasons)];
    if (uniqueReasons.length > 0 || !decision.allowed) {
      return {
        allowed: false,
        policyId: policy.id,
        policyVersion: policy.version,
        decisionId: decision.decisionId,
        reasons: uniqueReasons.length > 0 ? uniqueReasons : ['policy_denied'],
      };
    }
    return {
      allowed: true,
      policyId: policy.id,
      policyVersion: policy.version,
      decisionId: decision.decisionId,
      ...(decision.approvalId === undefined ? {} : { approvalId: decision.approvalId }),
      reasons: [],
    };
  }
}
