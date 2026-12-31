import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSniperFailedBreakoutReversal } from '../core/trading/strategies/sniper-failed-breakout-reversal.ts';

const rangeBars = () => Array.from({ length: 45 }, (_, index) => ({
  timestamp: index + 1, high: 102, low: 98, close: 100, open: 100, volume: 100,
}));

test('STRATEGY-053 signals SHORT on a failed upside breakout and builds 0.25x/1.3x ATR levels', () => {
  const bars = rangeBars();
  bars[43] = { ...bars[43], high: 104, low: 100, close: 101 };
  bars[44] = { ...bars[44], high: 103, low: 100, close: 101 };
  const result = detectSniperFailedBreakoutReversal({
    instrument: 'TEST', timeframe: '1h', bars, quote: { bid: 100.9, ask: 101.1 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'sniper_failed_breakout_reversal');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'SHORT');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-053.md');
  assert.equal(result.evidence.high, 102);
  assert.equal(result.evidence.low, 98);
  assert.equal(result.evidence.prevH, 104);
  assert.equal(result.evidence.lastC, 101);
  assert.equal(result.entry, 100.9);
  assert.equal(result.stop, 104 + result.evidence.atr14 * 0.25);
  assert.equal(result.target, result.entry - result.evidence.atr14 * 1.3);
  assert.equal(result.strength, 0.6);
});

test('STRATEGY-053 signals LONG on a failed downside breakout', () => {
  const bars = rangeBars();
  bars[43] = { ...bars[43], high: 100, low: 96, close: 99 };
  bars[44] = { ...bars[44], high: 100, low: 97, close: 99 };
  const result = detectSniperFailedBreakoutReversal({
    instrument: 'TEST', timeframe: '1h', bars, quote: { bid: 99.1, ask: 99.3 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'LONG');
    assert.equal(result.stop, 96 - result.evidence.atr14 * 0.25);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 1.3);
  }
});

test('STRATEGY-053 declines without a failed breakout and on missing/malformed data', () => {
  const noFailure = detectSniperFailedBreakoutReversal({
    instrument: 'TEST', timeframe: '1h', bars: rangeBars(), quote: { bid: 99.9, ask: 100.1 },
  });
  assert.equal(noFailure.status, 'NO_SIGNAL');
  if (noFailure.status === 'NO_SIGNAL') {
    assert.equal(noFailure.strategyId, 'sniper_failed_breakout_reversal');
    assert.equal(noFailure.reason, 'no_failed_breakout');
  }
  const insufficient = detectSniperFailedBreakoutReversal({
    instrument: 'TEST', timeframe: '1h', bars: rangeBars().slice(0, 2),
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
  const malformedBars = rangeBars();
  malformedBars[10] = { ...malformedBars[10], low: Number.NaN };
  const malformed = detectSniperFailedBreakoutReversal({
    instrument: 'TEST', timeframe: '1h', bars: malformedBars,
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');
});
