import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLiquiditySweep } from '../core/trading/strategies/orderflow-liquidity-sweep-034.ts';

const bars = Array.from({ length: 15 }, (_, i) => ({ high: 102 + i, low: 100 + i, close: 101 + i }));

test('STRATEGY-034 reverses an upward sweep with ATR-based proposal levels', () => {
  const result = detectLiquiditySweep({ instrument: 'TEST', timeframe: '5m', bars,
    quote: { last: 115, ask: 115.2, bid: 114.8 }, sweep: { direction: 'UP' } });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'SHORT');
  assert.equal(result.entry, 114.8);
  assert.equal(result.stop, 114.8 + result.atr14 * 0.6);
  assert.equal(result.target, 114.8 - result.atr14);
  assert.deepEqual(result.evidence, { sweep: { direction: 'UP' } });
});

test('STRATEGY-034 rejects missing or invalid sweep inputs', () => {
  const base = { instrument: 'TEST', timeframe: '5m', bars, quote: { last: 115 } };
  const missing = detectLiquiditySweep({ ...base, sweep: null });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  const invalid = detectLiquiditySweep({ ...base, sweep: { direction: null } });
  assert.equal(invalid.status, 'NO_SIGNAL');
  assert.equal(invalid.reason, 'invalid_sweep_data');
});
