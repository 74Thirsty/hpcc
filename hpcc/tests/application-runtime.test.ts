import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime, createHpccRuntimeFromConfig } from '../core/application/runtime.ts';

const organization = {
  organizationId: 'stratagem',
  positions: [
    { id: 'owner', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['context:read'] },
    { id: 'engineer', departmentId: 'engineering', parentPositionId: 'owner', jurisdiction: ['hpcc'], capabilities: ['context:compile'] },
  ],
};
const sources = [
  { id: 'owner-rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'Preserve owner restrictions.', positionIds: [], jurisdictions: [] },
  { id: 'engineering', version: '2', layer: 2, authority: 'APPROVED' as const, required: false, text: 'Engineering context.', positionIds: ['engineer'], jurisdictions: ['hpcc'] },
];
const tokenCount = (text: string) => text.trim() ? text.trim().split(/\s+/).length : 0;

test('runtime compiles task context only for a registered position and its jurisdiction', () => {
  const runtime = createHpccRuntime({ organization, contextSources: sources, countTokens: tokenCount });
  const result = runtime.compileAssignment({
    id: 'task-1', positionId: 'engineer', jurisdiction: 'hpcc',
    requiredSourceIds: ['engineering'], tokenBudget: 32,
  });
  assert.deepEqual(result.included.map((item) => item.id), ['owner-rules', 'engineering']);
  assert.equal(result.compilerVersion, 'hpcc-context-v1');
  assert.equal(runtime.health().status, 'READY');
});

test('runtime rejects assignment jurisdiction not granted to the registered position', () => {
  const runtime = createHpccRuntime({ organization, contextSources: sources, countTokens: tokenCount });
  assert.throws(() => runtime.compileAssignment({
    id: 'task-2', positionId: 'engineer', jurisdiction: 'trading',
    requiredSourceIds: ['engineering'], tokenBudget: 32,
  }), /jurisdiction/i);
});

test('runtime refuses to initialize an invalid organization graph', () => {
  const invalid = { ...organization, positions: [...organization.positions, { ...organization.positions[1] }] };
  assert.throws(() => createHpccRuntime({ organization: invalid, contextSources: sources, countTokens: tokenCount }), /invalid organization/i);
});

test('runtime bootstraps from a validated configuration envelope', () => {
  const runtime = createHpccRuntimeFromConfig({ tenantId: 'stratagem', organization, contextSources: sources }, tokenCount);
  assert.equal(runtime.health().organizationId, 'stratagem');
});

test('runtime persists the compiled context manifest before reporting the assignment prepared', async () => {
  const writes: Array<{ record: unknown; version: number | null }> = [];
  const stateStore = {
    async save(record: { tenantId: string; namespace: string; id: string; payload: unknown }, expectedVersion: number | null) {
      writes.push({ record, version: expectedVersion });
      return { tenantId: record.tenantId, namespace: record.namespace, id: record.id, payload: record.payload, version: 1 };
    },
  };
  const runtime = createHpccRuntime({ organization, contextSources: sources, countTokens: tokenCount, stateStore });
  const result = await runtime.compileAndPersistAssignment({
    id: 'task-persisted', positionId: 'engineer', jurisdiction: 'hpcc',
    requiredSourceIds: ['engineering'], tokenBudget: 32,
  });
  assert.equal(result.context.included.length, 2);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].version, null);
  assert.equal((writes[0].record as { namespace: string }).namespace, 'assignments');
  assert.equal((writes[0].record as { id: string }).id, 'task-persisted');
});
