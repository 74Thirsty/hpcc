import test from 'node:test';
import assert from 'node:assert/strict';
import { detectQuantGarchVolatilityModel } from '../core/trading/strategies/quant-garch-volatility-model.ts';

const barsFromCloses = (closes: number[]) => closes.map((close, index) => ({
  timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100,
}));

test('STRATEGY-039 signals LONG when the GARCH(1,1) proxy vol contracts below 0.9x hv20', () => {
  const closes = Array.from({ length: 120 }, (_, index) => index === 100 ? 110 : index > 100 ? 110 : 100);
  const result = detectQuantGarchVolatilityModel({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(closes),
    quote: { bid: 109.9, ask: 110.1 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'quant_garch_volatility_model');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-039.md');
  assert.equal(result.evidence.proxy, true);
  assert.ok(result.evidence.garchVol < result.evidence.hv20 * 0.9);
  assert.equal(result.evidence.omega, 0.000001);
  assert.equal(result.evidence.alpha, 0.1);
  assert.equal(result.evidence.beta, 0.85);
  assert.equal(result.entry, 110);
  assert.equal(result.stop, result.entry - result.evidence.atr14 * 1.2);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 2.0);
  assert.equal(result.strength, 0.35);
});

test('STRATEGY-039 declines a neutral GARCH proxy and insufficient bars', () => {
  const neutralCloses = Array.from({ length: 120 }, (_, index) => index >= 115 ? 110 : 100);
  const neutral = detectQuantGarchVolatilityModel({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(neutralCloses),
    quote: { bid: 109.9, ask: 110.1 },
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.strategyId, 'quant_garch_volatility_model');
    assert.equal(neutral.reason, 'garch_neutral');
    assert.ok(Number(neutral.evidence?.garchVol) >= Number(neutral.evidence?.hv20) * 0.9);
    assert.ok(Number(neutral.evidence?.garchVol) <= Number(neutral.evidence?.hv20) * 1.1);
  }

  const shortCloses = Array.from({ length: 120 }, (_, index) => index >= 118 ? 110 : 100);
  const short = detectQuantGarchVolatilityModel({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(shortCloses),
    quote: { bid: 109.9, ask: 110.1 },
  });
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') {
    assert.equal(short.direction, 'SHORT');
    assert.ok(short.evidence.garchVol > short.evidence.hv20 * 1.1);
    assert.ok(short.stop > short.entry && short.target < short.entry);
  }

  const insufficient = detectQuantGarchVolatilityModel({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(Array.from({ length: 60 }, () => 100)),
    quote: { bid: 100, ask: 101 },
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.strategyId, 'quant_garch_volatility_model');
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
});

test('STRATEGY-039 supports explicit returns and rejects malformed calibration or bars', () => {
  const closes = Array.from({ length: 120 }, (_, index) => index === 100 ? 110 : index > 100 ? 110 : 100);
  const returnsSeries = Array.from({ length: 120 }, (_, index) => index === 100 ? Math.log(1.1) : 0);
  const explicit = detectQuantGarchVolatilityModel({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(closes), returnsSeries,
    quote: { bid: 109.9, ask: 110.1 },
  });
  assert.equal(explicit.status, 'SIGNAL');

  const malformedCalibration = detectQuantGarchVolatilityModel({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(closes), returnsSeries,
    garchCalibration: { alpha: 0.6, beta: 0.5 },
  });
  assert.equal(malformedCalibration.status, 'INSUFFICIENT_DATA');
  if (malformedCalibration.status === 'INSUFFICIENT_DATA') {
    assert.equal(malformedCalibration.reason, 'malformed_garch_calibration');
    assert.deepEqual(malformedCalibration.missingData, ['garch_calibration']);
  }

  const malformedBars = barsFromCloses(closes);
  malformedBars[2] = { ...malformedBars[2], close: Number.NaN };
  const malformed = detectQuantGarchVolatilityModel({
    instrument: 'TEST', timeframe: '1d', bars: malformedBars, returnsSeries,
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');
});
