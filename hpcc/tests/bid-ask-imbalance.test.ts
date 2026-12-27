import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBidAskImbalance } from '../core/trading/strategies/bid-ask-imbalance.ts';

const bars = Array.from({ length: 20 }, (_, index) => ({ timestamp: index + 1, high: 101, low: 99, close: 100, volume: 10 }));
const quote = { bid: 99.9, ask: 100.1, observedAt: 1000, maxAge: 1000, bidSize: 180, askSize: 20 };

test('STRATEGY-012 emits a long only when L2 bid-size imbalance crosses source threshold', () => {
  const result = detectBidAskImbalance({ instrument: 'TEST', timeframe: '1m', bars, quote }, 1500);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'LONG');
    assert.equal(result.evidence.imbalance, 0.8);
    assert.equal(result.stop, result.entry - result.evidence.atr14 * 0.6);
    assert.equal(result.target, result.entry + result.evidence.atr14);
  }
});

test('STRATEGY-012 fails closed when L2 sizes are unavailable', () => {
  const result = detectBidAskImbalance({ instrument: 'TEST', timeframe: '1m', bars, quote: { ...quote, bidSize: undefined, askSize: undefined } }, 1500);
  assert.equal(result.status, 'INSUFFICIENT_DATA');
});
