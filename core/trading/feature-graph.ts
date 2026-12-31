export type FeatureValue = number | string | boolean | null | Readonly<Record<string, unknown>> | readonly unknown[];
export type FeatureCalculator = (inputs: Readonly<Record<string, FeatureValue>>) => FeatureValue;

export interface FeatureNodeDefinition {
  id: string;
  dependsOn: readonly string[];
  calculate: FeatureCalculator;
  version?: string;
  maxAgeMs?: number;
}

export interface FeatureUpdateMetadata {
  eventId?: string;
  occurredAt?: number;
  version?: string;
}

export interface FeatureProvenance {
  scopeId: string;
  featureId: string;
  sourceEventId?: string;
  sourceVersion?: string;
  occurredAt?: number;
  computedAt: number;
  dependencies: readonly string[];
  lineage: readonly string[];
}

export interface FeatureUpdate {
  values: ReadonlyMap<string, FeatureValue>;
  recalculated: readonly string[];
  provenance: ReadonlyMap<string, FeatureProvenance>;
}

export type FeatureReadResult =
  | { ok: true; value: FeatureValue; provenance: FeatureProvenance }
  | {
      ok: false;
      reason: 'feature_missing' | 'stale_feature' | 'feature_invalidated' | 'invalid_read_time' | 'feature_timestamp_in_future';
      detail?: string;
    };

export interface FeatureInvalidationResult {
  invalidated: readonly string[];
}

export interface IncrementalFeatureGraphOptions {
  clock?: () => number;
  externalInputs?: readonly string[];
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finiteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Deterministic in-memory incremental DAG with provenance, freshness and invalidation propagation. */
export class IncrementalFeatureGraph {
  private readonly nodes = new Map<string, FeatureNodeDefinition>();
  private readonly dependants = new Map<string, Set<string>>();
  private readonly valuesByScope = new Map<string, Map<string, FeatureValue>>();
  private readonly provenanceByScope = new Map<string, Map<string, FeatureProvenance>>();
  private readonly invalidationsByScope = new Map<string, Map<string, { reason: string; at: number }>>();
  private readonly externalInputs = new Set<string>();
  private readonly clock: () => number;

  constructor(definitions: readonly FeatureNodeDefinition[], options: IncrementalFeatureGraphOptions = {}) {
    if (!Array.isArray(definitions)) throw new Error('feature definitions are required');
    if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('feature graph options are invalid');
    if (options.clock !== undefined && typeof options.clock !== 'function') throw new Error('feature graph clock must be a function');
    this.clock = options.clock ?? (() => Date.now());
    if (options.externalInputs !== undefined) {
      if (!Array.isArray(options.externalInputs) || !options.externalInputs.every(nonEmpty)) {
        throw new Error('declared external inputs must be non-empty strings');
      }
      for (const id of options.externalInputs) this.externalInputs.add(id);
    }
    for (const def of definitions) {
      if (!def || !nonEmpty(def.id) || this.nodes.has(def.id) || typeof def.calculate !== 'function') throw new Error('feature nodes require unique ids and calculators');
      if (!Array.isArray(def.dependsOn) || new Set(def.dependsOn).size !== def.dependsOn.length || def.dependsOn.includes(def.id)) throw new Error(`invalid dependencies for ${def.id}`);
      if (!def.dependsOn.every(nonEmpty)) throw new Error(`invalid dependencies for ${def.id}`);
      if (def.maxAgeMs !== undefined && (!finiteNumber(def.maxAgeMs) || def.maxAgeMs < 0)) throw new Error(`invalid maxAgeMs for ${def.id}`);
      this.nodes.set(def.id, def);
      this.dependants.set(def.id, new Set());
    }
    for (const id of this.externalInputs) {
      if (this.nodes.has(id)) throw new Error(`external input ${id} conflicts with a computed node`);
      if (!this.dependants.has(id)) this.dependants.set(id, new Set());
    }
    for (const def of definitions) {
      for (const dependency of def.dependsOn) {
        if (this.nodes.has(dependency)) this.dependants.get(dependency)!.add(def.id);
        else {
          this.externalInputs.add(dependency);
          this.dependants.set(dependency, new Set([...(this.dependants.get(dependency) ?? []), def.id]));
        }
      }
    }
    this.validateAcyclic();
  }

  update(scopeId: string, inputs: Readonly<Record<string, FeatureValue>>, metadata: FeatureUpdateMetadata = {}): FeatureUpdate {
    if (!nonEmpty(scopeId)) throw new Error('feature scope id is required');
    if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) throw new Error('feature inputs must be an object');
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('feature metadata is invalid');
    if (metadata.eventId !== undefined && !nonEmpty(metadata.eventId)) throw new Error('feature metadata eventId is invalid');
    if (metadata.version !== undefined && !nonEmpty(metadata.version)) throw new Error('feature metadata version is invalid');
    if (metadata.occurredAt !== undefined && !finiteNumber(metadata.occurredAt)) throw new Error('feature metadata occurredAt is invalid');
    const computedAt = this.clock();
    if (!finiteNumber(computedAt)) throw new Error('feature graph clock returned an invalid timestamp');
    const values = this.valuesByScope.get(scopeId) ?? new Map<string, FeatureValue>();
    this.valuesByScope.set(scopeId, values);
    const provenance = this.provenanceByScope.get(scopeId) ?? new Map<string, FeatureProvenance>();
    this.provenanceByScope.set(scopeId, provenance);
    const invalidations = this.invalidationsByScope.get(scopeId) ?? new Map<string, { reason: string; at: number }>();
    this.invalidationsByScope.set(scopeId, invalidations);

    const affected = new Set<string>();
    const queue = Object.keys(inputs);
    for (const key of queue) if (!this.externalInputs.has(key)) throw new Error(`unknown source feature ${key}`);
    for (const key of queue) {
      for (const child of this.dependants.get(key) ?? []) if (!affected.has(child)) {
        affected.add(child);
        queue.push(child);
      }
      values.set(key, inputs[key]!);
      provenance.set(key, {
        scopeId,
        featureId: key,
        ...(metadata.eventId === undefined ? {} : { sourceEventId: metadata.eventId }),
        ...(metadata.version === undefined ? {} : { sourceVersion: metadata.version }),
        ...(metadata.occurredAt === undefined ? {} : { occurredAt: metadata.occurredAt }),
        computedAt,
        dependencies: [],
        lineage: [key],
      });
      invalidations.delete(key);
    }
    const order = this.topologicalOrder().filter((id) => affected.has(id));
    for (const id of order) {
      const def = this.nodes.get(id)!;
      const deps: Record<string, FeatureValue> = {};
      const lineage: string[] = [];
      for (const key of def.dependsOn) {
        const value = values.get(key);
        if (value === undefined) throw new Error(`missing dependency ${key} for ${id}`);
        deps[key] = value;
        const upstream = provenance.get(key)?.lineage ?? [key];
        for (const item of upstream) if (!lineage.includes(item)) lineage.push(item);
      }
      const result = def.calculate(Object.freeze(deps));
      if (result === undefined || (typeof result === 'number' && !Number.isFinite(result))) throw new Error(`invalid feature result for ${id}`);
      values.set(id, result);
      if (!lineage.includes(id)) lineage.push(id);
      provenance.set(id, {
        scopeId,
        featureId: id,
        ...(metadata.eventId === undefined ? {} : { sourceEventId: metadata.eventId }),
        ...(metadata.version === undefined ? {} : { sourceVersion: metadata.version }),
        ...(metadata.occurredAt === undefined ? {} : { occurredAt: metadata.occurredAt }),
        computedAt,
        dependencies: [...def.dependsOn],
        lineage,
      });
      invalidations.delete(id);
    }
    return { values: new Map(values), recalculated: order, provenance: new Map(provenance) };
  }

  invalidate(scopeId: string, featureIds: readonly string[], reason = 'invalidated'): FeatureInvalidationResult {
    if (!nonEmpty(scopeId)) throw new Error('feature scope id is required');
    if (!Array.isArray(featureIds) || featureIds.length === 0 || !featureIds.every(nonEmpty)) {
      throw new Error('feature ids to invalidate are required');
    }
    if (!nonEmpty(reason)) throw new Error('invalidation reason is required');
    const known = (id: string) => this.nodes.has(id) || this.externalInputs.has(id);
    for (const id of featureIds) if (!known(id)) throw new Error(`unknown feature ${id}`);
    const invalidationTime = this.clock();
    if (!finiteNumber(invalidationTime)) throw new Error('feature graph clock returned an invalid timestamp');
    const targets = [...new Set(featureIds)];
    const affected = new Set<string>(targets);
    const queue = [...targets];
    for (const id of queue) {
      for (const child of this.dependants.get(id) ?? []) if (!affected.has(child)) {
        affected.add(child);
        queue.push(child);
      }
    }
    const order = [...targets, ...this.topologicalOrder().filter((id) => affected.has(id) && !targets.includes(id))];
    const values = this.valuesByScope.get(scopeId);
    const provenance = this.provenanceByScope.get(scopeId);
    const invalidations = this.invalidationsByScope.get(scopeId) ?? new Map<string, { reason: string; at: number }>();
    this.invalidationsByScope.set(scopeId, invalidations);
    for (const id of order) {
      values?.delete(id);
      provenance?.delete(id);
      if (this.nodes.has(id) || this.externalInputs.has(id)) invalidations.set(id, { reason, at: invalidationTime });
    }
    return { invalidated: order };
  }

  readFresh(scopeId: string, featureId: string, options: { now?: number; maxAgeMs?: number } = {}): FeatureReadResult {
    if (!nonEmpty(scopeId) || !nonEmpty(featureId)) throw new Error('feature scope and id are required');
    if (!options || typeof options !== 'object' || Array.isArray(options)) return { ok: false, reason: 'invalid_read_time' };
    const now = options.now ?? this.clock();
    if (!finiteNumber(now)) return { ok: false, reason: 'invalid_read_time' };
    const maxAgeMs = options.maxAgeMs ?? this.nodes.get(featureId)?.maxAgeMs;
    if (maxAgeMs !== undefined && (!finiteNumber(maxAgeMs) || maxAgeMs < 0)) return { ok: false, reason: 'invalid_read_time' };
    const values = this.valuesByScope.get(scopeId);
    const provenance = this.provenanceByScope.get(scopeId);
    if (!values?.has(featureId)) {
      const invalidation = this.invalidationsByScope.get(scopeId)?.get(featureId);
      return invalidation
        ? { ok: false, reason: 'feature_invalidated', detail: invalidation.reason }
        : { ok: false, reason: 'feature_missing' };
    }
    const featureProvenance = provenance?.get(featureId);
    if (!featureProvenance) return { ok: false, reason: 'feature_missing' };
    const referenceTime = featureProvenance.occurredAt ?? featureProvenance.computedAt;
    if (now < referenceTime) return { ok: false, reason: 'feature_timestamp_in_future' };
    if (maxAgeMs !== undefined && now - referenceTime > maxAgeMs) return { ok: false, reason: 'stale_feature' };
    return { ok: true, value: values.get(featureId)!, provenance: featureProvenance };
  }

  snapshot(scopeId: string): {
    values: ReadonlyMap<string, FeatureValue>;
    provenance: ReadonlyMap<string, FeatureProvenance>;
  } {
    if (!nonEmpty(scopeId)) throw new Error('feature scope id is required');
    return {
      values: new Map(this.valuesByScope.get(scopeId) ?? []),
      provenance: new Map(this.provenanceByScope.get(scopeId) ?? []),
    };
  }

  private validateAcyclic(): void {
    this.topologicalOrder();
  }

  private topologicalOrder(): string[] {
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const result: string[] = [];
    const visit = (id: string) => {
      if (visited.has(id)) return;
      if (visiting.has(id)) throw new Error(`feature dependency cycle at ${id}`);
      visiting.add(id);
      for (const dependency of this.nodes.get(id)!.dependsOn) if (this.nodes.has(dependency)) visit(dependency);
      visiting.delete(id);
      visited.add(id);
      result.push(id);
    };
    for (const id of this.nodes.keys()) visit(id);
    return result;
  }
}
