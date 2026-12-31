import test from 'node:test';
import assert from 'node:assert/strict';
import { detectScalpSr } from '../core/trading/strategies/scalp-sr-085.ts';

const baseBars = () => Array.from({ length: 50 }, (_, timestamp) => ({
  timestamp, high: 101, low: 100, close: 100, volume: 10,
}));
const makeInput = () => {
  const bars = baseBars();
  bars[30] = { timestamp: 30, high: 101, low: 99, close: 100, volume: 10 };
  bars[49] = { timestamp: 49, high: 99.9, low: 99.7, close: 99.8, volume: 10 };
  return {
    instrument: 'TEST', timeframe: '5m', bars,
    quote: { bid: 99.75, ask: 99.85, observedAt: 50, maxAge: 10 },
  };
};

test('STRATEGY-085 signals LONG within 0.3% of nearest pivot support with ATR exits', () => {
  const result = detectScalpSr(makeInput(), 55);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_scalp_sr');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 99.8);
  assert.equal(result.strength, 0.5);
  assert.equal(result.expectedHoldingPeriod, '5-45m');
  assert.deepEqual(result.evidence.supports, [100, 99]);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(atr14 > 0);
  assert.ok(Math.abs(result.stop - (result.entry - atr14 * 0.7)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-085.md');
});

test('STRATEGY-085 declines when price is not near S/R and validates missing/malformed data', () => {
  const far = makeInput();
  far.bars[49] = { timestamp: 49, high: 105.5, low: 104.5, close: 105, volume: 10 };
  far.quote = { bid: 104.9, ask: 105.1, observedAt: 50, maxAge: 10 };
  const notNear = detectScalpSr(far, 55);
  assert.equal(notNear.status, 'NO_SIGNAL');
  if (notNear.status === 'NO_SIGNAL') assert.equal(notNear.reason, 'not_near_sr');

  const missingQuote = detectScalpSr({ ...makeInput(), quote: undefined }, 55);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') assert.equal(missingQuote.reason, 'missing_quote');

  const insufficient = detectScalpSr({ ...makeInput(), bars: makeInput().bars.slice(0, 49) }, 55);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.ok(insufficient.missingData?.includes('bars'));

  const malformed = makeInput();
  malformed.bars[4] = { ...malformed.bars[4]!, low: 110 };
  const malformedResult = detectScalpSr(malformed, 55);
  assert.equal(malformedResult.status, 'INSUFFICIENT_DATA');
  if (malformedResult.status === 'INSUFFICIENT_DATA') assert.equal(malformedResult.reason, 'malformed_market_data');
});
