import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBreakoutVolExpansion } from '../core/trading/strategies/breakout-vol-expansion-065.ts';

const makeInput = () => {
  const bars = Array.from({ length: 60 }, (_, timestamp) => ({
    timestamp, high: 101, low: 99, close: 100, volume: 10,
  }));
  bars[59] = { timestamp: 59, high: 105.5, low: 100.5, close: 105, volume: 20 };
  return {
    instrument: 'TEST', timeframe: '1h', bars,
    quote: { bid: 104.9, ask: 105.1, observedAt: 60, maxAge: 10 },
  };
};

test('STRATEGY-065 signals on ATR expansion with a Donchian(20) breakout', () => {
  const result = detectBreakoutVolExpansion(makeInput(), 65);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_breakout_vol_expansion');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 105);
  assert.equal(result.strength, 0.58);
  assert.equal(result.evidence.upper, 101);
  assert.equal(result.evidence.lower, 99);
  const atrValue = Number(result.evidence.atr);
  const prevAtr = Number(result.evidence.prevAtr);
  assert.ok(atrValue > prevAtr * 1.01);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(Math.abs(result.stop - (result.entry - atr14 * 1.3)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 2.3)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-065.md');
});

test('STRATEGY-065 declines without volatility expansion and validates data', () => {
  const calm = makeInput();
  calm.bars[59] = { timestamp: 59, high: 101, low: 99, close: 100, volume: 10 };
  const noExpansion = detectBreakoutVolExpansion(calm, 65);
  assert.equal(noExpansion.status, 'NO_SIGNAL');
  if (noExpansion.status === 'NO_SIGNAL') assert.equal(noExpansion.reason, 'no_vol_expansion_breakout');
  const malformed = makeInput();
  malformed.bars[5] = { timestamp: 5, high: 98, low: 101, close: 100, volume: 10 };
  const malformedResult = detectBreakoutVolExpansion(malformed, 65);
  assert.equal(malformedResult.status, 'INSUFFICIENT_DATA');
  if (malformedResult.status === 'INSUFFICIENT_DATA') assert.equal(malformedResult.reason, 'malformed_market_data');
  const insufficient = detectBreakoutVolExpansion({ ...makeInput(), bars: makeInput().bars.slice(0, 59) }, 65);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
});
