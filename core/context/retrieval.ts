import type { ContextSourceDefinition } from './compiler.ts';
import { evaluateSourceScope, type ContextScope } from './inheritance.ts';
import { sourceDigest } from './provenance.ts';
import { validateSourceRegistry, type ProgressiveAssignment, type RichContextSource } from './validation.ts';

export type ExclusionReason =
  | 'not-requested' | 'out-of-scope' | 'not-approved' | 'budget'
  | 'duplicate' | 'conflict' | 'superseded' | 'stale' | 'invalidated';

export interface RetrievedCandidate {
  source: RichContextSource;
  loadReason: 'mandatory' | 'requested' | 'dependency' | 'task-tag';
  inherited: boolean;
  digest: string;
}

export interface RetrievedExclusion {
  sourceId: string;
  version: string;
  reason: ExclusionReason;
  detail?: string;
}

export interface RetrievalDiagnostics {
  totalSources: number;
  applicableSources: number;
  candidateSources: number;
  duplicateSources: number;
  conflictResolutions: Array<{ kept: string; excluded: string; rule: string }>;
  supersededSources: string[];
  staleSources: string[];
  invalidatedSources: string[];
  dependencyExpansions: number;
  tagExpansions: number;
  inheritedSources: number;
}

export interface RetrievalResult {
  candidates: RetrievedCandidate[];
  exclusions: RetrievedExclusion[];
  diagnostics: RetrievalDiagnostics;
}

const AUTHORITY_RANK: Record<string, number> = { APPROVED: 5, AWAITING_APPROVAL: 4, DRAFT: 3, SUPERSEDED: 2, REVOKED: 1 };
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function versionParts(version: string): number[] {
  const numeric = version.split(/[^0-9]+/).filter(Boolean).map((part) => Number(part));
  return numeric.length > 0 && numeric.every(Number.isFinite) ? numeric : [0];
}

export function compareContextVersions(left: string, right: string): number {
  const a = versionParts(left);
  const b = versionParts(right);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return left.localeCompare(right);
}

/** Positive means left has higher authority precedence. */
export function compareContextPrecedence(left: RichContextSource, right: RichContextSource): number {
  const authority = (AUTHORITY_RANK[left.authority] ?? 0) - (AUTHORITY_RANK[right.authority] ?? 0);
  if (authority !== 0) return authority;
  // L0 governance outranks higher-numbered layers.
  const layer = right.layer - left.layer;
  if (layer !== 0) return layer;
  const updated = (left.updatedAt ?? 0) - (right.updatedAt ?? 0);
  if (updated !== 0) return updated;
  const version = compareContextVersions(left.version, right.version);
  if (version !== 0) return version;
  // Deterministic lexical tie break is used for dedup, but NOT to resolve an explicit conflict.
  return 0;
}

function conflicts(left: RichContextSource, right: RichContextSource, leftDigest: string, rightDigest: string): boolean {
  if (left.conflictsWith?.includes(right.id) || right.conflictsWith?.includes(left.id)) return true;
  if (left.topic !== undefined && right.topic !== undefined && left.topic === right.topic && leftDigest !== rightDigest) return true;
  return false;
}

export function retrieveContext(
  inputSources: readonly ContextSourceDefinition[],
  assignment: ProgressiveAssignment,
  scope: ContextScope,
  options: { now: number; invalidated?: ReadonlyMap<string, string> },
): RetrievalResult {
  const sources = validateSourceRegistry(inputSources as readonly RichContextSource[]);
  const byId = new Map(sources.map((source) => [source.id, source]));
  const requested = new Set(assignment.requiredSourceIds);
  for (const id of requested) {
    if (!byId.has(id)) throw new Error(`unknown requested context source: ${id}`);
  }
  const taskTags = new Set(assignment.taskTags ?? []);
  const exclusions: RetrievedExclusion[] = [];
  const diagnostics: RetrievalDiagnostics = {
    totalSources: sources.length,
    applicableSources: 0,
    candidateSources: 0,
    duplicateSources: 0,
    conflictResolutions: [],
    supersededSources: [],
    staleSources: [],
    invalidatedSources: [],
    dependencyExpansions: 0,
    tagExpansions: 0,
    inheritedSources: 0,
  };
  const reasons = new Map<string, RetrievedCandidate['loadReason']>();
  const inheritedById = new Map<string, boolean>();
  const addCandidate = (source: RichContextSource, reason: RetrievedCandidate['loadReason'], inherited: boolean): void => {
    if (!reasons.has(source.id)) reasons.set(source.id, reason);
    inheritedById.set(source.id, inherited || (inheritedById.get(source.id) ?? false));
  };

  for (const source of sources) {
    const applicability = evaluateSourceScope(source, scope);
    if (!applicability.applicable) {
      exclusions.push({ sourceId: source.id, version: source.version, reason: 'out-of-scope', detail: applicability.reason });
      continue;
    }
    diagnostics.applicableSources += 1;
    if (applicability.inherited) diagnostics.inheritedSources += 1;

    const invalidation = options.invalidated?.get(source.id);
    if (invalidation !== undefined) {
      diagnostics.invalidatedSources.push(source.id);
      if (source.required) throw new Error(`mandatory source ${source.id} is invalidated: ${invalidation}`);
      exclusions.push({ sourceId: source.id, version: source.version, reason: 'invalidated', detail: invalidation });
      continue;
    }
    if (source.expiresAt !== undefined && source.expiresAt <= options.now) {
      diagnostics.staleSources.push(source.id);
      if (source.required) throw new Error(`mandatory source ${source.id} is stale`);
      exclusions.push({ sourceId: source.id, version: source.version, reason: 'stale', detail: 'expired' });
      continue;
    }
    if (source.authority !== 'APPROVED') {
      if (source.required) throw new Error(`mandatory source ${source.id} is not approved`);
      if (requested.has(source.id)) {
        exclusions.push({ sourceId: source.id, version: source.version, reason: 'not-approved', detail: source.authority });
      } else {
        exclusions.push({ sourceId: source.id, version: source.version, reason: 'not-requested', detail: source.authority });
      }
      continue;
    }
    if (source.required) {
      addCandidate(source, 'mandatory', applicability.inherited);
    } else if (requested.has(source.id)) {
      addCandidate(source, 'requested', applicability.inherited);
    } else if (source.taskTags && source.taskTags.some((tag) => taskTags.has(tag))) {
      addCandidate(source, 'task-tag', applicability.inherited);
      diagnostics.tagExpansions += 1;
    } else {
      exclusions.push({ sourceId: source.id, version: source.version, reason: 'not-requested' });
    }
  }

  // Expand source dependencies transitively for already-selected context.
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of [...reasons.keys()]) {
      const source = byId.get(id);
      if (!source) continue;
      for (const dependencyId of source.dependencies ?? []) {
        if (reasons.has(dependencyId)) continue;
        const dependency = byId.get(dependencyId)!;
        const applicability = evaluateSourceScope(dependency, scope);
        if (!applicability.applicable) throw new Error(`dependency ${dependencyId} is out of scope for ${source.id}`);
        if (dependency.authority !== 'APPROVED') throw new Error(`dependency ${dependencyId} of ${source.id} is not approved`);
        if (dependency.expiresAt !== undefined && dependency.expiresAt <= options.now) throw new Error(`dependency ${dependencyId} of ${source.id} is stale`);
        if (options.invalidated?.has(dependencyId)) throw new Error(`dependency ${dependencyId} of ${source.id} is invalidated`);
        addCandidate(dependency, 'dependency', applicability.inherited);
        diagnostics.dependencyExpansions += 1;
        changed = true;
      }
    }
  }

  // Supersession: an explicit successor removes its predecessor.
  for (const id of [...reasons.keys()]) {
    const source = byId.get(id);
    if (!source) continue;
    for (const predecessorId of source.supersedes ?? []) {
      if (!reasons.has(predecessorId)) continue;
      const predecessor = byId.get(predecessorId)!;
      if (predecessor.required) throw new Error(`mandatory source ${predecessorId} is superseded by ${source.id}`);
      reasons.delete(predecessorId);
      exclusions.push({ sourceId: predecessor.id, version: predecessor.version, reason: 'superseded', detail: source.id });
      diagnostics.supersededSources.push(predecessorId);
    }
  }

  // Content and identity deduplication: keep mandatory entries, otherwise keep precedence winner.
  const orderedIds = [...reasons.keys()].sort((left, right) => {
    const leftSource = byId.get(left)!;
    const rightSource = byId.get(right)!;
    return leftSource.layer - rightSource.layer || left.localeCompare(right);
  });
  const byDigest = new Map<string, RichContextSource>();
  for (const id of orderedIds) {
    const source = byId.get(id)!;
    const digest = sourceDigest(source.text);
    const existing = byDigest.get(digest);
    if (!existing) {
      byDigest.set(digest, source);
      continue;
    }
    if (existing.required && source.required) continue; // retain both mandatory sources
    if (existing.required || source.required) {
      const mandatory = existing.required ? existing : source;
      const optional = existing.required ? source : existing;
      byDigest.set(digest, mandatory);
      reasons.delete(optional.id);
      exclusions.push({ sourceId: optional.id, version: optional.version, reason: 'duplicate', detail: mandatory.id });
      diagnostics.duplicateSources += 1;
      continue;
    }
    const winner = compareContextPrecedence(source, existing) > 0 ? source : existing;
    const loser = winner.id === source.id ? existing : source;
    byDigest.set(digest, winner);
    reasons.delete(loser.id);
    exclusions.push({ sourceId: loser.id, version: loser.version, reason: 'duplicate', detail: winner.id });
    diagnostics.duplicateSources += 1;
  }

  // Explicit and topic conflict resolution using deterministic authority precedence.
  let conflictChanged = true;
  while (conflictChanged) {
    conflictChanged = false;
    const ids = [...reasons.keys()].sort();
    outer: for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const left = byId.get(ids[i])!;
        const right = byId.get(ids[j])!;
        if (!reasons.has(left.id) || !reasons.has(right.id)) continue;
        if (!conflicts(left, right, sourceDigest(left.text), sourceDigest(right.text))) continue;
        if (left.required || right.required) {
          throw new Error(`mandatory context conflict unresolved between ${left.id} and ${right.id}`);
        }
        const precedence = compareContextPrecedence(left, right);
        if (precedence === 0) throw new Error(`context conflict unresolved between ${left.id} and ${right.id}`);
        const winner = precedence > 0 ? left : right;
        const loser = precedence > 0 ? right : left;
        reasons.delete(loser.id);
        exclusions.push({ sourceId: loser.id, version: loser.version, reason: 'conflict', detail: winner.id });
        diagnostics.conflictResolutions.push({ kept: winner.id, excluded: loser.id, rule: precedence > 0 ? 'authority-precedence' : 'authority-precedence' });
        conflictChanged = true;
        break outer;
      }
    }
  }

  const candidates: RetrievedCandidate[] = [...reasons.entries()]
    .map(([id, loadReason]) => {
      const source = byId.get(id)!;
      const inherited = inheritedById.get(id) ?? false;
      return { source, loadReason: inherited && loadReason === 'mandatory' ? 'mandatory' : loadReason, inherited, digest: sourceDigest(source.text) };
    })
    .sort((left, right) => left.source.layer - right.source.layer || left.source.id.localeCompare(right.source.id));
  diagnostics.candidateSources = candidates.length;
  exclusions.sort((left, right) => left.sourceId.localeCompare(right.sourceId) || left.reason.localeCompare(right.reason));
  return { candidates, exclusions, diagnostics };
}
