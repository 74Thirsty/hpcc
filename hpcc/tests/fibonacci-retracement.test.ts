import test from 'node:test';
import assert from 'node:assert/strict';
import { detectFibonacciRetracement, type FibonacciInput } from '../core/trading/strategies/fibonacci-retracement.ts';

function makeInput(closes: number[]): FibonacciInput {
  return {
    instrument: 'TEST', timeframe: '1d',
    bars: closes.map((close, index) => ({ timestamp: index, high: close + 1, low: close - 1, close, volume: 100 })),
    quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: 1_000, maxAge: 10_000 },
  };
}
const retracement = [...Array(20).fill(100), 91, ...Array(18).fill(100), 109, ...Array.from({ length: 10 }, (_, i) => 100 + i * 0.25), ...Array(10).fill(102.4)];

test('STRATEGY-005 detects a close near a 38.2/50/61.8 retracement with ATR risk levels', () => {
  const result = detectFibonacciRetracement(makeInput(retracement), 5_000);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'adv_fibonacci_retracement');
  assert.equal(result.direction, 'LONG');
  assert.ok(result.stop < result.entry && result.target > result.entry);
  assert.ok(Math.abs(result.evidence.nearLevel - 102.124) < 0.001);
});

test('STRATEGY-005 returns no signal when close is outside the retracement tolerance', () => {
  const result = detectFibonacciRetracement(makeInput([...Array(59).fill(100), 109]), 5_000);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'not_near_fib_level');
});

test('STRATEGY-005 rejects insufficient history and stale quotes', () => {
  assert.equal(detectFibonacciRetracement(makeInput(retracement.slice(0, 59)), 5_000).status, 'INSUFFICIENT_DATA');
  const stale = makeInput(retracement);
  assert.equal(detectFibonacciRetracement({ ...stale, quote: { ...stale.quote, observedAt: 1 } }, 20_000).status, 'INSUFFICIENT_DATA');
});
