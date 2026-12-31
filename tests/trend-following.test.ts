import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTrendFollowing } from '../core/trading/strategies/trend-following.ts';

function bars(count: number, closeAt: (index: number) => number) {
  return Array.from({ length: count }, (_, index) => {
    const close = closeAt(index);
    return { timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100 };
  });
}
const quote = { bid: 101, ask: 101.2, observedAt: 1000, maxAge: 1000 };

test('STRATEGY-009 requires complete 100-close SMA alignment and emits ATR levels', () => {
  const input = { instrument: 'TEST', timeframe: '1d', bars: bars(120, (index) => 100 + index), quote };
  const result = detectTrendFollowing(input, 1500);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'LONG');
    assert.equal(result.strategyId, 'adv_trend_following');
    assert.equal(result.stop, result.entry - result.evidence.atr14 * 1.5);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 3);
  }
});

test('STRATEGY-009 does not signal without 100-close alignment', () => {
  const input = { instrument: 'TEST', timeframe: '1d', bars: bars(80, (index) => 100 + index), quote };
  assert.equal(detectTrendFollowing(input, 1500).status, 'INSUFFICIENT_DATA');
});
