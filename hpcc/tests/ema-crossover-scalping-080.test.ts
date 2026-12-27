import test from 'node:test';
import assert from 'node:assert/strict';
import { detectEmaCrossoverScalping } from '../core/trading/strategies/ema-crossover-scalping-080.ts';

const makeBars = (closes: number[]) => closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
const input = (closes: number[]) => ({ instrument: 'TEST', timeframe: '5m', bars: makeBars(closes), quote: { bid: 99, ask: 101, observedAt: 50, maxAge: 10 } });

test('STRATEGY-080 detects a fresh EMA(9/21) bullish cross and ATR exits', () => {
  const closes = [...Array(49).fill(100), 104];
  const result = detectEmaCrossoverScalping(input(closes), 55);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.strength, 0.52);
  assert.equal(result.expectedHoldingPeriod, '5-60m');
  assert.ok(result.stop < result.entry && result.target > result.entry);
  assert.deepEqual(result.evidence, { source: 'stratagem:agent/strategies/STRATEGY-080.md', ema9: result.evidence.ema9, ema21: result.evidence.ema21 });
});

test('STRATEGY-080 declines when no crossover or insufficient bars are present', () => {
  const flat = detectEmaCrossoverScalping(input(Array(50).fill(100)), 55);
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(detectEmaCrossoverScalping(input(Array(49).fill(100)), 55).status, 'INSUFFICIENT_DATA');
});
