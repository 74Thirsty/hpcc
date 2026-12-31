import test from 'node:test';
import assert from 'node:assert/strict';
import { detectOrderFlowScalping, type OrderFlowScalpingInput } from '../core/trading/strategies/scalp-order-flow-082.ts';

const bars = Array.from({ length: 20 }, (_, timestamp) => ({
  timestamp, high: 101, low: 99, close: 100, volume: 10,
}));
const baseInput = (): OrderFlowScalpingInput => ({
  instrument: 'TEST', timeframe: '5m', bars,
  quote: { bid: 99.9, ask: 100.1, observedAt: 20, maxAge: 10 },
  orderBook: {
    bids: [{ price: 99.9, size: 100 }, { price: 99.8, size: 50 }],
    asks: [{ price: 100.1, size: 20 }, { price: 100.2, size: 10 }],
  },
  timeAndSales: [
    { price: 100.1, size: 80, side: 'buy' },
    { price: 100.1, size: 70, aggressor: 'buy' },
    { price: 99.9, size: 20, aggressorSide: 'sell' },
  ],
});

test('STRATEGY-082 signals LONG on aggressive buying confirmed by bid-heavy L2 depth', () => {
  const result = detectOrderFlowScalping(baseInput(), 25);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_scalp_order_flow');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.expectedHoldingPeriod, '1m-30m');
  assert.equal(result.evidence.buyVolume, 150);
  assert.equal(result.evidence.sellVolume, 20);
  assert.ok(Math.abs(Number(result.evidence.tradeImbalance) - 130 / 170) < 1e-9);
  assert.ok(Math.abs(Number(result.evidence.bookImbalance) - 120 / 180) < 1e-9);
  const atr14 = Number(result.evidence.atr14);
  assert.equal(atr14, 2);
  assert.ok(Math.abs(result.stop - (result.entry - atr14 * 0.6)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-082.md');
});

test('STRATEGY-082 declines balanced order flow and reports missing feeds/aggressor data', () => {
  const balanced = baseInput();
  balanced.timeAndSales = [
    { price: 100.1, size: 50, side: 'buy' },
    { price: 99.9, size: 50, side: 'sell' },
  ];
  balanced.orderBook = {
    bids: [{ price: 99.9, size: 50 }],
    asks: [{ price: 100.1, size: 50 }],
  };
  const neutral = detectOrderFlowScalping(balanced, 25);
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') assert.equal(neutral.reason, 'no_order_flow_edge');

  const missingFeeds = detectOrderFlowScalping({
    instrument: 'TEST', timeframe: '5m', bars,
    quote: { bid: 99.9, ask: 100.1, observedAt: 20, maxAge: 10 },
  }, 25);
  assert.equal(missingFeeds.status, 'INSUFFICIENT_DATA');
  if (missingFeeds.status === 'INSUFFICIENT_DATA') {
    assert.equal(missingFeeds.reason, 'missing_order_flow_feed');
    assert.ok(missingFeeds.missingData?.includes('order_book'));
    assert.ok(missingFeeds.missingData?.includes('time_and_sales'));
  }

  const missingAggressor = baseInput();
  missingAggressor.timeAndSales = [{ price: 100.1, size: 80 }];
  const noAggressor = detectOrderFlowScalping(missingAggressor, 25);
  assert.equal(noAggressor.status, 'INSUFFICIENT_DATA');
  if (noAggressor.status === 'INSUFFICIENT_DATA') assert.ok(noAggressor.missingData?.includes('aggressor_side'));

  const crossedBook = baseInput();
  crossedBook.orderBook = { bids: [{ price: 100.2, size: 10 }], asks: [{ price: 100.1, size: 10 }] };
  const malformed = detectOrderFlowScalping(crossedBook, 25);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_order_book');
});
