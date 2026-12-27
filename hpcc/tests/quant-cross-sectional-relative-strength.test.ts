import test from 'node:test';
import assert from 'node:assert/strict';
import { detectQuantCrossSectionalRelativeStrength } from '../core/trading/strategies/quant-cross-sectional-relative-strength.ts';

const bars = Array.from({ length: 30 }, (_, index) => {
  const close = 100 + index;
  return { timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100 };
});
const quote = { bid: 129.4, ask: 129.6, observedAt: 30, maxAge: 10 };
const universe = [
  { symbol: 'TOP', return: 0.30 },
  { symbol: 'SECOND', return: 0.15 },
  { symbol: 'MID', return: 0.05 },
  { symbol: 'LOW', return: -0.05 },
  { symbol: 'BOTTOM', return: -0.20 },
];

test('STRATEGY-038 ranks the top universe return LONG and builds ATR levels', () => {
  const result = detectQuantCrossSectionalRelativeStrength({
    instrument: 'TOP', timeframe: '1d', bars, quote, universeReturns: universe,
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'quant_cross_sectional_relative_strength');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-038.md');
  assert.equal(result.evidence.rank, 0);
  assert.equal(result.evidence.pct, 1);
  assert.equal(result.evidence.universeSize, 5);
  assert.equal(result.entry, 129.5);
  assert.equal(result.stop, result.entry - result.evidence.atr14);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 1.8);
  assert.equal(result.strength, 0.45);
});

test('STRATEGY-038 ranks the bottom universe return SHORT', () => {
  const result = detectQuantCrossSectionalRelativeStrength({
    instrument: 'BOTTOM', timeframe: '1d', bars, quote, universeReturns: universe,
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'SHORT');
  assert.equal(result.evidence.rank, 4);
  assert.ok(Math.abs(result.evidence.pct - 0.2) < 1e-12);
  assert.ok(result.stop > result.entry);
  assert.ok(result.target < result.entry);
});

test('STRATEGY-038 declines neutral ranks, unknown symbols, and missing universe data', () => {
  const neutral = detectQuantCrossSectionalRelativeStrength({
    instrument: 'MID', timeframe: '1d', bars, quote, universeReturns: universe,
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') assert.equal(neutral.reason, 'relative_strength_neutral');

  const absent = detectQuantCrossSectionalRelativeStrength({
    instrument: 'MISSING', timeframe: '1d', bars, quote, universeReturns: universe,
  });
  assert.equal(absent.status, 'NO_SIGNAL');
  if (absent.status === 'NO_SIGNAL') assert.equal(absent.reason, 'instrument_not_in_universe');

  const missing = detectQuantCrossSectionalRelativeStrength({ instrument: 'TOP', timeframe: '1d', bars, quote });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  if (missing.status === 'INSUFFICIENT_DATA') {
    assert.equal(missing.strategyId, 'quant_cross_sectional_relative_strength');
    assert.equal(missing.reason, 'missing_universe_returns');
    assert.deepEqual(missing.missingData, ['universe_returns']);
  }
});

test('STRATEGY-038 rejects malformed bars and universe returns', () => {
  const malformedBars = bars.map((bar, index) => index === 5 ? { ...bar, high: Number.NaN } : bar);
  const result = detectQuantCrossSectionalRelativeStrength({
    instrument: 'TOP', timeframe: '1d', bars: malformedBars, quote, universeReturns: universe,
  });
  assert.equal(result.status, 'INSUFFICIENT_DATA');
  if (result.status === 'INSUFFICIENT_DATA') assert.equal(result.reason, 'malformed_market_data');

  const malformedUniverse = detectQuantCrossSectionalRelativeStrength({
    instrument: 'TOP', timeframe: '1d', bars, quote,
    universeReturns: [{ symbol: 'A', return: Number.NaN }, { symbol: 'B', return: 1 }, { symbol: 'C', return: 2 }],
  });
  assert.equal(malformedUniverse.status, 'INSUFFICIENT_DATA');
});
