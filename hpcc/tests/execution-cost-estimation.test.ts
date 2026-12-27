import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateExecutionCost } from '../core/trading/strategies/execution-cost-estimation.ts';

test('STRATEGY-014 estimates spread cost in basis points without a directional signal', () => {
  const result = estimateExecutionCost({ instrument: 'TEST', timeframe: '1m', bars: [{ close: 100 }], quoteQuality: { spread: 0.2, mid: 100 } });
  assert.equal(result.status, 'ESTIMATE');
  assert.equal(result.strategyId, 'micro_execution_cost_estimation');
  assert.equal(result.spread, 0.2);
  assert.equal(result.spreadBps, 20);
  assert.equal('direction' in result, false);
});
