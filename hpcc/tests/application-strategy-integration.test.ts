import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import type { BreakoutInput } from '../core/trading/strategies/breakout-continuation.ts';
import type { AdaptiveInput } from '../core/trading/strategies/adaptive-moving-averages.ts';
import type { DcaInput } from '../core/trading/strategies/dca.ts';

const organization = {
  organizationId: 'stratagem',
  positions: [{ id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'] }],
};
const sources = [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'No authority bypass.', positionIds: [], jurisdictions: [] }];
const adaptiveInput: AdaptiveInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length: 60 }, (_, i) => ({ timestamp: i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 100 })),
  quote: { bid: 159, ask: 159.2, observedAt: Date.now(), maxAge: 60_000 },
};
const breakoutInput: BreakoutInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: [...Array(55).fill(100), 101.2, 101.3, 101.2, 101.3, 101.5].map((close, i) => ({ timestamp: i, high: close + 1, low: close - 1, close, volume: 100 })),
  quote: { bid: 101.4, ask: 101.6, observedAt: Date.now(), maxAge: 60_000 },
};
const dcaInput: DcaInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length: 10 }, (_, i) => ({ timestamp: i, high: 101, low: 99, close: 100, volume: 10 })),
  quote: { bid: 99.9, ask: 100.1, observedAt: Date.now(), maxAge: 60_000 },
};
function runtime() {
  return createHpccRuntime({ organization, contextSources: sources, countTokens: (text) => text.length });
}

test('canonical runtime exposes strategy catalog coverage without counting placeholders as implemented', () => {
  const coverage = runtime().health().strategyCatalog;
  assert.equal(coverage.total, 101);
  assert.equal(coverage.integrated, 2);
  assert.equal(coverage.policyOnly, 1);
  assert.equal(coverage.notImplemented, 98);
});

test('canonical runtime dispatches strategy 001 only through the position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_adaptive_moving_averages', adaptiveInput);
  assert.equal(result.status, 'SIGNAL');
});

test('canonical runtime dispatches strategy 002 only through the position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_breakout_continuation', breakoutInput);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_breakout_continuation');
});

test('canonical runtime dispatches strategy 003 as a non-directional policy result', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_dca', dcaInput);
  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.strategyId, 'adv_dca');
});

test('canonical runtime denies strategy dispatch outside the position jurisdiction', () => {
  assert.throws(() => runtime().evaluateStrategy('strategy-engineer', 'trading:live', 'adv_adaptive_moving_averages', adaptiveInput), /jurisdiction/i);
});

test('canonical runtime denies an unknown strategy id rather than applying a generic detector', () => {
  assert.throws(() => runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'not-registered', adaptiveInput), /unknown strategy/i);
});
