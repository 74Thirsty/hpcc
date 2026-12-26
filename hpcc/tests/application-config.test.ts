import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRuntimeConfig } from '../core/application/config.ts';

const base = {
  tenantId: 'stratagem',
  organization: { organizationId: 'stratagem', positions: [
    { id: 'owner', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['context:read'] },
  ] },
  contextSources: [
    { id: 'owner-rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Owner restrictions apply.', positionIds: [], jurisdictions: [] },
  ],
};

test('accepts a valid runtime configuration and returns a defensive copy', () => {
  const config = parseRuntimeConfig(base);
  assert.equal(config.tenantId, 'stratagem');
  assert.equal(config.organization.positions[0].id, 'owner');
  assert.notEqual(config.organization, base.organization);
});

test('rejects configuration with invalid organization references', () => {
  const invalid = JSON.parse(JSON.stringify(base)) as typeof base;
  (invalid.organization.positions[0] as { parentPositionId: string | null }).parentPositionId = 'missing';
  assert.throws(() => parseRuntimeConfig(invalid), /invalid organization/i);
});

test('rejects non-approved mandatory context at startup', () => {
  const invalid = structuredClone(base);
  invalid.contextSources[0].authority = 'DRAFT';
  assert.throws(() => parseRuntimeConfig(invalid), /mandatory context/i);
});

test('rejects blank tenant or empty required context', () => {
  assert.throws(() => parseRuntimeConfig({ ...base, tenantId: ' ' }), /tenant/i);
  assert.throws(() => parseRuntimeConfig({ ...base, contextSources: [] }), /context/i);
});
