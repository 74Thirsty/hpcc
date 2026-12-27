import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSniperVolatilityCompressionBreakout } from '../core/trading/strategies/sniper-volatility-compression-breakout.ts';

const barsFromCloses = (closes: number[]) => closes.map((close, index) => ({
  timestamp: index + 1, high: close + 1, low: close - 1, close, open: close, volume: 100,
}));

const compressionCloses = () => {
  const closes = Array.from({ length: 40 }, () => 100);
  for (let index = 10; index < 30; index += 1) closes[index] = index % 2 === 0 ? 100 : 105;
  for (let index = 30; index < 39; index += 1) closes[index] = index % 2 === 0 ? 100 : 100.05;
  closes[39] = 108;
  return closes;
};

test('STRATEGY-057 signals LONG on a compressed realized-volatility breakout', () => {
  const closes = compressionCloses();
  const result = detectSniperVolatilityCompressionBreakout({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(closes),
    quote: { bid: 108.1, ask: 108.2 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'sniper_volatility_compression_breakout');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-057.md');
  assert.ok(result.evidence.rvRecent < result.evidence.rvPrior * 0.75);
  assert.equal(result.evidence.last, 108);
  assert.equal(result.entry, 108.2);
  assert.equal(result.stop, result.entry - result.evidence.atr14 * 1.0);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 1.8);
  assert.equal(result.strength, 0.58);
});

test('STRATEGY-057 declines when there is no compression or breakout', () => {
  const flat = detectSniperVolatilityCompressionBreakout({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(Array.from({ length: 40 }, () => 100)),
    quote: { bid: 99.9, ask: 100.1 },
  });
  assert.equal(flat.status, 'NO_SIGNAL');
  if (flat.status === 'NO_SIGNAL') {
    assert.equal(flat.strategyId, 'sniper_volatility_compression_breakout');
    assert.equal(flat.reason, 'no_compression_breakout');
  }
  const compressedNoBreak = compressionCloses();
  compressedNoBreak[39] = 100;
  const noBreak = detectSniperVolatilityCompressionBreakout({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(compressedNoBreak),
  });
  assert.equal(noBreak.status, 'NO_SIGNAL');
  if (noBreak.status === 'NO_SIGNAL') assert.equal(noBreak.reason, 'no_compression_breakout');
});

test('STRATEGY-057 rejects insufficient and malformed data', () => {
  const insufficient = detectSniperVolatilityCompressionBreakout({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(Array.from({ length: 39 }, () => 100)),
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
  const malformedBars = barsFromCloses(compressionCloses());
  malformedBars[4] = { ...malformedBars[4], high: 90, low: 100 };
  const malformed = detectSniperVolatilityCompressionBreakout({
    instrument: 'TEST', timeframe: '1h', bars: malformedBars,
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');
});
