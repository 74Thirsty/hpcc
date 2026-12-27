import { createHash } from 'node:crypto';
import type { KnowledgeSensitivity } from './documents.ts';

export type MemoryKind = 'OBSERVATION' | 'DECISION' | 'OUTCOME' | 'FACT' | 'PREFERENCE';

export interface MemoryScope {
  tenantId: string;
  positionId: string;
  jurisdiction: string;
}

export interface MemoryRecordInput {
  id: string;
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  kind: MemoryKind;
  content: string;
  topic?: string;
  tags?: readonly string[];
  source: string;
  confidence?: number;
  sensitivity?: KnowledgeSensitivity;
  observedAt?: number;
  expiresAt?: number;
  metadata?: Record<string, unknown>;
}

export interface MemoryRecord {
  id: string;
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  kind: MemoryKind;
  content: string;
  topic?: string;
  tags: string[];
  source: string;
  confidence: number;
  sensitivity: KnowledgeSensitivity;
  observedAt: number;
  recordedAt: number;
  expiresAt?: number;
  digest: string;
  metadata?: Record<string, unknown>;
}

export interface MemoryStoreOptions {
  capacity?: number;
  defaultTtlMs?: number;
  clock?: () => number;
}

export interface MemoryStore {
  write(input: MemoryRecordInput): MemoryRecord;
  get(scope: MemoryScope, id: string): MemoryRecord | null;
  list(scope: MemoryScope, filter?: { kind?: MemoryKind; tag?: string; includeExpired?: boolean }): MemoryRecord[];
  remove(scope: MemoryScope, id: string): boolean;
  prune(): number;
  export(scope?: MemoryScope): MemoryRecord[];
  restore(records: readonly MemoryRecord[]): number;
  stats(): { records: number; expired: number; capacity: number };
}

const KINDS = new Set<MemoryKind>(['OBSERVATION', 'DECISION', 'OUTCOME', 'FACT', 'PREFERENCE']);
const SENSITIVITIES = new Set<KnowledgeSensitivity>(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const recordObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function validateScope(scope: unknown): asserts scope is MemoryScope {
  if (!recordObject(scope) || !nonEmpty(scope.tenantId) || !nonEmpty(scope.positionId) || !nonEmpty(scope.jurisdiction)) {
    throw new Error('invalid memory scope');
  }
}

function validateInput(input: unknown): asserts input is MemoryRecordInput {
  if (!recordObject(input)) throw new Error('invalid memory record');
  const item = input as Partial<MemoryRecordInput>;
  if (!nonEmpty(item.id) || !nonEmpty(item.tenantId) || !nonEmpty(item.positionId) || !nonEmpty(item.jurisdiction) ||
      !KINDS.has(item.kind as MemoryKind) || !nonEmpty(item.content) || !nonEmpty(item.source)) {
    throw new Error('invalid memory record');
  }
  if (item.topic !== undefined && !nonEmpty(item.topic)) throw new Error('invalid memory topic');
  if (item.tags !== undefined && (!Array.isArray(item.tags) || item.tags.some((tag) => !nonEmpty(tag)))) {
    throw new Error('invalid memory tags');
  }
  if (item.confidence !== undefined && (typeof item.confidence !== 'number' || !Number.isFinite(item.confidence) || item.confidence < 0 || item.confidence > 1)) {
    throw new Error('invalid memory confidence');
  }
  if (item.sensitivity !== undefined && !SENSITIVITIES.has(item.sensitivity)) throw new Error('invalid memory sensitivity');
  if (item.observedAt !== undefined && !Number.isFinite(item.observedAt)) throw new Error('invalid memory observation time');
  if (item.expiresAt !== undefined && !Number.isFinite(item.expiresAt)) throw new Error('invalid memory expiry');
  if (item.metadata !== undefined && !recordObject(item.metadata)) throw new Error('invalid memory metadata');
}

function computeDigest(record: Omit<MemoryRecord, 'digest' | 'recordedAt'>): string {
  return createHash('sha256').update(JSON.stringify([
    record.id, record.tenantId, record.positionId, record.jurisdiction, record.kind,
    record.content, record.topic ?? null, [...record.tags].sort(), record.source,
    record.confidence, record.sensitivity, record.observedAt, record.expiresAt ?? null,
  ])).digest('hex');
}

function copyRecord(record: MemoryRecord): MemoryRecord {
  return {
    ...record,
    tags: [...record.tags],
    ...(record.metadata ? { metadata: structuredClone(record.metadata) } : {}),
  };
}

function sameScope(record: MemoryRecord, scope: MemoryScope): boolean {
  return record.tenantId === scope.tenantId && record.positionId === scope.positionId && record.jurisdiction === scope.jurisdiction;
}

/**
 * Bounded, scope-isolated memory contract. It is an in-memory port by design;
 * callers may export/restore records through durable repository adapters, but
 * memory content is never an authority or an approval.
 */
export function createMemoryStore(options: MemoryStoreOptions = {}): MemoryStore {
  const capacity = options.capacity ?? 10_000;
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error('invalid memory capacity');
  if (options.defaultTtlMs !== undefined &&
      (typeof options.defaultTtlMs !== 'number' || !Number.isFinite(options.defaultTtlMs) || options.defaultTtlMs < 1)) {
    throw new Error('invalid memory TTL');
  }
  const clock = options.clock ?? (() => Date.now());
  const records = new Map<string, MemoryRecord>();
  const keyOf = (tenantId: string, id: string): string => `${tenantId}\u0000${id}`;

  function expired(record: MemoryRecord, now: number): boolean {
    return record.expiresAt !== undefined && record.expiresAt <= now;
  }

  function prune(protectedKey?: string): number {
    const now = clock();
    let removed = 0;
    for (const [key, record] of records) {
      if (expired(record, now)) {
        records.delete(key);
        removed += 1;
      }
    }
    if (records.size > capacity) {
      const ordered = [...records.entries()]
        .filter(([key]) => key !== protectedKey)
        .sort(([, left], [, right]) =>
          left.recordedAt - right.recordedAt || left.id.localeCompare(right.id));
      for (const [key] of ordered.slice(0, records.size - capacity)) {
        records.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  function write(input: MemoryRecordInput): MemoryRecord {
    validateInput(input);
    const key = keyOf(input.tenantId, input.id);
    if (records.has(key)) {
      throw new Error(`duplicate memory record id: ${input.id}`);
    }
    const recordedAt = clock();
    const observedAt = input.observedAt ?? recordedAt;
    const expiresAt = input.expiresAt ?? (options.defaultTtlMs === undefined ? undefined : observedAt + options.defaultTtlMs);
    if (!Number.isFinite(recordedAt)) throw new Error('memory clock is invalid');
    if (expiresAt !== undefined && expiresAt <= observedAt) throw new Error('memory expiry must be after observation');
    const base = {
      id: input.id,
      tenantId: input.tenantId,
      positionId: input.positionId,
      jurisdiction: input.jurisdiction,
      kind: input.kind,
      content: input.content,
      ...(input.topic === undefined ? {} : { topic: input.topic }),
      tags: [...(input.tags ?? [])],
      source: input.source,
      confidence: input.confidence ?? 0.5,
      sensitivity: input.sensitivity ?? 'INTERNAL',
      observedAt,
      ...(expiresAt === undefined ? {} : { expiresAt }),
      ...(input.metadata === undefined ? {} : { metadata: structuredClone(input.metadata) }),
    } satisfies Omit<MemoryRecord, 'digest' | 'recordedAt'>;
    const record: MemoryRecord = { ...base, recordedAt, digest: computeDigest(base) };
    records.set(key, record);
    prune(key);
    return copyRecord(record);
  }

  function validateStoredRecord(value: unknown): asserts value is MemoryRecord {
    if (!recordObject(value)) throw new Error('invalid stored memory record');
    const item = value as Partial<MemoryRecord>;
    validateInput(item);
    if (!Array.isArray(item.tags) || !item.tags.every(nonEmpty) ||
        typeof item.confidence !== 'number' || !Number.isFinite(item.confidence) ||
        !SENSITIVITIES.has(item.sensitivity as KnowledgeSensitivity) ||
        typeof item.observedAt !== 'number' || !Number.isFinite(item.observedAt) ||
        typeof item.recordedAt !== 'number' || !Number.isFinite(item.recordedAt) ||
        !nonEmpty(item.digest)) {
      throw new Error('invalid stored memory record');
    }
    const observedAt = item.observedAt;
    const base = {
      id: item.id!,
      tenantId: item.tenantId!,
      positionId: item.positionId!,
      jurisdiction: item.jurisdiction!,
      kind: item.kind!,
      content: item.content!,
      ...(item.topic === undefined ? {} : { topic: item.topic }),
      tags: [...item.tags],
      source: item.source!,
      confidence: item.confidence,
      sensitivity: item.sensitivity as KnowledgeSensitivity,
      observedAt,
      ...(item.expiresAt === undefined ? {} : { expiresAt: item.expiresAt }),
      ...(item.metadata === undefined ? {} : { metadata: structuredClone(item.metadata) }),
    } satisfies Omit<MemoryRecord, 'digest' | 'recordedAt'>;
    if (computeDigest(base) !== item.digest) throw new Error('stored memory digest mismatch');
  }

  return {
    write,
    get(scope, id) {
      validateScope(scope);
      if (!nonEmpty(id)) throw new Error('memory record id is required');
      const record = records.get(keyOf(scope.tenantId, id));
      if (!record || !sameScope(record, scope) || expired(record, clock())) return null;
      return copyRecord(record);
    },
    list(scope, filter = {}) {
      validateScope(scope);
      if (filter.kind !== undefined && !KINDS.has(filter.kind)) throw new Error('invalid memory kind filter');
      if (filter.tag !== undefined && !nonEmpty(filter.tag)) throw new Error('invalid memory tag filter');
      const now = clock();
      return [...records.values()]
        .filter((record) => sameScope(record, scope) &&
          (filter.includeExpired === true || !expired(record, now)) &&
          (filter.kind === undefined || record.kind === filter.kind) &&
          (filter.tag === undefined || record.tags.includes(filter.tag)))
        .sort((left, right) => right.observedAt - left.observedAt || left.id.localeCompare(right.id))
        .map(copyRecord);
    },
    remove(scope, id) {
      validateScope(scope);
      if (!nonEmpty(id)) throw new Error('memory record id is required');
      const key = keyOf(scope.tenantId, id);
      const record = records.get(key);
      if (!record || !sameScope(record, scope)) return false;
      return records.delete(key);
    },
    prune: () => prune(),
    export(scope) {
      if (scope !== undefined) validateScope(scope);
      const now = clock();
      return [...records.values()]
        .filter((record) => (scope === undefined || sameScope(record, scope)) && !expired(record, now))
        .sort((left, right) => left.tenantId.localeCompare(right.tenantId) ||
          left.positionId.localeCompare(right.positionId) ||
          left.jurisdiction.localeCompare(right.jurisdiction) || left.id.localeCompare(right.id))
        .map(copyRecord);
    },
    restore(inputRecords) {
      if (!Array.isArray(inputRecords)) throw new Error('memory records must be an array');
      const pending: MemoryRecord[] = [];
      const pendingKeys = new Set<string>();
      const now = clock();
      for (const record of inputRecords) {
        validateStoredRecord(record);
        const key = keyOf(record.tenantId, record.id);
        if (pendingKeys.has(key)) throw new Error(`duplicate memory restore record: ${record.id}`);
        if (records.has(key)) {
          const existing = records.get(key)!;
          if (existing.digest === record.digest) continue;
          throw new Error(`memory restore conflict: ${record.id}`);
        }
        if (record.expiresAt !== undefined && record.expiresAt <= now) continue;
        pendingKeys.add(key);
        pending.push(record);
      }
      prune();
      if (records.size + pending.length > capacity) throw new Error('memory capacity exceeded');
      for (const record of pending) records.set(keyOf(record.tenantId, record.id), copyRecord(record));
      return pending.length;
    },
    stats() {
      const now = clock();
      let expiredCount = 0;
      for (const record of records.values()) if (expired(record, now)) expiredCount += 1;
      return { records: records.size, expired: expiredCount, capacity };
    },
  };
}
