import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBreakoutStopRun } from '../core/trading/strategies/breakout-stop-run-064.ts';

const makeInput = () => {
  const bars = Array.from({ length: 60 }, (_, timestamp) => ({
    timestamp, high: 101, low: 100, close: 100, open: 100.2, volume: 10,
  }));
  bars[59] = { timestamp: 59, high: 100.8, low: 99, close: 100.5, open: 100.3, volume: 10 };
  return {
    instrument: 'TEST', timeframe: '15m', bars,
    quote: { bid: 100.4, ask: 100.6, observedAt: 60, maxAge: 10 },
  };
};

test('STRATEGY-064 signals LONG when a wick sweeps the 20-bar low and closes back inside', () => {
  const result = detectBreakoutStopRun(makeInput(), 65);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_breakout_stop_run');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100.5);
  assert.equal(result.strength, 0.53);
  assert.equal(result.evidence.ll, 100);
  assert.equal(result.evidence.px, 100.5);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(atr14 > 0);
  assert.ok(Math.abs(result.stop - (result.entry - atr14)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 2)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-064.md');
});

test('STRATEGY-064 declines without a stop run and validates required OHLC/quote inputs', () => {
  const neutral = makeInput();
  neutral.bars[59] = { timestamp: 59, high: 100.9, low: 100.1, close: 100.5, open: 100.2, volume: 10 };
  const noRun = detectBreakoutStopRun(neutral, 65);
  assert.equal(noRun.status, 'NO_SIGNAL');
  if (noRun.status === 'NO_SIGNAL') assert.equal(noRun.reason, 'no_stop_run');
  const missingOpen = makeInput();
  delete (missingOpen.bars[59] as { open?: number }).open;
  const missingOpenResult = detectBreakoutStopRun(missingOpen, 65);
  assert.equal(missingOpenResult.status, 'INSUFFICIENT_DATA');
  if (missingOpenResult.status === 'INSUFFICIENT_DATA') assert.equal(missingOpenResult.reason, 'missing_ohlc');
  const insufficient = detectBreakoutStopRun({ ...makeInput(), bars: makeInput().bars.slice(0, 59) }, 65);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.ok(insufficient.missingData?.includes('bars'));
});
