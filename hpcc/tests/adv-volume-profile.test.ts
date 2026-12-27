import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVolumeProfile } from '../core/trading/strategies/adv-volume-profile.ts';
import { averageTrueRange } from '../core/trading/indicators.ts';

const bars = Array.from({ length: 60 }, (_, i) => ({
  timestamp: i + 1,
  high: i >= 58 ? 102 : 101,
  low: i === 58 ? 98 : 99,
  close: i === 58 ? 99 : i === 59 ? 101 : 100,
  volume: 10,
}));
const profile = [
  { price: 98, volume: 10 },
  { price: 100, volume: 60 },
  { price: 102, volume: 30 },
];

test('STRATEGY-011 signals a POC reclaim with volume-profile bounds and ATR risk levels', () => {
  const atr14 = averageTrueRange(bars, 14);
  assert.ok(atr14 !== null);
  const result = detectVolumeProfile({
    instrument: 'NQ', timeframe: '1h', bars,
    quote: { mid: 101, bid: 100.9, ask: 101.1 },
    volumeProfile: profile,
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_volume_profile');
  assert.equal(result.strategyVersion, '1.0.0');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 101);
  assert.equal(result.stop, 101 - atr14! * 0.8);
  assert.equal(result.target, 101 + atr14! * 1.4);
  assert.equal(result.evidence.poc, 100);
  assert.equal(result.evidence.valueAreaHigh, 102);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-011.md');
  assert.equal(result.evidence.crossing, 'below_to_above_poc');
});

test('STRATEGY-011 declines without a POC cross and reports missing/malformed profile data', () => {
  const flatBars = Array.from({ length: 60 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));
  const noCross = detectVolumeProfile({ instrument: 'NQ', timeframe: '1h', bars: flatBars, quote: { mid: 100 }, volumeProfile: profile });
  assert.equal(noCross.status, 'NO_SIGNAL');
  if (noCross.status === 'NO_SIGNAL') {
    assert.equal(noCross.reason, 'no_poc_cross');
    assert.equal(noCross.strategyId, 'adv_volume_profile');
    assert.equal(noCross.evidence?.source, 'stratagem:agent/strategies/STRATEGY-011.md');
  }
  const missing = detectVolumeProfile({ instrument: 'NQ', timeframe: '1h', bars });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(missing.missingData, ['volume_at_price_profile']);
  const malformed = detectVolumeProfile({ instrument: 'NQ', timeframe: '1h', bars, volumeProfile: [{ price: 100, volume: 0 }] });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'invalid_volume_profile');
});
