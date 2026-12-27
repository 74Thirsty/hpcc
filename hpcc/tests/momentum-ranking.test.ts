import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMomentumRanking } from '../core/trading/strategies/momentum-ranking.ts';

const bars = Array.from({ length: 61 }, (_, index) => {
  const close = 100 + index * 0.12;
  return { timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100 };
});
const quote = { bid: 106.9, ask: 107.1, observedAt: 1000, maxAge: 1000 };

test('STRATEGY-043 emits long after 60-bar return exceeds five percent', () => {
  const result = detectMomentumRanking({ instrument: 'TEST', timeframe: '1d', bars, quote }, 1500);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.strategyId, 'quant_momentum_ranking');
    assert.equal(result.direction, 'LONG');
    assert.equal(result.evidence.lookback, 60);
    assert.equal(result.stop, result.entry - result.evidence.atr14 * 1.2);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 2);
  }
});
