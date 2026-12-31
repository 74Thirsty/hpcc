import test from 'node:test';
import assert from 'node:assert/strict';
import { createResourceRegistry } from '../core/resources/registry.ts';
import type { ResourceDefinition } from '../core/resources/registry.ts';

const definitions: ResourceDefinition[] = [
  { id: 'mcp:market-data', kind: 'mcp', version: '1', status: 'ACTIVE', positionIds: [], jurisdictions: [], metadata: {} },
  { id: 'tool:research', kind: 'tool', version: '2', status: 'ACTIVE', positionIds: ['analyst'], jurisdictions: ['research'], metadata: {} },
  { id: 'tool:disabled', kind: 'tool', version: '1', status: 'DISABLED', positionIds: [], jurisdictions: [], metadata: {} },
];

test('lists only active resources in the resolved position and jurisdiction scope', () => {
  const registry = createResourceRegistry(definitions);
  assert.deepEqual(registry.list({ positionId: 'analyst', jurisdiction: 'research' }).map((item) => item.id), [
    'mcp:market-data', 'tool:research',
  ]);
});

test('does not discover a restricted resource outside its position or jurisdiction', () => {
  const registry = createResourceRegistry(definitions);
  assert.deepEqual(registry.list({ positionId: 'other', jurisdiction: 'research' }).map((item) => item.id), ['mcp:market-data']);
  assert.deepEqual(registry.list({ positionId: 'analyst', jurisdiction: 'trading' }).map((item) => item.id), ['mcp:market-data']);
});

test('rejects duplicate identifiers rather than selecting an ambiguous registry entry', () => {
  assert.throws(() => createResourceRegistry([definitions[0], definitions[0]]), /duplicate resource id/i);
});

test('rejects malformed status, scope, or resource identifiers', () => {
  assert.throws(() => createResourceRegistry([{ ...definitions[0], status: 'UNKNOWN' as never }]), /invalid resource definition/i);
});

test('resource discovery remains separate from action authorization', () => {
  const registry = createResourceRegistry(definitions);
  assert.equal(typeof registry.list, 'function');
  assert.equal('authorize' in registry, false);
});
