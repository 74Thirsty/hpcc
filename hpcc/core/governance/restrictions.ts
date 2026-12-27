import type { OrganizationGraph } from '../organization/registry.ts';
import { resolveEffectiveAuthority } from './authorization.ts';
import { positionScopeMatches } from './jurisdiction.ts';

export interface RestrictionDefinition {
  id: string;
  version: string;
  status: 'PROPOSED' | 'APPROVED' | 'REVOKED';
  ownerPositionId: string;
  positionIds: readonly string[];
  jurisdictions: readonly string[];
  capabilities: readonly string[];
  reason: string;
  effectiveAt?: number;
  expiresAt?: number;
}

export interface RestrictionMatch {
  restrictionId: string;
  version: string;
  reason: string;
  inherited: boolean;
}

export interface RestrictionEvaluation {
  allowed: boolean;
  matches: RestrictionMatch[];
  reasons: string[];
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const stringArray = (value: unknown): value is readonly string[] => Array.isArray(value) && value.every(nonEmpty);

function validateRestriction(value: unknown): asserts value is RestrictionDefinition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid restriction definition');
  const restriction = value as Partial<RestrictionDefinition>;
  if (!nonEmpty(restriction.id) || !nonEmpty(restriction.version) || !nonEmpty(restriction.reason) ||
      !nonEmpty(restriction.ownerPositionId) || !['PROPOSED', 'APPROVED', 'REVOKED'].includes(String(restriction.status)) ||
      !stringArray(restriction.positionIds) || !stringArray(restriction.jurisdictions) ||
      !stringArray(restriction.capabilities)) {
    throw new Error('invalid restriction definition');
  }
  if (restriction.effectiveAt !== undefined && !Number.isFinite(restriction.effectiveAt)) throw new Error('invalid restriction effectiveAt');
  if (restriction.expiresAt !== undefined && !Number.isFinite(restriction.expiresAt)) throw new Error('invalid restriction expiresAt');
}

/** Approved restrictions deny matching capabilities and always win over permission. */
export class RestrictionRegistry {
  private readonly restrictions = new Map<string, RestrictionDefinition>();

  constructor(definitions: readonly RestrictionDefinition[]) {
    if (!Array.isArray(definitions)) throw new Error('restriction definitions must be an array');
    for (const definition of definitions) {
      validateRestriction(definition);
      if (this.restrictions.has(definition.id)) throw new Error(`duplicate restriction id: ${definition.id}`);
      this.restrictions.set(definition.id, structuredClone(definition));
    }
  }

  list(): RestrictionDefinition[] {
    return [...this.restrictions.values()].sort((left, right) => left.id.localeCompare(right.id)).map((item) => structuredClone(item));
  }

  get(id: string): RestrictionDefinition | null {
    if (!nonEmpty(id)) throw new Error('restriction id is required');
    const restriction = this.restrictions.get(id);
    return restriction ? structuredClone(restriction) : null;
  }

  evaluate(input: {
    organization: OrganizationGraph;
    positionId: string;
    jurisdiction: string;
    capability: string;
    now?: number;
  }): RestrictionEvaluation {
    if (!input || !nonEmpty(input.positionId) || !nonEmpty(input.jurisdiction) || !nonEmpty(input.capability)) {
      throw new Error('restriction evaluation requires position, jurisdiction and capability');
    }
    const now = input.now ?? Date.now();
    if (!Number.isFinite(now)) throw new Error('restriction clock is invalid');
    let authority;
    try {
      authority = resolveEffectiveAuthority(input.organization, input.positionId);
    } catch {
      return { allowed: false, matches: [], reasons: ['position_unknown'] };
    }
    if (!authority.jurisdictions.includes(input.jurisdiction)) {
      return { allowed: false, matches: [], reasons: ['jurisdiction_denied'] };
    }
    const matches: RestrictionMatch[] = [];
    for (const restriction of this.restrictions.values()) {
      if (restriction.status !== 'APPROVED') continue;
      if (restriction.effectiveAt !== undefined && restriction.effectiveAt > now) continue;
      if (restriction.expiresAt !== undefined && restriction.expiresAt <= now) continue;
      if (!restriction.capabilities.includes(input.capability) && !restriction.capabilities.includes('*')) continue;
      if (restriction.jurisdictions.length > 0 && !restriction.jurisdictions.includes(input.jurisdiction) &&
          !restriction.jurisdictions.some((jurisdiction) => authority.jurisdictions.includes(jurisdiction))) continue;
      const position = positionScopeMatches(input.organization, input.positionId, restriction.positionIds);
      if (!position.applicable) continue;
      matches.push({
        restrictionId: restriction.id,
        version: restriction.version,
        reason: restriction.reason,
        inherited: position.inherited,
      });
    }
    matches.sort((left, right) => left.restrictionId.localeCompare(right.restrictionId));
    return {
      allowed: matches.length === 0,
      matches,
      reasons: matches.length === 0 ? [] : ['restricted_by_governance'],
    };
  }
}

export function assertRestrictionsAllow(
  registry: RestrictionRegistry,
  input: Parameters<RestrictionRegistry['evaluate']>[0],
): RestrictionEvaluation {
  const evaluation = registry.evaluate(input);
  if (!evaluation.allowed) {
    throw new Error(`capability restricted: ${evaluation.matches.map((match) => match.restrictionId).join(',') || evaluation.reasons.join(',')}`);
  }
  return evaluation;
}
