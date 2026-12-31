import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBreakoutRangeCompression } from '../core/trading/strategies/breakout-range-compression-062.ts';

const makeInput = (closes: readonly number[], lastHigh = 101.5) => ({
  instrument: 'TEST', timeframe: '15m',
  bars: closes.map((close, timestamp) => ({
    timestamp,
    high: timestamp === closes.length - 1 ? lastHigh : close + 1,
    low: close - 1,
    close,
    volume: 10,
  })),
  quote: { bid: 100.4, ask: 100.6, observedAt: 60, maxAge: 10 },
});

test('STRATEGY-062 signals on squeeze release in the breakout direction with ATR exits', () => {
  const closes = [...Array(59).fill(100), 100.5];
  const result = detectBreakoutRangeCompression(makeInput(closes), 65);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_breakout_range_compression');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100.5);
  assert.equal(result.strength, 0.6);
  assert.equal(result.expectedHoldingPeriod, '1-10d');
  assert.equal(result.evidence.wasSqueeze, true);
  assert.equal(result.evidence.release, true);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(atr14 > 0);
  assert.ok(Math.abs(result.stop - (result.entry - atr14 * 1.3)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 2.4)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-062.md');
});

test('STRATEGY-062 declines without a prior squeeze and rejects malformed inputs', () => {
  const trending = Array.from({ length: 60 }, (_, index) => 100 + index * 2);
  const noSqueeze = detectBreakoutRangeCompression(makeInput(trending, 230), 65);
  assert.equal(noSqueeze.status, 'NO_SIGNAL');
  if (noSqueeze.status === 'NO_SIGNAL') assert.equal(noSqueeze.reason, 'no_squeeze_release');
  const insufficient = detectBreakoutRangeCompression(makeInput(Array(59).fill(100)), 65);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.ok(insufficient.missingData?.includes('bars'));
  const malformed = makeInput(Array(60).fill(100));
  malformed.bars[3] = { ...malformed.bars[3]!, close: -5 };
  assert.equal(detectBreakoutRangeCompression(malformed, 65).status, 'INSUFFICIENT_DATA');
});
