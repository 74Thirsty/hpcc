export type ModelModality = 'text' | 'image' | 'audio' | 'code' | 'tool_use';
export type ModelStatus = 'ACTIVE' | 'DEPRECATED' | 'DISABLED';

export interface ModelDefinition {
  id: string;
  providerId: string;
  version: string;
  status: ModelStatus;
  modalities: ModelModality[];
  capabilities: string[];
  contextWindow: number;
  maxOutputTokens: number;
  cost: {
    currency: string;
    inputPerMillion?: number;
    outputPerMillion?: number;
    request?: number;
  };
  /** Restricted discovery scope. Empty arrays mean no restriction, matching ResourceDefinition. */
  positionIds: string[];
  jurisdictions: string[];
  metadata: Record<string, unknown>;
}

export interface ModelScope {
  positionId: string;
  jurisdiction: string;
}

export interface ModelFilter {
  capability?: string;
  modality?: ModelModality;
  providerId?: string;
  maxInputCostPerMillion?: number;
  minContextWindow?: number;
}

export interface ModelRegistry {
  get(id: string, scope: ModelScope): ModelDefinition | null;
  list(scope: ModelScope, filter?: ModelFilter): ModelDefinition[];
}

const MODALITIES = new Set<ModelModality>(['text', 'image', 'audio', 'code', 'tool_use']);
const STATUSES = new Set<ModelStatus>(['ACTIVE', 'DEPRECATED', 'DISABLED']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const nonNegative = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);

function validate(definition: unknown): asserts definition is ModelDefinition {
  if (!record(definition)) throw new Error('invalid model definition');
  const item = definition as Partial<ModelDefinition>;
  const cost = item.cost;
  if (!nonEmpty(item.id) || !nonEmpty(item.providerId) || !nonEmpty(item.version) ||
      !STATUSES.has(item.status as ModelStatus) ||
      !Array.isArray(item.modalities) || item.modalities.length === 0 ||
      item.modalities.some((modality) => !MODALITIES.has(modality)) ||
      !stringArray(item.capabilities) || !Number.isSafeInteger(item.contextWindow) || (item.contextWindow as number) < 1 ||
      !Number.isSafeInteger(item.maxOutputTokens) || (item.maxOutputTokens as number) < 1 ||
      !record(cost) || !nonEmpty(cost.currency) ||
      (cost.inputPerMillion !== undefined && !nonNegative(cost.inputPerMillion)) ||
      (cost.outputPerMillion !== undefined && !nonNegative(cost.outputPerMillion)) ||
      (cost.request !== undefined && !nonNegative(cost.request)) ||
      (cost.inputPerMillion === undefined && cost.outputPerMillion === undefined && cost.request === undefined) ||
      !stringArray(item.positionIds) || !stringArray(item.jurisdictions) || !record(item.metadata)) {
    throw new Error('invalid model definition');
  }
}

function copy(definition: ModelDefinition): ModelDefinition {
  return {
    ...definition,
    modalities: [...definition.modalities],
    capabilities: [...definition.capabilities],
    cost: { ...definition.cost },
    positionIds: [...definition.positionIds],
    jurisdictions: [...definition.jurisdictions],
    metadata: structuredClone(definition.metadata),
  };
}

function validateScope(scope: ModelScope): void {
  if (!scope || !nonEmpty(scope.positionId) || !nonEmpty(scope.jurisdiction)) {
    throw new Error('invalid model scope');
  }
}

function visible(definition: ModelDefinition, scope: ModelScope): boolean {
  return (definition.positionIds.length === 0 || definition.positionIds.includes(scope.positionId)) &&
    (definition.jurisdictions.length === 0 || definition.jurisdictions.includes(scope.jurisdiction));
}

function matches(definition: ModelDefinition, filter: ModelFilter): boolean {
  if (filter.capability !== undefined && !definition.capabilities.includes(filter.capability)) return false;
  if (filter.modality !== undefined && !definition.modalities.includes(filter.modality)) return false;
  if (filter.providerId !== undefined && definition.providerId !== filter.providerId) return false;
  if (filter.minContextWindow !== undefined && definition.contextWindow < filter.minContextWindow) return false;
  if (filter.maxInputCostPerMillion !== undefined &&
      (definition.cost.inputPerMillion === undefined || definition.cost.inputPerMillion > filter.maxInputCostPerMillion)) {
    return false;
  }
  return true;
}

/** Discovery catalog for replaceable model providers. It never grants invocation authority. */
export function createModelRegistry(initial: readonly ModelDefinition[]): ModelRegistry {
  if (!Array.isArray(initial)) throw new Error('model definitions must be an array');
  const models = new Map<string, ModelDefinition>();
  for (const definition of initial) {
    validate(definition);
    if (models.has(definition.id)) throw new Error(`duplicate model id: ${definition.id}`);
    models.set(definition.id, copy(definition));
  }
  return {
    get(id, scope) {
      validateScope(scope);
      if (!nonEmpty(id)) throw new Error('invalid model id');
      const definition = models.get(id);
      return definition && definition.status === 'ACTIVE' && visible(definition, scope) ? copy(definition) : null;
    },
    list(scope, filter = {}) {
      validateScope(scope);
      if (filter.modality !== undefined && !MODALITIES.has(filter.modality)) throw new Error('invalid model filter modality');
      if (filter.maxInputCostPerMillion !== undefined && !nonNegative(filter.maxInputCostPerMillion)) {
        throw new Error('invalid model filter cost');
      }
      if (filter.minContextWindow !== undefined &&
          (!Number.isSafeInteger(filter.minContextWindow) || filter.minContextWindow < 1)) {
        throw new Error('invalid model filter context window');
      }
      return [...models.values()]
        .filter((definition) => definition.status === 'ACTIVE' && visible(definition, scope) && matches(definition, filter))
        .sort((left, right) => left.id.localeCompare(right.id))
        .map(copy);
    },
  };
}
