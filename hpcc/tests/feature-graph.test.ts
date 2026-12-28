import assert from 'node:assert/strict';
import test from 'node:test';
import { IncrementalFeatureGraph } from '../core/trading/feature-graph.ts';

test('computes dependencies once and only recalculates affected branches', () => {
  const calls: string[] = [];
  const graph = new IncrementalFeatureGraph([
    { id: 'sma', dependsOn: ['close'], calculate: ({ close }) => { calls.push('sma'); return Number(close) + 1; } },
    { id: 'trend', dependsOn: ['sma'], calculate: ({ sma }) => { calls.push('trend'); return Number(sma) > 10; } },
    { id: 'volume_signal', dependsOn: ['volume'], calculate: ({ volume }) => { calls.push('volume'); return Number(volume) > 100; } },
  ]);
  const first = graph.update('asset-a:5m', { close: 10, volume: 50 });
  assert.deepEqual(first.recalculated, ['sma', 'trend', 'volume_signal']);
  const second = graph.update('asset-a:5m', { close: 12 });
  assert.deepEqual(second.recalculated, ['sma', 'trend']);
  assert.deepEqual(calls, ['sma', 'trend', 'volume', 'sma', 'trend']);
  assert.equal(second.values.get('trend'), true);
});

test('rejects cycles and missing source feature values', () => {
  assert.throws(() => new IncrementalFeatureGraph([
    { id: 'a', dependsOn: ['b'], calculate: () => 1 },
    { id: 'b', dependsOn: ['a'], calculate: () => 1 },
  ]), /cycle/);
  const graph = new IncrementalFeatureGraph([{ id: 'out', dependsOn: ['input'], calculate: ({ input }) => input }]);
  assert.throws(() => graph.update('asset-a:5m', { other: 1 }), /unknown source feature/);
  const pair = new IncrementalFeatureGraph([{ id: 'sum', dependsOn: ['x', 'y'], calculate: ({ x, y }) => Number(x) + Number(y) }]);
  assert.throws(() => pair.update('asset-a:5m', { x: 1 }), /missing dependency y/);
});

test('isolates cached features by instrument/timeframe scope', () => {
  const graph = new IncrementalFeatureGraph([
    { id: 'mid', dependsOn: ['price'], calculate: ({ price }) => Number(price) * 2 },
  ]);
  assert.equal(graph.update('A:1m', { price: 10 }).values.get('mid'), 20);
  assert.equal(graph.update('B:1m', { price: 4 }).values.get('mid'), 8);
  assert.equal(graph.update('A:1m', { price: 11 }).values.get('mid'), 22);
});

test('records feature provenance, lineage and deterministic clock metadata', () => {
  const graph = new IncrementalFeatureGraph([
    { id: 'sma', dependsOn: ['close'], calculate: ({ close }) => Number(close) + 1 },
    { id: 'trend', dependsOn: ['sma'], calculate: ({ sma }) => Number(sma) > 10 },
  ], { clock: () => 10_000 });
  const update = graph.update('A', { close: 10 }, { eventId: 'ev-1', occurredAt: 5_000, version: 'v2' });
  const provenance = update.provenance.get('trend');
  assert.ok(provenance);
  assert.equal(provenance.scopeId, 'A');
  assert.equal(provenance.featureId, 'trend');
  assert.equal(provenance.sourceEventId, 'ev-1');
  assert.equal(provenance.sourceVersion, 'v2');
  assert.equal(provenance.occurredAt, 5_000);
  assert.equal(provenance.computedAt, 10_000);
  assert.deepEqual(provenance.dependencies, ['sma']);
  assert.deepEqual(provenance.lineage, ['close', 'sma', 'trend']);
  assert.deepEqual(update.provenance.get('close')?.lineage, ['close']);
});

test('rejects stale reads and propagates invalidation to dependants', () => {
  const graph = new IncrementalFeatureGraph([
    { id: 'sma', dependsOn: ['close'], calculate: ({ close }) => Number(close) + 1 },
    { id: 'trend', dependsOn: ['sma'], calculate: ({ sma }) => Number(sma) > 10 },
    { id: 'volume_signal', dependsOn: ['volume'], calculate: ({ volume }) => Number(volume) > 100 },
  ], { clock: () => 10_000 });
  graph.update('A', { close: 10, volume: 50 }, { eventId: 'ev-1', occurredAt: 5_000 });
  const fresh = graph.readFresh('A', 'trend', { now: 5_500, maxAgeMs: 1_000 });
  assert.equal(fresh.ok, true);
  if (fresh.ok) assert.equal(fresh.value, true);
  const stale = graph.readFresh('A', 'trend', { now: 6_500, maxAgeMs: 1_000 });
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.reason, 'stale_feature');

  const invalidated = graph.invalidate('A', ['sma'], 'input invalid');
  assert.deepEqual(invalidated.invalidated, ['sma', 'trend']);
  const afterInvalidation = graph.readFresh('A', 'trend', { now: 5_100, maxAgeMs: 1_000 });
  assert.equal(afterInvalidation.ok, false);
  if (!afterInvalidation.ok) {
    assert.equal(afterInvalidation.reason, 'feature_invalidated');
    assert.equal(afterInvalidation.detail, 'input invalid');
  }
  const unaffected = graph.readFresh('A', 'volume_signal', { now: 5_100, maxAgeMs: 1_000 });
  assert.equal(unaffected.ok, true);

  const recomputed = graph.update('A', { close: 11 }, { eventId: 'ev-2', occurredAt: 5_200 });
  assert.deepEqual(recomputed.recalculated, ['sma', 'trend']);
  const restored = graph.readFresh('A', 'trend', { now: 5_300, maxAgeMs: 1_000 });
  assert.equal(restored.ok, true);
  if (restored.ok) assert.equal(restored.value, true);
});

test('accepts declared external contract inputs without requiring node calculators', () => {
  const graph = new IncrementalFeatureGraph([
    { id: 'derived', dependsOn: ['raw'], calculate: ({ raw }) => Number(raw) * 2 },
  ], { externalInputs: ['options.chain'] });
  const update = graph.update('A', { raw: 3, 'options.chain': { calls: 2 } });
  assert.deepEqual(update.recalculated, ['derived']);
  assert.equal(update.values.get('derived'), 6);
  assert.deepEqual(update.values.get('options.chain'), { calls: 2 });
  assert.throws(() => graph.update('A', { unknown: 1 }), /unknown source feature/);
});
