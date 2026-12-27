import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLongCallsPuts } from '../core/trading/strategies/long-calls-puts.ts';

const bars = Array.from({ length: 60 }, (_, i) => ({ timestamp: i, high: 110 + i, low: 90 + i, close: 100 + i, volume: 10 }));

test('STRATEGY-024 emits a directional signal only for aligned price, EMA and RSI', () => {
  const result = detectLongCallsPuts({ instrument: 'XYZ', timeframe: '1h', bars, option: { ask: 2.5 } });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'opt_long_calls_puts');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.optionPremium, 2.5);
  assert.equal(result.stop, result.entry - result.evidence.atr14);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 2);
});

test('STRATEGY-024 declines bars below its 30-bar requirement', () => {
  const result = detectLongCallsPuts({ instrument: 'XYZ', timeframe: '1h', bars: bars.slice(0, 29), option: {} });
  assert.equal(result.status, 'INSUFFICIENT_DATA');
  assert.equal(result.reason, 'required_bars');
});
