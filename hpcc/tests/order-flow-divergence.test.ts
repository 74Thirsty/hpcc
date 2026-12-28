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

test('STRATEGY-031 signals on the exact five-observation boundary', () => {
  const five = [100, 99, 98, 97, 96].map((close) => ({ high: close + 1, low: close - 1, close }));
  const result = detectOrderFlowDivergence({
    instrument: 'TEST', timeframe: '15m', bars: five,
    deltaSeries: [-5, -4, -3, -2, -1], quote: { ask: 95.5, bid: 95 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.deepEqual(result.evidence, { pxUp: false, pxDown: true, deltaUp: true, deltaDown: false });
});

test('STRATEGY-031 declines when price and delta agree and when the series is short', () => {
  const agreeing = detectOrderFlowDivergence({
    instrument: 'TEST', timeframe: '15m', bars,
    deltaSeries: [-1, -2, -3, -4, -5], quote: { ask: 99.5, bid: 99 },
  });
  assert.equal(agreeing.status, 'NO_SIGNAL');
  assert.equal(agreeing.reason, 'no_divergence');

  const short = detectOrderFlowDivergence({
    instrument: 'TEST', timeframe: '15m', bars,
    deltaSeries: [-4, -3, -2, -1], quote: { ask: 99.5, bid: 99 },
  });
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_series');

  const empty = detectOrderFlowDivergence({
    instrument: 'TEST', timeframe: '15m', bars: [], deltaSeries: [], quote: {},
  });
  assert.equal(empty.status, 'INSUFFICIENT_DATA');
  assert.equal(empty.reason, 'missing_order_flow_or_bars');
});
