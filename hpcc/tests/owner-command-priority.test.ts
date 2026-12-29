import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime, type HpccRuntime } from '../core/application/runtime.ts';
import { InMemoryWorkflowRunRepository } from '../core/execution/state.ts';
import type { OwnerCommandPorts, OwnerCommandReport, OwnerCommandRequest, OwnerOrderIntent, OwnerOrderReceipt } from '../core/application/owner-commands.ts';
import type { StepHandler } from '../core/execution/executor.ts';
import type { OrganizationGraph } from '../core/organization/registry.ts';

const organization: OrganizationGraph = {
  organizationId: 'stratagem',
  positions: [
    { id: 'board', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['authority:approve'] },
    { id: 'owner', departmentId: 'executive', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['owner:command', 'order:submit'] },
    { id: 'trader', departmentId: 'trading', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['strategy:evaluate', 'order:prepare', 'risk:evaluate'] },
  ],
};
const contextSources = [
  { id: 'rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'Rules', positionIds: [], jurisdictions: [] },
];

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => { resolve = res; });
  return { promise, resolve };
}

function createFakePorts(events: string[] = []) {
  const submits: OwnerOrderIntent[] = [];
  const reconciles: Array<{ orderId: string }> = [];
  const reports: OwnerCommandReport[] = [];
  let orderSeq = 0;
  const ports: OwnerCommandPorts = {
    authenticator: {
      async authenticate(request) {
        if (request.credential === 'owner-token') return { authenticated: true, tenantId: 'stratagem', ownerPositionId: 'owner' };
        if (request.credential === 'trader-token') return { authenticated: true, tenantId: 'stratagem', ownerPositionId: 'trader' };
        return { authenticated: false, reason: 'bad_credential' };
      },
    },
    async getAccount(input) {
      if (input.tenantId !== 'stratagem' || input.accountId !== 'acct-1') return null;
      return {
        tenantId: 'stratagem', accountId: 'acct-1', buyingPower: 10_000,
        positions: [{ instrument: 'AAPL', quantity: 10, availableQuantity: 10 }],
      };
    },
    async validateInstrument() { return { allowed: true }; },
    async risk(input) { return { allowed: true, quantity: input.request.quantity, maxLoss: 50, decisionId: 'risk-1', dailyLossPct: 0, proposedTradeLossPct: 0.5, aggregateLossPct: 0.5 }; },
    async submitOrder(intent) {
      submits.push(intent);
      events.push('order_submit');
      orderSeq += 1;
      return { orderId: `order-${orderSeq}`, status: 'FILLED', filledQuantity: intent.quantity, averagePrice: 100 };
    },
    async reconcileOrder(input) {
      reconciles.push({ orderId: input.orderId });
      events.push('order_reconcile');
      const submit = submits.at(-1);
      return { orderId: input.orderId, status: 'FILLED', filledQuantity: submit?.quantity ?? 0, averagePrice: 100 };
    },
    async reportOwner(report) { reports.push(report); events.push('owner_report'); },
  };
  return { ports, submits, reconciles, reports };
}

function purchaseRequest(overrides: Partial<OwnerCommandRequest> = {}): OwnerCommandRequest {
  return {
    commandId: 'cmd-1', action: 'PURCHASE', accountId: 'acct-1', instrument: 'AAPL',
    quantity: 2, orderType: 'MARKET', jurisdiction: 'trading', submittedAt: 1000,
    credential: 'owner-token', ...overrides,
  };
}

function makeRuntime(ports: OwnerCommandPorts, options: {
  repository?: InMemoryWorkflowRunRepository;
  handlers?: Record<string, StepHandler>;
} = {}): HpccRuntime {
  return createHpccRuntime({
    tenantId: 'stratagem', organization, contextSources, countTokens: (text) => text.length,
    workflowRepository: options.repository ?? new InMemoryWorkflowRunRepository(),
    workflowHandlers: options.handlers ?? {},
    ownerCommandPorts: ports,
    assets: [{ id: 'AAPL', assetClass: 'equities', identifiers: { ticker: 'AAPL' }, venues: ['TEST'], brokerIds: [], marketHours: ['regular'], restrictions: [], minimumOrder: { quantity: 1 }, liquidity: { tier: 'high' }, dataSources: ['test'], compatibleStrategyIds: [], version: 1 }],
    tradingConfiguration: {
      tradingEnabled: true, autonomousTradingEnabled: false, equityTradingEnabled: true, optionsTradingEnabled: true,
      cryptoTradingEnabled: true, forexTradingEnabled: true, futuresTradingEnabled: true, shortSellingEnabled: false,
      marginTradingEnabled: false, overnightPositionsEnabled: false, extendedHoursTradingEnabled: false,
      maxOpenPositions: 0, maxDailyLossPct: 1, maxPerTradeLossPct: 1, maxAggregateLossPct: 1,
    },
  });
}

test('authenticated owner purchase executes through SOP workflow, reconciles and reports before completing', async () => {
  const events: string[] = [];
  const fake = createFakePorts(events);
  const runtime = makeRuntime(fake.ports);
  const report = await runtime.processOwnerCommand(purchaseRequest());
  assert.equal(report.status, 'EXECUTED');
  assert.equal(report.commandId, 'cmd-1');
  assert.equal(report.action, 'PURCHASE');
  assert.equal(report.orderId, 'order-1');
  assert.equal(report.reconciledStatus, 'FILLED');
  assert.equal(report.filledQuantity, 2);
  assert.equal(fake.submits.length, 1);
  assert.equal(fake.submits[0].side, 'BUY');
  assert.equal(fake.submits[0].quantity, 2);
  assert.equal(fake.reconciles.length, 1);
  assert.equal(fake.reports.length, 1);
  assert.deepEqual(events, ['order_submit', 'order_reconcile', 'owner_report']);
  const run = await runtime.workflowRun(report.runId!);
  assert.equal(run?.status, 'COMPLETED');
  assert.equal(run?.sopId, 'SOP-OWNER-PURCHASE');
  assert.equal(run?.stepResults.resolve_sop.status, 'COMPLETED');
  assert.equal(run?.stepResults.authenticate_owner.status, 'COMPLETED');
  assert.equal(runtime.executionDiagnostics().ownerCommandsConfigured, true);
  assert.ok(runtime.executionDiagnostics().sopCount >= 19);
});

test('owner sale resolves positions, submits SELL and reports rejection status', async () => {
  const fake = createFakePorts();
  fake.ports.submitOrder = async (intent) => {
    fake.submits.push(intent);
    return { orderId: 'order-rej', status: 'REJECTED' };
  };
  fake.ports.reconcileOrder = async (input) => ({ orderId: input.orderId, status: 'REJECTED' });
  const runtime = makeRuntime(fake.ports);
  const report = await runtime.processOwnerCommand(purchaseRequest({ commandId: 'cmd-sale', action: 'SALE', quantity: 3 }));
  assert.equal(report.status, 'REJECTED');
  assert.equal(fake.submits.length, 1);
  assert.equal(fake.submits[0].side, 'SELL');
  assert.equal(fake.reports.length, 1);
});

test('owner sale exceeding available position quantity pauses for recovery without submitting', async () => {
  const fake = createFakePorts();
  const runtime = makeRuntime(fake.ports);
  const report = await runtime.processOwnerCommand(purchaseRequest({ commandId: 'cmd-sale-big', action: 'SALE', quantity: 99 }));
  assert.equal(report.status, 'PENDING_RECOVERY');
  assert.equal(fake.submits.length, 0);
  assert.equal(fake.reports.length, 0);
  const runs = await runtime.listWorkflowRuns();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].status, 'PAUSED');
  assert.match(runs[0].error ?? '', /insufficient position quantity/);
});

test('duplicate owner command replays prior result without a second order and mismatched reuse is rejected', async () => {
  const fake = createFakePorts();
  const repository = new InMemoryWorkflowRunRepository();
  const runtime = makeRuntime(fake.ports, { repository });
  const first = await runtime.processOwnerCommand(purchaseRequest());
  const second = await runtime.processOwnerCommand(purchaseRequest());
  assert.equal(second.status, 'EXECUTED');
  assert.equal(second.runId, first.runId);
  assert.equal(second.orderId, first.orderId);
  assert.equal(fake.submits.length, 1);
  assert.equal(fake.reports.length, 1);

  const conflict = await runtime.processOwnerCommand(purchaseRequest({ quantity: 9 }));
  assert.equal(conflict.status, 'DUPLICATE_CONFLICT');
  assert.equal(fake.submits.length, 1);
  assert.equal(fake.reports.length, 1);
});

test('owner command prevents unauthenticated, unauthorized and spoofed actor execution', async () => {
  const fake = createFakePorts();
  const runtime = makeRuntime(fake.ports);
  const badCredential = await runtime.processOwnerCommand(purchaseRequest({ credential: 'wrong' }));
  assert.equal(badCredential.status, 'DENIED');
  assert.match(badCredential.message, /authentication_denied/);

  const unauthorizedPosition = await runtime.processOwnerCommand(purchaseRequest({ credential: 'trader-token' }));
  assert.equal(unauthorizedPosition.status, 'DENIED');
  assert.match(unauthorizedPosition.message, /authorization_denied/);

  const spoofed = await runtime.processOwnerCommand(purchaseRequest({ credential: 'trader-token', actorPositionId: 'owner' }));
  assert.equal(spoofed.status, 'DENIED');
  assert.match(spoofed.message, /spoofed_actor_position/);

  const invalid = await runtime.processOwnerCommand(purchaseRequest({ quantity: 0 }));
  assert.equal(invalid.status, 'DENIED');
  assert.match(invalid.message, /invalid_owner_command/);

  assert.equal(fake.submits.length, 0);
  assert.equal(fake.reports.length, 0);
});

test('owner purchase immediately preempts lower-priority workflow, reports first, then resumes interrupted work', async () => {
  const events: string[] = [];
  const fake = createFakePorts(events);
  const fetchStarted = deferred();
  const releaseFetch = deferred();
  const handlers: Record<string, StepHandler> = {};
  for (const stepId of ['resolve_scope', 'check_session', 'fetch_market_data', 'validate_freshness', 'run_detectors', 'qualify_alerts']) {
    handlers[`market.surveillance.scan:${stepId}`] = async () => {
      if (stepId === 'fetch_market_data') {
        fetchStarted.resolve();
        await releaseFetch.promise;
        events.push('lower_fetch_finished');
      }
      if (stepId === 'validate_freshness') events.push('lower_resumed_step');
      return {};
    };
  }
  const runtime = makeRuntime(fake.ports, { handlers });
  const lowerPromise = runtime.executeWorkflow({
    workflowId: 'wf_market_scan', positionId: 'trader', jurisdiction: 'trading', input: { instrument: 'AAPL' },
  });
  await fetchStarted.promise;

  const ownerPromise = runtime.processOwnerCommand(purchaseRequest({ commandId: 'cmd-preempt' }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  releaseFetch.resolve();

  const report = await ownerPromise;
  const lowerStartResult = await lowerPromise;
  assert.equal(report.status, 'EXECUTED');
  assert.equal(lowerStartResult.status, 'PAUSED');
  assert.equal(report.preemptedRunIds?.length, 1);
  assert.equal(report.preemptedRunIds?.[0], lowerStartResult.runId);
  assert.deepEqual(report.resumedRunIds, [lowerStartResult.runId]);
  const lowerFinal = await runtime.workflowRun(lowerStartResult.runId);
  assert.equal(lowerFinal?.status, 'COMPLETED');
  assert.equal(lowerFinal?.stepResults.fetch_market_data.attempts, 1, 'interrupted step is checkpointed, not re-executed');

  const ownerSubmitIndex = events.indexOf('order_submit');
  const ownerReportIndex = events.indexOf('owner_report');
  const lowerResumeIndex = events.indexOf('lower_resumed_step');
  assert.ok(ownerSubmitIndex >= 0 && ownerReportIndex > ownerSubmitIndex);
  assert.ok(lowerResumeIndex > ownerReportIndex, 'owner report precedes resumed lower-priority work');
  assert.ok(events.indexOf('lower_fetch_finished') < ownerSubmitIndex, 'lower work reached checkpoint before owner order submission');
  const scheduler = runtime.executionDiagnostics().scheduler;
  assert.equal(scheduler.total, 2);
  assert.equal(scheduler.paused, 0);
  assert.equal(scheduler.done, 2);
});

test('Owner command path enforces activity gates and all three risk limits with autonomous trading disabled', async () => {
  const margin = createFakePorts();
  const marginResult = await makeRuntime(margin.ports).processOwnerCommand(purchaseRequest({ commandId: 'owner-margin-denied', margin: true }));
  assert.notEqual(marginResult.status, 'EXECUTED');
  assert.equal(margin.submits.length, 0);

  const daily = createFakePorts();
  daily.ports.risk = async (input) => ({ allowed: true, quantity: input.request.quantity, maxLoss: 50, dailyLossPct: 1, proposedTradeLossPct: 0.5, aggregateLossPct: 0.5 });
  const dailyResult = await makeRuntime(daily.ports).processOwnerCommand(purchaseRequest({ commandId: 'owner-daily-loss-denied' }));
  assert.notEqual(dailyResult.status, 'EXECUTED');
  assert.equal(daily.submits.length, 0);

  const perTrade = createFakePorts();
  perTrade.ports.risk = async (input) => ({ allowed: true, quantity: input.request.quantity, maxLoss: 50, dailyLossPct: 0, proposedTradeLossPct: 1.01, aggregateLossPct: 0 });
  const perTradeResult = await makeRuntime(perTrade.ports).processOwnerCommand(purchaseRequest({ commandId: 'owner-per-trade-loss-denied' }));
  assert.notEqual(perTradeResult.status, 'EXECUTED');
  assert.equal(perTrade.submits.length, 0);

  const aggregate = createFakePorts();
  aggregate.ports.risk = async (input) => ({ allowed: true, quantity: input.request.quantity, maxLoss: 50, dailyLossPct: 0, proposedTradeLossPct: 0.5, aggregateLossPct: 0.6 });
  const aggregateResult = await makeRuntime(aggregate.ports).processOwnerCommand(purchaseRequest({ commandId: 'owner-aggregate-loss-denied' }));
  assert.notEqual(aggregateResult.status, 'EXECUTED');
  assert.equal(aggregate.submits.length, 0);
});

test('owner command idempotency survives runtime recreation with durable repository', async () => {
  const repository = new InMemoryWorkflowRunRepository();
  const firstFake = createFakePorts();
  const firstRuntime = makeRuntime(firstFake.ports, { repository });
  const first = await firstRuntime.processOwnerCommand(purchaseRequest({ commandId: 'cmd-restart' }));
  assert.equal(first.status, 'EXECUTED');
  assert.equal(firstFake.submits.length, 1);

  const secondFake = createFakePorts();
  const secondRuntime = makeRuntime(secondFake.ports, { repository });
  const second = await secondRuntime.processOwnerCommand(purchaseRequest({ commandId: 'cmd-restart' }));
  assert.equal(second.status, 'EXECUTED');
  assert.equal(second.runId, first.runId);
  assert.equal(second.orderId, first.orderId);
  assert.equal(secondFake.submits.length, 0, 'restart replay must not submit a duplicate order');
});
