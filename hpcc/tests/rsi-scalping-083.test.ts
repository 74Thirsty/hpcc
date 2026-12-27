import test from 'node:test';
import assert from 'node:assert/strict';
import { detectRsiScalping } from '../core/trading/strategies/rsi-scalping-083.ts';

const bars = (closes: number[]) => closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
const input = (closes: number[]) => ({ instrument: 'TEST', timeframe: '5m', bars: bars(closes), quote: { bid: 100, ask: 102, observedAt: 49, maxAge: 10 } });

test('STRATEGY-083 signals on RSI(7) oversold reversal with ATR exits', () => {
  const closes = [...Array(50).fill(100), 99, 98, 97, 96, 95, 96];
  const result = detectRsiScalping(input(closes), 50);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 101);
  assert.equal(result.stop, 99.4);
  assert.equal(result.target, 103);
  assert.equal(result.expectedHoldingPeriod, '5-45m');
});

test('STRATEGY-083 declines insufficient bars and neutral RSI', () => {
  assert.equal(detectRsiScalping(input(Array(49).fill(100)), 50).status, 'INSUFFICIENT_DATA');
  assert.equal(detectRsiScalping(input(Array(50).fill(100)), 50).status, 'NO_SIGNAL');
});
