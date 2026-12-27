import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consolidateMemory,
  createKnowledgeDocument,
  createKnowledgeIndex,
  createMemoryStore,
  isDocumentEffective,
  retrieveKnowledge,
  tokenizeKnowledgeText,
  verifyKnowledgeDocument,
} from '../core/knowledge/index.ts';
import type { KnowledgeDocument, KnowledgeDocumentInput, MemoryRecordInput } from '../core/knowledge/index.ts';

function doc(overrides: Partial<KnowledgeDocumentInput> = {}): KnowledgeDocument {
  return createKnowledgeDocument({
    id: 'risk-policy', version: '1', title: 'Risk policy', body: 'Position limits and stop loss rules apply.',
    authority: 'APPROVED', positionIds: ['trader'], jurisdictions: ['trading'], sensitivity: 'INTERNAL',
    tags: ['risk', 'policy'], source: 'owner-directive', ...overrides,
  });
}

function memory(overrides: Partial<MemoryRecordInput> = {}): MemoryRecordInput {
  return {
    id: 'mem-1', tenantId: 'tenant-a', positionId: 'trader', jurisdiction: 'trading',
    kind: 'OBSERVATION', content: 'Spread widened', topic: 'spread', tags: ['market'],
    source: 'fixture', observedAt: 100, ...overrides,
  };
}

test('knowledge documents validate, digest and detect tampering', () => {
  const document = doc();
  assert.equal(document.digest.length, 64);
  assert.equal(verifyKnowledgeDocument(document), true);
  assert.equal(verifyKnowledgeDocument({ ...document, body: 'tampered' }), false);
  assert.equal(isDocumentEffective(document, 1000), true);
  const future = doc({ id: 'future', effectiveAt: 2000 });
  assert.equal(isDocumentEffective(future, 1000), false);
  const expired = doc({ id: 'expired', effectiveAt: 100, expiresAt: 200 });
  assert.equal(isDocumentEffective(expired, 300), false);
  assert.throws(() => doc({ expiresAt: 50, effectiveAt: 100 }), /expiry must be after/);
  assert.throws(() => createKnowledgeDocument({ ...doc(), id: '' }), /invalid knowledge document/);
  assert.throws(() => createKnowledgeDocument({ ...doc(), authority: 'UNKNOWN' as never }), /invalid knowledge document/);
});

test('knowledge index tokenizes, versions, removes, and exposes postings deterministically', () => {
  assert.deepEqual(tokenizeKnowledgeText('Stop-loss & POSITION limits stop'), ['limits', 'loss', 'position', 'stop']);
  const index = createKnowledgeIndex();
  const v1 = doc();
  index.upsert(v1);
  index.upsert(doc({ id: 'other', version: '1', title: 'Market data', body: 'Quotes and candles', tags: ['data'] }));
  assert.equal(index.stats().documents, 2);
  assert.deepEqual(index.postings('stop').map((posting) => posting.documentId), ['risk-policy']);
  assert.equal(index.postings('risk')[0]?.titleMatches, 1);
  assert.equal(index.postings('policy')[0]?.tagMatches, 1);
  assert.equal(index.get('risk-policy')?.version, '1');
  const v2 = doc({ version: '2', body: 'Updated drawdown limits' });
  index.upsert(v2);
  assert.equal(index.get('risk-policy')?.version, '2');
  assert.equal(index.postings('drawdown').length, 1);
  assert.equal(index.postings('loss').length, 0);
  assert.equal(index.remove('other'), true);
  assert.equal(index.remove('other'), false);
  assert.equal(index.stats().documents, 1);
  assert.throws(() => index.upsert({ ...v2, digest: 'bad' }), /digest mismatch/);
  assert.throws(() => index.postings(''), /search term is required/);
});

test('scoped knowledge retrieval enforces approval, scope, expiry, sensitivity and provenance', () => {
  const now = 1000;
  const index = createKnowledgeIndex([
    doc({ id: 'approved', body: 'Risk position limits require stop loss controls', source: 'approved-source' }),
    doc({ id: 'draft', authority: 'DRAFT', body: 'Risk draft policy' }),
    doc({ id: 'other-position', positionIds: ['analyst'], body: 'Risk position limits' }),
    doc({ id: 'other-jurisdiction', jurisdictions: ['research'], body: 'Risk position limits' }),
    doc({ id: 'future', effectiveAt: 2000, body: 'Risk position limits' }),
    doc({ id: 'expired', effectiveAt: 100, expiresAt: 500, body: 'Risk position limits' }),
    doc({ id: 'restricted', sensitivity: 'RESTRICTED', body: 'Risk position limits secret' }),
    doc({ id: 'confidential', sensitivity: 'CONFIDENTIAL', body: 'Risk position limits confidential' }),
    doc({ id: 'unrelated', title: 'Unrelated memo', body: 'Completely different guidance', tags: [] }),
  ]);
  const result = retrieveKnowledge(index, {
    positionId: 'trader', jurisdiction: 'trading', text: 'risk position limits', now, limit: 5,
  });
  assert.equal(result.authorization, 'NOT_GRANTED');
  assert.deepEqual(result.hits.map((hit) => hit.documentId), ['approved']);
  assert.equal(result.hits[0]?.provenance.source, 'approved-source');
  assert.equal(result.hits[0]?.provenance.digest, result.hits[0]?.digest);
  assert.ok(result.hits[0]!.score > 0);
  assert.match(result.hits[0]!.snippet, /Risk position limits/);
  const excluded = new Map(result.excluded.map((item) => [item.documentId, item.reason]));
  assert.equal(excluded.get('draft'), 'not_approved');
  assert.equal(excluded.get('other-position'), 'out_of_scope_position');
  assert.equal(excluded.get('other-jurisdiction'), 'out_of_scope_jurisdiction');
  assert.equal(excluded.get('future'), 'not_yet_effective');
  assert.equal(excluded.get('expired'), 'expired');
  assert.equal(excluded.get('restricted'), 'sensitivity_exceeds_ceiling');
  assert.equal(excluded.get('confidential'), 'sensitivity_exceeds_ceiling');
  assert.equal(excluded.get('unrelated'), 'no_term_match');
  const elevated = retrieveKnowledge(index, {
    positionId: 'trader', jurisdiction: 'trading', text: 'risk position limits', now,
    sensitivityCeiling: 'RESTRICTED', limit: 10,
  });
  assert.equal(elevated.truncated, false);
  assert.equal(elevated.hits.length, 3);
  assert.ok(elevated.hits.some((hit) => hit.documentId === 'restricted'));
  const truncated = retrieveKnowledge(index, {
    positionId: 'trader', jurisdiction: 'trading', text: 'risk position limits', now,
    sensitivityCeiling: 'RESTRICTED', limit: 2,
  });
  assert.equal(truncated.truncated, true);
  assert.equal(truncated.hits.length, 2);
  const tagged = retrieveKnowledge(index, {
    positionId: 'trader', jurisdiction: 'trading', text: 'risk position limits', now, tags: ['policy'],
  });
  assert.deepEqual(tagged.hits.map((hit) => hit.documentId), ['approved']);
  assert.throws(() => retrieveKnowledge(index, { positionId: 'trader', jurisdiction: 'trading', text: ' ', now }), /query text/);
  assert.throws(() => retrieveKnowledge(index, { positionId: 'trader', jurisdiction: 'trading', text: 'risk', limit: 100 }), /invalid knowledge retrieval limit/);
});

test('memory store isolates scopes, enforces TTL and capacity, and round-trips through export/restore', () => {
  let now = 100;
  const store = createMemoryStore({ capacity: 2, clock: () => now, defaultTtlMs: 1000 });
  const saved = store.write(memory());
  assert.equal(saved.digest.length, 64);
  assert.equal(saved.confidence, 0.5);
  assert.equal(saved.sensitivity, 'INTERNAL');
  assert.equal(saved.expiresAt, 1100);
  assert.equal(store.write(memory({ id: 'mem-2', positionId: 'owner', content: 'Owner note' })).id, 'mem-2');
  assert.equal(store.get({ tenantId: 'tenant-a', positionId: 'trader', jurisdiction: 'trading' }, 'mem-1')?.content, 'Spread widened');
  assert.equal(store.get({ tenantId: 'tenant-a', positionId: 'owner', jurisdiction: 'trading' }, 'mem-1'), null);
  assert.equal(store.get({ tenantId: 'tenant-b', positionId: 'trader', jurisdiction: 'trading' }, 'mem-1'), null);
  assert.deepEqual(store.list({ tenantId: 'tenant-a', positionId: 'trader', jurisdiction: 'trading' }).map((record) => record.id), ['mem-1']);
  assert.equal(store.list({ tenantId: 'tenant-a', positionId: 'trader', jurisdiction: 'trading' }, { tag: 'market' }).length, 1);
  assert.equal(store.list({ tenantId: 'tenant-a', positionId: 'trader', jurisdiction: 'trading' }, { kind: 'FACT' }).length, 0);
  assert.throws(() => store.write(memory()), /duplicate memory record id/);
  assert.throws(() => store.write(memory({ id: 'bad', confidence: 2 })), /invalid memory confidence/);
  assert.throws(() => store.write(memory({ id: 'bad', expiresAt: 50 })), /expiry must be after observation/);
  now = 200;
  const third = store.write(memory({ id: 'mem-3', observedAt: 200, content: 'Third' }));
  assert.equal(third.id, 'mem-3');
  assert.equal(store.stats().records, 2);
  assert.equal(store.get({ tenantId: 'tenant-a', positionId: 'trader', jurisdiction: 'trading' }, 'mem-1'), null);
  const exported = store.export();
  assert.deepEqual(exported.map((record) => record.id), ['mem-2', 'mem-3']);
  now = 1500;
  assert.equal(store.stats().expired, 2);
  assert.equal(store.prune(), 2);
  assert.equal(store.get({ tenantId: 'tenant-a', positionId: 'owner', jurisdiction: 'trading' }, 'mem-2'), null);
  const restoredStore = createMemoryStore({ capacity: 5, clock: () => 200 });
  assert.equal(restoredStore.restore(exported), 2);
  assert.equal(restoredStore.get({ tenantId: 'tenant-a', positionId: 'trader', jurisdiction: 'trading' }, 'mem-3')?.content, 'Third');
  assert.equal(restoredStore.restore(exported), 0);
  assert.throws(() => restoredStore.restore(exported.map((record) => ({ ...record, content: 'tampered' }))), /stored memory digest mismatch/);
});

test('memory consolidation resolves unanimous, majority, conflict, expiry and minimum support without mutation', () => {
  const store = createMemoryStore({ clock: () => 100 });
  const records = [
    store.write(memory({ id: 'm1', topic: 'risk', content: 'Risk is low', source: 's1', observedAt: 10 })),
    store.write(memory({ id: 'm2', topic: 'risk', content: 'Risk is low', source: 's2', observedAt: 20 })),
    store.write(memory({ id: 'm3', topic: 'bias', content: 'Long', source: 's1', observedAt: 10 })),
    store.write(memory({ id: 'm4', topic: 'bias', content: 'Long', source: 's2', observedAt: 20 })),
    store.write(memory({ id: 'm5', topic: 'bias', content: 'Short', source: 's3', observedAt: 30 })),
    store.write(memory({ id: 'm6', topic: 'conflict', content: 'A', source: 's1', observedAt: 10 })),
    store.write(memory({ id: 'm7', topic: 'conflict', content: 'B', source: 's2', observedAt: 20 })),
    store.write(memory({ id: 'm8', topic: 'expired', content: 'old', observedAt: 10, expiresAt: 50 })),
  ];
  const result = consolidateMemory(records, { now: 100, minSupport: 2 });
  assert.equal(result.authority, 'DERIVED_MEMORY_ONLY');
  assert.deepEqual(result.expiredRecordIds, ['m8']);
  assert.deepEqual(result.skippedRecordIds, []);
  const risk = result.entries.find((entry) => entry.consolidationKey === 'risk');
  assert.equal(risk?.consensus, 'UNANIMOUS');
  assert.equal(risk?.content, 'Risk is low');
  assert.equal(risk?.requiresReview, false);
  assert.deepEqual(risk?.recordIds, ['m1', 'm2']);
  const bias = result.entries.find((entry) => entry.consolidationKey === 'bias');
  assert.equal(bias?.consensus, 'MAJORITY');
  assert.equal(bias?.content, 'Long');
  assert.equal(bias?.requiresReview, false);
  const conflict = consolidateMemory(records, { now: 100, minSupport: 1 }).entries.find((entry) => entry.consolidationKey === 'conflict');
  assert.equal(conflict?.consensus, 'CONFLICT');
  assert.equal(conflict?.content, undefined);
  assert.equal(conflict?.requiresReview, true);
  assert.equal(records[0]?.content, 'Risk is low');
  const skipped = consolidateMemory(records, { now: 100, minSupport: 3 });
  assert.deepEqual(skipped.skippedRecordIds, ['m1', 'm2', 'm6', 'm7']);
  assert.deepEqual(skipped.entries.map((entry) => entry.consolidationKey), ['bias']);
});
