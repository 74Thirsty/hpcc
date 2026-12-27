import test from 'node:test';
import assert from 'node:assert/strict';
import { detectZscoreStationarity } from '../core/trading/strategies/zscore-stationarity.ts';

const bars = (last: number, varied = false) => Array.from({ length: 60 }, (_, i) => {
  const close = i === 59 ? last : varied && i % 2 === 0 ? 99 : varied ? 101 : 100;
  return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 10 };
});
const quote = { bid: 95, ask: 97, observedAt: 60, maxAge: 10 };

test('STRATEGY-046 signals LONG at z-score <= -1.5 with ATR levels', () => {
  const result = detectZscoreStationarity({ instrument: 'TEST', timeframe: '1d', bars: bars(90), quote }, 60);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.strategyId, 'quant_zscore_stationarity');
    assert.equal(result.strategyVersion, '1.0.0');
    assert.equal(result.direction, 'LONG');
    assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-046.md');
    assert.equal(result.evidence.zscore <= -1.5, true);
    assert.equal(result.stop, result.entry - result.evidence.atr14);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 1.5);
    assert.equal(result.strength, 0.45);
  }
});

test('STRATEGY-046 signals SHORT at z-score >= 1.5 and declines a neutral z-score', () => {
  const short = detectZscoreStationarity({ instrument: 'TEST', timeframe: '1d', bars: bars(110), quote }, 60);
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') {
    assert.equal(short.direction, 'SHORT');
    assert.ok(short.evidence.zscore >= 1.5);
    assert.ok(short.stop > short.entry);
    assert.ok(short.target < short.entry);
  }
  const neutral = detectZscoreStationarity({ instrument: 'TEST', timeframe: '1d', bars: bars(100, true), quote }, 60);
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.strategyId, 'quant_zscore_stationarity');
    assert.equal(neutral.reason, 'zscore_neutral');
  }
});

test('STRATEGY-046 returns INSUFFICIENT_DATA on missing, stale, or malformed inputs', () => {
  const insufficient = detectZscoreStationarity({
    instrument: 'TEST', timeframe: '1d', bars: bars(90).slice(0, 59), quote,
  }, 60);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
  const stale = detectZscoreStationarity({ instrument: 'TEST', timeframe: '1d', bars: bars(90), quote }, 100);
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  if (stale.status === 'INSUFFICIENT_DATA') {
    assert.equal(stale.reason, 'stale_quote');
    assert.deepEqual(stale.missingData, ['fresh_quote']);
  }
  const malformedBars = bars(90);
  malformedBars[2] = { ...malformedBars[2], high: Number.NaN };
  const malformed = detectZscoreStationarity({
    instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote,
  }, 60);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');
});
