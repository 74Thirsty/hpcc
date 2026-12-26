export type ResourceKind = 'mcp' | 'tool' | 'asset' | 'broker' | 'strategy';
export type ResourceStatus = 'ACTIVE' | 'DISABLED' | 'PENDING' | 'REVOKED';

export interface ResourceDefinition {
  id: string;
  kind: ResourceKind;
  version: string;
  status: ResourceStatus;
  positionIds: string[];
  jurisdictions: string[];
  metadata: Record<string, unknown>;
}

export interface ResourceScope {
  positionId: string;
  jurisdiction: string;
}

export interface ResourceRegistry {
  list(scope: ResourceScope): ResourceDefinition[];
  get(id: string, scope: ResourceScope): ResourceDefinition | null;
}

const KINDS = new Set<ResourceKind>(['mcp', 'tool', 'asset', 'broker', 'strategy']);
const STATUSES = new Set<ResourceStatus>(['ACTIVE', 'DISABLED', 'PENDING', 'REVOKED']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function validateDefinition(value: unknown): asserts value is ResourceDefinition {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('invalid resource definition');
  }
  const definition = value as Partial<ResourceDefinition>;
  if (!nonEmpty(definition.id) || !KINDS.has(definition.kind as ResourceKind) ||
      !nonEmpty(definition.version) || !STATUSES.has(definition.status as ResourceStatus) ||
      !Array.isArray(definition.positionIds) || !Array.isArray(definition.jurisdictions) ||
      definition.positionIds.some((item) => !nonEmpty(item)) ||
      definition.jurisdictions.some((item) => !nonEmpty(item)) ||
      typeof definition.metadata !== 'object' || definition.metadata === null || Array.isArray(definition.metadata)) {
    throw new Error('invalid resource definition');
  }
}

function validateScope(scope: ResourceScope): void {
  if (!scope || !nonEmpty(scope.positionId) || !nonEmpty(scope.jurisdiction)) {
    throw new Error('invalid resource discovery scope');
  }
}

function visibleInScope(resource: ResourceDefinition, scope: ResourceScope): boolean {
  return (resource.positionIds.length === 0 || resource.positionIds.includes(scope.positionId)) &&
    (resource.jurisdictions.length === 0 || resource.jurisdictions.includes(scope.jurisdiction));
}

function copy(resource: ResourceDefinition): ResourceDefinition {
  return {
    ...resource,
    positionIds: [...resource.positionIds],
    jurisdictions: [...resource.jurisdictions],
    metadata: { ...resource.metadata },
  };
}

/** Discovery index only. It deliberately does not authorize resource actions. */
export function createResourceRegistry(definitions: readonly ResourceDefinition[]): ResourceRegistry {
  if (!Array.isArray(definitions)) throw new Error('resource definitions must be an array');
  const byId = new Map<string, ResourceDefinition>();
  for (const definition of definitions) {
    validateDefinition(definition);
    if (byId.has(definition.id)) throw new Error(`duplicate resource id: ${definition.id}`);
    byId.set(definition.id, copy(definition));
  }

  return {
    list(scope) {
      validateScope(scope);
      return [...byId.values()]
        .filter((resource) => resource.status === 'ACTIVE' && visibleInScope(resource, scope))
        .sort((a, b) => a.id.localeCompare(b.id))
        .map(copy);
    },
    get(id, scope) {
      validateScope(scope);
      if (!nonEmpty(id)) throw new Error('invalid resource id');
      const resource = byId.get(id);
      return resource && resource.status === 'ACTIVE' && visibleInScope(resource, scope) ? copy(resource) : null;
    },
  };
}
