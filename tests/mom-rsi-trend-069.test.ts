import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMomRsiTrend } from '../core/trading/strategies/mom-rsi-trend-069.ts';

const barsFromCloses = (closes: readonly number[]) =>
  closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
const makeInput = (closes: readonly number[]) => ({
  instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(closes),
  quote: { bid: 158.9, ask: 159.1, observedAt: 60, maxAge: 10 },
});

test('STRATEGY-069 signals LONG when price is above EMA(50) with RSI(14) >= 50 and rising', () => {
  const closes = Array.from({ length: 60 }, (_, index) => 100 + index);
  const result = detectMomRsiTrend(makeInput(closes), 65);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_mom_rsi_trend');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 159);
  assert.equal(result.strength, 0.5);
  assert.equal(result.evidence.rsi, 100);
  assert.equal(result.evidence.prevRsi, 100);
  assert.ok(Number(result.evidence.ema50) < 159);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(Math.abs(result.stop - (result.entry - atr14 * 1.1)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 2.0)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-069.md');
});

test('STRATEGY-069 declines flat prices and rejects missing quote/bars', () => {
  const flat = detectMomRsiTrend(makeInput(Array(60).fill(100)), 65);
  assert.equal(flat.status, 'NO_SIGNAL');
  if (flat.status === 'NO_SIGNAL') assert.equal(flat.reason, 'no_rsi_trend_momentum');
  const missingQuote = detectMomRsiTrend({ ...makeInput(Array(60).fill(100)), quote: undefined }, 65);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') assert.equal(missingQuote.reason, 'missing_quote');
  const insufficient = detectMomRsiTrend({ ...makeInput(Array(60).fill(100)), bars: makeInput(Array(60).fill(100)).bars.slice(0, 59) }, 65);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.ok(insufficient.missingData?.includes('bars'));
});
