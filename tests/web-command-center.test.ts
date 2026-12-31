import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createHpccRuntime, type HpccRuntimeOptions } from '../core/application/runtime.ts';
import { createWebCommandCenterServer } from '../web/command-center.ts';
import {
  createWorkflowRun,
  InMemoryWorkflowRunRepository,
  type WorkflowDefinition,
} from '../core/execution/state.ts';
import type { OwnerCommandPorts, OwnerCommandReport, OwnerOrderIntent } from '../core/application/owner-commands.ts';
import type { OrganizationGraph } from '../core/organization/registry.ts';
import type { StepHandler } from '../core/execution/executor.ts';

const organization: OrganizationGraph = {
  organizationId: 'stratagem',
  positions: [
    { id: 'board', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['authority:approve'] },
    { id: 'owner', departmentId: 'executive', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['owner:command', 'order:submit'] },
    { id: 'operator', departmentId: 'trading', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['strategy:evaluate'] },
  ],
};

const sources = [
  { id: 'owner-rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'Owner rules', positionIds: [], jurisdictions: [] },
];

const WEB_IDENTITIES: Readonly<Record<string, { tenantId: string; ownerPositionId: string; jurisdiction: string }>> = {
  'owner-token': { tenantId: 'stratagem', ownerPositionId: 'owner', jurisdiction: 'trading' },
  'operator-token': { tenantId: 'stratagem', ownerPositionId: 'operator', jurisdiction: 'trading' },
};

function webAuthenticate(input: { authorization?: string }) {
  const match = /^Bearer\s+(\S+)$/i.exec(input.authorization ?? '');
  const identity = match ? WEB_IDENTITIES[match[1]] : undefined;
  return identity ? { ...identity } : null;
}

function createFakePorts() {
  const submits: OwnerOrderIntent[] = [];
  const reconciles: string[] = [];
  const reports: OwnerCommandReport[] = [];
  let sequence = 0;
  const ports: OwnerCommandPorts = {
    authenticator: {
      async authenticate(request) {
        const identity = request.credential ? WEB_IDENTITIES[request.credential] : undefined;
        return identity
          ? { authenticated: true, tenantId: identity.tenantId, ownerPositionId: identity.ownerPositionId }
          : { authenticated: false, reason: 'bad_credential' };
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
    async risk(input) { return { allowed: true, quantity: input.request.quantity, maxLoss: 50, decisionId: 'risk-web-1', dailyLossPct: 0, proposedTradeLossPct: 0.5, aggregateLossPct: 0.5 }; },
    async submitOrder(intent) {
      submits.push(intent);
      sequence += 1;
      return { orderId: `order-web-${sequence}`, status: 'FILLED', filledQuantity: intent.quantity, averagePrice: 100 };
    },
    async reconcileOrder(input) {
      reconciles.push(input.orderId);
      const last = submits.at(-1);
      return { orderId: input.orderId, status: 'FILLED', filledQuantity: last?.quantity ?? 0, averagePrice: 100 };
    },
    async reportOwner(report) { reports.push(report); },
  };
  return { ports, submits, reconciles, reports };
}

const scanSteps = ['resolve_scope', 'check_session', 'fetch_market_data', 'validate_freshness', 'run_detectors', 'qualify_alerts'] as const;

const marketScanDefinition: WorkflowDefinition = {
  id: 'wf_market_scan',
  version: '1.0.0',
  name: 'Market Surveillance Scan',
  sopId: 'SOP-MARKET-SCAN',
  priority: 100,
  capability: 'strategy:evaluate',
  steps: scanSteps.map((stepId) => ({ id: stepId, handler: `market.surveillance.scan:${stepId}` })),
};

function scanHandlers(): Record<string, StepHandler> {
  const handlers: Record<string, StepHandler> = {};
  for (const stepId of scanSteps) {
    handlers[`market.surveillance.scan:${stepId}`] = async ({ step }) => ({ output: { step: step.id, ok: true } });
  }
  return handlers;
}

async function startCenter(overrides: Partial<HpccRuntimeOptions> = {}) {
  const runtime = createHpccRuntime({
    tenantId: 'stratagem',
    organization,
    contextSources: sources,
    countTokens: (text) => text.length,
    tradingConfiguration: { tradingEnabled: true, autonomousTradingEnabled: true, equityTradingEnabled: true, optionsTradingEnabled: true, cryptoTradingEnabled: true, forexTradingEnabled: true, futuresTradingEnabled: true, shortSellingEnabled: true, marginTradingEnabled: true, overnightPositionsEnabled: true, extendedHoursTradingEnabled: true, maxOpenPositions: 0, maxDailyLossPct: 100, maxPerTradeLossPct: 100, maxAggregateLossPct: 100 },
    assets: [{ id: 'AAPL', assetClass: 'equities', identifiers: { ticker: 'AAPL' }, venues: ['TEST'], brokerIds: [], marketHours: ['regular'], restrictions: [], minimumOrder: { quantity: 1 }, liquidity: { tier: 'high' }, dataSources: ['test'], compatibleStrategyIds: [], version: 1 }],
    ...overrides,
  });
  const { center, server } = createWebCommandCenterServer({ runtime, authenticate: webAuthenticate });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const { port } = server.address() as AddressInfo;
  return {
    runtime,
    center,
    baseUrl: `http://127.0.0.1:${port}`,
    async close() {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}

async function request(baseUrl: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  const json = (response.headers.get('content-type') ?? '').includes('application/json') && text
    ? JSON.parse(text) as Record<string, any>
    : null;
  return { response, text, json };
}

const ownerHeaders = (extra: Record<string, string> = {}) => ({
  Authorization: 'Bearer owner-token',
  ...extra,
});

test('web command center serves a locked-down shell and denies unauthenticated state access', async () => {
  const context = await startCenter();
  try {
    const shell = await request(context.baseUrl, '/');
    assert.equal(shell.response.status, 200);
    assert.match(shell.response.headers.get('content-type') ?? '', /text\/html/);
    assert.match(shell.response.headers.get('content-security-policy') ?? '', /default-src 'none'/);
    assert.equal(shell.response.headers.get('x-frame-options'), 'DENY');
    assert.match(shell.text, /HPCC Command Center/);
    assert.doesNotMatch(shell.text, /owner-token|stratagem/);

    const control = await request(context.baseUrl, '/control');
    assert.equal(control.response.status, 200);
    assert.match(control.text, /Owner command/);

    const missing = await request(context.baseUrl, '/api/state');
    assert.equal(missing.response.status, 401);
    assert.equal(missing.json?.error, 'authentication_required');

    const invalid = await request(context.baseUrl, '/api/state', { headers: { Authorization: 'Bearer wrong-token' } });
    assert.equal(invalid.response.status, 401);
    assert.equal(invalid.json?.error, 'authentication_denied');

    const state = await request(context.baseUrl, '/api/state', { headers: ownerHeaders() });
    assert.equal(state.response.status, 200);
    assert.equal(state.json?.health.organizationId, 'stratagem');
    assert.equal(state.json?.health.status, 'DEGRADED');
    assert.equal(state.json?.health.tradingReady, false);
    assert.ok(state.json?.sops.length >= 19);
    assert.ok(state.json?.sops.some((sop: { action: string }) => sop.action === 'owner.command.purchase'));
    assert.deepEqual(state.json?.workflows, []);
    assert.doesNotMatch(state.text, /owner-token/);
  } finally {
    await context.close();
  }
});

test('web owner purchase routes through runtime and state snapshot hides credentials and workflow context', async () => {
  const fake = createFakePorts();
  const repository = new InMemoryWorkflowRunRepository();
  const context = await startCenter({ ownerCommandPorts: fake.ports, workflowRepository: repository });
  try {
    const payload = {
      commandId: 'web-cmd-1',
      action: 'PURCHASE',
      accountId: 'acct-1',
      instrument: 'AAPL',
      quantity: 2,
      orderType: 'MARKET',
      jurisdiction: 'trading',
      submittedAt: Date.now(),
    };
    const executed = await request(context.baseUrl, '/api/owner-command', {
      method: 'POST',
      headers: ownerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    assert.equal(executed.response.status, 200);
    assert.equal(executed.json?.report.status, 'EXECUTED');
    assert.equal(executed.json?.report.action, 'PURCHASE');
    assert.equal(executed.json?.report.orderId, 'order-web-1');
    assert.equal(executed.json?.report.filledQuantity, 2);
    assert.equal(fake.submits.length, 1);
    assert.equal(fake.submits[0].side, 'BUY');
    assert.equal(fake.submits[0].quantity, 2);
    assert.deepEqual(fake.reconciles, ['order-web-1']);
    assert.equal(fake.reports.length, 1);

    const state = await request(context.baseUrl, '/api/state', { headers: ownerHeaders() });
    assert.equal(state.response.status, 200);
    assert.equal(state.json?.workflows.length, 1);
    const run = state.json?.workflows[0];
    assert.equal(run.status, 'COMPLETED');
    assert.equal(run.sopId, 'SOP-OWNER-PURCHASE');
    assert.equal(run.report.status, 'EXECUTED');
    assert.equal(run.report.orderId, 'order-web-1');
    assert.equal(run.input, undefined);
    assert.equal(run.context, undefined);
    assert.equal(state.json?.execution.ownerCommandsConfigured, true);
    assert.doesNotMatch(state.text, /owner-token/);
    assert.doesNotMatch(state.text, /__ownerAuthentication|requestDigest/);

    const untrustedCredential = await request(context.baseUrl, '/api/owner-command', {
      method: 'POST',
      headers: ownerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ...payload, commandId: 'web-cmd-2', credential: 'owner-token' }),
    });
    assert.equal(untrustedCredential.response.status, 400);
    assert.equal(untrustedCredential.json?.error, 'untrusted_identity_field:credential');

    const untrustedActor = await request(context.baseUrl, '/api/owner-command', {
      method: 'POST',
      headers: ownerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ...payload, commandId: 'web-cmd-3', actorPositionId: 'owner' }),
    });
    assert.equal(untrustedActor.response.status, 400);
    assert.equal(untrustedActor.json?.error, 'untrusted_identity_field:actorPositionId');

    const unauthorized = await request(context.baseUrl, '/api/owner-command', {
      method: 'POST',
      headers: { Authorization: 'Bearer operator-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, commandId: 'web-cmd-4' }),
    });
    assert.equal(unauthorized.response.status, 403);
    assert.equal(unauthorized.json?.report.status, 'DENIED');
    assert.match(unauthorized.json?.report.message, /authorization_denied/);
    assert.equal(fake.submits.length, 1);
  } finally {
    await context.close();
  }
});

test('web owner interventions are authorized and pause, resume, recover and cancel canonical workflow runs', async () => {
  const fake = createFakePorts();
  const repository = new InMemoryWorkflowRunRepository();
  const context = await startCenter({
    ownerCommandPorts: fake.ports,
    workflowRepository: repository,
    workflowHandlers: scanHandlers(),
  });
  const savePending = async (runId: string) => {
    const run = createWorkflowRun({
      runId,
      tenantId: 'stratagem',
      definition: marketScanDefinition,
      positionId: 'operator',
      jurisdiction: 'trading',
      input: { instrument: 'AAPL' },
      now: Date.now(),
    });
    return repository.save(run, null);
  };
  const intervene = (token: string, body: Record<string, unknown>) => request(context.baseUrl, '/api/intervene', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  try {
    await savePending('run-pause-resume');
    const unauthorized = await intervene('operator-token', {
      intervention: 'PAUSE', runId: 'run-pause-resume', jurisdiction: 'trading',
    });
    assert.equal(unauthorized.response.status, 403);
    assert.equal(unauthorized.json?.allowed, false);
    assert.match(unauthorized.json?.reasons.join(','), /capability_denied/);
    assert.equal((await repository.get('stratagem', 'run-pause-resume'))?.status, 'PENDING');

    const wrongJurisdiction = await intervene('owner-token', {
      intervention: 'PAUSE', runId: 'run-pause-resume', jurisdiction: 'hpcc',
    });
    assert.equal(wrongJurisdiction.response.status, 403);
    assert.match(wrongJurisdiction.json?.reasons.join(','), /jurisdiction_denied/);

    const paused = await intervene('owner-token', {
      intervention: 'PAUSE', runId: 'run-pause-resume', jurisdiction: 'trading', reason: 'owner_review',
    });
    assert.equal(paused.response.status, 200);
    assert.equal(paused.json?.allowed, true);
    assert.equal(paused.json?.run.status, 'PAUSED');
    assert.equal(paused.json?.run.checkpointReason, 'owner_review');

    const resumed = await intervene('owner-token', {
      intervention: 'RESUME', runId: 'run-pause-resume', jurisdiction: 'trading',
    });
    assert.equal(resumed.response.status, 200);
    assert.equal(resumed.json?.allowed, true);
    assert.equal(resumed.json?.run.status, 'COMPLETED');
    assert.equal(resumed.json?.run.currentStepIndex, scanSteps.length);

    await savePending('run-cancel');
    const cancelled = await intervene('owner-token', {
      intervention: 'CANCEL', runId: 'run-cancel', jurisdiction: 'trading', reason: 'owner_cancelled',
    });
    assert.equal(cancelled.response.status, 200);
    assert.equal(cancelled.json?.run.status, 'CANCELLED');
    assert.equal(cancelled.json?.run.checkpointReason, 'owner_cancelled');

    await savePending('run-recover');
    const recovered = await intervene('owner-token', {
      intervention: 'RECOVER', jurisdiction: 'trading',
    });
    assert.equal(recovered.response.status, 200);
    assert.equal(recovered.json?.allowed, true);
    assert.equal(recovered.json?.recovery.tenantId, 'stratagem');
    assert.ok(recovered.json?.recovery.recovered.some((entry: { runId: string; toStatus: string }) =>
      entry.runId === 'run-recover' && entry.toStatus === 'COMPLETED'));
    assert.equal((await context.runtime.workflowRun('run-recover'))?.status, 'COMPLETED');

    const missingRunId = await intervene('owner-token', { intervention: 'PAUSE', jurisdiction: 'trading' });
    assert.equal(missingRunId.response.status, 400);
    assert.equal(missingRunId.json?.error, 'run_id_required');

    const identityField = await intervene('owner-token', {
      intervention: 'PAUSE', runId: 'run-cancel', jurisdiction: 'trading', positionId: 'owner',
    });
    assert.equal(identityField.response.status, 400);
    assert.equal(identityField.json?.error, 'untrusted_identity_field:positionId');

    const state = await request(context.baseUrl, '/api/state', { headers: ownerHeaders() });
    assert.equal(state.response.status, 200);
    assert.equal(state.json?.health.tradingReady, false);
    assert.equal(state.json?.workflows.find((run: { runId: string }) => run.runId === 'run-pause-resume').status, 'COMPLETED');
    assert.equal(state.json?.workflows.find((run: { runId: string }) => run.runId === 'run-cancel').status, 'CANCELLED');
    assert.ok(state.json?.execution.auditEvents > 0);
  } finally {
    await context.close();
  }
});
