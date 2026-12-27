import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLiquidityAbsorption } from '../core/trading/strategies/orderflow-liquidity-absorption-033.ts';

const bars = Array.from({ length: 15 }, (_, i) => ({ high: 102 + i, low: 100 + i, close: 101 + i }));
const base = { instrument: 'TEST', timeframe: '5m', bars, quote: { last: 115, bid: 114.8, ask: 115.2 } };

test('STRATEGY-033 opposite-direction heuristic uses volume and muted-change thresholds', () => {
  const result = detectLiquidityAbsorption({ ...base, orderFlow: { tradedVolume: 151, avgVolume: 100, priceChangePct: -0.001 } });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 115.2);
  assert.equal(result.stop, 115.2 - result.atr14 * 0.6);
  assert.equal(result.target, 115.2 + result.atr14 * 0.9);
  assert.equal(result.strength, 0.52);
});

test('STRATEGY-033 rejects thresholds and invalid required inputs', () => {
  const weak = detectLiquidityAbsorption({ ...base, orderFlow: { tradedVolume: 150, avgVolume: 100, priceChangePct: 0.001 } });
  assert.equal(weak.status, 'NO_SIGNAL');
  if (weak.status !== 'NO_SIGNAL') return;
  assert.equal(weak.reason, 'no_absorption_signature');
  const invalid = detectLiquidityAbsorption({ ...base, orderFlow: { tradedVolume: 200, avgVolume: 0, priceChangePct: 0 } });
  assert.equal(invalid.status, 'INSUFFICIENT_DATA');
});
