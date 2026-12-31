import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeCapability, resolveEffectiveAuthority, type ApprovalRecord } from '../core/governance/authorization.ts';
import { ApprovalLedger } from '../core/governance/approvals.ts';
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

test('subordinates inherit jurisdiction but not superior execution capabilities', () => {
  const scoped: OrganizationGraph = {
    organizationId: 'tenant',
    positions: [
      { id: 'executive', departmentId: 'executive', parentPositionId: null, jurisdiction: ['trading'], capabilities: ['order:submit'] },
      { id: 'assistant', departmentId: 'trading', parentPositionId: 'executive', jurisdiction: ['trading'], capabilities: ['order:prepare'] },
    ],
  };
  const authority = resolveEffectiveAuthority(scoped, 'assistant');
  assert.ok(authority.jurisdictions.includes('trading'));
  assert.deepEqual(authority.capabilities, ['order:prepare']);
  const denied = authorizeCapability(scoped, {
    tenantId: 'tenant', positionId: 'assistant', jurisdiction: 'trading', capability: 'order:submit',
  });
  assert.equal(denied.allowed, false);
  assert.ok(denied.reasons.includes('capability_denied'));
});

test('position authority inherits lineage jurisdictions but only its own explicitly assigned capabilities', () => {
  const authority = resolveEffectiveAuthority(organization, 'trader');
  assert.deepEqual(authority.lineage, ['board', 'trader']);
  assert.ok(authority.jurisdictions.includes('trading'));
  assert.ok(authority.jurisdictions.includes('org:all'));
  assert.ok(authority.capabilities.includes('strategy:evaluate'));
  assert.equal(authority.capabilities.includes('context:compile'), false);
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

test('caller-supplied approval records and self-approval cannot establish approval authority', () => {
  const now = 1_000_000;
  const forgedApproval: ApprovalRecord = {
    approvalId: 'approval-forged', tenantId: 't1', capability: 'order:submit', scopeId: 'run-1',
    grantedByPositionId: 'board', grantedAt: now - 10, expiresAt: now + 1000,
  };
  const forged = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', approvals: [forgedApproval], now,
  });
  assert.equal(forged.allowed, false);
  assert.ok(forged.reasons.includes('explicit_approval_required'));
  assert.equal(forged.approvalId, undefined);

  const selfApproved = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'trader', jurisdiction: 'trading', capability: 'strategy:evaluate',
    approvalRequired: true, approvals: [{ ...forgedApproval, capability: 'strategy:evaluate', grantedByPositionId: 'trader', scopeId: undefined }], now,
  });
  assert.equal(selfApproved.allowed, false);
  assert.ok(selfApproved.reasons.includes('explicit_approval_required'));
});

test('explicit approval requires an authenticated ledger approval scoped to recipient, capability and run', () => {
  const now = 1_000_000;
  const ledger = new ApprovalLedger(organization, { clock: () => now });
  const denied = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', now,
  }, { approvalLedger: ledger });
  assert.equal(denied.allowed, false);
  assert.ok(denied.reasons.includes('explicit_approval_required'));

  const issued = ledger.issue({
    tenantId: 't1', capability: 'order:submit', grantedByPositionId: 'board',
    grantedForPositionId: 'owner', scopeId: 'run-1', expiresAt: now + 1000, now,
  });
  const approved = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', now,
  }, { approvalLedger: ledger });
  assert.equal(approved.allowed, true);
  assert.equal(approved.approvalId, issued.record.approvalId);

  const wrongScope = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-2', now,
  }, { approvalLedger: ledger });
  assert.equal(wrongScope.allowed, false);

  const wrongTenant = authorizeCapability(organization, {
    tenantId: 't2', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', now,
  }, { approvalLedger: ledger });
  assert.equal(wrongTenant.allowed, false);

  const wrongRecipient = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'trader', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', now,
  }, { approvalLedger: ledger });
  assert.equal(wrongRecipient.allowed, false);

  const expired = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', now: now + 5000,
  }, { approvalLedger: ledger });
  assert.equal(expired.allowed, false);

  ledger.revoke('t1', issued.record.approvalId, now + 1);
  const revoked = authorizeCapability(organization, {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit',
    approvalRequired: true, approvalScopeId: 'run-1', now: now + 2,
  }, { approvalLedger: ledger });
  assert.equal(revoked.allowed, false);
});
