export type ProviderVerification = 'UNVERIFIED' | 'TEST_VERIFIED' | 'PRODUCTION_VERIFIED' | 'DISABLED';
export type ProviderHealth = 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE' | 'UNKNOWN';
export type ProviderKind = 'model_inference' | 'agent_runtime' | 'tool_transport' | 'data';

export interface ModelProviderDefinition {
  id: string;
  name: string;
  kind: ProviderKind;
  version: string;
  status: ProviderVerification;
  health: ProviderHealth;
  endpoint?: string;
  authentication: {
    mode: 'none' | 'api_key' | 'oauth' | 'injected';
    /** Reference URI (for example vault://...) never a raw credential value. */
    credentialReference?: string;
  };
  modelIds: string[];
  positionIds: string[];
  jurisdictions: string[];
  rateLimits: Record<string, number>;
  cost: { unit: string; amount: number; currency?: string };
  metadata: Record<string, unknown>;
}

export interface ProviderScope {
  positionId: string;
  jurisdiction: string;
}

export interface ProviderRegistry {
  get(id: string): ModelProviderDefinition | null;
  list(filter?: { kind?: ProviderKind }): ModelProviderDefinition[];
  isEligible(id: string, scope: ProviderScope): boolean;
}

const KINDS = new Set<ProviderKind>(['model_inference', 'agent_runtime', 'tool_transport', 'data']);
const STATUSES = new Set<ProviderVerification>(['UNVERIFIED', 'TEST_VERIFIED', 'PRODUCTION_VERIFIED', 'DISABLED']);
const HEALTH = new Set<ProviderHealth>(['HEALTHY', 'DEGRADED', 'UNAVAILABLE', 'UNKNOWN']);
const AUTH_MODES = new Set(['none', 'api_key', 'oauth', 'injected']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);
const referenceUri = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(value);

const ALLOWED_KEYS = new Set([
  'id', 'name', 'kind', 'version', 'status', 'health', 'endpoint', 'authentication',
  'modelIds', 'positionIds', 'jurisdictions', 'rateLimits', 'cost', 'metadata',
]);

function validateEndpoint(endpoint: unknown): void {
  if (typeof endpoint !== 'string' || endpoint.trim().length === 0) throw new Error('invalid provider endpoint');
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error('invalid provider endpoint'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('credentials must not appear in provider endpoint');
  }
}

function validate(definition: unknown): asserts definition is ModelProviderDefinition {
  if (!record(definition)) throw new Error('invalid provider definition');
  if (Object.keys(definition).some((key) => !ALLOWED_KEYS.has(key))) {
    throw new Error('credentials must not appear in provider registry');
  }
  const item = definition as Partial<ModelProviderDefinition>;
  const authentication = item.authentication;
  if (!nonEmpty(item.id) || !nonEmpty(item.name) || !KINDS.has(item.kind as ProviderKind) ||
      !nonEmpty(item.version) || !STATUSES.has(item.status as ProviderVerification) ||
      !HEALTH.has(item.health as ProviderHealth) ||
      (item.endpoint !== undefined && typeof item.endpoint !== 'string') ||
      !record(authentication) || !AUTH_MODES.has(String(authentication.mode)) ||
      Object.keys(authentication).some((key) => !['mode', 'credentialReference'].includes(key)) ||
      (authentication.mode === 'none' && authentication.credentialReference !== undefined) ||
      (authentication.mode !== 'none' && !referenceUri(authentication.credentialReference)) ||
      !stringArray(item.modelIds) || !stringArray(item.positionIds) || !stringArray(item.jurisdictions) ||
      !record(item.rateLimits) ||
      !Object.values(item.rateLimits).every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0) ||
      !record(item.cost) || !nonEmpty(item.cost.unit) ||
      typeof item.cost.amount !== 'number' || !Number.isFinite(item.cost.amount) || item.cost.amount < 0 ||
      (item.cost.currency !== undefined && !nonEmpty(item.cost.currency)) ||
      !record(item.metadata)) {
    throw new Error('invalid provider definition');
  }
  if (item.endpoint !== undefined) validateEndpoint(item.endpoint);
}

function copy(definition: ModelProviderDefinition): ModelProviderDefinition {
  return {
    ...definition,
    authentication: { ...definition.authentication },
    modelIds: [...definition.modelIds],
    positionIds: [...definition.positionIds],
    jurisdictions: [...definition.jurisdictions],
    rateLimits: { ...definition.rateLimits },
    cost: { ...definition.cost },
    metadata: structuredClone(definition.metadata),
  };
}

function validateScope(scope: ProviderScope): void {
  if (!scope || !nonEmpty(scope.positionId) || !nonEmpty(scope.jurisdiction)) {
    throw new Error('invalid provider scope');
  }
}

function visible(definition: ModelProviderDefinition, scope: ProviderScope): boolean {
  return (definition.positionIds.length === 0 || definition.positionIds.includes(scope.positionId)) &&
    (definition.jurisdictions.length === 0 || definition.jurisdictions.includes(scope.jurisdiction));
}

function eligible(definition: ModelProviderDefinition): boolean {
  return (definition.status === 'TEST_VERIFIED' || definition.status === 'PRODUCTION_VERIFIED') &&
    definition.health === 'HEALTHY';
}

export function createProviderRegistry(initial: readonly ModelProviderDefinition[]): ProviderRegistry {
  if (!Array.isArray(initial)) throw new Error('provider definitions must be an array');
  const providers = new Map<string, ModelProviderDefinition>();
  for (const definition of initial) {
    validate(definition);
    if (providers.has(definition.id)) throw new Error(`duplicate provider id: ${definition.id}`);
    providers.set(definition.id, copy(definition));
  }
  return {
    get(id) {
      if (!nonEmpty(id)) throw new Error('invalid provider id');
      const definition = providers.get(id);
      return definition ? copy(definition) : null;
    },
    list(filter = {}) {
      if (filter.kind !== undefined && !KINDS.has(filter.kind)) throw new Error('invalid provider kind');
      return [...providers.values()]
        .filter((definition) => definition.status !== 'DISABLED' && (!filter.kind || definition.kind === filter.kind))
        .sort((left, right) => left.id.localeCompare(right.id))
        .map(copy);
    },
    isEligible(id, scope) {
      validateScope(scope);
      if (!nonEmpty(id)) throw new Error('invalid provider id');
      const definition = providers.get(id);
      return definition ? eligible(definition) && visible(definition, scope) : false;
    },
  };
}
