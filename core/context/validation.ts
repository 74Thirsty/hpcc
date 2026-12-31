import type { ContextAssignment, ContextSourceDefinition } from './compiler.ts';

export interface RichContextSource extends ContextSourceDefinition {
  dependencies?: readonly string[];
  taskTags?: readonly string[];
  conflictsWith?: readonly string[];
  supersedes?: readonly string[];
  topic?: string;
  updatedAt?: number;
  expiresAt?: number;
  sensitive?: boolean;
}

export interface ProgressiveAssignment extends ContextAssignment {
  taskTags?: readonly string[];
  transferFrom?: { positionId: string; jurisdiction: string };
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const VALID_AUTHORITY = new Set(['APPROVED', 'DRAFT', 'AWAITING_APPROVAL', 'SUPERSEDED', 'REVOKED']);
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);

export function validateRichSource(source: unknown): asserts source is RichContextSource {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('invalid context source');
  const item = source as Partial<RichContextSource>;
  if (!nonEmpty(item.id) || !nonEmpty(item.version) || !nonEmpty(item.text) ||
      !Number.isInteger(item.layer) || (item.layer as number) < 0 || (item.layer as number) > 6 ||
      !VALID_AUTHORITY.has(String(item.authority)) || typeof item.required !== 'boolean' ||
      !Array.isArray(item.positionIds) || !Array.isArray(item.jurisdictions) ||
      item.positionIds.some((value) => !nonEmpty(value)) || item.jurisdictions.some((value) => !nonEmpty(value))) {
    throw new Error(`invalid context source metadata for ${String(item.id ?? 'unknown')}`);
  }
  for (const field of ['dependencies', 'taskTags', 'conflictsWith', 'supersedes'] as const) {
    const value = item[field];
    if (value !== undefined && !stringArray(value)) throw new Error(`invalid context source ${field} for ${item.id}`);
  }
  if (item.topic !== undefined && !nonEmpty(item.topic)) throw new Error(`invalid context source topic for ${item.id}`);
  if (item.updatedAt !== undefined && !Number.isFinite(item.updatedAt)) throw new Error(`invalid context source timestamp for ${item.id}`);
  if (item.expiresAt !== undefined && !Number.isFinite(item.expiresAt)) throw new Error(`invalid context source expiry for ${item.id}`);
  if (item.sensitive !== undefined && typeof item.sensitive !== 'boolean') throw new Error(`invalid context source sensitivity for ${item.id}`);
}

export function validateProgressiveAssignment(assignment: ProgressiveAssignment): void {
  if (!assignment || !nonEmpty(assignment.id) || !nonEmpty(assignment.positionId) ||
      !nonEmpty(assignment.jurisdiction) || !Array.isArray(assignment.requiredSourceIds) ||
      assignment.requiredSourceIds.some((id) => !nonEmpty(id)) ||
      new Set(assignment.requiredSourceIds).size !== assignment.requiredSourceIds.length ||
      !Number.isInteger(assignment.tokenBudget) || assignment.tokenBudget < 1) {
    throw new Error('invalid context assignment');
  }
  if (assignment.taskTags !== undefined && !stringArray(assignment.taskTags)) {
    throw new Error('invalid context assignment task tags');
  }
}

export function validateSourceRegistry(sources: readonly RichContextSource[]): RichContextSource[] {
  if (!Array.isArray(sources)) throw new Error('context sources must be an array');
  const byId = new Map<string, RichContextSource>();
  for (const source of sources) {
    validateRichSource(source);
    if (byId.has(source.id)) throw new Error(`duplicate context source id: ${source.id}`);
    byId.set(source.id, structuredClone(source));
  }
  for (const source of byId.values()) {
    for (const dependency of source.dependencies ?? []) {
      if (!byId.has(dependency)) throw new Error(`context source ${source.id} references unknown dependency ${dependency}`);
      if (dependency === source.id) throw new Error(`context source ${source.id} cannot depend on itself`);
    }
    for (const other of [...(source.conflictsWith ?? []), ...(source.supersedes ?? [])]) {
      if (!byId.has(other)) throw new Error(`context source ${source.id} references unknown source ${other}`);
    }
  }
  return [...byId.values()].sort((left, right) => left.layer - right.layer || left.id.localeCompare(right.id));
}
