import { resolveEffectiveAuthority, type EffectiveAuthority } from './authorization.ts';
import type { OrganizationGraph } from '../organization/registry.ts';
import { resolvePositionLineage } from '../organization/registry.ts';

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Return inherited jurisdictions for a registered position. */
export function resolveJurisdictions(organization: OrganizationGraph, positionId: string): string[] {
  return resolveEffectiveAuthority(organization, positionId).jurisdictions;
}

export function isJurisdictionGranted(organization: OrganizationGraph, positionId: string, jurisdiction: string): boolean {
  if (!nonEmpty(jurisdiction)) return false;
  try {
    return resolveEffectiveAuthority(organization, positionId).jurisdictions.includes(jurisdiction);
  } catch {
    return false;
  }
}

export function assertJurisdictionGranted(organization: OrganizationGraph, positionId: string, jurisdiction: string): void {
  if (!isJurisdictionGranted(organization, positionId, jurisdiction)) {
    throw new Error(`jurisdiction ${jurisdiction} is not granted to position ${positionId}`);
  }
}

/** Empty scope means organization-wide; otherwise the exact or inherited jurisdiction must match. */
export function jurisdictionMatches(scope: readonly string[] | undefined, jurisdiction: string): boolean {
  if (!nonEmpty(jurisdiction)) return false;
  if (!scope || scope.length === 0) return true;
  return scope.includes(jurisdiction);
}

export interface ScopedPositionMatch {
  applicable: boolean;
  inherited: boolean;
}

/** Sources restricted to ancestor positions apply to descendants; sibling branches stay isolated. */
export function positionScopeMatches(
  organization: OrganizationGraph,
  positionId: string,
  scopePositionIds: readonly string[] | undefined,
): ScopedPositionMatch {
  if (!scopePositionIds || scopePositionIds.length === 0) return { applicable: true, inherited: false };
  const lineage = resolvePositionLineage(organization, positionId).map((position) => position.id);
  if (scopePositionIds.includes(positionId)) return { applicable: true, inherited: false };
  if (scopePositionIds.some((id) => lineage.slice(0, -1).includes(id))) return { applicable: true, inherited: true };
  return { applicable: false, inherited: false };
}

export function authorityCovers(
  authority: EffectiveAuthority,
  capability: string,
  jurisdiction: string,
): boolean {
  return authority.capabilities.includes(capability) && authority.jurisdictions.includes(jurisdiction);
}
