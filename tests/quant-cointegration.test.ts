import test from 'node:test';
import assert from 'node:assert/strict';
import { detectQuantCointegration } from '../core/trading/strategies/quant-cointegration.ts';

const barsFromCloses = (closes: number[]) => closes.map((close, index) => ({
  timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100,
}));

test('STRATEGY-037 signals LONG on a cointegration spread z-score <= -1.5 and OLS hedge ratio', () => {
  const pairCloses = Array.from({ length: 80 }, (_, index) => 100 + index);
  const closes = pairCloses.map((value, index) => index >= 78 ? value - (index === 78 ? 5 : 10) : value);
  const result = detectQuantCointegration({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(closes), pairCloses,
    quote: { bid: 169.4, ask: 169.6, observedAt: 80, maxAge: 5 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'quant_cointegration');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-037.md');
  assert.ok(result.evidence.zscore <= -1.5);
  assert.ok(result.evidence.beta > 0.9 && result.evidence.beta < 1.1);
  assert.ok(Number.isFinite(result.evidence.alpha));
  assert.equal(result.entry, 169.5);
  assert.equal(result.stop, result.entry - result.evidence.atr14);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 1.5);
  assert.equal(result.strength, 0.45);
});

test('STRATEGY-037 declines a neutral cointegrated spread and missing pair series', () => {
  const closes = Array.from({ length: 80 }, (_, index) => 100 + index);
  const neutral = detectQuantCointegration({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(closes), pairCloses: closes,
    quote: { bid: 179.4, ask: 179.6 },
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.strategyId, 'quant_cointegration');
    assert.equal(neutral.reason, 'cointegration_spread_neutral');
  }
  const missing = detectQuantCointegration({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(closes),
    quote: { bid: 179.4, ask: 179.6 },
  });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  if (missing.status === 'INSUFFICIENT_DATA') {
    assert.equal(missing.reason, 'missing_pair_series');
    assert.deepEqual(missing.missingData, ['paired_asset_series']);
  }
});

test('STRATEGY-037 rejects malformed or insufficient data', () => {
  const short = detectQuantCointegration({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(Array.from({ length: 40 }, () => 100)),
    pairCloses: Array.from({ length: 40 }, () => 100), quote: { bid: 100, ask: 101 },
  });
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  if (short.status === 'INSUFFICIENT_DATA') assert.equal(short.reason, 'insufficient_bars');

  const malformedBars = barsFromCloses(Array.from({ length: 80 }, () => 100));
  malformedBars[3] = { ...malformedBars[3], low: 200, high: 100 };
  const malformed = detectQuantCointegration({
    instrument: 'TEST', timeframe: '1d', bars: malformedBars, pairCloses: Array.from({ length: 80 }, () => 100),
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');

  const malformedPair = detectQuantCointegration({
    instrument: 'TEST', timeframe: '1d', bars: barsFromCloses(Array.from({ length: 80 }, () => 100)),
    pairCloses: [1, 2, Number.NaN],
  });
  assert.equal(malformedPair.status, 'INSUFFICIENT_DATA');
});
