import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLiquidityDetection } from '../core/trading/strategies/micro-liquidity-detection.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));

test('STRATEGY-015 evaluates L2 depth, notional, spread and imbalance as a non-directional diagnostic', () => {
  const result = detectLiquidityDetection({
    instrument: 'ETHUSD', timeframe: '1m', bars,
    orderBook: {
      bids: [{ price: 99, size: 20 }, { price: 98, size: 30 }],
      asks: [{ price: 101, size: 10 }, { price: 102, quantity: 10 }],
    },
  });
  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.strategyId, 'micro_liquidity_detection');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.reason, 'liquidity_metrics_non_directional');
  assert.equal('direction' in result, false);
  assert.equal(result.evidence?.source, 'stratagem:agent/strategies/STRATEGY-015.md');
  assert.equal(result.evidence?.bidDepth, 50);
  assert.equal(result.evidence?.askDepth, 20);
  assert.equal(result.evidence?.totalDepth, 70);
  assert.ok(Math.abs((result.evidence?.depthImbalance as number) - 30 / 70) < 1e-12);
  assert.equal(result.evidence?.bestBid, 99);
  assert.equal(result.evidence?.bestAsk, 101);
  assert.equal(result.evidence?.spread, 2);
  assert.equal(result.evidence?.mid, 100);
  assert.equal(result.evidence?.spreadBps, 200);
  assert.equal(result.evidence?.bidNotional, 4920);
  assert.equal(result.evidence?.askNotional, 2030);
  assert.equal(result.evidence?.totalNotional, 6950);
});

test('STRATEGY-015 handles missing and malformed order books', () => {
  const missing = detectLiquidityDetection({ instrument: 'ETHUSD', timeframe: '1m', bars });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.equal(missing.strategyId, 'micro_liquidity_detection');
  assert.deepEqual(missing.missingData, ['L2_order_book_depth']);
  if (missing.status === 'INSUFFICIENT_DATA') assert.equal(missing.evidence?.source, 'stratagem:agent/strategies/STRATEGY-015.md');

  const malformed = detectLiquidityDetection({ instrument: 'ETHUSD', timeframe: '1m', bars, orderBook: { bids: [], asks: [{ price: 101, size: 10 }] } });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') {
    assert.equal(malformed.reason, 'invalid_order_book_depth');
    assert.deepEqual(malformed.missingData, ['valid_order_book_depth']);
  }
  const shortBars = detectLiquidityDetection({ instrument: 'ETHUSD', timeframe: '1m', bars: bars.slice(0, 10), orderBook: { bids: [{ size: 1 }], asks: [{ size: 1 }] } });
  assert.equal(shortBars.status, 'INSUFFICIENT_DATA');
});
