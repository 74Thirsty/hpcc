import test from 'node:test';
import assert from 'node:assert/strict';
import { getStrategyDefinition, listStrategyDefinitions } from '../core/trading/strategies/catalog.ts';

test('canonical strategy catalog contains the owner-specified 101 unique entries', () => {
  const catalog = listStrategyDefinitions();
  assert.equal(catalog.length, 101);
  assert.equal(new Set(catalog.map((item) => item.id)).size, 101);
  assert.equal(catalog[0].id, 'adv_adaptive_moving_averages');
});

test('catalog distinguishes integrated source implementations from the unimplemented remainder', () => {
  assert.equal(getStrategyDefinition('adv_adaptive_moving_averages')?.status, 'INTEGRATED');
  assert.equal(getStrategyDefinition('adv_breakout_continuation')?.status, 'INTEGRATED');
  assert.equal(getStrategyDefinition('adv_dca')?.status, 'POLICY_ONLY');
  assert.equal(getStrategyDefinition('adv_elliott_wave_analysis')?.status, 'INCOMPLETE');
  assert.equal(getStrategyDefinition('adv_fibonacci_retracement')?.status, 'INTEGRATED');
  assert.equal(getStrategyDefinition('adv_pivot_point_strategies')?.status, 'INTEGRATED');
  assert.equal(getStrategyDefinition('adv_trend_following')?.status, 'INTEGRATED');
  assert.equal(getStrategyDefinition('adv_turtle_trading')?.status, 'INTEGRATED');
  assert.equal(getStrategyDefinition('adv_grid_trading')?.status, 'SETUP_GATE_ONLY');
});

test('catalog preserves exact source identifiers and provenance instead of inventing entries', () => {
  const definition = getStrategyDefinition('adv_adaptive_moving_averages');
  assert.equal(definition?.sourceDocument, 'agent/strategies/STRATEGY-001.md');
  assert.equal(definition?.sourceImplementationPath, 'agent/scripts/strategy/engines/remaining_strategies.mjs');
  assert.equal(getStrategyDefinition('invented_strategy'), null);
});
