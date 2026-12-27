import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePairsTrading } from '../core/trading/strategies/pairs-trading.ts';

test('STRATEGY-074 emits long when paired ratio z-score is at or below -2', () => {
  const result = evaluatePairsTrading(Array(29).fill(1).concat([0.5]));
  assert.equal(result.direction, 'LONG');
  assert.ok(result.zScore! <= -2);
});

test('STRATEGY-074 stays neutral when paired ratios are constant', () => {
  assert.deepEqual(evaluatePairsTrading(Array(30).fill(1)), { direction: null, zScore: 0 });
});

test('STRATEGY-074 fails closed with fewer than 30 paired ratios', () => {
  assert.deepEqual(evaluatePairsTrading(Array(29).fill(1)), { direction: null, zScore: null });
});
