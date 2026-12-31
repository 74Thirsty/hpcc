export type ToolStatus = 'ACTIVE' | 'DISABLED' | 'PENDING' | 'REVOKED';
export type ToolClassification = 'READ' | 'WRITE' | 'OPERATIONAL_SIDE_EFFECT' | 'FINANCIAL_SIDE_EFFECT';

export interface ToolDefinition {
  id: string;
  version: string;
  name: string;
  description: string;
  status: ToolStatus;
  classification: ToolClassification;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  requiredCapabilities: string[];
  positionIds: string[];
  jurisdictions: string[];
  sideEffects: string[];
  metadata: Record<string, unknown>;
}

export interface ToolScope {
  positionId: string;
  jurisdiction: string;
}

export interface ToolDiscoveryQuery extends ToolScope {
  requiredCapabilities: string[];
  sideEffectFreeOnly?: boolean;
}

export interface ToolRegistry {
  get(id: string, scope: ToolScope): ToolDefinition | null;
  list(scope: ToolScope): ToolDefinition[];
  discover(query: ToolDiscoveryQuery): ToolDefinition[];
}

const STATUSES = new Set<ToolStatus>(['ACTIVE', 'DISABLED', 'PENDING', 'REVOKED']);
const CLASSIFICATIONS = new Set<ToolClassification>(['READ', 'WRITE', 'OPERATIONAL_SIDE_EFFECT', 'FINANCIAL_SIDE_EFFECT']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);

function validate(definition: unknown): asserts definition is ToolDefinition {
  if (!record(definition)) throw new Error('invalid tool definition');
  const item = definition as Partial<ToolDefinition>;
  if (!nonEmpty(item.id) || !nonEmpty(item.version) || !nonEmpty(item.name) || !nonEmpty(item.description) ||
      !STATUSES.has(item.status as ToolStatus) || !CLASSIFICATIONS.has(item.classification as ToolClassification) ||
      !record(item.inputSchema) || !record(item.outputSchema) ||
      !stringArray(item.requiredCapabilities) || !stringArray(item.positionIds) ||
      !stringArray(item.jurisdictions) || !stringArray(item.sideEffects) || !record(item.metadata)) {
    throw new Error('invalid tool definition');
  }
}

function copy(definition: ToolDefinition): ToolDefinition {
  return {
    ...definition,
    inputSchema: structuredClone(definition.inputSchema),
    outputSchema: structuredClone(definition.outputSchema),
    requiredCapabilities: [...definition.requiredCapabilities],
    positionIds: [...definition.positionIds],
    jurisdictions: [...definition.jurisdictions],
    sideEffects: [...definition.sideEffects],
    metadata: structuredClone(definition.metadata),
  };
}

function validateScope(scope: ToolScope): void {
  if (!scope || !nonEmpty(scope.positionId) || !nonEmpty(scope.jurisdiction)) throw new Error('invalid tool scope');
}

function visible(definition: ToolDefinition, scope: ToolScope): boolean {
  return (definition.positionIds.length === 0 || definition.positionIds.includes(scope.positionId)) &&
    (definition.jurisdictions.length === 0 || definition.jurisdictions.includes(scope.jurisdiction));
}

/** Tool discovery only. Every invocation still requires independent HPCC authorization. */
export function createToolRegistry(initial: readonly ToolDefinition[]): ToolRegistry {
  if (!Array.isArray(initial)) throw new Error('tool definitions must be an array');
  const tools = new Map<string, ToolDefinition>();
  for (const definition of initial) {
    validate(definition);
    if (tools.has(definition.id)) throw new Error(`duplicate tool id: ${definition.id}`);
    tools.set(definition.id, copy(definition));
  }
  return {
    get(id, scope) {
      validateScope(scope);
      if (!nonEmpty(id)) throw new Error('invalid tool id');
      const definition = tools.get(id);
      return definition && definition.status === 'ACTIVE' && visible(definition, scope) ? copy(definition) : null;
    },
    list(scope) {
      validateScope(scope);
      return [...tools.values()]
        .filter((definition) => definition.status === 'ACTIVE' && visible(definition, scope))
        .sort((left, right) => left.id.localeCompare(right.id))
        .map(copy);
    },
    discover(query) {
      validateScope(query);
      if (!stringArray(query.requiredCapabilities)) throw new Error('invalid tool discovery capabilities');
      if (query.sideEffectFreeOnly !== undefined && typeof query.sideEffectFreeOnly !== 'boolean') {
        throw new Error('invalid tool discovery filter');
      }
      const capabilities = new Set(query.requiredCapabilities);
      return [...tools.values()]
        .filter((definition) => definition.status === 'ACTIVE' && visible(definition, query) &&
          definition.requiredCapabilities.some((capability) => capabilities.has(capability)) &&
          (query.sideEffectFreeOnly !== true || (definition.classification === 'READ' && definition.sideEffects.length === 0)))
        .sort((left, right) => left.id.localeCompare(right.id))
        .map(copy);
    },
  };
}
