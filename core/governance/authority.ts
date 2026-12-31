import { createHash } from 'node:crypto';
import type { OrganizationGraph } from '../organization/registry.ts';
import {
  resolveEffectiveAuthority,
  type EffectiveAuthority,
} from './authorization.ts';
import {
  resolveAuthorityConflicts,
  type ConflictResolution,
} from './conflicts.ts';
import { positionScopeMatches } from './jurisdiction.ts';

export type AuthoritySourceStatus = 'PROPOSED' | 'APPROVED' | 'REVOKED';

export interface AuthoritySource {
  id: string;
  version: string;
  layer: number;
  status: AuthoritySourceStatus;
  ownerPositionId: string;
  positionIds: readonly string[];
  jurisdictions: readonly string[];
  capabilities: readonly string[];
  title: string;
  text: string;
  effectiveAt?: number;
  expiresAt?: number;
  revisedAt?: number;
  topic?: string;
  conflictsWith?: readonly string[];
}

export interface AuthorityExclusion {
  sourceId: string;
  version: string;
  reason: 'not-approved' | 'not-yet-effective' | 'expired' | 'out-of-scope' | 'owner-unknown' | 'conflict';
  detail?: string;
}

export interface AuthorityResolution {
  positionId: string;
  jurisdiction: string;
  lineage: readonly string[];
  sources: AuthoritySource[];
  excluded: AuthorityExclusion[];
  conflicts: Array<{ kept: string; excluded: string; rule: ConflictResolution<PreparedAuthoritySource>['rule'] }>;
}

interface PreparedAuthoritySource extends AuthoritySource {
  digest: string;
}

const VALID_STATUS = new Set<AuthoritySourceStatus>(['PROPOSED', 'APPROVED', 'REVOKED']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const stringArray = (value: unknown): value is readonly string[] => Array.isArray(value) && value.every(nonEmpty);

function sourceDigest(source: AuthoritySource): string {
  return createHash('sha256').update(JSON.stringify([
    source.title, source.text, source.layer, source.capabilities, source.ownerPositionId,
  ])).digest('hex');
}

function validateAuthoritySource(value: unknown): asserts value is AuthoritySource {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid authority source');
  const source = value as Partial<AuthoritySource>;
  if (!nonEmpty(source.id) || !nonEmpty(source.version) || !nonEmpty(source.title) || !nonEmpty(source.text) ||
      !nonEmpty(source.ownerPositionId) || !Number.isInteger(source.layer) || (source.layer as number) < 0 ||
      (source.layer as number) > 6 || !VALID_STATUS.has(source.status as AuthoritySourceStatus) ||
      !stringArray(source.positionIds) || !stringArray(source.jurisdictions) || !stringArray(source.capabilities)) {
    throw new Error('invalid authority source');
  }
  for (const timestamp of ['effectiveAt', 'expiresAt', 'revisedAt'] as const) {
    if (source[timestamp] !== undefined && !Number.isFinite(source[timestamp])) {
      throw new Error(`invalid authority source ${timestamp}`);
    }
  }
  if (source.topic !== undefined && !nonEmpty(source.topic)) throw new Error('invalid authority source topic');
  if (source.conflictsWith !== undefined && !stringArray(source.conflictsWith)) {
    throw new Error('invalid authority source conflicts');
  }
}

/** Versioned governance source registry with inherited scope and fail-closed conflict resolution. */
export class AuthoritySourceRegistry {
  private readonly sources = new Map<string, AuthoritySource>();

  constructor(definitions: readonly AuthoritySource[]) {
    if (!Array.isArray(definitions)) throw new Error('authority source definitions must be an array');
    for (const definition of definitions) {
      validateAuthoritySource(definition);
      if (this.sources.has(definition.id)) throw new Error(`duplicate authority source id: ${definition.id}`);
      this.sources.set(definition.id, structuredClone(definition));
    }
  }

  list(): AuthoritySource[] {
    return [...this.sources.values()]
      .sort((left, right) => left.layer - right.layer || left.id.localeCompare(right.id))
      .map((source) => structuredClone(source));
  }

  get(id: string): AuthoritySource | null {
    if (!nonEmpty(id)) throw new Error('authority source id is required');
    const source = this.sources.get(id);
    return source ? structuredClone(source) : null;
  }

  resolve(input: {
    organization: OrganizationGraph;
    positionId: string;
    jurisdiction: string;
    now?: number;
  }): AuthorityResolution {
    if (!input || !nonEmpty(input.positionId) || !nonEmpty(input.jurisdiction)) {
      throw new Error('authority resolution requires position and jurisdiction');
    }
    const now = input.now ?? Date.now();
    if (!Number.isFinite(now)) throw new Error('authority resolution clock is invalid');
    const authority = resolveEffectiveAuthority(input.organization, input.positionId);
    if (!authority.jurisdictions.includes(input.jurisdiction)) {
      throw new Error(`jurisdiction ${input.jurisdiction} is not granted to position ${input.positionId}`);
    }
    const excluded: AuthorityExclusion[] = [];
    const prepared: PreparedAuthoritySource[] = [];
    for (const source of this.sources.values()) {
      if (source.status !== 'APPROVED') {
        excluded.push({ sourceId: source.id, version: source.version, reason: 'not-approved', detail: source.status });
        continue;
      }
      if (source.effectiveAt !== undefined && source.effectiveAt > now) {
        excluded.push({ sourceId: source.id, version: source.version, reason: 'not-yet-effective' });
        continue;
      }
      if (source.expiresAt !== undefined && source.expiresAt <= now) {
        excluded.push({ sourceId: source.id, version: source.version, reason: 'expired' });
        continue;
      }
      const positionMatch = positionScopeMatches(input.organization, input.positionId, source.positionIds);
      if (!positionMatch.applicable) {
        excluded.push({ sourceId: source.id, version: source.version, reason: 'out-of-scope', detail: 'position_out_of_scope' });
        continue;
      }
      if (source.jurisdictions.length > 0 &&
          !source.jurisdictions.some((jurisdiction) => authority.jurisdictions.includes(jurisdiction))) {
        excluded.push({ sourceId: source.id, version: source.version, reason: 'out-of-scope', detail: 'jurisdiction_out_of_scope' });
        continue;
      }
      try {
        resolveEffectiveAuthority(input.organization, source.ownerPositionId);
      } catch {
        excluded.push({ sourceId: source.id, version: source.version, reason: 'owner-unknown' });
        continue;
      }
      prepared.push({ ...source, digest: sourceDigest(source) });
    }
    const resolved = resolveAuthorityConflicts(prepared);
    const kept = new Set(resolved.selected.map((source) => source.id));
    const conflicts = resolved.resolutions.map((resolution) => ({
      kept: resolution.kept.id,
      excluded: resolution.excluded.id,
      rule: resolution.rule,
    }));
    for (const resolution of resolved.resolutions) {
      excluded.push({
        sourceId: resolution.excluded.id,
        version: resolution.excluded.version,
        reason: 'conflict',
        detail: resolution.kept.id,
      });
    }
    const sources = prepared
      .filter((source) => kept.has(source.id))
      .map((source) => {
        const { digest: _digest, ...clean } = source;
        return structuredClone(clean);
      })
      .sort((left, right) => left.layer - right.layer || left.id.localeCompare(right.id));
    excluded.sort((left, right) => left.sourceId.localeCompare(right.sourceId) || left.reason.localeCompare(right.reason));
    return {
      positionId: input.positionId,
      jurisdiction: input.jurisdiction,
      lineage: authority.lineage,
      sources,
      excluded,
      conflicts,
    };
  }
}

export {
  authorizeCapability,
  authorizeOrThrow,
  resolveEffectiveAuthority,
} from './authorization.ts';
export type {
  ApprovalRecord,
  AuthorizationDecision,
  AuthorizationRequest,
  EffectiveAuthority,
  GovernanceAuditEvent,
} from './authorization.ts';

export function effectiveAuthorityFor(
  organization: OrganizationGraph,
  positionId: string,
): EffectiveAuthority {
  return resolveEffectiveAuthority(organization, positionId);
}
