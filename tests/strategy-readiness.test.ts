import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../adapters/stratagem/strategy-domain.ts';

import { getStrategyDefinition } from '../core/trading/strategies/catalog.ts';

const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
  organization: { organizationId: 'stratagem', positions: [] },
  contextSources: [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Rules', positionIds: [], jurisdictions: [] }],
  countTokens: (text) => text.length,
});

test('strategy maturity reports catalog, integrated, tested and execution capability independently', () => {
  const readiness = runtime.health().strategyCatalog;
  assert.deepEqual(readiness, {
    total: 101,
    cataloged: 101,
    implemented: 101,
    runtimeIntegrated: 101,
    tested: 101,
    validated: 0,
    executionCapable: 0,
    operationallyVerified: 0,
    integrated: 101,
    policyOnly: 0,
    setupGateOnly: 0,
    incomplete: 0,
    notImplemented: 0,
    registeredStrategies: 101,
    executableDetectors: 101,
    surveillanceBoundDetectors: 101,
    runtimeIntegratedDetectors: 101,
    independentlyValidatedDetectors: 0,
    endToEndValidatedDetectors: 0,
    executionCapableStrategies: 0,
    operationallyVerifiedStrategies: 0,
  });
});

test('Elliott Wave classifier is cataloged as a complete integrated strategy', () => {
  assert.equal(getStrategyDefinition('adv_elliott_wave_analysis')?.status, 'INTEGRATED');
});

test('grid trading with order and position management is cataloged as integrated', () => {
  assert.equal(getStrategyDefinition('adv_grid_trading')?.status, 'INTEGRATED');
});

test('DCA execution and position manager is cataloged as integrated', () => {
  assert.equal(getStrategyDefinition('adv_dca')?.status, 'INTEGRATED');
});
