import test from 'node:test';
import assert from 'node:assert/strict';
import { detectOptionsDeltaGamma } from '../core/trading/strategies/options-delta-gamma.ts';

const bars = Array.from({ length: 20 }, (_, index) => {
  const close = 100 + index;
  return { timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100 };
});
const base = { instrument: 'TEST', timeframe: '1d', bars, quoteQuality: { mid: 120 } };

test('STRATEGY-021 rejects inputs below the source-required 20 bars', () => {
  const result = detectOptionsDeltaGamma({ ...base, bars: bars.slice(0, 19), option: { delta: 0.7, gamma: 0.02 } });
  assert.equal(result.status, 'INSUFFICIENT_DATA');
  if (result.status === 'INSUFFICIENT_DATA') assert.equal(result.reason, 'insufficient_data');
});


test('STRATEGY-021 signals LONG only above positive delta threshold with source ATR levels', () => {
  const result = detectOptionsDeltaGamma({ ...base, option: { delta: 0.56, gamma: 0.02 } });
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'LONG');
    assert.equal(result.strategyId, 'opt_delta_and_gamma_analysis');
    assert.equal(result.entry, 120);
    assert.equal(result.strength, 0.4);
    assert.equal(result.stop, result.entry - result.evidence.atr14);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 1.5);
    assert.deepEqual(result.evidence.optionGreeks, { delta: 0.56, gamma: 0.02 });
  }
});

test('STRATEGY-021 declines neutral delta and missing Greek/price/ATR inputs', () => {
  const neutral = detectOptionsDeltaGamma({ ...base, option: { delta: 0.55, gamma: 0.02 } });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') assert.equal(neutral.reason, 'delta_neutral');
  assert.equal(detectOptionsDeltaGamma({ ...base, option: { delta: -0.56, gamma: 0.02 } }).status, 'SIGNAL');
  const missingGreeks = detectOptionsDeltaGamma({ ...base, option: { delta: 0.8 } });
  assert.equal(missingGreeks.status, 'NO_SIGNAL');
  if (missingGreeks.status === 'NO_SIGNAL') assert.equal(missingGreeks.reason, 'missing_option_greeks');
  const missingAtr = detectOptionsDeltaGamma({ ...base, bars: bars.slice(0, 14), option: { delta: 0.8, gamma: 0.02 } });
  assert.equal(missingAtr.status, 'INSUFFICIENT_DATA');
  if (missingAtr.status === 'INSUFFICIENT_DATA') assert.equal(missingAtr.reason, 'insufficient_data');
});
