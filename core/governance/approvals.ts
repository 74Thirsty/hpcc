import { createHash } from 'node:crypto';
import type { OrganizationGraph } from '../organization/registry.ts';
import {
  resolveEffectiveAuthority,
  type ApprovalRecord,
} from './authorization.ts';

export interface ApprovalIssueRequest {
  tenantId: string;
  capability: string;
  grantedByPositionId: string;
  grantedForPositionId: string;
  scopeId?: string;
  approvalId?: string;
  expiresAt?: number;
  now?: number;
}

export interface IssuedApproval {
  record: ApprovalRecord;
  grantedForPositionId: string;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function validateIssueRequest(request: ApprovalIssueRequest): void {
  if (!request || !nonEmpty(request.tenantId) || !nonEmpty(request.capability) ||
      !nonEmpty(request.grantedByPositionId) || !nonEmpty(request.grantedForPositionId)) {
    throw new Error('approval requires tenant, capability, approver and recipient positions');
  }
  if (request.grantedByPositionId === request.grantedForPositionId) throw new Error('self approval is not allowed');
  const now = request.now ?? Date.now();
  if (!Number.isFinite(now)) throw new Error('approval clock is invalid');
  if (request.expiresAt !== undefined && (!Number.isFinite(request.expiresAt) || request.expiresAt <= now)) {
    throw new Error('approval expiry must be in the future');
  }
}

/** In-process approval ledger; durable wiring is provided through the caller's persistence adapter. */
export class ApprovalLedger {
  private readonly organization: OrganizationGraph;
  private readonly clock: () => number;
  private readonly records = new Map<string, IssuedApproval>();

  constructor(organization: OrganizationGraph, options: { clock?: () => number } = {}) {
    if (!organization) throw new Error('organization graph is required for approvals');
    this.organization = organization;
    this.clock = options.clock ?? (() => Date.now());
  }

  issue(request: ApprovalIssueRequest): IssuedApproval {
    validateIssueRequest(request);
    const now = request.now ?? this.clock();
    const approver = resolveEffectiveAuthority(this.organization, request.grantedByPositionId);
    if (!approver.capabilities.includes('authority:approve')) throw new Error(`position ${request.grantedByPositionId} lacks authority:approve`);
    try {
      resolveEffectiveAuthority(this.organization, request.grantedForPositionId);
    } catch {
      throw new Error(`unknown approval recipient position: ${request.grantedForPositionId}`);
    }
    const approvalId = request.approvalId ?? `appr_${createHash('sha256').update(JSON.stringify([
      request.tenantId, request.capability, request.grantedByPositionId,
      request.grantedForPositionId, request.scopeId ?? null, now,
    ])).digest('hex').slice(0, 24)}`;
    if (this.records.has(approvalId)) throw new Error(`duplicate approval id: ${approvalId}`);
    const record: ApprovalRecord = {
      approvalId,
      tenantId: request.tenantId,
      capability: request.capability,
      ...(request.scopeId === undefined ? {} : { scopeId: request.scopeId }),
      grantedByPositionId: request.grantedByPositionId,
      grantedAt: now,
      ...(request.expiresAt === undefined ? {} : { expiresAt: request.expiresAt }),
    };
    const issued = { record, grantedForPositionId: request.grantedForPositionId };
    this.records.set(approvalId, { record: structuredClone(record), grantedForPositionId: request.grantedForPositionId });
    return structuredClone(issued);
  }

  revoke(tenantId: string, approvalId: string, now = this.clock()): IssuedApproval {
    if (!nonEmpty(tenantId) || !nonEmpty(approvalId)) throw new Error('tenant and approval id are required');
    const existing = this.records.get(approvalId);
    if (!existing) throw new Error(`unknown approval: ${approvalId}`);
    if (existing.record.tenantId !== tenantId) throw new Error('approval tenant mismatch');
    if (!Number.isFinite(now)) throw new Error('approval clock is invalid');
    existing.record.revoked = true;
    return structuredClone(existing);
  }

  get(tenantId: string, approvalId: string): IssuedApproval | null {
    if (!nonEmpty(tenantId) || !nonEmpty(approvalId)) throw new Error('tenant and approval id are required');
    const existing = this.records.get(approvalId);
    return existing && existing.record.tenantId === tenantId ? structuredClone(existing) : null;
  }

  list(tenantId: string): ApprovalRecord[] {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    return [...this.records.values()]
      .filter((entry) => entry.record.tenantId === tenantId)
      .map((entry) => structuredClone(entry.record))
      .sort((left, right) => left.grantedAt - right.grantedAt || left.approvalId.localeCompare(right.approvalId));
  }

  /**
   * Select explicit, unrevoked, unexpired approvals issued for the exact
   * recipient position, capability and optional scope. Nothing is inferred.
   */
  approvalsFor(input: {
    tenantId: string;
    positionId: string;
    capability: string;
    scopeId?: string;
    now?: number;
  }): ApprovalRecord[] {
    if (!input || !nonEmpty(input.tenantId) || !nonEmpty(input.positionId) || !nonEmpty(input.capability)) {
      throw new Error('approval lookup requires tenant, position and capability');
    }
    const now = input.now ?? this.clock();
    if (!Number.isFinite(now)) throw new Error('approval clock is invalid');
    return [...this.records.values()]
      .filter((entry) => {
        const { record } = entry;
        if (record.tenantId !== input.tenantId || entry.grantedForPositionId !== input.positionId) return false;
        if (record.capability !== input.capability || record.revoked === true) return false;
        if (input.scopeId !== undefined && record.scopeId !== input.scopeId) return false;
        if (!Number.isFinite(record.grantedAt) || record.grantedAt > now) return false;
        if (record.expiresAt !== undefined && record.expiresAt <= now) return false;
        if (record.grantedByPositionId === input.positionId) return false;
        try {
          return resolveEffectiveAuthority(this.organization, record.grantedByPositionId).capabilities.includes('authority:approve');
        } catch {
          return false;
        }
      })
      .map((entry) => structuredClone(entry.record))
      .sort((left, right) => left.grantedAt - right.grantedAt || left.approvalId.localeCompare(right.approvalId));
  }
}

export function createApprovalLedger(organization: OrganizationGraph, options?: { clock?: () => number }): ApprovalLedger {
  return new ApprovalLedger(organization, options);
}
