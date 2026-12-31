import { createHash } from 'node:crypto';
import { resolvePositionLineage, validateOrganizationGraph, type OrganizationGraph, type PositionRecord } from '../organization/registry.ts';

export interface EffectiveAuthority {
  positionId: string;
  departmentId: string;
  jurisdictions: string[];
  capabilities: string[];
  lineage: string[];
}

export interface ApprovalRecord {
  approvalId: string;
  tenantId: string;
  capability: string;
  scopeId?: string;
  grantedByPositionId: string;
  grantedAt: number;
  expiresAt?: number;
  revoked?: boolean;
}

export interface ApprovalAuthority {
  approvalsFor(input: {
    tenantId: string;
    positionId: string;
    capability: string;
    scopeId?: string;
    now?: number;
  }): readonly ApprovalRecord[];
}

export interface AuthorizationOptions {
  /** Trusted approval ledger configured by the runtime, never supplied by request payloads. */
  approvalLedger?: ApprovalAuthority;
  /** Alias for approvalLedger for callers naming the injected authority explicitly. */
  approvalAuthority?: ApprovalAuthority;
}

export interface AuthorizationRequest {
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  capability: string;
  approvalRequired?: boolean;
  approvalScopeId?: string;
  /** Untrusted payload records; ignored for authority. Use an injected ApprovalAuthority instead. */
  approvals?: readonly ApprovalRecord[];
  now?: number;
}

export interface AuthorizationDecision {
  allowed: boolean;
  decisionId: string;
  reasons: string[];
  authority: EffectiveAuthority | null;
  approvalId?: string;
  evaluatedAt: number;
}

export interface GovernanceAuditEvent {
  kind: 'authorization';
  decisionId: string;
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  capability: string;
  allowed: boolean;
  reasons: readonly string[];
  approvalId?: string;
  occurredAt: number;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Resolve position authority: jurisdictions inherit through lineage; capabilities are position-local grants. */
export function resolveEffectiveAuthority(organization: OrganizationGraph, positionId: string): EffectiveAuthority {
  if (!nonEmpty(positionId)) throw new Error('position id is required');
  const lineage = resolvePositionLineage(organization, positionId);
  const jurisdictions = new Set<string>();
  for (const position of lineage) {
    for (const jurisdiction of position.jurisdiction) jurisdictions.add(jurisdiction);
  }
  const target = lineage.at(-1) as PositionRecord;
  const capabilities = [...target.capabilities];
  return {
    positionId: target.id,
    departmentId: target.departmentId,
    jurisdictions: [...jurisdictions].sort(),
    capabilities: [...capabilities].sort(),
    lineage: lineage.map((position) => position.id),
  };
}

const APPROVER_CAPABILITY = 'authority:approve';

function approvalIsValid(
  organization: OrganizationGraph,
  approval: ApprovalRecord,
  request: Required<Pick<AuthorizationRequest, 'tenantId' | 'positionId' | 'capability'>> & { approvalScopeId?: string; now: number },
): string[] {
  const errors: string[] = [];
  if (!approval || !nonEmpty(approval.approvalId) || !nonEmpty(approval.grantedByPositionId)) {
    return ['approval_record_invalid'];
  }
  if (approval.tenantId !== request.tenantId) errors.push('approval_tenant_mismatch');
  if (approval.capability !== request.capability) errors.push('approval_capability_mismatch');
  if (approval.revoked === true) errors.push('approval_revoked');
  if (request.approvalScopeId !== undefined && approval.scopeId !== request.approvalScopeId) errors.push('approval_scope_mismatch');
  if (approval.grantedByPositionId === request.positionId) errors.push('self_approval_denied');
  if (!Number.isFinite(approval.grantedAt) || approval.grantedAt > request.now) errors.push('approval_not_yet_valid');
  if (approval.expiresAt !== undefined && (!Number.isFinite(approval.expiresAt) || approval.expiresAt <= request.now)) {
    errors.push('approval_expired');
  }
  try {
    const approver = resolveEffectiveAuthority(organization, approval.grantedByPositionId);
    if (!approver.capabilities.includes(APPROVER_CAPABILITY)) errors.push('approver_lacks_authority');
  } catch {
    errors.push('approver_unknown');
  }
  return errors;
}

function decisionId(request: AuthorizationRequest, reasons: readonly string[], approvalId?: string): string {
  const material = JSON.stringify([
    request.tenantId, request.positionId, request.jurisdiction, request.capability,
    request.approvalRequired === true, request.approvalScopeId ?? null, reasons, approvalId ?? null,
  ]);
  return createHash('sha256').update(material).digest('hex');
}

/**
 * Default-deny authorization gate. Delegation or task payload can never widen
 * authority; only registered organization lineage and explicit approval records apply.
 */
export function authorizeCapability(
  organization: OrganizationGraph,
  request: AuthorizationRequest,
  options: AuthorizationOptions = {},
): AuthorizationDecision {
  if (!nonEmpty(request?.tenantId) || !nonEmpty(request.positionId) || !nonEmpty(request.jurisdiction) || !nonEmpty(request.capability)) {
    throw new Error('authorization request requires tenant, position, jurisdiction and capability');
  }
  const now = request.now ?? Date.now();
  if (!Number.isFinite(now)) throw new Error('authorization clock is invalid');
  const graphCheck = validateOrganizationGraph(organization);
  if (!graphCheck.valid) throw new Error(`invalid organization graph: ${graphCheck.errors.join('; ')}`);

  const reasons: string[] = [];
  let authority: EffectiveAuthority | null = null;
  try {
    authority = resolveEffectiveAuthority(organization, request.positionId);
  } catch {
    reasons.push('position_unknown');
  }
  if (authority) {
    if (!authority.jurisdictions.includes(request.jurisdiction)) reasons.push('jurisdiction_denied');
    if (!authority.capabilities.includes(request.capability)) reasons.push('capability_denied');
  }

  let approvalId: string | undefined;
  if (request.approvalRequired === true) {
    const approvalAuthority = options?.approvalLedger ?? options?.approvalAuthority;
    let approvals: readonly ApprovalRecord[] = [];
    if (approvalAuthority) {
      try {
        approvals = approvalAuthority.approvalsFor({
          tenantId: request.tenantId,
          positionId: request.positionId,
          capability: request.capability,
          ...(request.approvalScopeId === undefined ? {} : { scopeId: request.approvalScopeId }),
          now,
        });
      } catch {
        approvals = [];
        reasons.push('approval_authority_unavailable');
      }
    }
    const evaluated = approvals
      .map((approval) => ({ approval, errors: approvalIsValid(organization, approval, {
        tenantId: request.tenantId,
        positionId: request.positionId,
        capability: request.capability,
        approvalScopeId: request.approvalScopeId,
        now,
      }) }))
      .find((entry) => entry.errors.length === 0);
    if (evaluated) approvalId = evaluated.approval.approvalId;
    else reasons.push('explicit_approval_required');
  }

  const allowed = reasons.length === 0;
  const id = decisionId(request, reasons, approvalId);
  return {
    allowed,
    decisionId: id,
    reasons,
    authority,
    ...(approvalId === undefined ? {} : { approvalId }),
    evaluatedAt: now,
  };
}

/** Convenience guard for capability boundaries. */
export function authorizeOrThrow(
  organization: OrganizationGraph,
  request: AuthorizationRequest,
  auditOrOptions?: ((event: GovernanceAuditEvent) => void) | AuthorizationOptions,
  maybeOptions?: AuthorizationOptions,
): AuthorizationDecision {
  const audit = typeof auditOrOptions === 'function' ? auditOrOptions : undefined;
  const options = maybeOptions !== undefined
    ? maybeOptions
    : (typeof auditOrOptions === 'function' ? {} : (auditOrOptions ?? {}));
  const decision = authorizeCapability(organization, request, options);
  audit?.({
    kind: 'authorization',
    decisionId: decision.decisionId,
    tenantId: request.tenantId,
    positionId: request.positionId,
    jurisdiction: request.jurisdiction,
    capability: request.capability,
    allowed: decision.allowed,
    reasons: decision.reasons,
    ...(decision.approvalId === undefined ? {} : { approvalId: decision.approvalId }),
    occurredAt: decision.evaluatedAt,
  });
  if (!decision.allowed) {
    throw new Error(`authorization denied: ${decision.reasons.join(',')} (${decision.decisionId})`);
  }
  return decision;
}
