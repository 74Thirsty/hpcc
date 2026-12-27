export type FeatureValue = number | string | boolean | null | Readonly<Record<string, unknown>> | readonly unknown[];
export type FeatureCalculator = (inputs: Readonly<Record<string, FeatureValue>>) => FeatureValue;

export interface FeatureNodeDefinition {
  id: string;
  dependsOn: readonly string[];
  calculate: FeatureCalculator;
}

export interface FeatureUpdate {
  values: ReadonlyMap<string, FeatureValue>;
  recalculated: readonly string[];
}

/** Deterministic in-memory incremental DAG. Scope/persistence are supplied by its owner. */
export class IncrementalFeatureGraph {
  private readonly nodes = new Map<string, FeatureNodeDefinition>();
  private readonly dependants = new Map<string, Set<string>>();
  private readonly valuesByScope = new Map<string, Map<string, FeatureValue>>();
  private readonly externalInputs = new Set<string>();

  constructor(definitions: readonly FeatureNodeDefinition[]) {
    if (!Array.isArray(definitions)) throw new Error('feature definitions are required');
    for (const def of definitions) {
      if (!def.id.trim() || this.nodes.has(def.id) || typeof def.calculate !== 'function') throw new Error('feature nodes require unique ids and calculators');
      if (new Set(def.dependsOn).size !== def.dependsOn.length || def.dependsOn.includes(def.id)) throw new Error(`invalid dependencies for ${def.id}`);
      this.nodes.set(def.id, def);
      this.dependants.set(def.id, new Set());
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

  update(scopeId: string, inputs: Readonly<Record<string, FeatureValue>>): FeatureUpdate {
    if (typeof scopeId !== 'string' || !scopeId.trim()) throw new Error('feature scope id is required');
    if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) throw new Error('feature inputs must be an object');
    const values = this.valuesByScope.get(scopeId) ?? new Map<string, FeatureValue>();
    this.valuesByScope.set(scopeId, values);
    const affected = new Set<string>();
    const queue = Object.keys(inputs);
    for (const key of queue) if (!this.externalInputs.has(key)) throw new Error(`unknown source feature ${key}`);
    for (const key of queue) {
      for (const child of this.dependants.get(key) ?? []) if (!affected.has(child)) {
        affected.add(child);
        queue.push(child);
      }
      values.set(key, inputs[key]!);
    }
    const order = this.topologicalOrder().filter((id) => affected.has(id));
    for (const id of order) {
      const def = this.nodes.get(id)!;
      const deps: Record<string, FeatureValue> = {};
      for (const key of def.dependsOn) {
        const value = values.get(key);
        if (value === undefined) throw new Error(`missing dependency ${key} for ${id}`);
        deps[key] = value;
      }
      const result = def.calculate(Object.freeze(deps));
      if (result === undefined || (typeof result === 'number' && !Number.isFinite(result))) throw new Error(`invalid feature result for ${id}`);
      values.set(id, result);
    }
    return { values: new Map(values), recalculated: order };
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
