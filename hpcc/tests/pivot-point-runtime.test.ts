import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../adapters/stratagem/strategy-domain.ts';

import type { PivotPointInput } from '../core/trading/strategies/pivot-point-strategies.ts';

const organization = {
  organizationId: 'stratagem',
  positions: [{ id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'] }],
};
const contextSources = [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'No authority bypass.', positionIds: [], jurisdictions: [] }];
const input: PivotPointInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length: 30 }, (_, index) => ({ timestamp: index + 1, high: 101, low: 99, close: 100, volume: 100 }))
    .map((bar, index, bars) => index === 28
      ? { ...bar, high: 102, low: 98 }
      : index === 29 ? { ...bar, high: 101.25, low: 100.75, close: 101 } : bar),
  quote: { bid: 100.9, ask: 101.1, observedAt: Date.now(), maxAge: 60_000 },
};

function runtime() {
  return createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN, organization, contextSources, countTokens: (text) => text.length });
}

test('canonical runtime dispatches STRATEGY-008 by exact ID under position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_pivot_point_strategies', input);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.strategyId, 'adv_pivot_point_strategies');
    assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-008.md');
  }
});

test('canonical runtime denies STRATEGY-008 outside the position jurisdiction', () => {
  assert.throws(() => runtime().evaluateStrategy('strategy-engineer', 'trading:live', 'adv_pivot_point_strategies', input), /jurisdiction/i);
});
