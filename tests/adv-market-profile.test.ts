import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMarketProfile } from '../core/trading/strategies/adv-market-profile.ts';

const bars = Array.from({ length: 60 }, (_, i) => ({ timestamp: i + 1, high: 102, low: 98, close: 100, volume: 10 }));
const levels = [
  { price: 98, volume: 10 },
  { price: 100, volume: 60 },
  { price: 102, volume: 30 },
];

test('STRATEGY-007 signals acceptance above the TPO/volume value area with ATR levels', () => {
  const result = detectMarketProfile({
    instrument: 'ES', timeframe: '15m', bars,
    quote: { mid: 105, bid: 104.9, ask: 105.1 },
    volumeProfile: levels,
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_market_profile');
  assert.equal(result.strategyVersion, '1.0.0');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 105);
  assert.equal(result.stop, 101);
  assert.equal(result.target, 111);
  assert.ok(Math.abs(result.strength - 0.775) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-007.md');
  assert.equal(result.evidence.poc, 100);
  assert.equal(result.evidence.valueAreaLow, 100);
  assert.equal(result.evidence.valueAreaHigh, 102);
});

test('STRATEGY-007 declines inside-value-area and missing/malformed profile inputs', () => {
  const inside = detectMarketProfile({ instrument: 'ES', timeframe: '15m', bars, quote: { mid: 101 }, volumeProfile: levels });
  assert.equal(inside.status, 'NO_SIGNAL');
  if (inside.status === 'NO_SIGNAL') {
    assert.equal(inside.reason, 'inside_value_area');
    assert.equal(inside.strategyId, 'adv_market_profile');
    assert.equal(inside.evidence?.source, 'stratagem:agent/strategies/STRATEGY-007.md');
  }
  const missing = detectMarketProfile({ instrument: 'ES', timeframe: '15m', bars, quote: { mid: 105 } });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(missing.missingData, ['volume_at_price_or_tpo_profile']);
  const malformed = detectMarketProfile({ instrument: 'ES', timeframe: '15m', bars, quote: { mid: 105 }, volumeProfile: [] });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'invalid_market_profile');
  const shortBars = detectMarketProfile({ instrument: 'ES', timeframe: '15m', bars: bars.slice(0, 59), volumeProfile: levels });
  assert.equal(shortBars.status, 'INSUFFICIENT_DATA');
  if (shortBars.status === 'INSUFFICIENT_DATA') assert.deepEqual(shortBars.missingData, ['bars']);
});
