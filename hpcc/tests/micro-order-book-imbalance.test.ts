import test from 'node:test';
import assert from 'node:assert/strict';
import { detectOrderBookImbalance } from '../core/trading/strategies/micro-order-book-imbalance.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 102, low: 98, close: 100, volume: 10 }));

test('STRATEGY-016 signals on quote-size proxy and L2 book imbalance above 0.20', () => {
  const proxy = detectOrderBookImbalance({
    instrument: 'SOLUSD', timeframe: '5m', bars,
    quote: { mid: 100, bidSize: 70, askSize: 30 },
  });
  assert.equal(proxy.status, 'SIGNAL');
  assert.equal(proxy.strategyId, 'micro_order_book_imbalance');
  assert.equal(proxy.strategyVersion, '1.0.0');
  if (proxy.status !== 'SIGNAL') return;
  assert.equal(proxy.direction, 'LONG');
  assert.equal(proxy.entry, 100);
  assert.equal(proxy.stop, 97.6);
  assert.equal(proxy.target, 104);
  assert.equal(proxy.strength, 0.45);
  assert.equal(proxy.expectedHoldingPeriod, '1m-30m');
  assert.equal(proxy.evidence.source, 'stratagem:agent/strategies/STRATEGY-016.md');
  assert.equal(proxy.evidence.proxy, 'quote_sizes_only');
  assert.ok(Math.abs((proxy.evidence.imbalance as number) - 0.4) < 1e-12);

  const l2 = detectOrderBookImbalance({
    instrument: 'SOLUSD', timeframe: '5m', bars,
    quote: { mid: 100 },
    orderBook: { bids: [{ size: 80, price: 99.9 }], asks: [{ quantity: 20, price: 100.1 }] },
  });
  assert.equal(l2.status, 'SIGNAL');
  if (l2.status === 'SIGNAL') {
    assert.equal(l2.direction, 'LONG');
    assert.equal(l2.evidence.proxy, 'l2_order_book');
    assert.equal(l2.evidence.bidDepth, 80);
    assert.equal(l2.evidence.askDepth, 20);
  }
});

test('STRATEGY-016 declines immaterial imbalance and missing/malformed books', () => {
  const neutral = detectOrderBookImbalance({
    instrument: 'SOLUSD', timeframe: '5m', bars,
    quote: { mid: 100, bidSize: 55, askSize: 45 },
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.reason, 'no_order_book_imbalance');
    assert.equal(neutral.strategyId, 'micro_order_book_imbalance');
    assert.equal(neutral.evidence?.source, 'stratagem:agent/strategies/STRATEGY-016.md');
  }
  const missing = detectOrderBookImbalance({ instrument: 'SOLUSD', timeframe: '5m', bars, quote: { mid: 100 } });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(missing.missingData, ['L2_order_book_or_bid_ask_size']);
  const malformed = detectOrderBookImbalance({
    instrument: 'SOLUSD', timeframe: '5m', bars, quote: { mid: 100 },
    orderBook: { bids: [], asks: [] },
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'invalid_order_book');
});
