import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBreakoutMomentumAccel } from '../core/trading/strategies/breakout-momentum-accel-061.ts';

const barsFromCloses = (closes: readonly number[]) =>
  closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
const makeInput = (closes: readonly number[]) => ({
  instrument: 'TEST', timeframe: '5m', bars: barsFromCloses(closes),
  quote: { bid: 105.5, ask: 106.5, observedAt: 60, maxAge: 10 },
});

test('STRATEGY-061 signals when ROC(5) accelerates upward and builds ATR exits', () => {
  const closes = [...Array(54).fill(100), 100, 101, 102, 103, 104.5, 106.5];
  const result = detectBreakoutMomentumAccel(makeInput(closes), 65);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_breakout_momentum_accel');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 106);
  assert.equal(result.strength, 0.55);
  assert.equal(result.expectedHoldingPeriod, '1-5d');
  assert.ok(Math.abs(Number(result.evidence.roc5) - 6.5) < 1e-9);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(atr14 > 0);
  assert.equal(result.stop, result.entry - atr14 * 1.2);
  assert.equal(result.target, result.entry + atr14 * 2.2);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-061.md');
});

test('STRATEGY-061 declines flat momentum and insufficient/malformed data', () => {
  const flat = detectBreakoutMomentumAccel(makeInput(Array(60).fill(100)), 65);
  assert.equal(flat.status, 'NO_SIGNAL');
  if (flat.status === 'NO_SIGNAL') assert.equal(flat.reason, 'no_momentum_acceleration');
  const short = detectBreakoutMomentumAccel(makeInput(Array(59).fill(100)), 65);
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  if (short.status === 'INSUFFICIENT_DATA') assert.ok(short.missingData?.includes('bars'));
  const missingQuote = detectBreakoutMomentumAccel({ ...makeInput(Array(60).fill(100)), quote: undefined }, 65);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') assert.equal(missingQuote.reason, 'missing_quote');
  const malformed = makeInput(Array(60).fill(100));
  malformed.bars[10] = { ...malformed.bars[10]!, high: 90, low: 100 };
  const malformedResult = detectBreakoutMomentumAccel(malformed, 65);
  assert.equal(malformedResult.status, 'INSUFFICIENT_DATA');
  if (malformedResult.status === 'INSUFFICIENT_DATA') assert.equal(malformedResult.reason, 'malformed_market_data');
});
