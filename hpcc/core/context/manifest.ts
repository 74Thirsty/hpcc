import { createHash } from 'node:crypto';
import type { ContextExclusion, ContextSourceDefinition } from './compiler.ts';
import type { ContextTokenAccounting } from './budget.ts';
import type { ContextProvenanceRecord } from './provenance.ts';
import type { RetrievalDiagnostics } from './retrieval.ts';

export interface ContextManifestIncludedItem {
  id: string;
  version: string;
  layer: number;
  tokenCount: number;
  digest: string;
  loadReason: ContextProvenanceRecord['loadReason'];
  inherited: boolean;
  provenance: ContextProvenanceRecord;
}

export interface ContextManifestExclusion extends ContextExclusion {
  id: string;
  version: string;
  reason: ContextExclusion['reason'];
  detail?: string;
}

export interface ContextManifest {
  manifestVersion: 'hpcc-context-v2';
  manifestId: string;
  assignmentId: string;
  positionId: string;
  jurisdiction: string;
  lineage: readonly string[];
  generatedAt: number;
  compilerVersion: 'hpcc-context-v1';
  provider?: string;
  model?: string;
  included: ContextManifestIncludedItem[];
  excluded: ContextManifestExclusion[];
  accounting: ContextTokenAccounting;
  sourceVersions: Record<string, string>;
  textDigest: string;
  diagnostics: RetrievalDiagnostics;
  transferredFrom?: { positionId: string; jurisdiction: string };
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export function buildContextManifest(input: Omit<ContextManifest, 'manifestVersion' | 'manifestId'>): ContextManifest {
  if (!input || !nonEmpty(input.assignmentId) || !nonEmpty(input.positionId) || !nonEmpty(input.jurisdiction) ||
      !Array.isArray(input.included) || !Array.isArray(input.excluded) || !Number.isFinite(input.generatedAt)) {
    throw new Error('invalid context manifest input');
  }
  const sourceVersions = Object.fromEntries(Object.entries({ ...input.sourceVersions }).sort(([left], [right]) => left.localeCompare(right)));
  const material = JSON.stringify({
    assignmentId: input.assignmentId,
    positionId: input.positionId,
    jurisdiction: input.jurisdiction,
    lineage: input.lineage,
    included: input.included.map((item) => [item.id, item.version, item.digest, item.provenance.digest, item.tokenCount, item.loadReason]),
    excluded: input.excluded.map((item) => [item.id, item.version, item.reason, item.detail ?? null]),
    totalTokens: input.accounting.totalTokens,
    textDigest: input.textDigest,
  });
  const manifestId = createHash('sha256').update(material).digest('hex');
  return {
    manifestVersion: 'hpcc-context-v2',
    manifestId,
    ...input,
    sourceVersions,
  };
}

export function verifyManifest(manifest: ContextManifest): boolean {
  if (!manifest || manifest.manifestVersion !== 'hpcc-context-v2') return false;
  const rebuilt = buildContextManifest({
    assignmentId: manifest.assignmentId,
    positionId: manifest.positionId,
    jurisdiction: manifest.jurisdiction,
    lineage: manifest.lineage,
    generatedAt: manifest.generatedAt,
    compilerVersion: manifest.compilerVersion,
    ...(manifest.provider === undefined ? {} : { provider: manifest.provider }),
    ...(manifest.model === undefined ? {} : { model: manifest.model }),
    included: manifest.included,
    excluded: manifest.excluded,
    accounting: manifest.accounting,
    sourceVersions: manifest.sourceVersions,
    textDigest: manifest.textDigest,
    diagnostics: manifest.diagnostics,
    ...(manifest.transferredFrom === undefined ? {} : { transferredFrom: manifest.transferredFrom }),
  });
  return rebuilt.manifestId === manifest.manifestId;
}

export function extractManifestProvenance(manifest: ContextManifest): ContextProvenanceRecord[] {
  return manifest.included.map((item) => structuredClone(item.provenance));
}

export function manifestSourceIds(manifest: ContextManifest): string[] {
  return manifest.included.map((item) => item.id);
}

export function assertManifestSources(manifest: ContextManifest, sources: readonly ContextSourceDefinition[]): void {
  const byId = new Map(sources.map((source) => [source.id, source]));
  for (const item of manifest.included) {
    const source = byId.get(item.id);
    if (!source) throw new Error(`manifest source is no longer registered: ${item.id}`);
    if (source.version !== item.version) throw new Error(`manifest source version mismatch for ${item.id}`);
  }
}
