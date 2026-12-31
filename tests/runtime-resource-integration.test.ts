import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime, type HpccRuntime } from '../core/application/runtime.ts';
import type { OwnerCommandPorts, OwnerCommandReport, OwnerCommandRequest, OwnerOrderIntent, OwnerOrderReceipt } from '../core/application/owner-commands.ts';
import type { OrganizationGraph } from '../core/organization/registry.ts';
import { DelegationRegistry } from '../core/execution/delegation.ts';
import { PolicyRegistry, type GovernancePolicy } from '../core/governance/policies.ts';
import { ApprovalLedger } from '../core/governance/approvals.ts';
import type { AssetDefinition } from '../core/resources/assets.ts';
import type { BrokerDefinition } from '../core/resources/brokers.ts';
import type { McpServerDefinition, McpToolDefinition } from '../core/resources/mcp.ts';
import { createResourceRegistry } from '../core/resources/registry.ts';

const organization: OrganizationGraph = {
  organizationId: 'stratagem',
  positions: [
    { id: 'board', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['authority:approve'] },
    { id: 'owner', departmentId: 'executive', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['owner:command', 'order:submit', 'strategy:evaluate'] },
    { id: 'trader', departmentId: 'trading', parentPositionId: 'board', jurisdiction: ['trading'], capabilities: ['strategy:evaluate', 'order:prepare'] },
    { id: 'engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['hpcc'], capabilities: ['context:compile'] },
  ],
};

const contextSources = [
  { id: 'rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'Rules', positionIds: [], jurisdictions: [] },
];

const asset: AssetDefinition = {
  id: 'AAPL', assetClass: 'equities', identifiers: { ticker: 'AAPL', isin: 'US0378331005' }, venues: ['NASDAQ'],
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

const policy: GovernancePolicy = {
  id: 'policy-order-submit', version: '1.0.0', status: 'APPROVED', action: 'order.submit',
  capability: 'order:submit', requiredCapabilities: ['order:submit'], approvalRequired: false,
  ownerPositionId: 'board', positionIds: ['owner'], jurisdictions: ['trading'],
  description: 'Authorize order submission.',
};

function createPorts() {
  const submits: OwnerOrderIntent[] = [];
  const reports: OwnerCommandReport[] = [];
  let seq = 0;
  const ports: OwnerCommandPorts = {
    authenticator: {
      async authenticate(request) {
        return request.credential === 'owner-token'
          ? { authenticated: true, tenantId: 'stratagem', ownerPositionId: 'owner' }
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
    async risk(input) { return { allowed: true, quantity: input.request.quantity, maxLoss: 50, dailyLossPct: 0, proposedTradeLossPct: 0.5, aggregateLossPct: 0.5 }; },
    async submitOrder(intent) {
      submits.push(intent);
      seq += 1;
      return { orderId: `order-${seq}`, status: 'FILLED', filledQuantity: intent.quantity, averagePrice: 100 };
    },
    async reconcileOrder(input): Promise<OwnerOrderReceipt> {
      const last = submits.at(-1);
      return { orderId: input.orderId, status: 'FILLED', filledQuantity: last?.quantity ?? 0, averagePrice: 100 };
    },
    async reportOwner(report) { reports.push(report); },
  };
  return { ports, submits, reports };
}

function purchase(overrides: Partial<OwnerCommandRequest> = {}): OwnerCommandRequest {
  return {
    commandId: 'cmd-1', action: 'PURCHASE', accountId: 'acct-1', instrument: 'AAPL',
    quantity: 2, orderType: 'MARKET', jurisdiction: 'trading', submittedAt: 1_000,
    credential: 'owner-token', ...overrides,
  };
}

function makeRuntime(extra: Partial<Parameters<typeof createHpccRuntime>[0]> = {}): HpccRuntime {
  return createHpccRuntime({
    tenantId: 'stratagem', organization, contextSources, countTokens: (text) => text.length,
    tradingConfiguration: { tradingEnabled: true, autonomousTradingEnabled: true, equityTradingEnabled: true, optionsTradingEnabled: true, cryptoTradingEnabled: true, forexTradingEnabled: true, futuresTradingEnabled: true, shortSellingEnabled: true, marginTradingEnabled: true, overnightPositionsEnabled: true, extendedHoursTradingEnabled: true, maxOpenPositions: 0, maxDailyLossPct: 100, maxPerTradeLossPct: 100, maxAggregateLossPct: 100 },
    ...extra,
  });
}

test('runtime exposes resource registries, health readiness and scope-authoritative MCP discovery', () => {
  const bare = makeRuntime();
  assert.equal(bare.health().checks.resources, 'BLOCKED');
  assert.deepEqual(bare.resourceDiagnostics(), {
    assets: null, brokers: null, executableBrokers: null, mcpServers: null, mcpTools: null, genericResources: false,
  });
  assert.deepEqual(bare.listAssets(), []);
  assert.equal(bare.getAsset('AAPL'), null);
  assert.deepEqual(bare.listBrokers(), []);
  assert.equal(bare.getBroker('broker-test'), null);
  assert.deepEqual(bare.listMcpServers(), []);
  assert.throws(() => bare.discoverMcpTools('owner', 'trading', ['order:submit']), /mcp registry is not configured/);

  const resources = createResourceRegistry([{
    id: 'res-1', kind: 'tool', version: 'v1', status: 'ACTIVE',
    positionIds: ['owner'], jurisdictions: ['trading'], metadata: { zone: 'sim' },
  }]);
  const runtime = makeRuntime({
    assets: [asset], brokers: [broker], mcp: { servers: [mcpServer], tools: [mcpTool] }, resources,
  });
  assert.equal(runtime.health().checks.resources, 'READY');
  assert.equal(runtime.resourceDiagnostics().assets, 1);
  assert.equal(runtime.resourceDiagnostics().brokers, 1);
  assert.equal(runtime.resourceDiagnostics().executableBrokers, 1);
  assert.equal(runtime.resourceDiagnostics().mcpServers, 1);
  assert.equal(runtime.resourceDiagnostics().mcpTools, 1);
  assert.equal(runtime.resourceDiagnostics().genericResources, true);

  assert.equal(runtime.getAsset('AAPL')?.identifiers.isin, 'US0378331005');
  assert.equal(runtime.listAssets({ assetClass: 'equities', venue: 'NASDAQ', brokerId: 'broker-test' }).length, 1);
  assert.equal(runtime.listAssets({ venue: 'NYSE' }).length, 0);
  assert.equal(runtime.getBroker('broker-test')?.name, 'Test Broker');
  assert.equal(runtime.listBrokers({ assetClass: 'equities', executableOnly: true }).length, 1);
  assert.equal(runtime.listMcpServers().length, 1);
  assert.equal(runtime.listMcpTools('mcp-test').length, 1);

  const discovered = runtime.discoverMcpTools('owner', 'trading', ['order:submit']);
  assert.deepEqual(discovered.map((tool) => tool.id), ['mcp-tool-order']);
  assert.throws(() => runtime.discoverMcpTools('owner', 'hpcc', ['order:submit']), /jurisdiction is not granted/);
  assert.throws(() => runtime.discoverMcpTools('engineer', 'hpcc', ['strategy:evaluate']), /lacks requested/);
  assert.throws(() => runtime.discoverMcpTools('engineer', 'hpcc', ['context:compile', '']), /capability names/);
});

test('runtime dispatches capabilities through policy, registry and audit boundaries', async () => {
  const runtime = makeRuntime({
    assets: [asset],
    brokers: [broker],
    mcp: { servers: [mcpServer], tools: [mcpTool] },
    policies: new PolicyRegistry([policy]),
    approvals: new ApprovalLedger(organization),
    capabilityHandlers: {
      'order.submit': async ({ request, mcpTool: tool }) => ({ accepted: true, action: request.action, tool: tool?.id ?? null }),
    },
  });
  const before = runtime.executionDiagnostics().dispatchAuditEvents;
  const denied = await runtime.dispatchCapability({
    tenantId: 'stratagem', positionId: 'trader', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit', now: 1_000,
  });
  assert.equal(denied.allowed, false);
  assert.ok(denied.reasons.includes('capability_denied'));

  const approved = await runtime.dispatchCapability({
    tenantId: 'stratagem', positionId: 'owner', jurisdiction: 'trading',
    action: 'order.submit', capability: 'order:submit',
    resource: { kind: 'asset', id: 'AAPL' }, now: 1_000,
  });
  assert.equal(approved.allowed, true);
  assert.equal(approved.completed, true);
  assert.equal(approved.resource?.id, 'AAPL');
  assert.equal(runtime.executionDiagnostics().dispatchAuditEvents, before + 2);
});

test('runtime asset and broker registries gate owner command instrument validation before submission', async () => {
  const fake = createPorts();
  const runtime = makeRuntime({ ownerCommandPorts: fake.ports, assets: [asset], brokers: [broker] });
  const executed = await runtime.processOwnerCommand(purchase());
  assert.equal(executed.status, 'EXECUTED');
  assert.equal(executed.orderId, 'order-1');
  assert.equal(fake.submits.length, 1);
  assert.equal(fake.reports.length, 1);

  const unregistered = await runtime.processOwnerCommand(purchase({ commandId: 'cmd-msft', instrument: 'MSFT' }));
  assert.equal(unregistered.status, 'PENDING_RECOVERY');
  assert.match(unregistered.message, /asset_not_registered/);
  assert.equal(fake.submits.length, 1);

  const exchangeAsset = await runtime.processOwnerCommand(purchase({ commandId: 'cmd-isin', instrument: 'US0378331005' }));
  assert.equal(exchangeAsset.status, 'EXECUTED');
  assert.equal(fake.submits.length, 2);
});

test('runtime denies owner orders when no verified executable broker or compatible broker exists', async () => {
  const fake = createPorts();
  const noBroker = makeRuntime({
    ownerCommandPorts: fake.ports, assets: [asset],
    brokers: [{ ...broker, status: 'UNVERIFIED', apiAvailable: false }],
  });
  const denied = await noBroker.processOwnerCommand(purchase());
  assert.equal(denied.status, 'PENDING_RECOVERY');
  assert.match(denied.message, /no_verified_broker_available/);
  assert.equal(fake.submits.length, 0);
  assert.equal(fake.reports.length, 0);

  const incompatible = makeRuntime({
    ownerCommandPorts: fake.ports,
    assets: [{ ...asset, brokerIds: ['broker-other'] }],
    brokers: [broker],
  });
  const incompatibleReport = await incompatible.processOwnerCommand(purchase({ commandId: 'cmd-incompatible' }));
  assert.equal(incompatibleReport.status, 'PENDING_RECOVERY');
  assert.match(incompatibleReport.message, /no_verified_broker_for_asset/);
  assert.equal(fake.submits.length, 0);
});

test('runtime exposes effective authority and delegation decisions with tenant isolation', () => {
  const mutableOrganization: OrganizationGraph = structuredClone(organization);
  const delegations = new DelegationRegistry(mutableOrganization, { clock: () => 1_000 });
  delegations.issue({
    id: 'deleg-1', tenantId: 'stratagem', fromPositionId: 'owner', toPositionId: 'trader',
    capabilities: ['strategy:evaluate'], jurisdictions: ['trading'],
    reason: 'Temporary evaluation coverage', expiresAt: 5_000, now: 1_000,
  });
  const runtime = makeRuntime({ delegations });
  const authority = runtime.effectiveAuthority('trader');
  assert.deepEqual(authority.lineage, ['board', 'trader']);
  assert.ok(authority.capabilities.includes('strategy:evaluate'));

  const allowed = runtime.delegationDecision({
    tenantId: 'stratagem', fromPositionId: 'owner', toPositionId: 'trader',
    capability: 'strategy:evaluate', jurisdiction: 'trading', now: 2_000,
  });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.grantId, 'deleg-1');
  assert.throws(() => runtime.delegationDecision({
    tenantId: 'other', fromPositionId: 'owner', toPositionId: 'trader',
    capability: 'strategy:evaluate', jurisdiction: 'trading', now: 2_000,
  }), /tenant mismatch/);
  assert.throws(() => makeRuntime().delegationDecision({
    tenantId: 'stratagem', fromPositionId: 'owner', toPositionId: 'trader',
    capability: 'strategy:evaluate', jurisdiction: 'trading',
  }), /not configured/);
});
