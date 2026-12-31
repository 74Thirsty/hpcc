import test from 'node:test';
import assert from 'node:assert/strict';
import { detectStratBreakoutHighLow } from '../core/trading/strategies/strat-breakout-high-low.ts';

const rangeBars = (length = 25) => Array.from({ length }, (_, index) => ({
  timestamp: index + 1, high: 101, low: 99, close: 100, open: 100, volume: 100,
}));

test('STRATEGY-059 signals LONG on a close above the prior 20-bar high', () => {
  const bars = rangeBars();
  bars[24] = { ...bars[24], high: 103, low: 101, close: 102 };
  const result = detectStratBreakoutHighLow({
    instrument: 'TEST', timeframe: '1d', bars, quote: { bid: 102.0, ask: 102.2 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_breakout_high_low');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-059.md');
  assert.equal(result.evidence.hh, 101);
  assert.equal(result.evidence.ll, 99);
  assert.equal(result.evidence.px, 102);
  assert.equal(result.entry, 102.1);
  assert.equal(result.stop, result.entry - result.evidence.atr14 * 1.2);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 2.0);
  assert.equal(result.strength, 0.56);
});

test('STRATEGY-059 signals SHORT below the prior 20-bar low and declines inside the range', () => {
  const bars = rangeBars();
  bars[24] = { ...bars[24], high: 99, low: 97, close: 98 };
  const short = detectStratBreakoutHighLow({
    instrument: 'TEST', timeframe: '1d', bars, quote: { bid: 97.9, ask: 98.1 },
  });
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') {
    assert.equal(short.direction, 'SHORT');
    assert.ok(short.stop > short.entry);
    assert.ok(short.target < short.entry);
  }
  const inside = detectStratBreakoutHighLow({
    instrument: 'TEST', timeframe: '1d', bars: rangeBars(), quote: { bid: 99.9, ask: 100.1 },
  });
  assert.equal(inside.status, 'NO_SIGNAL');
  if (inside.status === 'NO_SIGNAL') {
    assert.equal(inside.strategyId, 'strat_breakout_high_low');
    assert.equal(inside.reason, 'no_high_low_breakout');
  }
});

test('STRATEGY-059 rejects insufficient and malformed data', () => {
  const insufficient = detectStratBreakoutHighLow({
    instrument: 'TEST', timeframe: '1d', bars: rangeBars(20),
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
  const malformedBars = rangeBars();
  malformedBars[9] = { ...malformedBars[9], high: 90, low: 100 };
  const malformed = detectStratBreakoutHighLow({
    instrument: 'TEST', timeframe: '1d', bars: malformedBars,
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');
});
