import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMomentumRanking } from '../core/trading/strategies/momentum-ranking.ts';

const bars = Array.from({ length: 61 }, (_, index) => {
  const close = 100 + index * 0.12;
  return { timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100 };
});
const quote = { bid: 106.9, ask: 107.1, observedAt: 1000, maxAge: 1000 };

test('STRATEGY-043 emits long after 60-bar return exceeds five percent', () => {
  const result = detectMomentumRanking({ instrument: 'TEST', timeframe: '1d', bars, quote }, 1500);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.strategyId, 'quant_momentum_ranking');
    assert.equal(result.strategyVersion, '1.0.0');
    assert.equal(result.direction, 'LONG');
    assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-043.md');
    assert.equal(result.evidence.lookback, 60);
    assert.equal(result.stop, result.entry - result.evidence.atr14 * 1.2);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 2);
    assert.equal(result.strength, 0.44);
  }
});

test('STRATEGY-043 supports cross-sectional universe ranking while retaining single-series behavior', () => {
  const universeReturns = [
    { symbol: 'TOP', return: 0.30 },
    { symbol: 'SECOND', return: 0.18 },
    { symbol: 'MID', return: 0.04 },
    { symbol: 'LOW', return: -0.08 },
    { symbol: 'BOTTOM', return: -0.20 },
  ];
  const long = detectMomentumRanking({ instrument: 'TOP', timeframe: '1d', bars, quote, universeReturns }, 1500);
  assert.equal(long.status, 'SIGNAL');
  if (long.status === 'SIGNAL') {
    assert.equal(long.direction, 'LONG');
    assert.equal(long.evidence.rank, 0);
    assert.equal(long.evidence.pct, 1);
    assert.equal(long.evidence.universeSize, 5);
  }
  const short = detectMomentumRanking({ instrument: 'BOTTOM', timeframe: '1d', bars, quote, universeReturns }, 1500);
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') {
    assert.equal(short.direction, 'SHORT');
    assert.equal(short.evidence.rank, 4);
    assert.ok(short.evidence.pct !== undefined);
    assert.ok(Math.abs(short.evidence.pct - 0.2) < 1e-12);
  }
  const neutral = detectMomentumRanking({ instrument: 'MID', timeframe: '1d', bars, quote, universeReturns }, 1500);
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') assert.equal(neutral.reason, 'momentum_rank_neutral');
});

test('STRATEGY-043 declines neutral momentum, stale quotes, missing bars, and malformed data', () => {
  const flatBars = bars.map((bar) => ({ ...bar, high: 101, low: 99, close: 100 }));
  const neutral = detectMomentumRanking({ instrument: 'TEST', timeframe: '1d', bars: flatBars, quote }, 1500);
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') assert.equal(neutral.reason, 'momentum_rank_neutral');

  const stale = detectMomentumRanking({ instrument: 'TEST', timeframe: '1d', bars, quote }, 3000);
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  if (stale.status === 'INSUFFICIENT_DATA') {
    assert.equal(stale.strategyId, 'quant_momentum_ranking');
    assert.equal(stale.reason, 'stale_quote');
    assert.deepEqual(stale.missingData, ['fresh_quote']);
  }

  const insufficient = detectMomentumRanking({ instrument: 'TEST', timeframe: '1d', bars: bars.slice(0, 60), quote }, 1500);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }

  const malformedBars = bars.map((bar, index) => index === 2 ? { ...bar, high: Number.NaN } : bar);
  const malformed = detectMomentumRanking({ instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote }, 1500);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');

  const badUniverse = detectMomentumRanking({
    instrument: 'TEST', timeframe: '1d', bars, quote,
    universeReturns: [{ symbol: 'A', return: Number.NaN }],
  }, 1500);
  assert.equal(badUniverse.status, 'INSUFFICIENT_DATA');
  if (badUniverse.status === 'INSUFFICIENT_DATA') {
    assert.equal(badUniverse.reason, 'missing_universe_returns');
    assert.deepEqual(badUniverse.missingData, ['universe_returns']);
  }
});
