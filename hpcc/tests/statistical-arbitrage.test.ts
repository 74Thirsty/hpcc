import test from 'node:test';
import assert from 'node:assert/strict';
import { detectStatisticalArbitrage } from '../core/trading/strategies/statistical-arbitrage.ts';

test('STRATEGY-045 declines a missing or undersized basket', () => {
  const result = detectStatisticalArbitrage({ instrument: 'TEST', timeframe: '1d', basket: [] });
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'missing_basket');
});

test('STRATEGY-045 explicitly gates baskets until their model is calibrated', () => {
  const result = detectStatisticalArbitrage({ instrument: 'TEST', timeframe: '1d', basket: [{ instrument: 'A' }, { instrument: 'B' }] });
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'stat_arb_basket_model_not_calibrated');
});
