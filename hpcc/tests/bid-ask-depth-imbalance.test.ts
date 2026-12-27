import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBidAskDepthImbalance } from '../core/trading/strategies/bid-ask-depth-imbalance.ts';

const bars = Array.from({ length: 20 }, (_, index) => ({ timestamp: index + 1, high: 101, low: 99, close: 100, volume: 10 }));
const input = { instrument: 'TEST', timeframe: '1m', bars, orderBook: { bids: [{ size: 130 }], asks: [{ quantity: 100 }] }, quote: { bid: 99, ask: 101, mid: 100 } };

test('STRATEGY-030 emits long/short on 1.3x depth ratio with source ATR levels', () => {
  const long = detectBidAskDepthImbalance(input);
  assert.equal(long.status, 'SIGNAL');
  if (long.status === 'SIGNAL') {
    assert.equal(long.direction, 'LONG');
    assert.equal(long.entry, 101);
    assert.equal(long.stop, 100);
    assert.equal(long.target, 102.6);
    assert.equal(long.expectedHoldingPeriod, '1m-30m');
  }
  const short = detectBidAskDepthImbalance({ ...input, orderBook: { bids: [{ size: 100 }], asks: [{ size: 131 }] } });
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') assert.equal(short.direction, 'SHORT');
});

test('STRATEGY-030 declines immaterial and malformed depth', () => {
  const immaterial = detectBidAskDepthImbalance({ ...input, orderBook: { bids: [{ size: 110 }], asks: [{ size: 100 }] } });
  assert.equal(immaterial.status, 'NO_SIGNAL');
  if (immaterial.status === 'NO_SIGNAL') assert.equal(immaterial.reason, 'imbalance_not_material');
  const malformed = detectBidAskDepthImbalance({ ...input, orderBook: { bids: [], asks: [] } });
  assert.equal(malformed.status, 'NO_SIGNAL');
  if (malformed.status === 'NO_SIGNAL') assert.equal(malformed.reason, 'invalid_order_book');
});
