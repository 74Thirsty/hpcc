import { createHash } from 'node:crypto';
import type { KnowledgeSensitivity } from './documents.ts';
import type { MemoryRecord } from './memory.ts';

export interface ConsolidationOptions {
  now?: number;
  minSupport?: number;
  key?: (record: MemoryRecord) => string;
}

export interface ConsolidatedMemory {
  consolidationId: string;
  consolidationKey: string;
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  recordIds: string[];
  support: number;
  consensus: 'UNANIMOUS' | 'MAJORITY' | 'CONFLICT';
  content?: string;
  tags: string[];
  sensitivity: KnowledgeSensitivity;
  expiresAt?: number;
  provenance: Array<{ recordId: string; source: string; observedAt: number; digest: string }>;
  requiresReview: boolean;
}

export interface ConsolidationResult {
  consolidatedAt: number;
  entries: ConsolidatedMemory[];
  expiredRecordIds: string[];
  skippedRecordIds: string[];
  /** Consolidated memory is derived evidence, never authority or approval. */
  authority: 'DERIVED_MEMORY_ONLY';
}

const SENSITIVITY_RANK: Readonly<Record<KnowledgeSensitivity, number>> = {
  PUBLIC: 0, INTERNAL: 1, CONFIDENTIAL: 2, RESTRICTED: 3,
};
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function defaultKey(record: MemoryRecord): string {
  return record.topic ?? record.content.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Deterministic duplicate/conflict consolidation across memory records in the
 * same tenant/position/jurisdiction scope. It never overwrites source records.
 */
export function consolidateMemory(records: readonly MemoryRecord[], options: ConsolidationOptions = {}): ConsolidationResult {
  if (!Array.isArray(records)) throw new Error('memory records must be an array');
  const now = options.now ?? Date.now();
  if (!Number.isFinite(now)) throw new Error('invalid consolidation timestamp');
  const minSupport = options.minSupport ?? 1;
  if (!Number.isSafeInteger(minSupport) || minSupport < 1) throw new Error('invalid consolidation support threshold');
  const keyFn = options.key ?? defaultKey;
  if (typeof keyFn !== 'function') throw new Error('invalid consolidation key function');
  const seenIds = new Set<string>();
  const groups = new Map<string, MemoryRecord[]>();
  const expiredRecordIds: string[] = [];
  const skippedRecordIds: string[] = [];
  for (const record of records) {
    if (!record || !nonEmpty(record.id) || !nonEmpty(record.tenantId) || !nonEmpty(record.positionId) ||
        !nonEmpty(record.jurisdiction) || !nonEmpty(record.content) || !nonEmpty(record.source) ||
        !Number.isFinite(record.observedAt) || !Number.isFinite(record.recordedAt) || !nonEmpty(record.digest)) {
      throw new Error('invalid memory record for consolidation');
    }
    const identity = `${record.tenantId}\u0000${record.id}`;
    if (seenIds.has(identity)) throw new Error(`duplicate memory record id: ${record.id}`);
    seenIds.add(identity);
    if (record.expiresAt !== undefined && record.expiresAt <= now) {
      expiredRecordIds.push(record.id);
      continue;
    }
    const groupKey = JSON.stringify([record.tenantId, record.positionId, record.jurisdiction, keyFn(record)]);
    const list = groups.get(groupKey) ?? [];
    list.push(record);
    groups.set(groupKey, list);
  }
  const entries: ConsolidatedMemory[] = [];
  for (const [groupKey, group] of [...groups.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    if (group.length < minSupport) {
      skippedRecordIds.push(...group.map((record) => record.id));
      continue;
    }
    const byContent = new Map<string, MemoryRecord[]>();
    for (const record of group) {
      const normalized = record.content.trim().replace(/\s+/g, ' ');
      const list = byContent.get(normalized) ?? [];
      list.push(record);
      byContent.set(normalized, list);
    }
    const ranked = [...byContent.entries()].sort(([leftContent, leftRecords], [rightContent, rightRecords]) =>
      rightRecords.length - leftRecords.length || leftContent.localeCompare(rightContent));
    const consensus = byContent.size === 1
      ? 'UNANIMOUS'
      : ranked[0]![1].length * 2 > group.length ? 'MAJORITY' : 'CONFLICT';
    const winner = consensus === 'CONFLICT' ? undefined : ranked[0]![0];
    const first = group[0]!;
    const tags = [...new Set(group.flatMap((record) => record.tags))].sort();
    const sensitivity = group
      .map((record) => record.sensitivity)
      .sort((left, right) => SENSITIVITY_RANK[right] - SENSITIVITY_RANK[left])[0]!;
    const expiries = group.map((record) => record.expiresAt).filter((value): value is number => value !== undefined);
    const expiresAt = expiries.length === 0 ? undefined : Math.min(...expiries);
    const sorted = [...group].sort((left, right) => left.observedAt - right.observedAt || left.id.localeCompare(right.id));
    const material = JSON.stringify({
      key: groupKey,
      consensus,
      content: winner ?? null,
      records: sorted.map((record) => [record.id, record.digest]),
    });
    entries.push({
      consolidationId: createHash('sha256').update(material).digest('hex'),
      consolidationKey: keyFn(first),
      tenantId: first.tenantId,
      positionId: first.positionId,
      jurisdiction: first.jurisdiction,
      recordIds: sorted.map((record) => record.id),
      support: group.length,
      consensus,
      ...(winner === undefined ? {} : { content: winner }),
      tags,
      sensitivity,
      ...(expiresAt === undefined ? {} : { expiresAt }),
      provenance: sorted.map((record) => ({
        recordId: record.id, source: record.source, observedAt: record.observedAt, digest: record.digest,
      })),
      requiresReview: consensus === 'CONFLICT',
    });
  }
  return {
    consolidatedAt: now,
    entries,
    expiredRecordIds: expiredRecordIds.sort(),
    skippedRecordIds: skippedRecordIds.sort(),
    authority: 'DERIVED_MEMORY_ONLY',
  };
}
