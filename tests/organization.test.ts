import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePositionLineage, validateOrganizationGraph } from '../core/organization/registry.ts';

const base = {
  organizationId: 'org-test',
  positions: [
    { id: 'p-root', departmentId: 'dept-a', parentPositionId: null, jurisdiction: ['org:test'], capabilities: ['context:read'] },
    { id: 'p-child', departmentId: 'dept-a', parentPositionId: 'p-root', jurisdiction: ['org:test'], capabilities: ['task:prepare'] },
  ],
};

test('accepts unique positions with an existing parent in the same organization', () => {
  assert.deepEqual(validateOrganizationGraph(base), { valid: true, errors: [] });
});

test('resolves the canonical root-to-position ancestry after registry validation', () => {
  assert.deepEqual(resolvePositionLineage(base, 'p-child').map((position) => position.id), ['p-root', 'p-child']);
});

test('rejects duplicate stable position identifiers', () => {
  const input = { ...base, positions: [...base.positions, { ...base.positions[1] }] };
  assert.equal(validateOrganizationGraph(input).valid, false);
  assert.match(validateOrganizationGraph(input).errors.join(' '), /duplicate position id/i);
});

test('rejects a dangling parent position', () => {
  const input = { ...base, positions: [{ ...base.positions[0], parentPositionId: 'missing' }] };
  assert.match(validateOrganizationGraph(input).errors.join(' '), /unknown parent/i);
});

test('rejects hierarchy cycles', () => {
  const input = { ...base, positions: [
    { ...base.positions[0], parentPositionId: 'p-child' },
    base.positions[1],
  ] };
  assert.match(validateOrganizationGraph(input).errors.join(' '), /cycle/i);
});

test('rejects a missing position jurisdiction instead of deriving authority from task input', () => {
  const input = { ...base, positions: [{ ...base.positions[0], jurisdiction: [] }] };
  assert.match(validateOrganizationGraph(input).errors.join(' '), /jurisdiction/i);
});
