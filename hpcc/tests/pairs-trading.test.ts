import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePairsTrading, detectPairsMeanReversion } from '../core/trading/strategies/pairs-trading.ts';

test('STRATEGY-074 emits long when paired ratio z-score is at or below -2', () => {
  const result = evaluatePairsTrading(Array(29).fill(1).concat([0.5]));
  assert.equal(result.direction, 'LONG');
  assert.ok(result.zScore! <= -2);
});

test('STRATEGY-074 stays neutral when paired ratios are constant', () => {
  assert.deepEqual(evaluatePairsTrading(Array(30).fill(1)), { direction: null, zScore: 0 });
});

test('STRATEGY-074 fails closed with fewer than 30 paired ratios', () => {
  assert.deepEqual(evaluatePairsTrading(Array(29).fill(1)), { direction: null, zScore: null });
});

const barsFromCloses = (closes: readonly number[]) =>
  closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));

test('STRATEGY-074 detector signals LONG on an extended paired-ratio z-score with ATR exits', () => {
  const closes = Array(80).fill(100);
  const pairCloses = Array(80).fill(100);
  pairCloses[79] = 200;
  const result = detectPairsMeanReversion({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(closes), pairCloses,
    quote: { bid: 99.9, ask: 100.1, observedAt: 80, maxAge: 10 },
  }, 85);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_mr_pairs');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.strength, 0.45);
  assert.ok(Number(result.evidence.zscore) <= -2);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(Math.abs(result.stop - (result.entry - atr14)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 1.5)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-074.md');
});

test('STRATEGY-074 detector uses the self-mean proxy and declines neutral pairs', () => {
  const closes = Array(80).fill(100);
  closes[79] = 90;
  const proxy = detectPairsMeanReversion({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(closes),
    quote: { bid: 89.9, ask: 90.1, observedAt: 80, maxAge: 10 },
  }, 85);
  assert.equal(proxy.status, 'SIGNAL');
  if (proxy.status === 'SIGNAL') {
    assert.equal(proxy.direction, 'LONG');
    assert.equal(proxy.strength, 0.38);
    assert.equal(proxy.evidence.proxy, 'self_mean');
  }
  const neutral = detectPairsMeanReversion({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(Array(80).fill(100)),
    pairCloses: Array(80).fill(100),
    quote: { bid: 99.9, ask: 100.1, observedAt: 80, maxAge: 10 },
  }, 85);
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') assert.equal(neutral.reason, 'pairs_neutral');
});

test('STRATEGY-074 detector rejects malformed pair/bars and missing quote', () => {
  const closes = Array(80).fill(100);
  const malformedPair = detectPairsMeanReversion({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(closes), pairCloses: [1, 2, -3],
    quote: { bid: 99.9, ask: 100.1, observedAt: 80, maxAge: 10 },
  }, 85);
  assert.equal(malformedPair.status, 'INSUFFICIENT_DATA');
  if (malformedPair.status === 'INSUFFICIENT_DATA') assert.equal(malformedPair.reason, 'malformed_pair_data');
  const insufficient = detectPairsMeanReversion({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(Array(79).fill(100)),
    quote: { bid: 99.9, ask: 100.1, observedAt: 80, maxAge: 10 },
  }, 85);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.ok(insufficient.missingData?.includes('bars'));
  const missingQuote = detectPairsMeanReversion({
    instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(closes), quote: undefined,
  }, 85);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') assert.equal(missingQuote.reason, 'missing_quote');
});
