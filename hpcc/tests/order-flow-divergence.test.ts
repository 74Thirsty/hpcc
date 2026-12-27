import test from 'node:test';
import assert from 'node:assert/strict';
import { detectOrderFlowDivergence } from '../core/trading/strategies/order-flow-divergence.ts';

const bars = Array.from({ length: 15 }, (_, index) => {
  const close = index < 10 ? 100 + index : 110 - (index - 9) * 2;
  return { high: close + 1, low: close - 1, close };
});

test('detects bullish divergence when price falls and delta rises across five observations', () => {
  const result = detectOrderFlowDivergence({
    instrument: 'TEST', timeframe: '15m', bars,
    deltaSeries: [-5, -4, -3, -2, -1], quote: { ask: 99.5, bid: 99 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 99.5);
  assert.equal(result.stop, 99.5 - result.atr14 * 0.7);
  assert.equal(result.target, 99.5 + result.atr14);
});
