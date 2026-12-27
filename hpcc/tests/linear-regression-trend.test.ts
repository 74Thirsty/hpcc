import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLinearRegressionTrend } from '../core/trading/strategies/linear-regression-trend.ts';

const quote = { bid: 89.9, ask: 90.1, observedAt: 1000, maxAge: 1000 };
const bars = Array.from({ length: 60 }, (_, index) => {
  const close = index < 59 ? 100 + index : 88;
  return { timestamp: index + 1, high: close + 2, low: close - 2, close, volume: 100 };
});

test('STRATEGY-041 signals long when rising regression has price at least 1% below prediction', () => {
  const result = detectLinearRegressionTrend({ instrument: 'TEST', timeframe: '1d', bars, quote }, 1500);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.strategyId, 'quant_linear_regression');
    assert.equal(result.direction, 'LONG');
    assert.ok(Math.abs(result.evidence.predicted - 149.99139784946237) < 1e-9);
    assert.equal(result.stop, result.entry - result.evidence.atr14);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 1.8);
  }
});

test('STRATEGY-041 declines a neutral regression deviation', () => {
  const steady = bars.map((bar, index) => ({ ...bar, close: 100 + index, high: 102 + index, low: 98 + index }));
  const result = detectLinearRegressionTrend({ instrument: 'TEST', timeframe: '1d', bars: steady, quote }, 1500);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'linear_regression_neutral');
});
