import test from 'node:test';
import assert from 'node:assert/strict';
import { detectStratBreakoutDonchian } from '../core/trading/strategies/strat-breakout-donchian.ts';

const rangeBars = (length = 25) => Array.from({ length }, (_, index) => ({
  timestamp: index + 1, high: 101, low: 99, close: 100, open: 100, volume: 100,
}));

test('STRATEGY-058 signals LONG on a close above the prior 20-bar Donchian upper band', () => {
  const bars = rangeBars();
  bars[24] = { ...bars[24], high: 103, low: 101, close: 102 };
  const result = detectStratBreakoutDonchian({
    instrument: 'TEST', timeframe: '1d', bars, quote: { bid: 102.0, ask: 102.2 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_breakout_donchian');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-058.md');
  assert.equal(result.evidence.upper, 101);
  assert.equal(result.evidence.lower, 99);
  assert.equal(result.evidence.px, 102);
  assert.equal(result.entry, 102.1);
  assert.equal(result.stop, result.entry - result.evidence.atr14 * 1.4);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 2.5);
  assert.equal(result.strength, 0.58);
});

test('STRATEGY-058 signals SHORT below the prior Donchian lower band and declines inside the channel', () => {
  const bars = rangeBars();
  bars[24] = { ...bars[24], high: 99, low: 97, close: 98 };
  const short = detectStratBreakoutDonchian({
    instrument: 'TEST', timeframe: '1d', bars, quote: { bid: 97.9, ask: 98.1 },
  });
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') {
    assert.equal(short.direction, 'SHORT');
    assert.ok(short.stop > short.entry);
    assert.ok(short.target < short.entry);
  }
  const inside = detectStratBreakoutDonchian({
    instrument: 'TEST', timeframe: '1d', bars: rangeBars(), quote: { bid: 99.9, ask: 100.1 },
  });
  assert.equal(inside.status, 'NO_SIGNAL');
  if (inside.status === 'NO_SIGNAL') {
    assert.equal(inside.strategyId, 'strat_breakout_donchian');
    assert.equal(inside.reason, 'no_donchian_breakout');
  }
});

test('STRATEGY-058 rejects missing Donchian history and malformed bars', () => {
  const missing = detectStratBreakoutDonchian({
    instrument: 'TEST', timeframe: '1d', bars: rangeBars(20),
  });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  if (missing.status === 'INSUFFICIENT_DATA') {
    assert.equal(missing.reason, 'missing_donchian');
    assert.deepEqual(missing.missingData, ['donchian_20']);
  }
  const malformedBars = rangeBars();
  malformedBars[7] = { ...malformedBars[7], low: Number.NaN };
  const malformed = detectStratBreakoutDonchian({
    instrument: 'TEST', timeframe: '1d', bars: malformedBars,
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');
});
