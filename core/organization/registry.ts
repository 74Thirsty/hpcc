export interface PositionRecord {
  id: string;
  departmentId: string;
  parentPositionId: string | null;
  jurisdiction: string[];
  capabilities: string[];
}

export interface OrganizationGraph {
  organizationId: string;
  positions: PositionRecord[];
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function resolvePositionLineage(input: OrganizationGraph, positionId: string): PositionRecord[] {
  const validation = validateOrganizationGraph(input);
  if (!validation.valid) throw new Error(`invalid organization graph: ${validation.errors.join('; ')}`);
  if (typeof positionId !== 'string' || positionId.trim() === '') throw new Error('position id is required');
  const byId = new Map(input.positions.map((position) => [position.id, position]));
  const target = byId.get(positionId);
  if (!target) throw new Error(`unknown position id: ${positionId}`);

  const lineage: PositionRecord[] = [];
  let current: PositionRecord | undefined = target;
  while (current) {
    lineage.push(current);
    current = current.parentPositionId === null ? undefined : byId.get(current.parentPositionId);
  }
  return lineage.reverse();
}

export function validateOrganizationGraph(input: OrganizationGraph): ValidationResult {
  const errors: string[] = [];
  if (!input || typeof input.organizationId !== 'string' || input.organizationId.trim() === '') {
    errors.push('organization id is required');
  }
  if (!input || !Array.isArray(input.positions)) {
    errors.push('positions must be an array');
    return { valid: false, errors };
  }

  const byId = new Map<string, PositionRecord>();
  for (const [index, position] of input.positions.entries()) {
    if (!position || typeof position.id !== 'string' || position.id.trim() === '') {
      errors.push(`position at index ${index} has an empty position id`);
      continue;
    }
    if (byId.has(position.id)) errors.push(`duplicate position id: ${position.id}`);
    else byId.set(position.id, position);
    if (typeof position.departmentId !== 'string' || position.departmentId.trim() === '') {
      errors.push(`position ${position.id} has an empty department id`);
    }
    if (position.parentPositionId !== null && typeof position.parentPositionId !== 'string') {
      errors.push(`position ${position.id} has an invalid parent position id`);
    }
    if (!Array.isArray(position.jurisdiction) || position.jurisdiction.length === 0 || position.jurisdiction.some((x) => typeof x !== 'string' || x.trim() === '')) {
      errors.push(`position ${position.id} must declare a non-empty jurisdiction`);
    }
    if (!Array.isArray(position.capabilities) || position.capabilities.some((x) => typeof x !== 'string' || x.trim() === '')) {
      errors.push(`position ${position.id} must declare a valid capability list`);
    }
  }

  for (const position of byId.values()) {
    if (position.parentPositionId !== null && !byId.has(position.parentPositionId)) {
      errors.push(`position ${position.id} references unknown parent ${position.parentPositionId}`);
    }
  }

  const complete = new Set<string>();
  const active = new Set<string>();
  const visit = (id: string): void => {
    if (complete.has(id)) return;
    if (active.has(id)) {
      errors.push(`hierarchy cycle detected at position ${id}`);
      return;
    }
    const position = byId.get(id);
    if (!position) return;
    active.add(id);
    if (typeof position.parentPositionId === 'string') visit(position.parentPositionId);
    active.delete(id);
    complete.add(id);
  };
  for (const id of byId.keys()) visit(id);

  return { valid: errors.length === 0, errors };
}
