import { resolvePositionLineage, validateOrganizationGraph, type OrganizationGraph } from '../organization/registry.ts';
import type { ContextSourceDefinition } from './compiler.ts';

export interface ContextScope {
  positionId: string;
  jurisdiction: string;
  lineage: readonly string[];
  /** Union of jurisdictions granted along the position lineage. */
  effectiveJurisdictions: readonly string[];
}

export type ScopeApplicability =
  | { applicable: true; inherited: boolean }
  | { applicable: false; reason: 'position_out_of_scope' | 'jurisdiction_out_of_scope' };

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Resolve hierarchical position context scope from the canonical organization graph. */
export function resolveContextScope(
  organization: OrganizationGraph,
  positionId: string,
  jurisdiction: string,
): ContextScope {
  if (!nonEmpty(positionId) || !nonEmpty(jurisdiction)) throw new Error('context scope requires position and jurisdiction');
  const validation = validateOrganizationGraph(organization);
  if (!validation.valid) throw new Error(`invalid organization graph: ${validation.errors.join('; ')}`);
  const lineage = resolvePositionLineage(organization, positionId);
  const jurisdictions = new Set<string>();
  for (const position of lineage) for (const item of position.jurisdiction) jurisdictions.add(item);
  if (!jurisdictions.has(jurisdiction)) {
    throw new Error(`context jurisdiction is not granted to position ${positionId}`);
  }
  const inherited = lineage.slice(0, -1).map((position) => position.id);
  return {
    positionId,
    jurisdiction,
    lineage: [...inherited, positionId],
    effectiveJurisdictions: [...jurisdictions].sort(),
  };
}

/**
 * A source is applicable when its position and jurisdiction scopes include the
 * requesting scope. Position restrictions match along the ancestor lineage so
 * child positions inherit ancestor context; sibling branches remain isolated.
 * An empty restriction list means organization-wide applicability.
 */
export function evaluateSourceScope(source: ContextSourceDefinition, scope: ContextScope): ScopeApplicability {
  let inherited = false;
  if (source.positionIds.length > 0) {
    if (source.positionIds.includes(scope.positionId)) {
      inherited = false;
    } else if (source.positionIds.some((id) => scope.lineage.slice(0, -1).includes(id))) {
      inherited = true;
    } else {
      return { applicable: false, reason: 'position_out_of_scope' };
    }
  }
  if (source.jurisdictions.length > 0) {
    const allowed = source.jurisdictions.includes(scope.jurisdiction) ||
      source.jurisdictions.some((item) => scope.effectiveJurisdictions.includes(item));
    if (!allowed) return { applicable: false, reason: 'jurisdiction_out_of_scope' };
  }
  return { applicable: true, inherited };
}
