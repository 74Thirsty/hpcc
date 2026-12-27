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
