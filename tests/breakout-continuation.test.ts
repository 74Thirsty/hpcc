import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBreakoutContinuation, type BreakoutInput } from '../core/trading/strategies/breakout-continuation.ts';

function makeInput(closes: number[]): BreakoutInput {
  return {
    instrument: 'TEST', timeframe: '1d',
    bars: closes.map((close, index) => ({ timestamp: index, high: close + 1, low: close - 1, close, volume: 100 })),
    quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: Date.now(), maxAge: 60_000 },
  };
}
const continuation = [...Array(55).fill(100), 101.2, 101.3, 101.2, 101.3, 101.5];

test('STRATEGY-002 detects prior breakout, retest hold, and emits ATR risk levels', () => {
  const result = detectBreakoutContinuation(makeInput(continuation));
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.strategyId, 'adv_breakout_continuation');
  assert.ok(result.stop < result.entry && result.target > result.entry);
  assert.equal(result.evidence.breakoutLevel, 100);
});

test('STRATEGY-002 distinguishes missing breakout from failed retest', () => {
  const noBreakout = detectBreakoutContinuation(makeInput(Array(60).fill(100)));
  assert.equal(noBreakout.status, 'NO_SIGNAL');
  if (noBreakout.status === 'NO_SIGNAL') assert.equal(noBreakout.reason, 'no_prior_breakout');
  const failedRetest = detectBreakoutContinuation(makeInput([...Array(55).fill(100), 101.2, 101.3, 101.2, 99, 99]));
  assert.equal(failedRetest.status, 'NO_SIGNAL');
  if (failedRetest.status === 'NO_SIGNAL') assert.equal(failedRetest.reason, 'no_retest_hold');
});

test('STRATEGY-002 reports insufficient data for fewer than sixty bars', () => {
  const result = detectBreakoutContinuation(makeInput(continuation.slice(0, 59)));
  assert.equal(result.status, 'INSUFFICIENT_DATA');
});
