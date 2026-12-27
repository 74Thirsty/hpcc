import test from 'node:test';
import assert from 'node:assert/strict';
import { detectOrderBookPressure } from '../core/trading/strategies/micro-order-book-pressure.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 102, low: 98, close: 100, volume: 10 }));

test('STRATEGY-017 computes distance-weighted L2 pressure and signals above 0.20', () => {
  const result = detectOrderBookPressure({
    instrument: 'AVAXUSD', timeframe: '5m', bars,
    quote: { mid: 100, bid: 99.9, ask: 100.1 },
    orderBook: {
      bids: [{ price: 99.9, size: 80 }],
      asks: [{ price: 100.1, size: 20 }],
    },
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'micro_order_book_pressure');
  assert.equal(result.strategyVersion, '1.0.0');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.stop, 97.6);
  assert.equal(result.target, 104);
  assert.ok(Math.abs((result.evidence.pressure as number) - 0.6) < 1e-9);
  assert.ok(Math.abs((result.evidence.bidPressure as number) - 80 / 1.1) < 1e-9);
  assert.ok(Math.abs((result.evidence.askPressure as number) - 20 / 1.1) < 1e-9);
  assert.ok(Math.abs(result.strength - 0.65) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-017.md');
});

test('STRATEGY-017 declines balanced and missing/malformed order books', () => {
  const balanced = detectOrderBookPressure({
    instrument: 'AVAXUSD', timeframe: '5m', bars,
    quote: { mid: 100 },
    orderBook: {
      bids: [{ price: 99.9, size: 50 }],
      asks: [{ price: 100.1, size: 50 }],
    },
  });
  assert.equal(balanced.status, 'NO_SIGNAL');
  if (balanced.status === 'NO_SIGNAL') {
    assert.equal(balanced.reason, 'no_order_book_pressure');
    assert.equal(balanced.strategyId, 'micro_order_book_pressure');
    assert.equal(balanced.evidence?.pressure, 0);
    assert.equal(balanced.evidence?.source, 'stratagem:agent/strategies/STRATEGY-017.md');
  }
  const missing = detectOrderBookPressure({ instrument: 'AVAXUSD', timeframe: '5m', bars, quote: { mid: 100 } });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(missing.missingData, ['L2_order_book']);
  const malformed = detectOrderBookPressure({
    instrument: 'AVAXUSD', timeframe: '5m', bars, quote: { mid: 100 },
    orderBook: { bids: [{ price: 99, size: 0 }], asks: [] },
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'invalid_order_book');
});
