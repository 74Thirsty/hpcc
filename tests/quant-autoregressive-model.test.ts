import test from 'node:test';
import assert from 'node:assert/strict';
import { detectAutoregressiveModel } from '../core/trading/strategies/quant-autoregressive-model.ts';

const trendingBars = Array.from({ length: 80 }, (_, i) => {
  const close = 100 + i;
  return { timestamp: i + 1, open: close - 1, high: close + 1, low: close - 1, close, volume: 10 };
});
const flatBars = Array.from({ length: 80 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));

test('STRATEGY-036 fits AR(1) and emits a forecast signal with ATR risk levels', () => {
  const result = detectAutoregressiveModel({
    instrument: 'AAPL', timeframe: '1d', bars: trendingBars,
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'quant_autoregressive_model');
  assert.equal(result.strategyVersion, '1.0.0');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.ok(Math.abs((result.evidence.b as number) - 1) < 1e-9);
  assert.ok(Math.abs((result.evidence.a as number) - 1) < 1e-9);
  assert.ok(Math.abs((result.evidence.pred as number) - 180) < 1e-9);
  assert.equal(result.evidence.px, 179);
  assert.equal(result.entry, 179);
  assert.equal(result.stop, 177);
  assert.equal(result.target, 182);
  assert.equal(result.strength, 0.4);
  assert.equal(result.expectedHoldingPeriod, '1-5d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-036.md');
});

test('STRATEGY-036 declines no-edge forecasts and reports missing/malformed data', () => {
  const noEdge = detectAutoregressiveModel({ instrument: 'AAPL', timeframe: '1d', bars: flatBars });
  assert.equal(noEdge.status, 'NO_SIGNAL');
  if (noEdge.status === 'NO_SIGNAL') {
    assert.equal(noEdge.reason, 'ar_no_edge');
    assert.equal(noEdge.strategyId, 'quant_autoregressive_model');
    assert.equal(noEdge.evidence?.pred, 100);
    assert.equal(noEdge.evidence?.px, 100);
    assert.equal(noEdge.evidence?.source, 'stratagem:agent/strategies/STRATEGY-036.md');
  }
  const insufficient = detectAutoregressiveModel({
    instrument: 'AAPL', timeframe: '1d', bars: trendingBars.slice(0, 59),
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  assert.equal(insufficient.strategyId, 'quant_autoregressive_model');
  assert.equal(insufficient.reason, 'insufficient_bars');
  assert.deepEqual(insufficient.missingData, ['bars']);

  const malformed = detectAutoregressiveModel({
    instrument: 'AAPL', timeframe: '1d',
    bars: Array.from({ length: 80 }, (_, i) => ({ high: Number.NaN, low: Number.NaN, close: 100 + i })),
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') {
    assert.equal(malformed.reason, 'missing_atr');
    assert.deepEqual(malformed.missingData, ['atr14']);
  }
});
