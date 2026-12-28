import test from 'node:test';
import assert from 'node:assert/strict';
import type { OrganizationGraph } from '../core/organization/registry.ts';
import { ApprovalLedger, createApprovalLedger } from '../core/governance/approvals.ts';
import { AuthoritySourceRegistry, effectiveAuthorityFor, type AuthoritySource } from '../core/governance/authority.ts';
import {
  GovernanceConflictError,
  compareGovernanceVersions,
  detectAuthorityConflicts,
  resolveAuthorityConflicts,
  type ConflictCandidate,
} from '../core/governance/conflicts.ts';
import {
  assertJurisdictionGranted,
  authorityCovers,
  isJurisdictionGranted,
  jurisdictionMatches,
  positionScopeMatches,
  resolveJurisdictions,
} from '../core/governance/jurisdiction.ts';
import { PolicyRegistry, type GovernancePolicy } from '../core/governance/policies.ts';
import { RestrictionRegistry, assertRestrictionsAllow } from '../core/governance/restrictions.ts';

const organization: OrganizationGraph = {
  organizationId: 'stratagem',
  positions: [
    { id: 'board', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['authority:approve', 'context:compile'] },
    { id: 'owner', departmentId: 'executive', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['owner:command', 'order:submit', 'diagnostics:read'] },
    { id: 'trader', departmentId: 'trading', parentPositionId: 'owner', jurisdiction: ['trading'], capabilities: ['strategy:evaluate', 'order:prepare', 'risk:evaluate'] },
    { id: 'analyst', departmentId: 'research', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['strategy:evaluate'] },
    { id: 'engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['hpcc'], capabilities: ['context:compile'] },
  ],
};

function makePolicy(overrides: Partial<GovernancePolicy> = {}): GovernancePolicy {
  return {
    id: 'policy-order-submit',
    version: '1.0.0',
    status: 'APPROVED',
    action: 'order.submit',
    capability: 'order:submit',
    requiredCapabilities: ['order:submit'],
    approvalRequired: false,
    ownerPositionId: 'board',
    positionIds: ['owner'],
    jurisdictions: ['trading'],
    description: 'Authorize submission within trading jurisdiction.',
    ...overrides,
  };
}

test('approval ledger issues only from approvers, revokes and filters tenant, recipient and scope', () => {
  const ledger = createApprovalLedger(organization, { clock: () => 1_000 });
  assert.ok(ledger instanceof ApprovalLedger);
  const issued = ledger.issue({
    tenantId: 't1', capability: 'order:submit', grantedByPositionId: 'board',
    grantedForPositionId: 'owner', scopeId: 'run-1', expiresAt: 5_000, now: 1_000,
  });
  assert.match(issued.record.approvalId, /^appr_/);
  assert.equal(issued.grantedForPositionId, 'owner');
  assert.equal(issued.record.grantedAt, 1_000);

  assert.equal(ledger.list('t1').length, 1);
  assert.equal(ledger.list('t2').length, 0);
  assert.equal(ledger.get('t1', issued.record.approvalId)?.record.capability, 'order:submit');
  assert.equal(ledger.get('t2', issued.record.approvalId), null);

  assert.equal(ledger.approvalsFor({
    tenantId: 't1', positionId: 'owner', capability: 'order:submit', scopeId: 'run-1', now: 2_000,
  }).length, 1);
  assert.equal(ledger.approvalsFor({
    tenantId: 't1', positionId: 'owner', capability: 'order:submit', scopeId: 'run-2', now: 2_000,
  }).length, 0);
  assert.equal(ledger.approvalsFor({
    tenantId: 't1', positionId: 'owner', capability: 'order:submit', scopeId: 'run-1', now: 5_000,
  }).length, 0);

  const revoked = ledger.revoke('t1', issued.record.approvalId, 3_000);
  assert.equal(revoked.record.revoked, true);
  assert.equal(ledger.approvalsFor({
    tenantId: 't1', positionId: 'owner', capability: 'order:submit', scopeId: 'run-1', now: 3_001,
  }).length, 0);
  assert.throws(() => ledger.revoke('t2', issued.record.approvalId), /tenant mismatch/);
});

test('approval ledger rejects self-issue, unauthorized approver, bad expiry and duplicates', () => {
  const ledger = new ApprovalLedger(organization);
  assert.throws(() => ledger.issue({
    tenantId: 't1', capability: 'order:submit', grantedByPositionId: 'engineer',
    grantedForPositionId: 'trader',
  }), /authority:approve/);
  assert.throws(() => ledger.issue({
    tenantId: 't1', capability: 'order:submit', grantedByPositionId: 'board',
    grantedForPositionId: 'board',
  }), /self approval/);
  assert.throws(() => ledger.issue({
    tenantId: 't1', capability: 'order:submit', grantedByPositionId: 'board',
    grantedForPositionId: 'owner', expiresAt: 500, now: 1_000,
  }), /future/);
  const issued = ledger.issue({
    tenantId: 't1', capability: 'order:submit', grantedByPositionId: 'board',
    grantedForPositionId: 'owner', approvalId: 'approval-fixed', now: 1_000,
  });
  assert.equal(issued.record.approvalId, 'approval-fixed');
  assert.throws(() => ledger.issue({
    tenantId: 't1', capability: 'order:submit', grantedByPositionId: 'board',
    grantedForPositionId: 'owner', approvalId: 'approval-fixed', now: 2_000,
  }), /duplicate/);
});

test('authority sources inherit position and jurisdiction scope while rejecting unapproved and expired', () => {
  const sources: AuthoritySource[] = [
    {
      id: 'board-rule', version: '1', layer: 0, status: 'APPROVED', ownerPositionId: 'board',
      positionIds: ['board'], jurisdictions: ['org:all'], capabilities: ['context:compile'],
      title: 'Board rule', text: 'Inherited governance rule.',
    },
    {
      id: 'sibling-rule', version: '1', layer: 1, status: 'APPROVED', ownerPositionId: 'engineer',
      positionIds: ['engineer'], jurisdictions: ['hpcc'], capabilities: ['context:compile'],
      title: 'Engineering rule', text: 'Only engineering.',
    },
    {
      id: 'proposed-rule', version: '1', layer: 1, status: 'PROPOSED', ownerPositionId: 'board',
      positionIds: [], jurisdictions: [], capabilities: ['context:compile'],
      title: 'Proposed', text: 'Not approved.',
    },
    {
      id: 'expired-rule', version: '1', layer: 1, status: 'APPROVED', ownerPositionId: 'board',
      positionIds: [], jurisdictions: [], capabilities: ['context:compile'],
      title: 'Expired', text: 'Expired.', expiresAt: 1_000,
    },
  ];
  const registry = new AuthoritySourceRegistry(sources);
  const resolution = registry.resolve({ organization, positionId: 'trader', jurisdiction: 'trading', now: 2_000 });
  assert.deepEqual(resolution.sources.map((source) => source.id), ['board-rule']);
  assert.ok(resolution.excluded.some((item) => item.sourceId === 'sibling-rule' && item.reason === 'out-of-scope'));
  assert.ok(resolution.excluded.some((item) => item.sourceId === 'proposed-rule' && item.reason === 'not-approved'));
  assert.ok(resolution.excluded.some((item) => item.sourceId === 'expired-rule' && item.reason === 'expired'));
  assert.equal(resolution.lineage.at(-1), 'trader');

  assert.throws(() => registry.resolve({ organization, positionId: 'trader', jurisdiction: 'hpcc', now: 2_000 }), /not granted/);
  assert.equal(registry.get('board-rule')?.title, 'Board rule');
  assert.equal(effectiveAuthorityFor(organization, 'trader').positionId, 'trader');
});

test('authority conflicts resolve by precedence and fail closed when equal', () => {
  const left: ConflictCandidate = { id: 'a', version: '1', layer: 0, digest: 'd1', topic: 'trading' };
  const right: ConflictCandidate = { id: 'b', version: '9', layer: 1, digest: 'd2', topic: 'trading' };
  assert.ok(compareGovernanceVersions('1.10', '1.2') > 0);
  const resolved = resolveAuthorityConflicts([right, left]);
  assert.deepEqual(resolved.selected.map((item) => item.id), ['a']);
  assert.equal(resolved.resolutions[0].rule, 'authority-precedence');

  const superseded = resolveAuthorityConflicts([
    { id: 'old', version: '1', layer: 0, digest: 'x', conflictsWith: ['new'] },
    { id: 'new', version: '2', layer: 0, digest: 'y', conflictsWith: ['old'] },
  ]);
  assert.deepEqual(superseded.selected.map((item) => item.id), ['new']);
  assert.equal(superseded.resolutions[0].rule, 'explicit-supersession');

  assert.deepEqual(detectAuthorityConflicts([left, right]).unresolved.length, 0);
  const equal = [
    { id: 'a', version: '1', layer: 0, digest: 'd1', topic: 'trading' },
    { id: 'b', version: '1', layer: 0, digest: 'd2', topic: 'trading' },
  ];
  assert.equal(detectAuthorityConflicts(equal).unresolved.length, 1);
  assert.throws(() => resolveAuthorityConflicts(equal), GovernanceConflictError);
  assert.throws(() => new AuthoritySourceRegistry([
    {
      id: 'one', version: '1', layer: 1, status: 'APPROVED', ownerPositionId: 'board',
      positionIds: [], jurisdictions: [], capabilities: [], title: 'One', text: 'One', topic: 'shared',
    },
    {
      id: 'two', version: '1', layer: 1, status: 'APPROVED', ownerPositionId: 'board',
      positionIds: [], jurisdictions: [], capabilities: [], title: 'Two', text: 'Two', topic: 'shared',
    },
  ]).resolve({ organization, positionId: 'owner', jurisdiction: 'trading', now: 1_000 }), GovernanceConflictError);
});

test('jurisdiction helpers enforce inherited scope and sibling position isolation', () => {
  assert.deepEqual(resolveJurisdictions(organization, 'trader'), ['org:all', 'trading']);
  assert.equal(isJurisdictionGranted(organization, 'engineer', 'hpcc'), true);
  assert.equal(isJurisdictionGranted(organization, 'engineer', 'trading'), false);
  assert.equal(isJurisdictionGranted(organization, 'missing', 'trading'), false);
  assert.throws(() => assertJurisdictionGranted(organization, 'engineer', 'trading'), /not granted/);
  assert.equal(jurisdictionMatches(undefined, 'trading'), true);
  assert.equal(jurisdictionMatches([], 'trading'), true);
  assert.equal(jurisdictionMatches(['trading'], 'trading'), true);
  assert.equal(jurisdictionMatches(['hpcc'], 'trading'), false);
  assert.deepEqual(positionScopeMatches(organization, 'trader', ['board']), { applicable: true, inherited: true });
  assert.deepEqual(positionScopeMatches(organization, 'trader', ['trader']), { applicable: true, inherited: false });
  assert.deepEqual(positionScopeMatches(organization, 'engineer', ['board']), { applicable: false, inherited: false });
  const ownerAuthority = effectiveAuthorityFor(organization, 'owner');
  assert.equal(authorityCovers(ownerAuthority, 'order:submit', 'trading'), true);
  assert.equal(authorityCovers(ownerAuthority, 'order:submit', 'hpcc'), false);
});

test('approved restrictions deny matching capability with inherited scope while ignoring inactive rules', () => {
  const registry = new RestrictionRegistry([
    {
      id: 'restrict-order-submit', version: '1', status: 'APPROVED', ownerPositionId: 'board',
      positionIds: ['owner'], jurisdictions: ['trading'], capabilities: ['order:submit'],
      reason: 'Owner approval required for order submission.',
    },
    {
      id: 'proposed-restriction', version: '1', status: 'PROPOSED', ownerPositionId: 'board',
      positionIds: [], jurisdictions: [], capabilities: ['*'], reason: 'Not active.',
    },
  ]);
  const denied = registry.evaluate({
    organization, positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit', now: 1_000,
  });
  assert.equal(denied.allowed, false);
  assert.deepEqual(denied.matches.map((match) => match.restrictionId), ['restrict-order-submit']);
  assert.equal(denied.matches[0].inherited, false);
  assert.throws(() => assertRestrictionsAllow(registry, {
    organization, positionId: 'owner', jurisdiction: 'trading', capability: 'order:submit', now: 1_000,
  }), /restricted/);

  const inherited = registry.evaluate({
    organization, positionId: 'trader', jurisdiction: 'trading', capability: 'order:submit', now: 1_000,
  });
  assert.equal(inherited.allowed, false);
  assert.equal(inherited.matches[0].inherited, true);

  const unaffected = registry.evaluate({
    organization, positionId: 'engineer', jurisdiction: 'hpcc', capability: 'context:compile', now: 1_000,
  });
  assert.equal(unaffected.allowed, true);
  assert.equal(registry.list().length, 2);
  assert.equal(registry.get('restrict-order-submit')?.reason, 'Owner approval required for order submission.');
});

test('policy registry evaluates approved policy, required capabilities and explicit approvals', () => {
  const registry = new PolicyRegistry([makePolicy()]);
  const allowed = registry.evaluate({
    organization, tenantId: 't1', positionId: 'owner', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit', now: 1_000,
  });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.policyId, 'policy-order-submit');
  assert.match(allowed.decisionId ?? '', /^[a-f0-9]{64}$/);

  const missingPolicy = registry.evaluate({
    organization, tenantId: 't1', positionId: 'owner', jurisdiction: 'trading',
    action: 'diagnostics.collect', capability: 'diagnostics:read', now: 1_000,
  });
  assert.equal(missingPolicy.allowed, false);
  assert.ok(missingPolicy.reasons.includes('no_applicable_policy'));

  const widePolicy = new PolicyRegistry([makePolicy({ id: 'policy-wide', positionIds: [] })]);
  const missingCapability = widePolicy.evaluate({
    organization, tenantId: 't1', positionId: 'analyst', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit', now: 1_000,
  });
  assert.equal(missingCapability.allowed, false);
  assert.ok(missingCapability.reasons.some((reason) => reason.startsWith('required_capability_denied')));
  assert.ok(missingCapability.reasons.includes('capability_denied'));

  const approvalPolicy = new PolicyRegistry([makePolicy({ id: 'policy-approval', approvalRequired: true })]);
  const unapproved = approvalPolicy.evaluate({
    organization, tenantId: 't1', positionId: 'owner', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit', approvalScopeId: 'run-1', now: 2_000,
  });
  assert.equal(unapproved.allowed, false);
  assert.ok(unapproved.reasons.includes('explicit_approval_required'));

  const ledger = new ApprovalLedger(organization);
  const issued = ledger.issue({
    tenantId: 't1', capability: 'order:submit', grantedByPositionId: 'board',
    grantedForPositionId: 'owner', scopeId: 'run-1', expiresAt: 5_000, now: 1_000,
  });
  const forged = approvalPolicy.evaluate({
    organization, tenantId: 't1', positionId: 'owner', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit', approvalScopeId: 'run-1',
    approvals: [issued.record], now: 2_000,
  });
  assert.equal(forged.allowed, false);
  assert.ok(forged.reasons.includes('explicit_approval_required'));

  const approved = approvalPolicy.evaluate({
    organization, tenantId: 't1', positionId: 'owner', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit', approvalScopeId: 'run-1', now: 2_000,
  }, { approvalLedger: ledger });
  assert.equal(approved.allowed, true);
  assert.equal(approved.approvalId, issued.record.approvalId);
});

test('policy conflicts fail closed and expired, proposed or out-of-scope policies are ignored', () => {
  const conflicting = new PolicyRegistry([
    makePolicy({ id: 'policy-a', topic: 'submission', requiredCapabilities: ['order:submit'] }),
    makePolicy({ id: 'policy-b', topic: 'submission', requiredCapabilities: ['order:prepare'] }),
  ]);
  const result = conflicting.evaluate({
    organization, tenantId: 't1', positionId: 'owner', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit', now: 1_000,
  });
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes('policy_conflict'));

  const inactive = new PolicyRegistry([
    makePolicy({ id: 'proposed', status: 'PROPOSED' }),
    makePolicy({ id: 'expired', expiresAt: 500, ownerPositionId: 'board' }),
    makePolicy({ id: 'other-scope', positionIds: ['engineer'], jurisdictions: ['hpcc'] }),
  ]);
  const denied = inactive.evaluate({
    organization, tenantId: 't1', positionId: 'owner', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit', now: 1_000,
  });
  assert.equal(denied.allowed, false);
  assert.ok(denied.reasons.includes('no_applicable_policy'));
  assert.equal(inactive.list().length, 3);
});
