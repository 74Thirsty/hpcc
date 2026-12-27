export type SkillStatus = 'ACTIVE' | 'DRAFT' | 'DISABLED' | 'REVOKED';

export interface SkillDefinition {
  id: string;
  version: string;
  status: SkillStatus;
  title: string;
  description: string;
  instructions: string;
  requiredCapabilities: string[];
  positionIds: string[];
  jurisdictions: string[];
  source?: { documentId: string; version: string };
  metadata: Record<string, unknown>;
}

export interface SkillScope {
  positionId: string;
  jurisdiction: string;
}

export interface SkillRegistry {
  get(id: string, scope: SkillScope): SkillDefinition | null;
  list(scope: SkillScope, filter?: { capability?: string }): SkillDefinition[];
}

const STATUSES = new Set<SkillStatus>(['ACTIVE', 'DRAFT', 'DISABLED', 'REVOKED']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);

function validate(definition: unknown): asserts definition is SkillDefinition {
  if (!record(definition)) throw new Error('invalid skill definition');
  const item = definition as Partial<SkillDefinition>;
  const source = item.source;
  if (!nonEmpty(item.id) || !nonEmpty(item.version) || !STATUSES.has(item.status as SkillStatus) ||
      !nonEmpty(item.title) || !nonEmpty(item.description) || !nonEmpty(item.instructions) ||
      !stringArray(item.requiredCapabilities) || !stringArray(item.positionIds) || !stringArray(item.jurisdictions) ||
      (source !== undefined && (!record(source) || !nonEmpty(source.documentId) || !nonEmpty(source.version))) ||
      !record(item.metadata)) {
    throw new Error('invalid skill definition');
  }
}

function copy(definition: SkillDefinition): SkillDefinition {
  return {
    ...definition,
    requiredCapabilities: [...definition.requiredCapabilities],
    positionIds: [...definition.positionIds],
    jurisdictions: [...definition.jurisdictions],
    ...(definition.source ? { source: { ...definition.source } } : {}),
    metadata: structuredClone(definition.metadata),
  };
}

function validateScope(scope: SkillScope): void {
  if (!scope || !nonEmpty(scope.positionId) || !nonEmpty(scope.jurisdiction)) throw new Error('invalid skill scope');
}

function visible(definition: SkillDefinition, scope: SkillScope): boolean {
  return (definition.positionIds.length === 0 || definition.positionIds.includes(scope.positionId)) &&
    (definition.jurisdictions.length === 0 || definition.jurisdictions.includes(scope.jurisdiction));
}

/** Skill discovery is procedural guidance only; it does not grant capabilities or authority. */
export function createSkillRegistry(initial: readonly SkillDefinition[]): SkillRegistry {
  if (!Array.isArray(initial)) throw new Error('skill definitions must be an array');
  const skills = new Map<string, SkillDefinition>();
  for (const definition of initial) {
    validate(definition);
    if (skills.has(definition.id)) throw new Error(`duplicate skill id: ${definition.id}`);
    skills.set(definition.id, copy(definition));
  }
  return {
    get(id, scope) {
      validateScope(scope);
      if (!nonEmpty(id)) throw new Error('invalid skill id');
      const definition = skills.get(id);
      return definition && definition.status === 'ACTIVE' && visible(definition, scope) ? copy(definition) : null;
    },
    list(scope, filter = {}) {
      validateScope(scope);
      if (filter.capability !== undefined && !nonEmpty(filter.capability)) throw new Error('invalid skill capability filter');
      return [...skills.values()]
        .filter((definition) => definition.status === 'ACTIVE' && visible(definition, scope) &&
          (!filter.capability || definition.requiredCapabilities.includes(filter.capability)))
        .sort((left, right) => left.id.localeCompare(right.id))
        .map(copy);
    },
  };
}
