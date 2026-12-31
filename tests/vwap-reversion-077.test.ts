import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVwapReversion } from '../core/trading/strategies/vwap-reversion-077.ts';

const bars = (last: number) => Array.from({ length: 30 }, (_, i) => {
  const close = i === 29 ? last : 100;
  return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 100 };
});
const quote = { bid: 98, ask: 100, observedAt: 100, maxAge: 10 };

test('STRATEGY-077 goes long below VWAP by at least 0.3%, targets VWAP-capped ATR target', () => {
  const result = detectVwapReversion({ instrument: 'TEST', timeframe: '1d', bars: bars(98), quote }, 105);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.strategyId, 'strat_mr_vwap');
    assert.equal(result.direction, 'LONG');
    assert.ok(result.evidence.vwap < 100);
    assert.equal(result.target, result.evidence.vwap);
  }
});

test('STRATEGY-077 declines when close is within 0.3% of VWAP', () => {
  const result = detectVwapReversion({ instrument: 'TEST', timeframe: '1d', bars: bars(100), quote }, 105);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'too_close_to_vwap');
});
