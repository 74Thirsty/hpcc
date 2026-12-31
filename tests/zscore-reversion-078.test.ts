import test from 'node:test';
import assert from 'node:assert/strict';
import { detectZscoreReversion078 } from '../core/trading/strategies/zscore-reversion-078.ts';

const make = (last: number) => {
  const closes = [...Array(59).fill(100), last];
  return { instrument: 'TEST', timeframe: '5m', bars: closes.map((close, index) => ({ timestamp: index, high: close + 1, low: close - 1, close, volume: 1 })), quote: { bid: 99.9, ask: 100.1, observedAt: 1000, maxAge: 100 } };
};

test('STRATEGY-078 emits source-defined z-score reversion signal and ATR levels', () => {
  const result = detectZscoreReversion078(make(90), 1050);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_mr_zscore');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.stop, 97.35714285714286);
  assert.equal(result.target, 103.96428571428571);
  assert.equal(result.expectedHoldingPeriod, '1-5d');
});

test('STRATEGY-078 returns no signal for neutral z-score and insufficient history', () => {
  assert.equal(detectZscoreReversion078(make(100), 1050).status, 'NO_SIGNAL');
  const short = make(90);
  assert.equal(detectZscoreReversion078({ ...short, bars: short.bars.slice(1) }, 1050).status, 'INSUFFICIENT_DATA');
});
