import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMaDeviationReversion } from '../core/trading/strategies/ma-deviation-reversion.ts';

const bars = (last: number) => Array.from({ length: 60 }, (_, i) => { const close = i === 59 ? last : 100; return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 10 }; });
const quote = { bid: 97, ask: 99, observedAt: 100, maxAge: 100 };

test('STRATEGY-073 reverses LONG at or below -2% SMA(20) deviation', () => {
  const result = detectMaDeviationReversion({ instrument: 'TEST', timeframe: '1d', bars: bars(97), quote }, 100);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.strategyId, 'strat_mr_ma_deviation');
    assert.equal(result.direction, 'LONG');
    assert.equal(result.evidence.deviation, (97 - 99.85) / 99.85);
    assert.equal(result.stop, result.entry - result.evidence.atr14);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 1.5);
  }
});

test('STRATEGY-073 declines inside the two-percent deviation threshold', () => {
  const result = detectMaDeviationReversion({ instrument: 'TEST', timeframe: '1d', bars: bars(100), quote }, 100);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'ma_deviation_neutral');
});
