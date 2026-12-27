import test from 'node:test';
import assert from 'node:assert/strict';
import { detectZscoreStationarity } from '../core/trading/strategies/zscore-stationarity.ts';

const bars = (last: number, varied = false) => Array.from({ length: 60 }, (_, i) => { const close = i === 59 ? last : varied && i % 2 === 0 ? 99 : varied ? 101 : 100; return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 10 }; });
const quote = { bid: 95, ask: 97, observedAt: 60, maxAge: 10 };

test('STRATEGY-046 signals LONG at z-score <= -1.5 with ATR levels', () => {
  const result = detectZscoreStationarity({ instrument: 'TEST', timeframe: '1d', bars: bars(90), quote }, 60);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'LONG');
    assert.equal(result.evidence.zscore <= -1.5, true);
    assert.equal(result.stop, result.entry - result.evidence.atr14);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 1.5);
  }
});

test('STRATEGY-046 declines a neutral z-score', () => {
  const result = detectZscoreStationarity({ instrument: 'TEST', timeframe: '1d', bars: bars(100, true), quote }, 60);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'zscore_neutral');
});
