import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import type { AdaptiveInput, AdaptiveResult } from '../core/trading/strategies/adaptive-moving-averages.ts';

const organization = {
  organizationId: 'stratagem',
  positions: [{ id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'] }],
};
const input: AdaptiveInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length: 60 }, (_, i) => ({ timestamp: i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 100 })),
  quote: { bid: 159, ask: 159.2, observedAt: Date.now(), maxAge: 60_000 },
};

test('canonical runtime dispatches the verified strategy detector by its stable identifier', () => {
  const runtime = createHpccRuntime({
    organization,
    contextSources: [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'No authority bypass.', positionIds: [], jurisdictions: [] }],
    countTokens: (text) => text.length,
  });
  const runtimeWithStrategy = runtime as unknown as {
    evaluateStrategy: (positionId: string, jurisdiction: string, strategyId: string, input: AdaptiveInput) => AdaptiveResult;
  };
  const result = runtimeWithStrategy.evaluateStrategy('strategy-engineer', 'trading:research', 'adv_adaptive_moving_averages', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_adaptive_moving_averages');
});

test('canonical runtime denies strategy dispatch outside the position jurisdiction', () => {
  const runtime = createHpccRuntime({
    organization,
    contextSources: [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'No authority bypass.', positionIds: [], jurisdictions: [] }],
    countTokens: (text) => text.length,
  });
  const runtimeWithStrategy = runtime as unknown as {
    evaluateStrategy: (positionId: string, jurisdiction: string, strategyId: string, input: AdaptiveInput) => AdaptiveResult;
  };
  assert.throws(() => runtimeWithStrategy.evaluateStrategy('strategy-engineer', 'trading:live', 'adv_adaptive_moving_averages', input), /jurisdiction/i);
});
