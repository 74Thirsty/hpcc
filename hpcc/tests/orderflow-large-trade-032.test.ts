import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLargeTradeCluster } from '../core/trading/strategies/orderflow-large-trade-032.ts';

const bars = Array.from({ length: 15 }, (_, i) => ({ high: 102 + i, low: 100 + i, close: 101 + i }));

test('STRATEGY-032 signals in the direction of the larger known trade side', () => {
  const result = detectLargeTradeCluster({
    instrument: 'TEST', timeframe: '5m', bars,
    quote: { last: 115, ask: 115.2, bid: 114.8 },
    largeTrades: [{ side: 'buy', size: 4 }, { side: 'sell', size: 1 }],
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 115.2);
  assert.equal(result.stop, 115.2 - result.atr14 * 0.7);
  assert.equal(result.target, 115.2 + result.atr14);
  assert.deepEqual(result.evidence, { buys: 4, sells: 1, count: 2 });
});

test('declines absent and unclassified large-trade data', () => {
  const common = { instrument: 'TEST', timeframe: '5m', bars, quote: { last: 115 } };
  const absent = detectLargeTradeCluster({ ...common, largeTrades: [] });
  assert.equal(absent.status, 'INSUFFICIENT_DATA');
  assert.equal(absent.reason, 'no_large_trades');
  const unknown = detectLargeTradeCluster({ ...common, largeTrades: [{ side: 'other', size: 3 }] });
  assert.equal(unknown.status, 'NO_SIGNAL');
  assert.equal(unknown.reason, 'large_trade_sides_unknown');
});
