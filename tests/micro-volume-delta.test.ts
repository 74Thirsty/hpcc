import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVolumeDelta } from '../core/trading/strategies/micro-volume-delta.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 102, low: 98, close: 100, volume: 10 }));

test('STRATEGY-020 signals from time-and-sales and CVD volume delta feeds', () => {
  const timeAndSales = [
    ...Array.from({ length: 7 }, () => ({ quantity: 10, aggressorSide: 'buy' })),
    ...Array.from({ length: 3 }, () => ({ quantity: 10, aggressorSide: 'sell' })),
  ];
  const result = detectVolumeDelta({
    instrument: 'DOGEUSD', timeframe: '5m', bars,
    quote: { mid: 100, bid: 99.9, ask: 100.1 }, timeAndSales,
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'micro_volume_delta');
  assert.equal(result.strategyVersion, '1.0.0');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.stop, 97.2);
  assert.equal(result.target, 104);
  assert.equal(result.strength, 0.4);
  assert.equal(result.evidence.delta, 40);
  assert.equal(result.evidence.normalizedDelta, 0.4);
  assert.equal(result.evidence.buyVolume, 70);
  assert.equal(result.evidence.sellVolume, 30);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-020.md');

  const cvdFeed = detectVolumeDelta({
    instrument: 'DOGEUSD', timeframe: '5m', bars,
    quote: { mid: 100 }, cvd: 40,
  });
  assert.equal(cvdFeed.status, 'SIGNAL');
  if (cvdFeed.status === 'SIGNAL') {
    assert.equal(cvdFeed.evidence.feedSource, 'cvd');
    assert.equal(cvdFeed.evidence.normalizedDelta, 0.2);
    assert.equal(cvdFeed.strength, 0.2);
  }
});

test('STRATEGY-020 declines immaterial delta and reports missing/malformed feeds', () => {
  const tepid = [
    ...Array.from({ length: 55 }, () => ({ size: 1, side: 'buy' })),
    ...Array.from({ length: 45 }, () => ({ size: 1, side: 'sell' })),
  ];
  const neutral = detectVolumeDelta({
    instrument: 'DOGEUSD', timeframe: '5m', bars, quote: { mid: 100 }, timeAndSales: tepid,
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.reason, 'volume_delta_not_material');
    assert.equal(neutral.strategyId, 'micro_volume_delta');
    assert.equal(neutral.evidence?.normalizedDelta, 0.1);
    assert.equal(neutral.evidence?.source, 'stratagem:agent/strategies/STRATEGY-020.md');
  }
  const missing = detectVolumeDelta({ instrument: 'DOGEUSD', timeframe: '5m', bars, quote: { mid: 100 } });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(missing.missingData, ['aggressor_side_volume']);
  const malformed = detectVolumeDelta({
    instrument: 'DOGEUSD', timeframe: '5m', bars, quote: { mid: 100 },
    timeAndSales: [{ size: 5, side: 'unknown' }],
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'missing_volume_delta_feed');
});
