import { createHash } from 'node:crypto';
import type { ContextSourceDefinition } from './compiler.ts';

export type ContextLoadReason = 'mandatory' | 'requested' | 'dependency' | 'task-tag' | 'inherited' | 'transferred';

export interface ContextProvenanceScope {
  positionId: string;
  jurisdiction: string;
  lineage: readonly string[];
}

export interface ContextProvenanceRecord {
  sourceId: string;
  version: string;
  layer: number;
  authority: ContextSourceDefinition['authority'];
  digest: string;
  loadReason: ContextLoadReason;
  inherited: boolean;
  scope: ContextProvenanceScope;
  retrievedAt: number;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export function sourceDigest(text: string): string {
  if (!nonEmpty(text)) throw new Error('context source text is required for provenance');
  return createHash('sha256').update(text).digest('hex');
}

export function createProvenanceRecord(input: {
  source: ContextSourceDefinition;
  loadReason: ContextLoadReason;
  inherited: boolean;
  scope: ContextProvenanceScope;
  retrievedAt: number;
}): ContextProvenanceRecord {
  const { source, loadReason, inherited, scope, retrievedAt } = input;
  if (!source || !nonEmpty(source.id) || !nonEmpty(source.version)) throw new Error('invalid context provenance source');
  if (!scope || !nonEmpty(scope.positionId) || !nonEmpty(scope.jurisdiction)) throw new Error('invalid context provenance scope');
  if (!Number.isFinite(retrievedAt)) throw new Error('invalid context provenance timestamp');
  return {
    sourceId: source.id,
    version: source.version,
    layer: source.layer,
    authority: source.authority,
    digest: sourceDigest(source.text),
    loadReason,
    inherited,
    scope: {
      positionId: scope.positionId,
      jurisdiction: scope.jurisdiction,
      lineage: [...scope.lineage],
    },
    retrievedAt,
  };
}
