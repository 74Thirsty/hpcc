import { validateOrganizationGraph, type OrganizationGraph } from '../organization/registry.ts';
import type { ContextSourceDefinition } from '../context/compiler.ts';

export interface RuntimeConfig {
  tenantId: string;
  organization: OrganizationGraph;
  contextSources: ContextSourceDefinition[];
}

export function parseRuntimeConfig(value: unknown): RuntimeConfig {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('runtime configuration must be an object');
  }
  const input = value as Partial<RuntimeConfig>;
  if (typeof input.tenantId !== 'string' || input.tenantId.trim() === '') {
    throw new Error('runtime tenant id is required');
  }
  const graph = input.organization;
  const validation = validateOrganizationGraph(graph as OrganizationGraph);
  if (!validation.valid) throw new Error(`invalid organization: ${validation.errors.join('; ')}`);
  if (!Array.isArray(input.contextSources) || input.contextSources.length === 0) {
    throw new Error('runtime context sources must be a non-empty array');
  }
  const seen = new Set<string>();
  for (const source of input.contextSources) {
    if (!source || typeof source.id !== 'string' || !source.id.trim() || seen.has(source.id)) {
      throw new Error('runtime context source identifiers must be present and unique');
    }
    seen.add(source.id);
    if (source.required && source.authority !== 'APPROVED') {
      throw new Error(`mandatory context source ${source.id} must be approved`);
    }
  }
  return structuredClone({ tenantId: input.tenantId, organization: graph!, contextSources: input.contextSources });
}
