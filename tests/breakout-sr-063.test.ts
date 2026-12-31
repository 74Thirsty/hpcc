import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBreakoutSr } from '../core/trading/strategies/breakout-sr-063.ts';

const baseBars = () => Array.from({ length: 60 }, (_, timestamp) => ({
  timestamp, high: 101, low: 99, close: 100, volume: 10,
}));
const makeInput = () => {
  const bars = baseBars();
  bars[40] = { timestamp: 40, high: 110, low: 99, close: 100.5, volume: 10 };
  bars[41] = { timestamp: 41, high: 109, low: 99, close: 100, volume: 10 };
  bars[58] = { timestamp: 58, high: 110.5, low: 99.5, close: 110, volume: 10 };
  bars[59] = { timestamp: 59, high: 110.8, low: 109.8, close: 110.2, volume: 10 };
  return {
    instrument: 'TEST', timeframe: '1h', bars,
    quote: { bid: 110.1, ask: 110.3, observedAt: 60, maxAge: 10 },
  };
};

test('STRATEGY-063 signals on a close above prior pivot resistance with ATR exits', () => {
  const result = detectBreakoutSr(makeInput(), 65);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_breakout_sr');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.ok(Math.abs(result.entry - 110.2) < 1e-9);
  assert.equal(result.strength, 0.55);
  assert.equal(result.evidence.resistance, 110);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(atr14 > 0);
  assert.ok(Math.abs(result.stop - (result.entry - atr14 * 1.2)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 2.0)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-063.md');
});

test('STRATEGY-063 declines without a pivot breakout and rejects missing data', () => {
  const flat = { ...makeInput(), bars: baseBars(), quote: { bid: 99.9, ask: 100.1, observedAt: 60, maxAge: 10 } };
  const noBreakout = detectBreakoutSr(flat, 65);
  assert.equal(noBreakout.status, 'NO_SIGNAL');
  if (noBreakout.status === 'NO_SIGNAL') assert.equal(noBreakout.reason, 'no_sr_breakout');
  const missingQuote = detectBreakoutSr({ ...makeInput(), quote: undefined }, 65);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') assert.equal(missingQuote.reason, 'missing_quote');
  const insufficient = detectBreakoutSr({ ...makeInput(), bars: makeInput().bars.slice(0, 59) }, 65);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.ok(insufficient.missingData?.includes('bars'));
});
