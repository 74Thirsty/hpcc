import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeCapability, resolveEffectiveAuthority, type ApprovalRecord } from '../core/governance/authorization.ts';
import type { OrganizationGraph } from '../core/organization/registry.ts';

const organization: OrganizationGraph = {
  organizationId: 'stratagem',
  positions: [
    { id: 'board', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['authority:approve', 'context:compile'] },
    { id: 'owner', departmentId: 'executive', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['owner:command', 'order:submit'] },
    { id: 'trader', departmentId: 'trading', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['strategy:evaluate', 'order:prepare', 'risk:evaluate'] },
    { id: 'engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['hpcc'], capabilities: ['context:compile'] },
  ],
};

test('position authority inherits lineage jurisdictions and capabilities without widening', () => {
  const authority = resolveEffectiveAuthority(organization, 'trader');
  assert.deepEqual(authority.lineage, ['board', 'trader']);
  assert.ok(authority.jurisdictions.includes('trading'));
  assert.ok(authority.jurisdictions.includes('org:all'));
  assert.ok(authority.capabilities.includes('strategy:evaluate'));
  assert.ok(authority.capabilities.includes('context:compile'));
  assert.equal(authority.capabilities.includes('owner:command'), false);
});

test('default deny rejects unknown position, wrong jurisdiction and missing capability', () => {
  const unknown = authorizeCapability(organization, { tenantId: 't1', positionId: 'nobody', jurisdiction: 'trading', capability: 'strategy:evaluate' });
  assert.equal(unknown.allowed, false);
  assert.ok(unknown.reasons.includes('position_unknown'));

  const wrongJurisdiction = authorizeCapability(organization, { tenantId: 't1', positionId: 'engineer', jurisdiction: 'trading', capability: 'context:compile' });
  assert.equal(wrongJurisdiction.allowed, false);
  assert.ok(wrongJurisdiction.reasons.includes('jurisdiction_denied'));

  const missingCapability = authorizeCapability(organization, { tenantId: 't1', positionId: 'trader', jurisdiction: 'trading', capability: 'order:submit' });
  assert.equal(missingCapability.allowed, false);
  assert.ok(missingCapability.reasons.includes('capability_denied'));

  const allowed = authorizeCapability(organization, { tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit' });
  assert.equal(allowed.allowed, true);
  assert.match(allowed.decisionId, /^[a-f0-9]{64}$/);
});

test('explicit approval is required for approval-gated capability and is not inferred from delegation', () => {
  const now = 1_000_000;
  const denied = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', approvals: [], now,
  });
  assert.equal(denied.allowed, false);
  assert.ok(denied.reasons.includes('explicit_approval_required'));

  const validApproval: ApprovalRecord = {
    approvalId: 'approval-1', tenantId: 't1', capability: 'order:submit', scopeId: 'run-1',
    grantedByPositionId: 'board', grantedAt: now - 10, expiresAt: now + 1000,
  };
  const approved = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', approvals: [validApproval], now,
  });
  assert.equal(approved.allowed, true);
  assert.equal(approved.approvalId, 'approval-1');

  const expired = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', now: now + 5000,
    approvals: [{ ...validApproval, expiresAt: now + 100 }],
  });
  assert.equal(expired.allowed, false);

  const wrongScope = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-2', approvals: [validApproval], now,
  });
  assert.equal(wrongScope.allowed, false);

  const selfApproved = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'trader', jurisdiction: 'trading', capability: 'strategy:evaluate',
    approvalRequired: true, approvals: [{ ...validApproval, capability: 'strategy:evaluate', grantedByPositionId: 'trader', scopeId: undefined }], now,
  });
  assert.equal(selfApproved.allowed, false);
  assert.ok(selfApproved.reasons.includes('explicit_approval_required'));
});

test('approvals are tenant isolated and revoked approvals deny', () => {
  const now = 2000;
  const base: ApprovalRecord = {
    approvalId: 'a1', tenantId: 't1', capability: 'order:submit',
    grantedByPositionId: 'board', grantedAt: 1000, expiresAt: 3000,
  };
  const request = {
    tenantId: 't2', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvals: [base], now,
  };
  assert.equal(authorizeCapability(organization, request).allowed, false);
  assert.equal(authorizeCapability(organization, {
    ...request, tenantId: 't1', approvals: [{ ...base, tenantId: 't1', revoked: true }],
  }).allowed, false);
});
