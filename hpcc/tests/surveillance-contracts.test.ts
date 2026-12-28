import test from 'node:test';
import assert from 'node:assert/strict';
import { SurveillanceEngine } from '../core/trading/surveillance.ts';
import { CANONICAL_SURVEILLANCE_CONTRACTS, SOURCE_SPECIFIC_SURVEILLANCE_CONTRACTS } from '../core/trading/strategies/surveillance-registry.ts';
import { STRATEGY_CATALOG } from '../core/trading/strategies/catalog.ts';

test('every catalog strategy has one canonical surveillance contract with unique id', () => {
  const ids = CANONICAL_SURVEILLANCE_CONTRACTS.map((contract) => contract.strategyId);
  assert.equal(ids.length, 101);
  assert.equal(new Set(ids).size, 101);
  assert.deepEqual([...ids].sort(), STRATEGY_CATALOG.map((entry) => entry.id).sort());
});

test('registry contains 101 strategy-specific surveillance contracts and no generic bindings', () => {
  assert.equal(SOURCE_SPECIFIC_SURVEILLANCE_CONTRACTS.length, 101);
  assert.equal(CANONICAL_SURVEILLANCE_CONTRACTS.length - SOURCE_SPECIFIC_SURVEILLANCE_CONTRACTS.length, 0);
});
test('strategy-specific contract routes a source signal into a non-authorizing alert', () => {
  const engine = new SurveillanceEngine({ contracts: CANONICAL_SURVEILLANCE_CONTRACTS, maxEvents: 2 });
  const bars = Array.from({ length: 60 }, (_, i) => {
    const close = i === 59 ? 80 : 100 + (i % 2) * 0.2;
    return { timestamp: i + 1, high: Math.max(close, 100) + 1, low: Math.min(close, 100) - 1, close, volume: 10 };
  });
  const alerts = engine.ingest({
    id: 'mr-candle-1', kind: 'CANDLE', instrument: 'TEST', occurredAt: 1500, receivedAt: 1500,
    payload: {
      timeframe: '1d', bars,
      quote: { bid: 79.9, ask: 80.1, observedAt: 1000, maxAge: 1000 },
    },
  });
  const target = alerts.find((alert) => alert.strategyId === 'quant_mean_reversion_model');
  assert.ok(target, 'expected a mean reversion alert');
  assert.equal(target.executionAuthorized, false);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.reason, 'quant_mean_reversion_model_signal');
});

test('strategy-specific contract declines a neutral candle event without throwing', () => {
  const engine = new SurveillanceEngine({ contracts: CANONICAL_SURVEILLANCE_CONTRACTS, maxEvents: 2 });
  const alerts = engine.ingest({
    id: 'neutral-1', kind: 'CANDLE', instrument: 'TEST', occurredAt: 2000, receivedAt: 2000,
    payload: { timeframe: '1d', bars: [], quote: { bid: 99, ask: 101, observedAt: 2000, maxAge: 1000 } },
  });
  assert.equal(alerts.length, 0);
});
