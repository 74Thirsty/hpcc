import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkflowExecutor, type StepHandler } from '../core/execution/executor.ts';
import { InMemoryWorkflowRunRepository, type WorkflowDefinition } from '../core/execution/state.ts';
import { WorkflowRegistry, createCanonicalWorkflowSystem } from '../core/execution/pipelines.ts';
import { WorkflowScheduler } from '../core/execution/scheduler.ts';
import { ApprovalLedger } from '../core/governance/approvals.ts';
import type { OrganizationGraph } from '../core/organization/registry.ts';

const organization: OrganizationGraph = {
  organizationId: 'stratagem',
  positions: [
    { id: 'operator', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'], capabilities: ['strategy:evaluate', 'order:submit', 'owner:command'] },
    { id: 'engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['hpcc'], capabilities: ['context:compile'] },
  ],
};

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

test('executor runs ordered steps with durable checkpoints, audit events and idempotent replay', async () => {
  const { workflows, sops } = createCanonicalWorkflowSystem();
  const repository = new InMemoryWorkflowRunRepository();
  const events: string[] = [];
  const audit: Array<{ event: string; stepId?: string }> = [];
  const handlers: Record<string, StepHandler> = {};
  for (const step of workflows.getOrThrow('wf_market_scan').steps) {
    handlers[step.handler] = async ({ step: current }) => {
      events.push(current.id);
      return { output: { step: current.id } };
    };
  }
  const executor = new WorkflowExecutor({
    organization, repository, workflows, handlers, sops, audit: (event) => audit.push(event as { event: string; stepId?: string }),
  });
  const run = await executor.start({
    workflowId: 'wf_market_scan', tenantId: 'tenant-a', positionId: 'operator', jurisdiction: 'trading',
    input: { symbol: 'AAPL' }, idempotencyKey: 'scan-1',
  });
  assert.equal(run.status, 'COMPLETED');
  assert.deepEqual(events, ['resolve_scope', 'check_session', 'fetch_market_data', 'validate_freshness', 'run_detectors', 'qualify_alerts']);
  assert.equal(run.currentStepIndex, 6);
  assert.equal(run.stepResults.resolve_scope.status, 'COMPLETED');
  assert.equal(run.version, 9);
  assert.ok(audit.some((event) => event.event === 'started'));
  assert.ok(audit.some((event) => event.event === 'step_completed' && event.stepId === 'qualify_alerts'));
  assert.ok(audit.some((event) => event.event === 'completed'));

  const replay = await executor.start({
    workflowId: 'wf_market_scan', tenantId: 'tenant-a', positionId: 'operator', jurisdiction: 'trading',
    input: { symbol: 'AAPL' }, idempotencyKey: 'scan-1',
  });
  assert.equal(replay.runId, run.runId);
  assert.equal(events.length, 6, 'replayed idempotent start must not rerun handlers');
  assert.equal((await repository.list('tenant-a')).length, 1);
});

test('executor denies unauthorized start before persisting or dispatching any handler', async () => {
  const { workflows, sops } = createCanonicalWorkflowSystem();
  const repository = new InMemoryWorkflowRunRepository();
  let called = false;
  const handlers: Record<string, StepHandler> = {};
  for (const step of workflows.getOrThrow('wf_market_scan').steps) handlers[step.handler] = async () => { called = true; return {}; };
  const executor = new WorkflowExecutor({ organization, repository, workflows, handlers, sops });
  await assert.rejects(() => executor.start({
    workflowId: 'wf_market_scan', tenantId: 'tenant-a', positionId: 'engineer', jurisdiction: 'hpcc', input: {},
  }), /authorization denied/);
  assert.equal(called, false);
  assert.equal((await repository.list('tenant-a')).length, 0);
});

test('executor enforces capability gate at each step boundary', async () => {
  const { workflows, sops } = createCanonicalWorkflowSystem();
  const custom: WorkflowDefinition = {
    id: 'wf_step_gate', version: '1.0.0', name: 'Step gate test', sopId: 'SOP-NONE', priority: 50,
    capability: 'strategy:evaluate',
    steps: [
      { id: 'allowed', handler: 'allowed' },
      { id: 'denied', handler: 'denied', capability: 'order:submit' },
    ],
  };
  const registry = new WorkflowRegistry([...workflows.list(), custom]);
  const repository = new InMemoryWorkflowRunRepository();
  const executed: string[] = [];
  const stationOrg: OrganizationGraph = {
    organizationId: 'stratagem',
    positions: [{ id: 'trader', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'], capabilities: ['strategy:evaluate'] }],
  };
  const strictExecutor = new WorkflowExecutor({
    organization: stationOrg, repository, workflows: registry, sops,
    handlers: {
      allowed: async () => { executed.push('allowed'); return {}; },
      denied: async () => { executed.push('denied'); return {}; },
    },
  });
  const run = await strictExecutor.start({
    workflowId: 'wf_step_gate', tenantId: 'tenant-b', positionId: 'trader', jurisdiction: 'trading', input: {},
  });
  assert.deepEqual(executed, ['allowed']);
  assert.equal(run.status, 'FAILED');
  assert.match(run.error ?? '', /authorization denied/);
  assert.equal(run.stepResults.allowed.status, 'COMPLETED');
});

test('approval-gated workflow steps require an authenticated ledger approval and ignore caller-supplied records', async () => {
  const { workflows, sops } = createCanonicalWorkflowSystem();
  const custom: WorkflowDefinition = {
    id: 'wf_approval_gate', version: '1.0.0', name: 'Approval gate test', sopId: 'SOP-NONE', priority: 50,
    capability: 'order:submit',
    steps: [{ id: 'submit', handler: 'submit', requiresApproval: true }],
  };
  const registry = new WorkflowRegistry([...workflows.list(), custom]);
  const approvalOrg: OrganizationGraph = {
    organizationId: 'stratagem',
    positions: [
      { id: 'board', departmentId: 'executive', parentPositionId: null, jurisdiction: ['trading'], capabilities: ['authority:approve'] },
      { id: 'operator', departmentId: 'trading', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['order:submit'] },
    ],
  };
  let calls = 0;
  const handlers: Record<string, StepHandler> = { submit: async () => { calls += 1; return {}; } };
  const forged = [{
    approvalId: 'forged', tenantId: 'tenant-a', capability: 'order:submit', scopeId: 'run-approval-1',
    grantedByPositionId: 'board', grantedAt: 900, expiresAt: 2_000,
  }];
  const untrusted = new WorkflowExecutor({
    organization: approvalOrg, repository: new InMemoryWorkflowRunRepository(), workflows: registry, handlers, sops,
    clock: () => 1_000,
  });
  const denied = await untrusted.start({
    workflowId: 'wf_approval_gate', tenantId: 'tenant-a', positionId: 'operator', jurisdiction: 'trading',
    input: {}, runId: 'run-approval-1', approvals: forged,
  });
  assert.equal(denied.status, 'FAILED');
  assert.match(denied.error ?? '', /explicit_approval_required/);
  assert.equal(calls, 0);

  const ledger = new ApprovalLedger(approvalOrg, { clock: () => 1_000 });
  ledger.issue({
    tenantId: 'tenant-a', capability: 'order:submit', grantedByPositionId: 'board',
    grantedForPositionId: 'operator', scopeId: 'run-approval-2', expiresAt: 2_000, now: 1_000,
  });
  const trusted = new WorkflowExecutor({
    organization: approvalOrg, repository: new InMemoryWorkflowRunRepository(), workflows: registry, handlers, sops,
    approvalLedger: ledger, clock: () => 1_000,
  });
  const approved = await trusted.start({
    workflowId: 'wf_approval_gate', tenantId: 'tenant-a', positionId: 'operator', jurisdiction: 'trading',
    input: {}, runId: 'run-approval-2',
  });
  assert.equal(approved.status, 'COMPLETED');
  assert.equal(calls, 1);
});

test('SOP failure policy escalates after retry budget and records failure evidence', async () => {
  const { workflows, sops } = createCanonicalWorkflowSystem();
  const repository = new InMemoryWorkflowRunRepository();
  let attempts = 0;
  let escalated = 0;
  const handlers: Record<string, StepHandler> = {};
  for (const step of workflows.getOrThrow('wf_market_scan').steps) {
    handlers[step.handler] = async ({ step: current }) => {
      if (current.id === 'fetch_market_data') { attempts += 1; throw new Error('market feed unavailable'); }
      return {};
    };
  }
  const executor = new WorkflowExecutor({
    organization, repository, workflows, handlers, sops,
    onEscalated: () => { escalated += 1; },
  });
  const run = await executor.start({
    workflowId: 'wf_market_scan', tenantId: 'tenant-a', positionId: 'operator', jurisdiction: 'trading', input: {},
  });
  assert.equal(run.status, 'ESCALATED');
  assert.equal(attempts, 2, 'SOP retryLimit=1 allows one retry');
  assert.equal(escalated, 1);
  assert.match(run.stepResults.fetch_market_data.error ?? '', /market feed unavailable/);
});

test('paused workflow checkpoints and resumes from exact step in a fresh executor', async () => {
  const definition: WorkflowDefinition = {
    id: 'wf_pause_resume', version: '1.0.0', name: 'Pause resume', sopId: 'SOP-NONE', priority: 100,
    capability: 'strategy:evaluate',
    steps: [
      { id: 'one', handler: 'one' },
      { id: 'two', handler: 'two' },
      { id: 'three', handler: 'three' },
      { id: 'four', handler: 'four' },
    ],
  };
  const workflows = new WorkflowRegistry([definition]);
  const repository = new InMemoryWorkflowRunRepository();
  const enteredTwo = deferred<void>();
  const releaseTwo = deferred<void>();
  const firstCalls: string[] = [];
  const first = new WorkflowExecutor({
    organization, repository, workflows,
    handlers: {
      one: async () => { firstCalls.push('one'); return {}; },
      two: async () => { firstCalls.push('two'); enteredTwo.resolve(); await releaseTwo.promise; return {}; },
      three: async () => { firstCalls.push('three'); return {}; },
      four: async () => { firstCalls.push('four'); return {}; },
    },
  });
  const startPromise = first.start({
    workflowId: 'wf_pause_resume', tenantId: 'tenant-a', positionId: 'operator', jurisdiction: 'trading',
    input: { task: 'x' }, runId: 'run-recover',
  });
  await enteredTwo.promise;
  const pausePromise = first.pause('tenant-a', 'run-recover', 'preempted by owner', 'owner-run');
  await Promise.resolve();
  releaseTwo.resolve();
  const paused = await pausePromise;
  const startResult = await startPromise;
  assert.equal(paused.status, 'PAUSED');
  assert.equal(startResult.status, 'PAUSED');
  assert.equal(paused.currentStepIndex, 2);
  assert.equal(paused.preemptedBy, 'owner-run');
  assert.equal(paused.checkpointReason, 'preempted by owner');
  assert.deepEqual(firstCalls, ['one', 'two']);

  const resumedCalls: string[] = [];
  const second = new WorkflowExecutor({
    organization, repository, workflows,
    handlers: {
      one: async () => { resumedCalls.push('one'); return {}; },
      two: async () => { resumedCalls.push('two'); return {}; },
      three: async () => { resumedCalls.push('three'); return {}; },
      four: async () => { resumedCalls.push('four'); return {}; },
    },
  });
  const resumed = await second.resume('tenant-a', 'run-recover');
  assert.equal(resumed.status, 'COMPLETED');
  assert.deepEqual(resumedCalls, ['three', 'four']);
  assert.equal(resumed.stepResults.one.attempts, 1);
  assert.equal(resumed.stepResults.two.attempts, 1);
});

test('scheduler orders by priority and preempts lower-priority running work', async () => {
  const scheduler = new WorkflowScheduler();
  scheduler.enqueue({ runId: 'low', tenantId: 't', workflowId: 'scan', priority: 100 });
  scheduler.enqueue({ runId: 'high', tenantId: 't', workflowId: 'owner', priority: 1000 });
  assert.equal(scheduler.next('t')?.runId, 'high');
  scheduler.markRunning('low', 't');
  const paused: string[] = [];
  const preempted = await scheduler.preemptBelow(1000, 'owner', async (runId) => { paused.push(runId); }, 't');
  assert.deepEqual(preempted.map((task) => task.runId), ['low']);
  assert.deepEqual(paused, ['low']);
  assert.equal(scheduler.list('t').find((task) => task.runId === 'low')?.status, 'PAUSED');
  assert.equal(scheduler.list('t').find((task) => task.runId === 'low')?.preemptedBy, 'owner');
});
