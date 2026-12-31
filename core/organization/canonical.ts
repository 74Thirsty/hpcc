import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validateOrganizationGraph, type OrganizationGraph, type PositionRecord } from './registry.ts';

export const CANONICAL_ORGANIZATION_ID = '79e651c2-1ea5-47d2-b4b3-f1d26686c094';
export const CANONICAL_POSITION_COUNT = 85;
export const CANONICAL_POSITION_REGISTRY = resolve('organizations/stratagem/registry/positions.yaml');

type CanonicalRegistry = {
  organizationId: string;
  organizationKey: string;
  ownerExcluded: boolean;
  positions: Array<PositionRecord & { number?: number; externalBinding?: unknown }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function canonicalGraph(value: unknown): OrganizationGraph {
  if (!isRecord(value) || typeof value.organizationId !== 'string' || value.organizationKey !== 'stratagem' || value.ownerExcluded !== true || !Array.isArray(value.positions)) {
    throw new Error('canonical organization registry has an invalid envelope');
  }
  const positions = value.positions as CanonicalRegistry['positions'];
  if (positions.length !== CANONICAL_POSITION_COUNT) throw new Error(`canonical organization must contain exactly ${CANONICAL_POSITION_COUNT} positions`);
  const numbers = new Set<number>();
  for (const position of positions) {
    if (!Number.isSafeInteger(position.number) || position.number! < 1 || position.number! > CANONICAL_POSITION_COUNT || numbers.has(position.number!)) {
      throw new Error('canonical organization position numbers must be unique and range from 1 through 85');
    }
    numbers.add(position.number!);
  }
  const graph: OrganizationGraph = {
    organizationId: value.organizationKey,
    positions: positions.map(({ id, departmentId, parentPositionId, jurisdiction, capabilities }) => ({
      id, departmentId, parentPositionId, jurisdiction, capabilities,
    })),
  };
  const validation = validateOrganizationGraph(graph);
  if (!validation.valid) throw new Error(`canonical organization is invalid: ${validation.errors.join('; ')}`);
  return graph;
}

export async function loadCanonicalOrganization(path = CANONICAL_POSITION_REGISTRY): Promise<OrganizationGraph> {
  let parsed: unknown;
  try { parsed = JSON.parse(await readFile(path, 'utf8')) as unknown; }
  catch (error) { throw new Error(`canonical organization registry cannot be read at ${path}: ${error instanceof Error ? error.message : 'invalid registry'}`); }
  const graph = canonicalGraph(parsed);
  if (!isRecord(parsed) || parsed.organizationId !== CANONICAL_ORGANIZATION_ID) throw new Error('canonical organization UUID does not match Stratagem');
  return graph;
}
