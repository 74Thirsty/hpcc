import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCanonicalOrganization } from '../core/organization/canonical.ts';

test('loads the canonical Stratagem organization with all 85 positions', async () => {
  const organization = await loadCanonicalOrganization();
  assert.equal(organization.organizationId, 'stratagem');
  assert.equal(organization.positions.length, 85);
  assert.equal(new Set(organization.positions.map((position) => position.id)).size, 85);
  assert.deepEqual(Object.fromEntries([...new Set(organization.positions.map((position) => position.departmentId))]
    .map((department) => [department, organization.positions.filter((position) => position.departmentId === department).length])), {
    executive: 3, 'accounting-tax': 3, finance: 22, 'marketing-sales': 7, engineering: 26,
    cybersecurity: 7, gaming: 5, publishing: 6, legal: 6,
  });
});

test('canonical hierarchy has one CEO root and no dangling parents', async () => {
  const organization = await loadCanonicalOrganization();
  const roots = organization.positions.filter((position) => position.parentPositionId === null);
  assert.deepEqual(roots.map((position) => position.id), ['ceo']);
  for (const position of organization.positions) {
    assert.notEqual(position.id, 'owner');
    if (position.parentPositionId !== null) assert.ok(organization.positions.some((candidate) => candidate.id === position.parentPositionId));
  }
});
