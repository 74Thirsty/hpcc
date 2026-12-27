import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMrCointegration } from '../core/trading/strategies/mr-cointegration-071.ts';

const primaryBars = (closes: readonly number[]) =>
  closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));

test('STRATEGY-071 signals LONG on a negative cointegration spread z-score from paired series', () => {
  const closes = Array.from({ length: 80 }, (_, index) => 100 + index);
  closes[79] = closes[79]! - 5;
  const pairCloses = Array.from({ length: 80 }, (_, index) => 100 + index);
  const result = detectMrCointegration({
    instrument: 'TEST', timeframe: '1h', bars: primaryBars(closes), pairCloses,
    quote: { bid: 173.9, ask: 174.1, observedAt: 80, maxAge: 10 },
  }, 85);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_mr_cointegration');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 174);
  assert.equal(result.strength, 0.45);
  assert.equal(result.evidence.paired, true);
  assert.ok(Number(result.evidence.zscore) <= -1.5);
  assert.ok(Number.isFinite(Number(result.evidence.beta)));
  const atr14 = Number(result.evidence.atr14);
  assert.ok(Math.abs(result.stop - (result.entry - atr14)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 1.5)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-071.md');
});

test('STRATEGY-071 uses the source regression-residual proxy without pair input', () => {
  const closes = Array.from({ length: 80 }, (_, index) => 100 + index);
  const result = detectMrCointegration({
    instrument: 'TEST', timeframe: '1h', bars: primaryBars(closes),
    quote: { bid: 179.5, ask: 179.9, observedAt: 80, maxAge: 10 },
  }, 85);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') {
    assert.equal(result.reason, 'cointegration_proxy_neutral');
  }
});

test('STRATEGY-071 declines neutral spread and rejects malformed pair/quote data', () => {
  const closes = Array.from({ length: 80 }, (_, index) => 100 + index);
  const neutral = detectMrCointegration({
    instrument: 'TEST', timeframe: '1h', bars: primaryBars(closes),
    pairCloses: closes,
    quote: { bid: 179.5, ask: 179.9, observedAt: 80, maxAge: 10 },
  }, 85);
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') assert.equal(neutral.reason, 'cointegration_neutral');
  const malformedPair = detectMrCointegration({
    instrument: 'TEST', timeframe: '1h', bars: primaryBars(closes), pairCloses: [1, 2, -3],
    quote: { bid: 179.5, ask: 179.9, observedAt: 80, maxAge: 10 },
  }, 85);
  assert.equal(malformedPair.status, 'INSUFFICIENT_DATA');
  if (malformedPair.status === 'INSUFFICIENT_DATA') assert.equal(malformedPair.reason, 'malformed_pair_data');
  const missingQuote = detectMrCointegration({
    instrument: 'TEST', timeframe: '1h', bars: primaryBars(closes), pairCloses: closes, quote: undefined,
  }, 85);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') assert.equal(missingQuote.reason, 'missing_quote');
});
