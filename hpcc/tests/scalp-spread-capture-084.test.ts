import test from 'node:test';
import assert from 'node:assert/strict';
import { detectScalpSpreadCapture } from '../core/trading/strategies/scalp-spread-capture-084.ts';

const bars = Array.from({ length: 20 }, (_, timestamp) => ({
  timestamp, high: 100.5, low: 99.5, close: 100, volume: 10,
}));
const narrowInput = () => ({
  instrument: 'TEST', timeframe: '5m', bars,
  quote: { bid: 99.98, ask: 100.02, spread: 0.04, observedAt: 20, maxAge: 10 },
  orderBook: {
    bids: [{ price: 99.98, size: 100 }],
    asks: [{ price: 100.02, size: 100 }],
  },
  makerFillModel: { fillProbability: 0.6, queueAheadSize: 50, adverseSelectionBps: 0.5, latencyBps: 0.2 },
  feeBps: 0.5,
});

test('STRATEGY-084 evaluates a feasible narrow-spread opportunity without inventing direction', () => {
  const result = detectScalpSpreadCapture(narrowInput(), 25);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status !== 'NO_SIGNAL') return;
  assert.equal(result.strategyId, 'strat_scalp_spread_capture');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.reason, 'spread_capture_non_directional');
  const evidence = result.evidence;
  assert.ok(evidence);
  assert.equal(evidence.executableEdge, true);
  assert.ok(Math.abs(Number(evidence.spreadPct) - 0.0004) < 1e-12);
  assert.ok(Math.abs(Number(evidence.spreadBps) - 4) < 1e-9);
  assert.ok(Math.abs(Number(evidence.estimatedCostBps) - 1.7) < 1e-9);
  assert.ok(Math.abs(Number(evidence.netSpreadBps) - 2.3) < 1e-9);
  assert.ok(Math.abs(Number(evidence.queueRatio) - 0.5) < 1e-9);
  assert.equal(evidence.source, 'stratagem:agent/strategies/STRATEGY-084.md');
});

test('STRATEGY-084 declines wide spreads and missing capability/cost metrics', () => {
  const wide = narrowInput();
  wide.quote = { bid: 99.5, ask: 100.5, spread: 1, observedAt: 20, maxAge: 10 };
  const wideResult = detectScalpSpreadCapture(wide, 25);
  assert.equal(wideResult.status, 'NO_SIGNAL');
  if (wideResult.status === 'NO_SIGNAL') assert.equal(wideResult.reason, 'spread_too_wide_for_capture');

  const noCapability = narrowInput();
  delete (noCapability as { orderBook?: unknown }).orderBook;
  delete (noCapability as { makerFillModel?: unknown }).makerFillModel;
  delete (noCapability as { feeBps?: unknown }).feeBps;
  const noCapResult = detectScalpSpreadCapture(noCapability, 25);
  assert.equal(noCapResult.status, 'NO_SIGNAL');
  if (noCapResult.status === 'NO_SIGNAL') {
    assert.equal(noCapResult.reason, 'missing_market_making_capability');
    assert.ok(noCapResult.missingData?.includes('order_book_queue_position'));
    assert.ok(noCapResult.missingData?.includes('maker_fill_model'));
    assert.ok(noCapResult.missingData?.includes('fee_cost_model'));
  }

  const negativeEdge = narrowInput();
  negativeEdge.feeBps = 3;
  const negativeResult = detectScalpSpreadCapture(negativeEdge, 25);
  assert.equal(negativeResult.status, 'NO_SIGNAL');
  if (negativeResult.status === 'NO_SIGNAL') assert.equal(negativeResult.reason, 'negative_spread_capture_edge');
});

test('STRATEGY-084 returns INSUFFICIENT_DATA for missing quote/spread and malformed book', () => {
  const missingQuote = detectScalpSpreadCapture({ ...narrowInput(), quote: undefined }, 25);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') {
    assert.equal(missingQuote.reason, 'missing_quote_spread');
    assert.deepEqual(missingQuote.missingData, ['bid', 'ask', 'spread']);
  }
  const malformedBook = narrowInput();
  malformedBook.orderBook = { bids: [{ price: 100.1, size: 10 }], asks: [{ price: 100.0, size: 10 }] };
  const malformed = detectScalpSpreadCapture(malformedBook, 25);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_order_book');
});
