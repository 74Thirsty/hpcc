import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeSopAction, type SopGatePorts } from '../src/sop-gate.ts';

const request = {
  actorId: 'agent/analyst',
  sopId: 'SOP-READ-01',
  action: { actionClass: 'MARKET_READ', tool: 'market.quote', target: 'tenant/stratagem' },
  nowMs: 1_000,
};

function ports(overrides: Partial<SopGatePorts> = {}): SopGatePorts {
  return {
    identity: { authenticate: async (actorId) => ({ authenticated: true, principalId: actorId }) },
    registry: { loadVerifiedSnapshot: async () => ({
      verified: true,
      revision: 'r1',
      sops: [{ id: 'SOP-READ-01', status: 'APPROVED', validFromMs: 0, validUntilMs: 2_000,
        actionClasses: ['MARKET_READ'], tools: ['market.quote'], prerequisites: ['tenant-bound'] }],
    }) },
    prerequisites: { check: async () => true },
    audit: { append: async () => undefined },
    ...overrides,
  };
}

test('allows only authenticated actor, verified approved SOP, exact scope, and externally verified prerequisites', async () => {
  const decision = await authorizeSopAction(request, ports());
  assert.equal(decision.allowed, true);
  assert.equal(decision.registryRevision, 'r1');
});

test('denies an unverified or unavailable registry snapshot', async () => {
  const decision = await authorizeSopAction(request, ports({
    registry: { loadVerifiedSnapshot: async () => ({ verified: false, revision: 'r1', sops: [] }) },
  }));
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'registry_unverified');
});

test('denies unapproved SOPs and action/tool scope mismatch', async () => {
  const unapproved = await authorizeSopAction(request, ports({
    registry: { loadVerifiedSnapshot: async () => ({ verified: true, revision: 'r1', sops: [
      { id: 'SOP-READ-01', status: 'AWAITING_APPROVAL', validFromMs: 0, validUntilMs: 2_000,
        actionClasses: ['MARKET_READ'], tools: ['market.quote'], prerequisites: [] },
    ] }) },
  }));
  assert.equal(unapproved.reason, 'sop_not_approved');

  const mismatch = await authorizeSopAction(request, ports({
    registry: { loadVerifiedSnapshot: async () => ({ verified: true, revision: 'r1', sops: [
      { id: 'SOP-READ-01', status: 'APPROVED', validFromMs: 0, validUntilMs: 2_000,
        actionClasses: ['MARKET_READ'], tools: ['other.tool'], prerequisites: [] },
    ] }) },
  }));
  assert.equal(mismatch.reason, 'scope_mismatch');
});

test('does not accept caller self-asserted prerequisites', async () => {
  const decision = await authorizeSopAction(request, ports({
    prerequisites: { check: async () => false },
  }));
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'prerequisite_unverified');
});

test('denies if audit persistence fails even when all policy checks pass', async () => {
  const decision = await authorizeSopAction(request, ports({
    audit: { append: async () => { throw new Error('disk unavailable'); } },
  }));
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'audit_unavailable');
});

test('denies invalid/expired scope and unauthenticated principal', async () => {
  const unauthenticated = await authorizeSopAction(request, ports({
    identity: { authenticate: async () => ({ authenticated: false, principalId: null }) },
  }));
  assert.equal(unauthenticated.reason, 'identity_unverified');

  const expired = await authorizeSopAction({ ...request, nowMs: 2_001 }, ports());
  assert.equal(expired.reason, 'sop_expired');
});
