import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVegaExposure } from '../core/trading/strategies/opt-vega-exposure.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));

test('STRATEGY-027 computes vega exposure metrics without inventing a direction', () => {
  const result = detectVegaExposure({
    instrument: 'SPX', timeframe: '1d', bars,
    option: { vega: 0.15, implied_volatility: 0.25, contracts: 2 },
  });
  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.strategyId, 'opt_vega_exposure');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.reason, 'vega_exposure_non_directional');
  assert.equal('direction' in result, false);
  assert.equal(result.evidence?.source, 'stratagem:agent/strategies/STRATEGY-027.md');
  assert.equal(result.evidence?.vega, 0.15);
  assert.equal(result.evidence?.iv, 0.25);
  assert.equal(result.evidence?.contracts, 2);
  assert.ok(Math.abs((result.evidence?.totalVega as number) - 0.3) < 1e-12);
  assert.ok(Math.abs((result.evidence?.vegaTimesIv as number) - 0.0375) < 1e-12);
  assert.equal(result.evidence?.perVolPointExposure, 0.3);
});

test('STRATEGY-027 reports missing vega/IV and malformed bar data', () => {
  const missingBoth = detectVegaExposure({ instrument: 'SPX', timeframe: '1d', bars, option: {} });
  assert.equal(missingBoth.status, 'INSUFFICIENT_DATA');
  assert.equal(missingBoth.strategyId, 'opt_vega_exposure');
  assert.equal(missingBoth.reason, 'missing_vega_or_iv');
  assert.deepEqual(missingBoth.missingData, ['vega', 'implied_volatility']);
  if (missingBoth.status === 'INSUFFICIENT_DATA') assert.equal(missingBoth.evidence?.source, 'stratagem:agent/strategies/STRATEGY-027.md');

  const missingVega = detectVegaExposure({ instrument: 'SPX', timeframe: '1d', bars, option: { iv: 0.2 } });
  assert.equal(missingVega.status, 'INSUFFICIENT_DATA');
  if (missingVega.status === 'INSUFFICIENT_DATA') assert.deepEqual(missingVega.missingData, ['vega']);
  const missingIv = detectVegaExposure({ instrument: 'SPX', timeframe: '1d', bars, option: { vega: 0.1 } });
  assert.equal(missingIv.status, 'INSUFFICIENT_DATA');
  if (missingIv.status === 'INSUFFICIENT_DATA') assert.deepEqual(missingIv.missingData, ['implied_volatility']);
  const malformed = detectVegaExposure({
    instrument: 'SPX', timeframe: '1d', bars: bars.slice(0, 5), option: { vega: 0.1, iv: 0.2 },
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.deepEqual(malformed.missingData, ['bars']);
});
