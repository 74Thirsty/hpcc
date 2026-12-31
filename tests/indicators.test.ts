import test from 'node:test';
import assert from 'node:assert/strict';
import { averageTrueRange } from '../core/trading/indicators.ts';

test('averageTrueRange computes the simple mean of the latest true ranges', () => {
  const bars = [
    { timestamp: 1, high: 12, low: 9, close: 11, volume: 1 },
    { timestamp: 2, high: 14, low: 10, close: 13, volume: 1 },
    { timestamp: 3, high: 15, low: 12, close: 14, volume: 1 },
  ];
  assert.equal(averageTrueRange(bars, 2), 3.5);
});

test('averageTrueRange requires a full period of prior-close ranges', () => {
  const bars = [
    { timestamp: 1, open: 10, high: 12, low: 9, close: 11, volume: 1 },
    { timestamp: 2, open: 11, high: 14, low: 10, close: 13, volume: 1 },
  ];
  assert.equal(averageTrueRange(bars, 2), null);
});
