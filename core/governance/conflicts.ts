export interface ConflictCandidate {
  id: string;
  version: string;
  layer: number;
  digest: string;
  revisedAt?: number;
  topic?: string;
  conflictsWith?: readonly string[];
}

export interface ConflictResolution<T extends ConflictCandidate> {
  kept: T;
  excluded: T;
  rule: 'authority-precedence' | 'explicit-supersession';
}

export interface ConflictDetection<T extends ConflictCandidate> {
  selected: T[];
  resolutions: ConflictResolution<T>[];
}

export class GovernanceConflictError extends Error {
  readonly conflictingSourceIds: readonly string[];
  constructor(message: string, conflictingSourceIds: readonly string[]) {
    super(message);
    this.name = 'GovernanceConflictError';
    this.conflictingSourceIds = [...conflictingSourceIds];
  }
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function versionParts(version: string): number[] {
  return version.split(/[^0-9]+/).filter(Boolean).map((part) => Number(part));
}

/** Numeric version comparison; non-numeric versions compare lexically. */
export function compareGovernanceVersions(left: string, right: string): number {
  const a = versionParts(left);
  const b = versionParts(right);
  if (a.length > 0 && b.length > 0 && [...a, ...b].every(Number.isFinite)) {
    const length = Math.max(a.length, b.length);
    for (let index = 0; index < length; index += 1) {
      const difference = (a[index] ?? 0) - (b[index] ?? 0);
      if (difference !== 0) return difference;
    }
  }
  return left.localeCompare(right);
}

/** Positive means left outranks right: lower layer, then newer revision, then higher version. */
export function compareAuthorityPrecedence(left: ConflictCandidate, right: ConflictCandidate): number {
  if (left.layer !== right.layer) return right.layer - left.layer;
  const revised = (left.revisedAt ?? 0) - (right.revisedAt ?? 0);
  if (revised !== 0) return revised;
  return compareGovernanceVersions(left.version, right.version);
}

function areConflicting(left: ConflictCandidate, right: ConflictCandidate): { conflict: boolean; rule: ConflictResolution<ConflictCandidate>['rule'] } {
  if (left.conflictsWith?.includes(right.id) || right.conflictsWith?.includes(left.id)) {
    return { conflict: true, rule: 'explicit-supersession' };
  }
  if (left.topic !== undefined && right.topic !== undefined && left.topic === right.topic && left.digest !== right.digest) {
    return { conflict: true, rule: 'authority-precedence' };
  }
  return { conflict: false, rule: 'authority-precedence' };
}

/** Detect conflicts without guessing; unresolved conflicts remain exposed to the caller. */
export function detectAuthorityConflicts<T extends ConflictCandidate>(sources: readonly T[]): {
  unresolved: Array<[T, T]>;
} {
  if (!Array.isArray(sources)) throw new Error('conflict sources must be an array');
  const unresolved: Array<[T, T]> = [];
  for (let leftIndex = 0; leftIndex < sources.length; leftIndex += 1) {
    const left = sources[leftIndex];
    if (!left || !nonEmpty(left.id) || !nonEmpty(left.version) || !Number.isFinite(left.layer) || !nonEmpty(left.digest)) {
      throw new Error('invalid conflict source');
    }
    for (let rightIndex = leftIndex + 1; rightIndex < sources.length; rightIndex += 1) {
      const right = sources[rightIndex];
      if (!right || !nonEmpty(right.id) || !nonEmpty(right.version) || !Number.isFinite(right.layer) || !nonEmpty(right.digest)) {
        throw new Error('invalid conflict source');
      }
      const check = areConflicting(left, right);
      if (check.conflict && compareAuthorityPrecedence(left, right) === 0) unresolved.push([left, right]);
    }
  }
  return { unresolved };
}

/**
 * Resolve explicit or shared-topic conflicts by deterministic precedence.
 * Equal-precedence conflicts fail closed rather than relying on input order.
 */
export function resolveAuthorityConflicts<T extends ConflictCandidate>(sources: readonly T[]): ConflictDetection<T> {
  if (!Array.isArray(sources)) throw new Error('conflict sources must be an array');
  const selected = [...sources];
  const resolutions: ConflictResolution<T>[] = [];
  const seen = new Set<string>();
  for (const source of selected) {
    if (!source || !nonEmpty(source.id) || !nonEmpty(source.version) || !Number.isFinite(source.layer) || !nonEmpty(source.digest)) {
      throw new Error('invalid conflict source');
    }
    if (seen.has(source.id)) throw new Error(`duplicate conflict source id: ${source.id}`);
    seen.add(source.id);
  }
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let leftIndex = 0; leftIndex < selected.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < selected.length; rightIndex += 1) {
        const left = selected[leftIndex];
        const right = selected[rightIndex];
        const check = areConflicting(left, right);
        if (!check.conflict) continue;
        const precedence = compareAuthorityPrecedence(left, right);
        if (precedence === 0) {
          throw new GovernanceConflictError(
            `unresolved governance conflict between ${left.id} and ${right.id}`,
            [left.id, right.id],
          );
        }
        const winner = precedence > 0 ? left : right;
        const loser = precedence > 0 ? right : left;
        selected.splice(selected.indexOf(loser), 1);
        resolutions.push({ kept: winner, excluded: loser, rule: check.rule });
        changed = true;
        break outer;
      }
    }
  }
  return { selected, resolutions };
}
