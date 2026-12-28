import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VerifiedFeeScheduleRegistry,
  resolveVerifiedExecutionCosts,
  type VerifiedFeeSchedule,
} from '../core/trading/fee-schedule.ts';
import { createAssetRegistry, createBrokerIndex } from '../core/resources/index.ts';
import type { AssetDefinition, BrokerDefinition } from '../core/resources/index.ts';
import { ASSE_RUNTIME_SERVICES } from '../adapters/asse/runtime-services.ts';

const broker: BrokerDefinition = {
  id: 'broker:rh',
  name: 'Verified test broker',
  status: 'VERIFIED_TEST',
  assetClasses: ['equities', 'cryptocurrency'],
  orderTypes: ['market', 'limit'],
  capabilities: ['submit-order'],
  accountTypes: ['individual'],
  apiAvailable: true,
  mcpServerIds: [],
  fees: { equityPerOrder: 0 },
  spreadConsiderations: ['market-dependent'],
  fractionalTrading: true,
  minimumOrders: { equity: 1 },
  tradingHours: ['US_REGULAR'],
  settlement: ['T+1'],
  restrictions: [],
  authentication: { mode: 'external-secret-reference' },
  version: 1,
};

const asset: AssetDefinition = {
  id: 'asset:equity:AAPL',
  assetClass: 'equities',
  identifiers: { symbol: 'AAPL', mic: 'XNAS' },
  venues: ['XNAS'],
  brokerIds: ['broker:rh'],
  marketHours: ['US_REGULAR'],
  restrictions: [],
  minimumOrder: { quantity: 1 },
  liquidity: { tier: 'high' },
  dataSources: ['market-data:primary'],
  compatibleStrategyIds: ['scalp_vwap_reclaim'],
  version: 1,
};

const equitySchedule: VerifiedFeeSchedule = {
  scheduleId: 'fee:rh:aapl:2026-12',
  brokerId: 'broker:rh',
  assetClass: 'equities',
  instrument: 'AAPL',
  spread: 0.02,
  slippageBps: 2,
  feePerShare: 0.005,
  feeFlat: 0,
  verified: true,
  source: 'broker-schedule-fixture:rh:2026-12',
  version: 2,
  effectiveFrom: 1_000,
  expiresAt: 10_000,
};

test('resolves execution costs from a verified broker/asset fee schedule instead of caller assumptions', () => {
  const registry = new VerifiedFeeScheduleRegistry([equitySchedule]);
  const resolved = resolveVerifiedExecutionCosts({
    feeSchedules: registry,
    brokers: createBrokerIndex([broker]),
    assets: createAssetRegistry([asset]),
    brokerId: 'broker:rh',
    instrument: 'AAPL',
    entry: 100,
    stop: 98,
    quantity: 2,
    now: 5_000,
  });
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.scheduleId, equitySchedule.scheduleId);
  assert.equal(resolved.scheduleVersion, 2);
  assert.equal(resolved.source, equitySchedule.source);
  assert.equal(resolved.assetId, asset.id);
  assert.equal(resolved.brokerId, broker.id);
  assert.equal(resolved.assetClass, 'equity');
  assert.equal(resolved.costInput.feeScheduleVerified, true);
  assert.equal(resolved.costInput.feePerShare, 0.005);
  assert.equal(resolved.cost.feeRateVerified, true);
  assert.equal(resolved.cost.totalCost, 0.02 * 2 + 100 * (2 / 10_000) * 2 * 2 + 0.005 * 2 * 2);

  const cryptoAsset: AssetDefinition = {
    ...asset, id: 'asset:crypto:BTC', assetClass: 'cryptocurrency', identifiers: { symbol: 'BTC' },
    brokerIds: ['broker:rh'], compatibleStrategyIds: [],
  };
  const cryptoRegistry = new VerifiedFeeScheduleRegistry([{
    scheduleId: 'fee:rh:btc', brokerId: 'broker:rh', assetClass: 'cryptocurrency', instrument: 'BTC',
    spread: 0.5, slippageBps: 8, feeRate: 0.001, feeFlat: 0.25, verified: true,
    source: 'broker-schedule-fixture:rh:crypto', version: 1, effectiveFrom: 1_000, expiresAt: 10_000,
  }]);
  const crypto = resolveVerifiedExecutionCosts({
    feeSchedules: cryptoRegistry,
    brokers: createBrokerIndex([broker]),
    assets: createAssetRegistry([cryptoAsset]),
    brokerId: 'broker:rh',
    instrument: 'BTC',
    entry: 100,
    stop: 95,
    quantity: 1,
    bidDepth: 2,
    askDepth: 2,
    now: 5_000,
  });
  assert.equal(crypto.ok, true);
  if (crypto.ok) {
    assert.equal(crypto.assetClass, 'crypto');
    assert.equal(crypto.costInput.feeRateVerified, true);
    assert.equal(crypto.cost.feeRateVerified, true);
    assert.ok(crypto.cost.slippageDepthPenaltyBps > 0);
    assert.ok(crypto.cost.totalCost > 0);
  }
});

test('validates fee schedules and rejects unverified, malformed, stale and ambiguous definitions', () => {
  assert.throws(() => new VerifiedFeeScheduleRegistry([{ ...equitySchedule, verified: false as never }]), /verified/i);
  assert.throws(() => new VerifiedFeeScheduleRegistry([{ ...equitySchedule, source: '' }]), /source/i);
  assert.throws(() => new VerifiedFeeScheduleRegistry([{ ...equitySchedule, version: 0 }]), /version/i);
  assert.throws(() => new VerifiedFeeScheduleRegistry([{ ...equitySchedule, feePerShare: -1 }]), /fee/i);
  assert.throws(() => new VerifiedFeeScheduleRegistry([{ ...equitySchedule, slippageBps: Number.NaN }]), /slippage/i);
  assert.throws(() => new VerifiedFeeScheduleRegistry([{ ...equitySchedule, expiresAt: 500 }]), /effective/i);
  assert.throws(() => new VerifiedFeeScheduleRegistry([{ ...equitySchedule, feePerShare: undefined }]), /fee/i);
  assert.throws(() => new VerifiedFeeScheduleRegistry([equitySchedule, equitySchedule]), /unique|duplicate/i);

  const registry = new VerifiedFeeScheduleRegistry([equitySchedule]);
  assert.throws(() => registry.upsert({ ...equitySchedule, version: 2, source: 'updated' }), /version/i);
  registry.upsert({ ...equitySchedule, version: 3, feePerShare: 0.006, source: 'broker-schedule-fixture:rh:2027-01' });
  assert.equal(registry.list({ brokerId: 'broker:rh' }).length, 1);

  const base = {
    feeSchedules: registry,
    brokers: createBrokerIndex([broker]),
    assets: createAssetRegistry([asset]),
    brokerId: 'broker:rh', instrument: 'AAPL', entry: 100, stop: 98, quantity: 1, now: 5_000,
  };
  const unverifiedBroker = resolveVerifiedExecutionCosts({
    ...base, brokers: createBrokerIndex([{ ...broker, status: 'UNVERIFIED' }]),
  });
  assert.deepEqual(unverifiedBroker, { ok: false, reason: 'broker_unverified' });
  assert.deepEqual(resolveVerifiedExecutionCosts({
    ...base, brokers: createBrokerIndex([{ ...broker, status: 'DISABLED' }]),
  }), { ok: false, reason: 'broker_disabled' });
  assert.deepEqual(resolveVerifiedExecutionCosts({ ...base, brokers: undefined }), { ok: false, reason: 'broker_not_found' });
  assert.deepEqual(resolveVerifiedExecutionCosts({ ...base, assets: undefined }), { ok: false, reason: 'asset_not_registered' });
  assert.deepEqual(resolveVerifiedExecutionCosts({
    ...base, brokerId: 'broker:missing',
  }), { ok: false, reason: 'broker_not_found' });
  assert.deepEqual(resolveVerifiedExecutionCosts({
    ...base, instrument: 'MSFT',
  }), { ok: false, reason: 'asset_not_registered' });
  assert.deepEqual(resolveVerifiedExecutionCosts({
    ...base, assets: createAssetRegistry([{ ...asset, brokerIds: ['broker:other'] }]),
  }), { ok: false, reason: 'broker_asset_mismatch' });
  assert.deepEqual(resolveVerifiedExecutionCosts({
    ...base, brokerId: 'broker:other', brokers: createBrokerIndex([{ ...broker, id: 'broker:other' }]),
  }), { ok: false, reason: 'broker_asset_mismatch' });
  assert.deepEqual(resolveVerifiedExecutionCosts({ ...base, now: 10_001 }), { ok: false, reason: 'fee_schedule_expired' });
  assert.deepEqual(resolveVerifiedExecutionCosts({ ...base, now: 999 }), { ok: false, reason: 'fee_schedule_not_effective' });
  assert.deepEqual(resolveVerifiedExecutionCosts({
    ...base, feeSchedules: new VerifiedFeeScheduleRegistry([]),
  }), { ok: false, reason: 'fee_schedule_missing' });
  assert.deepEqual(resolveVerifiedExecutionCosts({
    ...base, spread: -1,
  }), { ok: false, reason: 'invalid_cost_assumptions' });
  assert.deepEqual(resolveVerifiedExecutionCosts({
    ...base, entry: Number.NaN,
  }), { ok: false, reason: 'invalid_cost_inputs' });
});

test('runtime resolves verified costs and qualifies alerts without caller-supplied fee assumptions', async () => {
  const { createHpccRuntime } = await import('../core/application/runtime.ts');
  const { StrategyPerformanceService } = await import('../core/trading/strategy-performance.ts');
  const outcomes = {
    rows: [] as Array<Record<string, unknown>>,
    async record(row: Record<string, unknown>) { outcomes.rows.push(row); return true; },
    async list(input: { tenantId: string; accountId: string; strategyId: string }) {
      return outcomes.rows.filter((row) => row.tenantId === input.tenantId && row.accountId === input.accountId && row.strategyId === input.strategyId) as never;
    },
  };
  const organization = {
    organizationId: 'org',
    positions: [{
      id: 'trader', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'],
      capabilities: ['order:prepare', 'order:submit', 'strategy:rank', 'strategy:performance:read', 'strategy:performance:record'],
    }],
  };
  const runtime = createHpccRuntime({
    organization,
    contextSources: [],
    countTokens: () => 0, runtimeServices: ASSE_RUNTIME_SERVICES,
    strategyPerformance: new StrategyPerformanceService(outcomes as never),
    brokers: [broker],
    assets: [asset],
    feeSchedules: [equitySchedule],
  });
  const resolved = runtime.estimateVerifiedExecutionCosts('trader', 'trading', {
    brokerId: 'broker:rh', instrument: 'AAPL', entry: 100, stop: 98, quantity: 1, now: 5_000,
  });
  assert.equal(resolved.ok, true);
  await runtime.recordStrategyOutcome('trader', 'trading', {
    accountId: 'acct', outcomeId: 'prior-win', strategyId: 'scalp_vwap_reclaim',
    marketRegime: 'trend', observationKind: 'paper', outcomeBinaryNet: true,
  });
  const alert = {
    alertId: 'a1', strategyId: 'scalp_vwap_reclaim', strategyVersion: '1.0.0', instrument: 'AAPL',
    eventId: 'e1', detectedAt: 4_000, state: 'TRIGGERED' as const, reason: 'fixture', evidence: {}, executionAuthorized: false as const,
  };
  const qualified = await runtime.qualifyAlertWithVerifiedCosts('trader', 'trading', 'acct', {
    alert, direction: 'LONG', entry: 100, stop: 98, target: 104, quantity: 1, requiredCapital: 100,
    marketRegime: 'trend', brokerId: 'broker:rh', now: 5_000, missingDataCount: 0, quoteIssueCount: 0,
  });
  assert.equal(qualified.ok, true);
  if (qualified.ok) {
    assert.equal(qualified.executionAuthorized, false);
    assert.equal(qualified.feeVerified, true);
    assert.equal(qualified.cost.fees, 0.005 * 2);
  }
  const unverified = await runtime.qualifyAlertWithVerifiedCosts('trader', 'trading', 'acct', {
    alert, direction: 'LONG', entry: 100, stop: 98, target: 104, quantity: 1, requiredCapital: 100,
    marketRegime: 'trend', brokerId: 'broker:rh', now: 10_001, missingDataCount: 0, quoteIssueCount: 0,
  });
  assert.deepEqual(unverified, { ok: false, reason: 'fee_schedule_expired', executionAuthorized: false });

  const denied = createHpccRuntime({
    organization: { ...organization, positions: [{ ...organization.positions[0], capabilities: ['strategy:rank'] }] },
    contextSources: [], countTokens: () => 0, strategyPerformance: new StrategyPerformanceService(outcomes as never),
    brokers: [broker], assets: [asset], feeSchedules: [equitySchedule],
  });
  assert.throws(() => denied.estimateVerifiedExecutionCosts('trader', 'trading', {
    brokerId: 'broker:rh', instrument: 'AAPL', entry: 100, stop: 98, quantity: 1, now: 5_000,
  }), /order:prepare/);
});
