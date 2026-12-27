import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMomentumScalping } from '../core/trading/strategies/momentum-scalping-081.ts';

const bars = (closes: number[]) => closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
const input = (closes: number[]) => ({ instrument: 'TEST', timeframe: '5m', bars: bars(closes), quote: { bid: 101, ask: 102, observedAt: 49, maxAge: 10 } });

test('STRATEGY-081 signals only when ROC(5) accelerates in price direction and builds ATR exits', () => {
  const result = detectMomentumScalping(input([...Array(39).fill(100), 101]), 50);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 101.5);
  assert.equal(result.stop, 99.9);
  assert.equal(result.target, 103.7);
  assert.equal(result.evidence.roc5, 1);
  assert.equal(result.expectedHoldingPeriod, '5-30m');
});

test('STRATEGY-081 declines neutral momentum and insufficient bars', () => {
  assert.equal(detectMomentumScalping(input(Array(40).fill(100)), 50).status, 'NO_SIGNAL');
  assert.equal(detectMomentumScalping(input(Array(39).fill(100)), 50).status, 'INSUFFICIENT_DATA');
});
