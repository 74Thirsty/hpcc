import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMomMacdCross } from '../core/trading/strategies/mom-macd-cross-067.ts';

const barsFromCloses = (closes: readonly number[]) =>
  closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
const makeInput = (closes: readonly number[]) => ({
  instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(closes),
  quote: { bid: 99, ask: 101, observedAt: 60, maxAge: 10 },
});

test('STRATEGY-067 signals LONG when MACD is above its signal line', () => {
  const closes = Array.from({ length: 60 }, (_, index) => 100 + index * 0.5);
  const result = detectMomMacdCross(makeInput(closes), 65);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_mom_macd_cross');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.strength, 0.52);
  assert.equal(result.expectedHoldingPeriod, '2-10d');
  assert.ok(Number(result.evidence.macd) > Number(result.evidence.signal));
  const atr14 = Number(result.evidence.atr14);
  assert.ok(Math.abs(result.stop - (result.entry - atr14 * 1.1)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 2.0)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-067.md');
});

test('STRATEGY-067 declines flat MACD and validates input data', () => {
  const flat = detectMomMacdCross(makeInput(Array(60).fill(100)), 65);
  assert.equal(flat.status, 'NO_SIGNAL');
  if (flat.status === 'NO_SIGNAL') assert.equal(flat.reason, 'no_macd_signal');
  const missingQuote = detectMomMacdCross({ ...makeInput(Array(60).fill(100)), quote: undefined }, 65);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') assert.equal(missingQuote.reason, 'missing_quote');
  const malformed = makeInput(Array(60).fill(100));
  malformed.bars[0] = { ...malformed.bars[0]!, close: Number.NaN };
  const malformedResult = detectMomMacdCross(malformed, 65);
  assert.equal(malformedResult.status, 'INSUFFICIENT_DATA');
  if (malformedResult.status === 'INSUFFICIENT_DATA') assert.equal(malformedResult.reason, 'malformed_market_data');
});
