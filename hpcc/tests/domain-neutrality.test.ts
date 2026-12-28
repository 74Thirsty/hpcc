import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../adapters/stratagem/strategy-domain.ts';

const runtimeSource = readFileSync(new URL('../core/application/runtime.ts', import.meta.url), 'utf8');
const organization = {
  organizationId: 'tenant',
  positions: [{ id: 'analyst', departmentId: 'research', parentPositionId: null, jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'] }],
};
const sources = [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'Rules.', positionIds: [], jurisdictions: [] }];

test('canonical runtime has no static dependency on individual strategy detector modules', () => {
  assert.doesNotMatch(runtimeSource, /trading\/strategies\//);
  assert.doesNotMatch(runtimeSource, /detect(?!MarketRegime)[A-Z][A-Za-z]+\(/);
  assert.doesNotMatch(runtimeSource, /strategyId === '/);
});

test('runtime without a strategy domain stays domain-neutral and fails closed', () => {
  const runtime = createHpccRuntime({ organization, contextSources: sources, countTokens: (text) => text.length });
  const catalog = runtime.health().strategyCatalog;
  assert.equal(catalog.total, 0);
  assert.equal(catalog.surveillanceBoundDetectors, 0);
  assert.throws(
    () => runtime.evaluateStrategy('analyst', 'trading:research', 'adv_adaptive_moving_averages', {}),
    /unknown strategy|strategy domain is not configured/,
  );
});

test('Stratagem domain pack supplies all 101 strategy definitions and surveillance contracts', () => {
  const runtime = createHpccRuntime({
    organization, contextSources: sources, countTokens: (text) => text.length,
    strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
  });
  const catalog = runtime.health().strategyCatalog;
  assert.equal(catalog.total, 101);
  assert.equal(catalog.surveillanceBoundDetectors, 101);
  assert.equal(STRATAGEM_STRATEGY_DOMAIN.domainId, 'stratagem-trader');
});
