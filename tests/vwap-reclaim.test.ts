import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVwapReclaim } from '../core/trading/strategies/vwap-reclaim.ts';

const longBars = () => {
  const bars = Array.from({ length: 29 }, (_, index) => ({
    timestamp: index + 1, high: 100.2, low: 99.8, close: index === 28 ? 99.5 : 100, volume: 100,
  }));
  bars.push({ timestamp: 30, high: 101.3, low: 100.8, close: 101.2, volume: 200 });
  return bars;
};
const quote = { bid: 101.19, ask: 101.21, observedAt: 30, maxAge: 5 };

test('STRATEGY-052 signals LONG on a volume-confirmed VWAP reclaim', () => {
  const result = detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: longBars(), quote });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'scalp_vwap_reclaim');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-052.md');
  assert.equal(result.entry, 101.21);
  assert.equal(result.quantity, 1);
  assert.ok(result.evidence.previousClose <= result.evidence.vwap);
  assert.ok(result.evidence.close >= result.evidence.vwap);
  assert.ok(result.evidence.relativeVolume >= 1);
  assert.ok(result.evidence.atr14 > 0);
  assert.equal(result.stop, Math.min(result.evidence.previousClose, result.evidence.vwap) - result.evidence.atr14 * 0.25);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 0.8);
  assert.equal(result.strength, Math.min(1, 0.55 + Math.min(result.evidence.relativeVolume, 3) / 6));
  assert.equal(result.qualified, true);
});

test('STRATEGY-052 signals SHORT on a VWAP rejection with relative volume', () => {
  const bars = Array.from({ length: 29 }, (_, index) => ({
    timestamp: index + 1, high: 100.2, low: 99.8, close: index === 28 ? 100.5 : 100, volume: 100,
  }));
  bars.push({ timestamp: 30, high: 99.2, low: 98.7, close: 98.8, volume: 200 });
  const result = detectVwapReclaim({
    instrument: 'TEST', timeframe: '5m', bars, quote: { bid: 98.79, ask: 98.81, observedAt: 30, maxAge: 5 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'SHORT');
    assert.equal(result.entry, 98.79);
    assert.ok(result.stop > result.entry);
    assert.ok(result.target < result.entry);
  }
});

test('STRATEGY-052 declines without reclaim or rejection', () => {
  const bars = longBars().map((bar) => ({ ...bar, close: 100 }));
  const result = detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars, quote });
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') {
    assert.equal(result.strategyId, 'scalp_vwap_reclaim');
    assert.equal(result.reason, 'no_reclaim_or_rejection');
  }
});

test('STRATEGY-052 fails closed on insufficient bars, stale quotes, and malformed data', () => {
  const insufficient = detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: longBars().slice(0, 29), quote });
  assert.equal(insufficient.status, 'NO_SIGNAL');
  if (insufficient.status === 'NO_SIGNAL') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
  const stale = detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: longBars(), quote: { ...quote, observedAt: 1 } });
  assert.equal(stale.status, 'NO_SIGNAL');
  if (stale.status === 'NO_SIGNAL') assert.equal(stale.reason, 'stale_quote');

  const malformedBars = longBars();
  malformedBars[4] = { ...malformedBars[4], high: 90, low: 110 };
  const malformed = detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: malformedBars, quote });
  assert.equal(malformed.status, 'NO_SIGNAL');
  if (malformed.status === 'NO_SIGNAL') {
    assert.equal(malformed.reason, 'malformed_market_data');
    assert.deepEqual(malformed.missingData, ['bars']);
  }
});
