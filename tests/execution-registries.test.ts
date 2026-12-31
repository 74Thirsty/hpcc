import test from 'node:test';
import assert from 'node:assert/strict';
import type { OrganizationGraph } from '../core/organization/registry.ts';
import { ApprovalLedger } from '../core/governance/approvals.ts';
import { PolicyRegistry, type GovernancePolicy } from '../core/governance/policies.ts';
import { RestrictionRegistry } from '../core/governance/restrictions.ts';
import { DelegationRegistry, authorizeDelegation } from '../core/execution/delegation.ts';
import { CapabilityDispatcher, type CapabilityHandler, type DispatchAuditEvent, type DispatchRequest } from '../core/execution/dispatcher.ts';
import { WorkflowRecoveryCoordinator } from '../core/execution/recovery.ts';
import { createCanonicalWorkflowSystem } from '../core/execution/pipelines.ts';
import { InMemoryWorkflowRunRepository, createWorkflowRun } from '../core/execution/state.ts';
import { WorkflowScheduler } from '../core/execution/scheduler.ts';
import { WorkflowExecutor, type StepHandler } from '../core/execution/executor.ts';
import { createAssetRegistry, type AssetDefinition } from '../core/resources/assets.ts';
import { createBrokerIndex, type BrokerDefinition } from '../core/resources/brokers.ts';
import { createMcpRegistry, type McpServerDefinition, type McpToolDefinition } from '../core/resources/mcp.ts';
import { createResourceRegistry } from '../core/resources/registry.ts';
import { createHpccRuntime } from '../core/application/runtime.ts';

const organization: OrganizationGraph = {
  organizationId: 'stratagem',
  positions: [
    { id: 'board', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['authority:approve'] },
    { id: 'owner', departmentId: 'executive', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['owner:command', 'order:submit', 'strategy:evaluate', 'context:compile'] },
    { id: 'trader', departmentId: 'trading', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['strategy:evaluate', 'order:prepare'] },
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
    description: 'Authorize order submission.',
    ...overrides,
  };
}

const asset: AssetDefinition = {
  id: 'AAPL', assetClass: 'equities', identifiers: { ticker: 'AAPL' }, venues: ['NASDAQ'],
  brokerIds: ['broker-test'], marketHours: ['regular'], restrictions: [], minimumOrder: { quantity: 1 },
  liquidity: { tier: 'high' }, dataSources: ['market'], compatibleStrategyIds: [], version: 1,
};

const broker: BrokerDefinition = {
  id: 'broker-test', name: 'Test Broker', status: 'VERIFIED_TEST', assetClasses: ['equities'],
  orderTypes: ['MARKET', 'LIMIT'], capabilities: ['order:submit'], accountTypes: ['margin'],
  apiAvailable: true, mcpServerIds: ['mcp-test'], fees: { perTrade: 1 }, spreadConsiderations: ['low'],
  fractionalTrading: false, minimumOrders: { equities: 1 }, tradingHours: ['regular'], settlement: ['T+1'],
  restrictions: [], authentication: { mode: 'oauth', credentialReference: 'vault://broker' }, version: 1,
};

const mcpServer: McpServerDefinition = {
  id: 'mcp-test', purpose: 'Order routing test server',
  connection: { method: 'https', endpoint: 'https://mcp.example.test/rpc' },
  authentication: { required: false, method: 'none' }, available: true, health: 'HEALTHY',
  verification: 'TEST_VERIFIED', rateLimit: { perMinute: 60 }, cost: { unit: 'call', amount: 0 }, version: 1,
};

const mcpTool: McpToolDefinition = {
  id: 'mcp-tool-order', serverId: 'mcp-test', name: 'submit_order', description: 'Submit test order',
  inputSchema: { type: 'object' }, outputSchema: { type: 'object' },
  operationalCapabilities: ['order:submit'], allowedPositionIds: ['owner'],
  classification: 'FINANCIAL_SIDE_EFFECT', sideEffects: ['places_order'], version: 1,
};

test('delegation narrows authority, denies widening, and tracks expiry, revocation and revalidation', () => {
  const allowed = authorizeDelegation(organization, {
    fromPositionId: 'owner', toPositionId: 'trader',
    capabilities: ['strategy:evaluate'], jurisdictions: ['trading'],
  });
  assert.equal(allowed.allowed, true);

  const wideningCapability = authorizeDelegation(organization, {
    fromPositionId: 'owner', toPositionId: 'trader',
    capabilities: ['order:submit'], jurisdictions: ['trading'],
  });
  assert.equal(wideningCapability.allowed, false);
  assert.ok(wideningCapability.reasons.includes('recipient_capability_denied:order:submit'));

  const wideningJurisdiction = authorizeDelegation(organization, {
    fromPositionId: 'engineer', toPositionId: 'trader',
    capabilities: ['context:compile'], jurisdictions: ['trading'],
  });
  assert.equal(wideningJurisdiction.allowed, false);
  assert.ok(wideningJurisdiction.reasons.includes('source_jurisdiction_denied:trading'));

  const self = authorizeDelegation(organization, {
    fromPositionId: 'owner', toPositionId: 'owner',
    capabilities: ['strategy:evaluate'], jurisdictions: ['trading'],
  });
  assert.equal(self.allowed, false);
  assert.ok(self.reasons.includes('invalid_delegation_request'));

  const registry = new DelegationRegistry(organization, { clock: () => 1_000 });
  const grant = registry.issue({
    id: 'deleg-1', tenantId: 't1', fromPositionId: 'owner', toPositionId: 'trader',
    capabilities: ['strategy:evaluate'], jurisdictions: ['trading'],
    reason: 'Temporary evaluation support', expiresAt: 5_000, now: 1_000,
  });
  assert.equal(grant.status, 'ACTIVE');
  assert.equal(registry.list('t1', {}, 2_000).length, 1);
  assert.equal(registry.list('t2', {}, 2_000).length, 0);

  const active = registry.check({
    tenantId: 't1', fromPositionId: 'owner', toPositionId: 'trader',
    capability: 'strategy:evaluate', jurisdiction: 'trading', now: 2_000,
  });
  assert.equal(active.allowed, true);
  assert.equal(active.grantId, 'deleg-1');

  const expired = registry.check({
    tenantId: 't1', fromPositionId: 'owner', toPositionId: 'trader',
    capability: 'strategy:evaluate', jurisdiction: 'trading', now: 6_000,
  });
  assert.equal(expired.allowed, false);
  assert.deepEqual(expired.reasons, ['delegation_expired']);

  const unknownCapability = registry.check({
    tenantId: 't1', fromPositionId: 'owner', toPositionId: 'trader',
    capability: 'order:submit', jurisdiction: 'trading', now: 2_000,
  });
  assert.deepEqual(unknownCapability.reasons, ['delegation_not_found']);

  registry.revoke('t1', 'deleg-1', 'completed', 3_000);
  const revoked = registry.check({
    tenantId: 't1', fromPositionId: 'owner', toPositionId: 'trader',
    capability: 'strategy:evaluate', jurisdiction: 'trading', now: 3_500,
  });
  assert.deepEqual(revoked.reasons, ['delegation_revoked']);
  assert.throws(() => registry.revoke('t1', 'deleg-1'), /already revoked/);
});

test('delegation revalidates against current organization authority after issue', () => {
  const mutable: OrganizationGraph = structuredClone(organization);
  const registry = new DelegationRegistry(mutable, { clock: () => 1_000 });
  registry.issue({
    id: 'deleg-recheck', tenantId: 't1', fromPositionId: 'owner', toPositionId: 'trader',
    capabilities: ['strategy:evaluate'], jurisdictions: ['trading'],
    reason: 'Temporary support', expiresAt: 10_000, now: 1_000,
  });
  const trader = mutable.positions.find((position) => position.id === 'trader')!;
  trader.capabilities = trader.capabilities.filter((capability) => capability !== 'strategy:evaluate');
  const denied = registry.check({
    tenantId: 't1', fromPositionId: 'owner', toPositionId: 'trader',
    capability: 'strategy:evaluate', jurisdiction: 'trading', now: 2_000,
  });
  assert.equal(denied.allowed, false);
  assert.ok(denied.reasons.includes('delegation_no_longer_within_authority'));
});

function makeDispatcher(overrides: {
  handlers?: Record<string, CapabilityHandler>;
  policies?: PolicyRegistry;
  restrictions?: RestrictionRegistry;
  approvals?: ApprovalLedger;
  assets?: ReturnType<typeof createAssetRegistry>;
  brokers?: ReturnType<typeof createBrokerIndex>;
  mcp?: ReturnType<typeof createMcpRegistry>;
  resources?: ReturnType<typeof createResourceRegistry>;
} = {}) {
  const system = createCanonicalWorkflowSystem();
  const audit: DispatchAuditEvent[] = [];
  const calls: DispatchRequest[] = [];
  const handlers: Record<string, CapabilityHandler> = {
    'order.submit': (context) => {
      calls.push(context.request);
      return { accepted: true, tool: context.mcpTool?.id ?? null };
    },
    ...(overrides.handlers ?? {}),
  };
  const dispatcher = new CapabilityDispatcher({
    organization,
    sops: system.sops,
    handlers,
    ...(overrides.policies === undefined ? {} : { policies: overrides.policies }),
    ...(overrides.restrictions === undefined ? {} : { restrictions: overrides.restrictions }),
    ...(overrides.approvals === undefined ? {} : { approvals: overrides.approvals }),
    ...(overrides.assets === undefined ? {} : { assets: overrides.assets }),
    ...(overrides.brokers === undefined ? {} : { brokers: overrides.brokers }),
    ...(overrides.mcp === undefined ? {} : { mcp: overrides.mcp }),
    ...(overrides.resources === undefined ? {} : { resources: overrides.resources }),
    requirePolicy: overrides.policies !== undefined,
    audit: (event) => audit.push(event),
  });
  return { dispatcher, audit, calls };
}

function dispatchRequest(overrides: Partial<DispatchRequest> = {}): DispatchRequest {
  return {
    tenantId: 't1', positionId: 'owner', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit', now: 1_000,
    ...overrides,
  };
}

test('capability dispatcher default-denies unknown SOP, mismatched capability, missing handler and unauthorized position', async () => {
  const { dispatcher, audit, calls } = makeDispatcher();
  const unknown = await dispatcher.dispatch(dispatchRequest({ action: 'unknown.action' }));
  assert.equal(unknown.allowed, false);
  assert.deepEqual(unknown.reasons, ['unknown_sop']);

  const mismatch = await dispatcher.dispatch(dispatchRequest({ capability: 'strategy:evaluate' }));
  assert.equal(mismatch.allowed, false);
  assert.deepEqual(mismatch.reasons, ['capability_not_in_sop']);

  const unauthorized = await dispatcher.dispatch(dispatchRequest({ positionId: 'trader' }));
  assert.equal(unauthorized.allowed, false);
  assert.ok(unauthorized.reasons.includes('capability_denied'));

  const wrongJurisdiction = await dispatcher.dispatch(dispatchRequest({ positionId: 'engineer', jurisdiction: 'hpcc' }));
  assert.equal(wrongJurisdiction.allowed, false);
  assert.ok(wrongJurisdiction.reasons.length > 0);

  const noHandler = makeDispatcher({ handlers: { 'order.submit': undefined as never } });
  const missing = await noHandler.dispatcher.dispatch(dispatchRequest());
  assert.equal(missing.allowed, false);
  assert.deepEqual(missing.reasons, ['handler_not_registered']);

  assert.equal(calls.length, 0);
  assert.ok(audit.every((event) => event.allowed === false && event.outcome === 'DENIED'));
  assert.equal(dispatcher.listAudit().length, audit.length);
});

test('canonical runtime production profile rejects missing mandatory governance registries', () => {
  assert.throws(() => createHpccRuntime({
    tenantId: 't1', organization,
    contextSources: [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'Mandatory governance.', positionIds: [], jurisdictions: [] }],
    countTokens: (text) => text.length,
    executionProfile: 'production',
  }), /production dispatcher requires policy registry/);
});

test('production execution profile refuses to initialize without mandatory policy and restriction registries', () => {
  const system = createCanonicalWorkflowSystem();
  const handlers: Record<string, CapabilityHandler> = { 'order.submit': () => ({ accepted: true }) };
  assert.throws(() => new CapabilityDispatcher({
    organization, sops: system.sops, handlers, executionProfile: 'production',
  }), /production dispatcher requires policy registry/);
  assert.throws(() => new CapabilityDispatcher({
    organization, sops: system.sops, handlers, policies: new PolicyRegistry([makePolicy()]),
    executionProfile: 'production',
  }), /production dispatcher requires restriction registry/);
  assert.doesNotThrow(() => new CapabilityDispatcher({
    organization, sops: system.sops, handlers, policies: new PolicyRegistry([makePolicy()]),
    restrictions: new RestrictionRegistry([]), executionProfile: 'production',
  }));
});

test('capability dispatcher rejects caller-supplied approval records without ledger verification', async () => {
  const policies = new PolicyRegistry([makePolicy()]);
  const system = makeDispatcher({ policies });
  const forgedApproval = {
    approvalId: 'forged-approval', tenantId: 't1', capability: 'order:submit',
    grantedByPositionId: 'board', grantedAt: 900, expiresAt: 2_000,
  };
  const result = await system.dispatcher.dispatch(dispatchRequest({
    approvalRequired: true,
    approvals: [forgedApproval],
  }));
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes('explicit_approval_required'));
  assert.equal(system.calls.length, 0);
});

test('capability dispatcher enforces policy and restrictions and audits successful handler dispatch', async () => {
  const policies = new PolicyRegistry([makePolicy()]);
  const allowed = makeDispatcher({ policies });
  const result = await allowed.dispatcher.dispatch(dispatchRequest());
  assert.equal(result.allowed, true);
  assert.equal(result.completed, true);
  assert.equal(result.policy?.policyId, 'policy-order-submit');
  assert.deepEqual(result.output, { accepted: true, tool: null });
  assert.equal(allowed.calls.length, 1);
  assert.equal(allowed.audit.at(-1)?.outcome, 'COMPLETED');
  assert.match(allowed.audit.at(-1)?.resultDigest ?? '', /^[a-f0-9]{64}$/);

  const restricted = new RestrictionRegistry([{
    id: 'restrict-1', version: '1', status: 'APPROVED', ownerPositionId: 'board',
    positionIds: ['owner'], jurisdictions: ['trading'], capabilities: ['order:submit'],
    reason: 'Submission paused by owner restriction.',
  }]);
  const denied = await makeDispatcher({ policies, restrictions: restricted }).dispatcher.dispatch(dispatchRequest());
  assert.equal(denied.allowed, false);
  assert.ok(denied.reasons.includes('restricted_by_governance'));
  assert.ok(denied.reasons.includes('restriction:restrict-1'));

  const failing = makeDispatcher({
    policies,
    handlers: {
      'order.submit': () => { throw new Error('broker unavailable'); },
    },
  });
  const failed = await failing.dispatcher.dispatch(dispatchRequest());
  assert.equal(failed.allowed, true);
  assert.equal(failed.completed, false);
  assert.equal(failed.error, 'broker unavailable');
  assert.equal(failing.audit.at(-1)?.outcome, 'FAILED');
  await assert.rejects(() => failing.dispatcher.dispatchOrThrow(dispatchRequest()), /dispatch failed/);
});

test('capability dispatcher validates asset, broker, MCP tool and generic resource scope before execution', async () => {
  const assets = createAssetRegistry([asset]);
  const brokers = createBrokerIndex([broker]);
  const policies = new PolicyRegistry([makePolicy()]);

  const missingAsset = await makeDispatcher({ policies, assets, brokers })
    .dispatcher.dispatch(dispatchRequest({ resource: { kind: 'asset', id: 'MSFT' } }));
  assert.equal(missingAsset.allowed, false);
  assert.ok(missingAsset.reasons.includes('asset_not_found'));

  const validAsset = await makeDispatcher({ policies, assets, brokers })
    .dispatcher.dispatch(dispatchRequest({ resource: { kind: 'asset', id: 'AAPL' } }));
  assert.equal(validAsset.allowed, true);
  assert.equal(validAsset.resource?.id, 'AAPL');

  const unverifiedBroker = createBrokerIndex([{ ...broker, status: 'UNVERIFIED', apiAvailable: false }]);
  const missingBroker = await makeDispatcher({ policies, assets, brokers: unverifiedBroker })
    .dispatcher.dispatch(dispatchRequest({ resource: { kind: 'broker', id: 'broker-test' } }));
  assert.equal(missingBroker.allowed, false);
  assert.ok(missingBroker.reasons.includes('broker_not_verified'));

  const verifiedBroker = await makeDispatcher({ policies, assets, brokers })
    .dispatcher.dispatch(dispatchRequest({ resource: { kind: 'broker', id: 'broker-test', requireVerified: true } }));
  assert.equal(verifiedBroker.allowed, true);

  const ledger = new ApprovalLedger(organization);
  ledger.issue({
    tenantId: 't1', capability: 'order:submit', grantedByPositionId: 'board',
    grantedForPositionId: 'owner', now: 500,
  });
  const mcp = createMcpRegistry([mcpServer], [mcpTool]);
  const unapprovedMcp = await makeDispatcher({ policies, assets, brokers, mcp })
    .dispatcher.dispatch(dispatchRequest({ resource: { kind: 'mcp', id: 'mcp-tool-order' } }));
  assert.equal(unapprovedMcp.allowed, false);
  assert.ok(unapprovedMcp.reasons.includes('explicit_approval_required'));

  const approvedMcp = await makeDispatcher({ policies, assets, brokers, mcp, approvals: ledger })
    .dispatcher.dispatch(dispatchRequest({ resource: { kind: 'tool', id: 'mcp-tool-order' } }));
  assert.equal(approvedMcp.allowed, true);
  assert.equal((approvedMcp.output as { tool: string | null }).tool, 'mcp-tool-order');

  const resources = createResourceRegistry([{
    id: 'res-1', kind: 'tool', version: 'v1', status: 'ACTIVE',
    positionIds: ['owner'], jurisdictions: ['trading'], metadata: { scope: 'test' },
  }, {
    id: 'res-disabled', kind: 'tool', version: 'v1', status: 'DISABLED',
    positionIds: [], jurisdictions: [], metadata: {},
  }]);
  const inScope = await makeDispatcher({ policies, resources })
    .dispatcher.dispatch(dispatchRequest({ resource: { kind: 'resource', id: 'res-1' } }));
  assert.equal(inScope.allowed, true);
  const outOfScope = await makeDispatcher({ policies, resources })
    .dispatcher.dispatch(dispatchRequest({ resource: { kind: 'resource', id: 'res-disabled' } }));
  assert.equal(outOfScope.allowed, false);
  assert.ok(outOfScope.reasons.includes('resource_not_available_in_scope'));
});

const contextHandlers: Record<string, StepHandler> = {
  'context.compile:resolve_scope': async () => ({ output: { scoped: true } }),
  'context.compile:compile_context': async () => ({ output: { compiled: true } }),
  'context.compile:persist_manifest': async () => ({ output: { manifest: 'm1' } }),
  'context.compile:return_context': async () => ({ output: { returned: true } }),
};

function makeRecoveryRuntime(repository: InMemoryWorkflowRunRepository, options: { staleAfterMs?: number; maxRecover?: number } = {}) {
  return createHpccRuntime({
    tenantId: 'stratagem', organization,
    contextSources: [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Rules', positionIds: [], jurisdictions: [] }],
    countTokens: (text) => text.length,
    workflowRepository: repository,
    workflowHandlers: contextHandlers,
    recovery: options,
  });
}

test('workflow recovery resumes paused checkpoints and preserves preemption ordering', async () => {
  const system = createCanonicalWorkflowSystem();
  const repository = new InMemoryWorkflowRunRepository();
  const definition = system.workflows.getOrThrow('wf_context_compile');
  const paused = createWorkflowRun({
    runId: 'run-paused', tenantId: 'stratagem', definition, positionId: 'owner',
    jurisdiction: 'trading', input: { assignmentId: 'a1' }, now: 1_000,
  });
  paused.status = 'PAUSED';
  paused.currentStepIndex = 1;
  paused.stepResults = {
    resolve_scope: { stepId: 'resolve_scope', status: 'COMPLETED', attempts: 1, startedAt: 900, completedAt: 950, output: { scoped: true } },
  };
  await repository.save(paused, null);

  const preempted = createWorkflowRun({
    runId: 'run-preempted', tenantId: 'stratagem', definition, positionId: 'owner',
    jurisdiction: 'trading', input: {}, now: 1_000,
  });
  preempted.status = 'PAUSED';
  preempted.preemptedBy = 'owner-run-active';
  await repository.save(preempted, null);

  const activePreemptor = createWorkflowRun({
    runId: 'owner-run-active', tenantId: 'stratagem', definition, positionId: 'owner',
    jurisdiction: 'trading', input: {}, now: 1_000,
  });
  activePreemptor.status = 'RUNNING';
  activePreemptor.updatedAt = 4_500;
  await repository.save(activePreemptor, null);

  const runtime = makeRecoveryRuntime(repository, { staleAfterMs: 60_000 });
  const inspection = await runtime.listWorkflowRuns();
  assert.ok(inspection.some((run) => run.runId === 'run-paused' && run.status === 'PAUSED'));

  const report = await runtime.recoverWorkflows({ now: 5_000 });
  assert.deepEqual(report.failed, []);
  const resumed = report.recovered.find((action) => action.runId === 'run-paused');
  assert.equal(resumed?.action, 'RESUMED');
  assert.equal(resumed?.toStatus, 'COMPLETED');
  const skipped = report.skipped.find((item) => item.runId === 'run-preempted');
  assert.match(skipped?.reason ?? '', /preempted_by_active:owner-run-active/);
  const completedRun = await runtime.workflowRun('run-paused');
  assert.equal(completedRun?.status, 'COMPLETED');
  assert.equal(completedRun?.currentStepIndex, 4);
  assert.equal(completedRun?.stepResults.compile_context.status, 'COMPLETED');
});

test('workflow recovery pauses stale reconcile workflows instead of resuming blindly', async () => {
  // Persist a stale running owner-purchase run whose SOP recovery strategy is RECONCILE.
  const repository = new InMemoryWorkflowRunRepository();
  const system = createCanonicalWorkflowSystem();
  const purchase = system.workflows.getOrThrow('wf_owner_purchase');
  const stale = createWorkflowRun({
    runId: 'run-stale-purchase', tenantId: 'stratagem', definition: purchase, positionId: 'owner',
    jurisdiction: 'trading', input: {}, now: 1_000,
  });
  stale.status = 'RUNNING';
  stale.updatedAt = 1_000;
  await repository.save(stale, null);
  const recovering = createHpccRuntime({
    tenantId: 'stratagem', organization,
    contextSources: [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Rules', positionIds: [], jurisdictions: [] }],
    countTokens: (text) => text.length,
    workflowRepository: repository,
    recovery: { staleAfterMs: 1_000 },
  });
  const report = await recovering.recoverWorkflows({ now: 10_000 });
  assert.equal(report.recovered.length, 1);
  assert.equal(report.recovered[0].action, 'AWAITING_RECONCILIATION');
  assert.equal(report.recovered[0].fromStatus, 'RUNNING');
  assert.equal(report.recovered[0].toStatus, 'PAUSED');
  assert.equal((await recovering.workflowRun('run-stale-purchase'))?.status, 'PAUSED');
});

test('workflow recovery coordinator bounds recovery and skips terminal or failed runs', async () => {
  const system = createCanonicalWorkflowSystem();
  const repository = new InMemoryWorkflowRunRepository();
  const definition = system.workflows.getOrThrow('wf_context_compile');
  const scheduler = new WorkflowScheduler({ clock: () => 1_000 });
  const executor = new WorkflowExecutor({
    organization, repository, workflows: system.workflows, handlers: contextHandlers,
    scheduler, sops: system.sops, clock: () => 1_000,
  });
  for (const runId of ['p1', 'p2']) {
    const paused = createWorkflowRun({
      runId, tenantId: 'stratagem', definition, positionId: 'owner',
      jurisdiction: 'trading', input: {}, now: 1_000,
    });
    paused.status = 'PAUSED';
    await repository.save(paused, null);
  }
  const failed = createWorkflowRun({
    runId: 'failed-run', tenantId: 'stratagem', definition, positionId: 'owner',
    jurisdiction: 'trading', input: {}, now: 1_000,
  });
  failed.status = 'FAILED';
  await repository.save(failed, null);
  const completed = createWorkflowRun({
    runId: 'done-run', tenantId: 'stratagem', definition, positionId: 'owner',
    jurisdiction: 'trading', input: {}, now: 1_000,
  });
  completed.status = 'COMPLETED';
  await repository.save(completed, null);

  const coordinator = new WorkflowRecoveryCoordinator({
    executor, repository, sops: system.sops, clock: () => 5_000, maxRecover: 1,
  });
  const report = await coordinator.recover('stratagem', { now: 5_000 });
  assert.equal(report.recovered.length, 1);
  assert.ok(report.skipped.some((item) => item.runId === 'failed-run' && item.reason === 'failed_requires_manual_recovery'));
  assert.ok(report.skipped.some((item) => item.runId === (report.recovered[0].runId === 'p1' ? 'p2' : 'p1') && item.reason === 'max_recover_reached'));
  assert.equal(report.skipped.some((item) => item.runId === 'done-run'), false);
});
