import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCumulativeVolumeDelta } from '../core/trading/strategies/micro-cumulative-volume-delta.ts';

const bars = Array.from({ length: 30 }, (_, i) => ({ timestamp: i + 1, high: 102, low: 98, close: 100, volume: 10 }));

test('STRATEGY-013 signals from aggressor-side CVD when normalized change is material', () => {
  const trades = [
    ...Array.from({ length: 6 }, () => ({ size: 20, side: 'buy' })),
    ...Array.from({ length: 4 }, () => ({ size: 10, side: 'sell' })),
  ];
  const result = detectCumulativeVolumeDelta({
    instrument: 'BTCUSD', timeframe: '5m', bars,
    quote: { mid: 100, bid: 99.9, ask: 100.1 }, timeAndSales: trades,
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'micro_cumulative_volume_delta');
  assert.equal(result.strategyVersion, '1.0.0');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.stop, 97.6);
  assert.equal(result.target, 104);
  assert.equal(result.evidence.cvd, 80);
  assert.equal(result.evidence.cvdChange, 60);
  assert.equal(result.evidence.normalizedDelta, 0.375);
  assert.equal(result.strength, 0.375);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-013.md');
  assert.equal(result.evidence.feedSource, 'time_and_sales');
});

test('STRATEGY-013 declines neutral CVD and reports missing/malformed feeds', () => {
  const balanced = Array.from({ length: 20 }, (_, i) => ({ size: 1, side: i % 2 === 0 ? 'buy' : 'sell' }));
  const neutral = detectCumulativeVolumeDelta({
    instrument: 'BTCUSD', timeframe: '5m', bars, quote: { mid: 100 }, timeAndSales: balanced,
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.reason, 'cvd_not_material');
    assert.equal(neutral.strategyId, 'micro_cumulative_volume_delta');
    assert.equal(neutral.evidence?.source, 'stratagem:agent/strategies/STRATEGY-013.md');
  }
  const missing = detectCumulativeVolumeDelta({ instrument: 'BTCUSD', timeframe: '5m', bars });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(missing.missingData, ['aggressor_side_volume_or_cvd_feed']);
  const malformed = detectCumulativeVolumeDelta({
    instrument: 'BTCUSD', timeframe: '5m', bars, quote: { mid: 100 }, timeAndSales: [{ size: 10, side: 'unknown' }],
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') {
    assert.equal(malformed.reason, 'invalid_cvd_feed');
    assert.deepEqual(malformed.missingData, ['aggressor_side_volume']);
  }
  const shortBars = detectCumulativeVolumeDelta({ instrument: 'BTCUSD', timeframe: '5m', bars: bars.slice(0, 29), cvd: 50 });
  assert.equal(shortBars.status, 'INSUFFICIENT_DATA');
});
