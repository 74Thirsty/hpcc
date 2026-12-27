import type { OrganizationGraph } from '../organization/registry.ts';
import {
  resolveEffectiveAuthority,
  type EffectiveAuthority,
} from '../governance/authorization.ts';

export type DelegationStatus = 'ACTIVE' | 'REVOKED' | 'EXPIRED';

export interface DelegationAuthorizationInput {
  fromPositionId: string;
  toPositionId: string;
  capabilities: readonly string[];
  jurisdictions: readonly string[];
}

export interface DelegationAuthorization {
  allowed: boolean;
  reasons: string[];
  sourceAuthority: EffectiveAuthority | null;
  recipientAuthority: EffectiveAuthority | null;
}

export interface DelegationGrant {
  id: string;
  tenantId: string;
  fromPositionId: string;
  toPositionId: string;
  capabilities: readonly string[];
  jurisdictions: readonly string[];
  reason: string;
  createdAt: number;
  expiresAt: number;
  revokedAt?: number;
  revokeReason?: string;
  status: DelegationStatus;
  version: number;
}

export interface DelegationDecision {
  allowed: boolean;
  reasons: string[];
  grantId?: string;
}

interface StoredDelegation {
  id: string;
  tenantId: string;
  fromPositionId: string;
  toPositionId: string;
  capabilities: string[];
  jurisdictions: string[];
  reason: string;
  createdAt: number;
  expiresAt: number;
  revokedAt?: number;
  revokeReason?: string;
  version: number;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const nonEmptyArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.every(nonEmpty) && new Set(value).size === value.length;

/** Delegation may never widen either position's existing grants or jurisdictions. */
export function authorizeDelegation(
  organization: OrganizationGraph,
  input: DelegationAuthorizationInput,
): DelegationAuthorization {
  if (!input || !nonEmpty(input.fromPositionId) || !nonEmpty(input.toPositionId) ||
      input.fromPositionId === input.toPositionId ||
      !nonEmptyArray(input.capabilities) || !nonEmptyArray(input.jurisdictions)) {
    return { allowed: false, reasons: ['invalid_delegation_request'], sourceAuthority: null, recipientAuthority: null };
  }
  let sourceAuthority: EffectiveAuthority;
  let recipientAuthority: EffectiveAuthority;
  try {
    sourceAuthority = resolveEffectiveAuthority(organization, input.fromPositionId);
  } catch {
    return { allowed: false, reasons: ['source_position_unknown'], sourceAuthority: null, recipientAuthority: null };
  }
  try {
    recipientAuthority = resolveEffectiveAuthority(organization, input.toPositionId);
  } catch {
    return { allowed: false, reasons: ['recipient_position_unknown'], sourceAuthority, recipientAuthority: null };
  }
  const reasons = new Set<string>();
  for (const capability of input.capabilities) {
    if (!sourceAuthority.capabilities.includes(capability)) reasons.add(`source_capability_denied:${capability}`);
    if (!recipientAuthority.capabilities.includes(capability)) reasons.add(`recipient_capability_denied:${capability}`);
  }
  for (const jurisdiction of input.jurisdictions) {
    if (!sourceAuthority.jurisdictions.includes(jurisdiction)) reasons.add(`source_jurisdiction_denied:${jurisdiction}`);
    if (!recipientAuthority.jurisdictions.includes(jurisdiction)) reasons.add(`recipient_jurisdiction_denied:${jurisdiction}`);
  }
  return { allowed: reasons.size === 0, reasons: [...reasons], sourceAuthority, recipientAuthority };
}

/** Tenant-scoped delegation ledger with explicit revocation, expiry and fail-closed checks. */
export class DelegationRegistry {
  private readonly organization: OrganizationGraph;
  private readonly clock: () => number;
  private readonly grants = new Map<string, StoredDelegation>();

  constructor(organization: OrganizationGraph, options: { clock?: () => number } = {}) {
    if (!organization) throw new Error('organization graph is required for delegation registry');
    this.organization = organization;
    this.clock = options.clock ?? (() => Date.now());
  }

  issue(input: {
    id: string;
    tenantId: string;
    fromPositionId: string;
    toPositionId: string;
    capabilities: readonly string[];
    jurisdictions: readonly string[];
    reason: string;
    expiresAt: number;
    now?: number;
  }): DelegationGrant {
    if (!input || !nonEmpty(input.id) || !nonEmpty(input.tenantId) || !nonEmpty(input.reason) ||
        !Number.isFinite(input.expiresAt)) {
      throw new Error('invalid delegation grant request');
    }
    const now = input.now ?? this.clock();
    if (!Number.isFinite(now) || input.expiresAt <= now) throw new Error('delegation expiry must be in the future');
    const key = this.key(input.tenantId, input.id);
    if (this.grants.has(key)) throw new Error(`duplicate delegation id: ${input.id}`);
    const authorization = authorizeDelegation(this.organization, input);
    if (!authorization.allowed) throw new Error(`delegation denied: ${authorization.reasons.join(',')}`);
    const stored: StoredDelegation = {
      id: input.id,
      tenantId: input.tenantId,
      fromPositionId: input.fromPositionId,
      toPositionId: input.toPositionId,
      capabilities: [...input.capabilities],
      jurisdictions: [...input.jurisdictions],
      reason: input.reason,
      createdAt: now,
      expiresAt: input.expiresAt,
      version: 1,
    };
    this.grants.set(key, stored);
    return this.view(stored, now);
  }

  revoke(tenantId: string, id: string, reason = 'revoked', now = this.clock()): DelegationGrant {
    if (!nonEmpty(tenantId) || !nonEmpty(id) || !nonEmpty(reason) || !Number.isFinite(now)) {
      throw new Error('delegation revocation requires tenant, id, reason and time');
    }
    const stored = this.grants.get(this.key(tenantId, id));
    if (!stored || stored.tenantId !== tenantId) throw new Error(`unknown delegation: ${id}`);
    if (stored.revokedAt !== undefined) throw new Error(`delegation already revoked: ${id}`);
    stored.revokedAt = now;
    stored.revokeReason = reason;
    stored.version += 1;
    return this.view(stored, now);
  }

  get(tenantId: string, id: string, now = this.clock()): DelegationGrant | null {
    if (!nonEmpty(tenantId) || !nonEmpty(id)) throw new Error('tenant and delegation id are required');
    const stored = this.grants.get(this.key(tenantId, id));
    return stored && stored.tenantId === tenantId ? this.view(stored, now) : null;
  }

  list(tenantId: string, filter: { status?: DelegationStatus; fromPositionId?: string; toPositionId?: string } = {}, now = this.clock()): DelegationGrant[] {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    return [...this.grants.values()]
      .filter((stored) => stored.tenantId === tenantId)
      .map((stored) => this.view(stored, now))
      .filter((grant) => filter.status === undefined || grant.status === filter.status)
      .filter((grant) => filter.fromPositionId === undefined || grant.fromPositionId === filter.fromPositionId)
      .filter((grant) => filter.toPositionId === undefined || grant.toPositionId === filter.toPositionId)
      .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id));
  }

  check(input: {
    tenantId: string;
    fromPositionId: string;
    toPositionId: string;
    capability: string;
    jurisdiction: string;
    now?: number;
  }): DelegationDecision {
    if (!input || !nonEmpty(input.tenantId) || !nonEmpty(input.fromPositionId) || !nonEmpty(input.toPositionId) ||
        !nonEmpty(input.capability) || !nonEmpty(input.jurisdiction)) {
      return { allowed: false, reasons: ['invalid_delegation_check'] };
    }
    const now = input.now ?? this.clock();
    if (!Number.isFinite(now)) return { allowed: false, reasons: ['invalid_delegation_clock'] };
    const candidates = [...this.grants.values()].filter((stored) =>
      stored.tenantId === input.tenantId && stored.fromPositionId === input.fromPositionId &&
      stored.toPositionId === input.toPositionId && stored.capabilities.includes(input.capability) &&
      stored.jurisdictions.includes(input.jurisdiction));
    if (candidates.length === 0) return { allowed: false, reasons: ['delegation_not_found'] };
    const active = candidates.filter((stored) => stored.revokedAt === undefined && stored.expiresAt > now);
    if (active.length === 0) {
      const reason = candidates.every((stored) => stored.revokedAt !== undefined) ? 'delegation_revoked' : 'delegation_expired';
      return { allowed: false, reasons: [reason] };
    }
    for (const grant of active) {
      const recheck = authorizeDelegation(this.organization, {
        fromPositionId: grant.fromPositionId,
        toPositionId: grant.toPositionId,
        capabilities: grant.capabilities,
        jurisdictions: grant.jurisdictions,
      });
      if (!recheck.allowed) {
        return { allowed: false, reasons: ['delegation_no_longer_within_authority', ...recheck.reasons] };
      }
    }
    const winner = active.sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))[0];
    return { allowed: true, reasons: [], grantId: winner.id };
  }

  private key(tenantId: string, id: string): string {
    return `${tenantId}\0${id}`;
  }

  private view(stored: StoredDelegation, now: number): DelegationGrant {
    const status: DelegationStatus = stored.revokedAt !== undefined ? 'REVOKED' : stored.expiresAt <= now ? 'EXPIRED' : 'ACTIVE';
    return {
      id: stored.id,
      tenantId: stored.tenantId,
      fromPositionId: stored.fromPositionId,
      toPositionId: stored.toPositionId,
      capabilities: [...stored.capabilities],
      jurisdictions: [...stored.jurisdictions],
      reason: stored.reason,
      createdAt: stored.createdAt,
      expiresAt: stored.expiresAt,
      ...(stored.revokedAt === undefined ? {} : { revokedAt: stored.revokedAt }),
      ...(stored.revokeReason === undefined ? {} : { revokeReason: stored.revokeReason }),
      status,
      version: stored.version,
    };
  }
}
