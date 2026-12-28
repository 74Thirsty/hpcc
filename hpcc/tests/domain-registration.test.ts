import test from 'node:test';
import assert from 'node:assert/strict';
import { DomainRegistry } from '../core/application/registration.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../adapters/stratagem/strategy-domain.ts';
import { createHpccRuntime } from '../core/application/runtime.ts';

const organization = {
  organizationId: 'tenant',
  positions: [{ id: 'analyst', departmentId: 'research', parentPositionId: null, jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'] }],
};
const contextSources = [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'Rules.', positionIds: [], jurisdictions: [] }];

test('domain registry requires explicit, unique registrations', () => {
  const registry = new DomainRegistry();
  assert.throws(() => registry.register({ domainId: '' }), /non-empty domainId/);
  registry.register({ domainId: 'example' });
  assert.equal(registry.has('example'), true);
  assert.throws(() => registry.register({ domainId: 'example' }), /already registered/);
});

test('runtime composes a registered domain without importing it during HPCC initialization', () => {
  const registry = new DomainRegistry<typeof STRATAGEM_STRATEGY_DOMAIN>();
  registry.register(STRATAGEM_STRATEGY_DOMAIN);
  const runtime = createHpccRuntime({
    organization,
    contextSources,
    countTokens: (text) => text.length,
    domainRegistry: registry,
  });
  assert.equal(runtime.health().strategyCatalog.total, 101);
});

test('unregistered domain capabilities fail closed while HPCC remains initialized', () => {
  const runtime = createHpccRuntime({ organization, contextSources, countTokens: (text) => text.length });
  assert.notEqual(runtime.health().status, 'BLOCKED');
  assert.throws(() => runtime.evaluateStrategy('analyst', 'trading:research', 'missing', {}), /unknown strategy|strategy domain is not configured/);
});
