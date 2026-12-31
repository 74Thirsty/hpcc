import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateExecutionCost } from '../core/trading/strategies/execution-cost-estimation.ts';

test('STRATEGY-014 estimates spread cost in basis points without a directional signal', () => {
  const result = estimateExecutionCost({ instrument: 'TEST', timeframe: '1m', bars: [{ close: 100 }], quoteQuality: { spread: 0.2, mid: 100 } });
  assert.equal(result.status, 'ESTIMATE');
  assert.equal(result.strategyId, 'micro_execution_cost_estimation');
  assert.equal(result.strategyVersion, '1.0.0');
  if (result.status !== 'ESTIMATE') return;
  assert.equal(result.spread, 0.2);
  assert.equal(result.price, 100);
  assert.equal(result.spreadBps, 20);
  assert.equal('direction' in result, false);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-014.md');
  assert.equal(result.evidence.spreadBps, 20);
  assert.equal(result.evidence.note, 'Estimator only; not a directional trading signal.');
});

test('STRATEGY-014 derives quote spread/depth metrics and handles missing malformed inputs', () => {
  const derived = estimateExecutionCost({
    instrument: 'TEST', timeframe: '1m', bars: [{ close: 100 }],
    quote: { bid: 99.8, ask: 100.2 },
    orderBook: { bids: [{ size: 60, price: 99.8 }], asks: [{ quantity: 40, price: 100.2 }] },
    trades: [{ size: 5, price: 100 }, { size: 15, price: 100.1 }],
  });
  assert.equal(derived.status, 'ESTIMATE');
  if (derived.status !== 'ESTIMATE') return;
  assert.ok(Math.abs(derived.spread - 0.4) < 1e-9);
  assert.equal(derived.price, 100);
  assert.ok(Math.abs((derived.spreadBps ?? 0) - 40) < 1e-9);
  assert.equal(derived.evidence.bidDepth, 60);
  assert.equal(derived.evidence.askDepth, 40);
  assert.equal(derived.evidence.depthImbalance, 0.2);
  assert.equal(derived.evidence.tradeCount, 2);
  assert.equal(derived.evidence.tradeVolume, 20);

  const missing = estimateExecutionCost({ instrument: 'TEST', timeframe: '1m', bars: [{ close: 100 }] });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.equal(missing.strategyId, 'micro_execution_cost_estimation');
  if (missing.status === 'INSUFFICIENT_DATA') {
    assert.equal(missing.reason, 'missing_quote_cost_inputs');
    assert.deepEqual(missing.missingData, ['spread']);
    assert.equal(missing.evidence.source, 'stratagem:agent/strategies/STRATEGY-014.md');
  }
  const malformed = estimateExecutionCost({ instrument: 'TEST', timeframe: '1m', bars: [{ close: Number.NaN }], quoteQuality: { spread: 0.2 } });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.deepEqual(malformed.missingData, ['mid_or_close']);
});
