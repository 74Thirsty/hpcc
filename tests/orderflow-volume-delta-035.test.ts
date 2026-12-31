import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVolumeDelta } from '../core/trading/strategies/orderflow-volume-delta-035.ts';

const bars = Array.from({ length: 15 }, (_, i) => ({ high: 101 + i, low: 99 + i, close: 100 + i }));

test('STRATEGY-035 signals long for material buy delta and builds ATR levels', () => {
  const result = detectVolumeDelta({ instrument: 'TEST', timeframe: '5m', bars,
    orderFlow: { buyVolume: 70, sellVolume: 30 }, quote: { last: 115, ask: 115.2 } });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 115.2);
  assert.equal(result.strength, 0.4);
  assert.equal(result.stop, 115.2 - result.atr14 * 0.7);
  assert.equal(result.target, 115.2 + result.atr14);
  assert.deepEqual(result.evidence, { buyVolume: 70, sellVolume: 30, delta: 0.4, total: 100 });
});

test('STRATEGY-035 declines missing, invalid, and non-material flow data', () => {
  const base = { instrument: 'TEST', timeframe: '5m', bars, quote: { last: 115 } };
  const missing = detectVolumeDelta({ ...base, orderFlow: null });
  assert.equal(missing.status, 'NO_SIGNAL');
  assert.equal(missing.reason, 'invalid_order_flow_inputs');
  const neutral = detectVolumeDelta({ ...base, orderFlow: { buyVolume: 5, sellVolume: 5 } });
  assert.equal(neutral.status, 'NO_SIGNAL');
  assert.equal(neutral.reason, 'delta_not_material');
  const short = detectVolumeDelta({ ...base, bars: bars.slice(1), orderFlow: { buyVolume: 8, sellVolume: 2 } });
  assert.equal(short.status, 'NO_SIGNAL');
});
