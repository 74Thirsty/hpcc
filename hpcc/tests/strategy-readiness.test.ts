import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { getStrategyDefinition } from '../core/trading/strategies/catalog.ts';

const runtime = createHpccRuntime({
  organization: { organizationId: 'stratagem', positions: [] },
  contextSources: [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Rules', positionIds: [], jurisdictions: [] }],
  countTokens: (text) => text.length,
});

test('strategy maturity reports catalog, integrated, tested and execution capability independently', () => {
  const readiness = runtime.health().strategyCatalog;
  assert.deepEqual(readiness, {
    total: 101,
    cataloged: 101,
    implemented: 22,
    runtimeIntegrated: 22,
    tested: 22,
    validated: 0,
    executionCapable: 0,
    operationallyVerified: 0,
    integrated: 22,
    policyOnly: 1,
    setupGateOnly: 1,
    incomplete: 1,
    notImplemented: 76,
    registeredStrategies: 101,
    executableDetectors: 22,
    surveillanceBoundDetectors: 3,
    runtimeIntegratedDetectors: 22,
    independentlyValidatedDetectors: 0,
    endToEndValidatedDetectors: 0,
    executionCapableStrategies: 0,
    operationallyVerifiedStrategies: 0,
  });
});

test('Elliott Wave heuristic proxy remains incomplete, not a completed detector', () => {
  assert.equal(getStrategyDefinition('adv_elliott_wave_analysis')?.status, 'INCOMPLETE');
});

test('a grid setup detector is not classified as a complete integrated strategy', () => {
  assert.equal(getStrategyDefinition('adv_grid_trading')?.status, 'SETUP_GATE_ONLY');
});
