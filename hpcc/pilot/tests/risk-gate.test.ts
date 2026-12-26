import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateEntryRisk, stratagemRiskPolicyFromConfig } from '../src/risk-gate.ts';

const config = {
  schema: 'stratagem.risk_governance',
  owner_approval: { status: 'APPROVED' },
  limits: {
    N1: { approved: true, value: 0.1 },
    N2: { approved: true, value: 1, allow_margin: false },
    N3: { approved: true, value: 0.2 },
    N4: {
      approved: true,
      max_open_positions: 2,
      max_aggregate_worst_case_loss: { value: 0.15 },
      max_gross_exposure: { value: 0.8 },
      max_overnight_exposure: 0,
    },
  },
};

const policy = stratagemRiskPolicyFromConfig(config);
const snapshot = {
  observedAtMs: 10_000,
  nowMs: 10_100,
  maxDataAgeMs: 500,
  complete: true,
  account: { equityUsd: 1_000, settledCashUsd: 500, dailyStartEquityUsd: 1_000, currentEquityUsd: 990, unbookedCostsUsd: 0 },
  exposure: { openPositions: 0, pendingOrders: 0, pendingReservedCashUsd: 0, aggregateWorstCaseLossUsd: 0, grossExposureUsd: 0 },
  proposal: { maxLossUsd: 50, estimatedFeesUsd: 0, deploymentUsd: 200, usesMargin: false, willHoldOvernight: false },
};

test('maps only approved, complete Stratagem N1-N4 configuration into a generic tenant policy', () => {
  assert.equal(policy.maxPerTradeLossPct, 0.1);
  assert.equal(policy.maxOpenPositions, 2);
  assert.equal(policy.allowOvernight, false);
  assert.throws(() => stratagemRiskPolicyFromConfig({ ...config, owner_approval: { status: 'DRAFT' } }), /risk policy not approved/);
});

test('rejects unsupported non-zero overnight limits rather than treating them as an unlimited boolean', () => {
  assert.throws(
    () => stratagemRiskPolicyFromConfig({
      ...config,
      limits: { ...config.limits, N4: { ...config.limits.N4, max_overnight_exposure: 100 } },
    }),
    /risk policy unsupported/,
  );
});
test('allows an entry only when fresh account, cash, daily-loss, and every N1-N4 check pass', () => {
  const result = evaluateEntryRisk(policy, snapshot);
  assert.equal(result.allowed, true);
  assert.deepEqual(Object.values(result.checks), [true, true, true, true, true, true, true]);
});

test('fails closed when risk context is incomplete, stale, or future-dated', () => {
  assert.equal(evaluateEntryRisk(policy, { ...snapshot, complete: false }).reason, 'risk_context_incomplete');
  assert.equal(evaluateEntryRisk(policy, { ...snapshot, observedAtMs: 9_000 }).reason, 'risk_context_stale');
  assert.equal(evaluateEntryRisk(policy, { ...snapshot, observedAtMs: 10_200 }).reason, 'risk_context_invalid_time');
});

test('fails closed on malformed policy or missing risk snapshot sections', () => {
  assert.equal(evaluateEntryRisk(policy, { complete: true } as never).reason, 'risk_context_invalid');
  assert.equal(evaluateEntryRisk(undefined as never, snapshot).reason, 'risk_policy_invalid');
});
test('enforces N1 maximum loss per trade', () => {
  const result = evaluateEntryRisk(policy, { ...snapshot, proposal: { ...snapshot.proposal, maxLossUsd: 101 } });
  assert.equal(result.allowed, false);
  assert.equal(result.checks.n1, false);
});

test('includes estimated fees in both per-trade risk and required settled capital', () => {
  const result = evaluateEntryRisk(policy, {
    ...snapshot,
    proposal: { ...snapshot.proposal, maxLossUsd: 100, estimatedFeesUsd: 0.005 },
  });
  assert.equal(result.allowed, false);
  assert.equal(result.checks.n1, false);
  assert.equal(result.checks.n2, true);
});
test('reserves pending order cash before checking N2 settled cash', () => {
  const result = evaluateEntryRisk(policy, { ...snapshot, exposure: { ...snapshot.exposure, pendingReservedCashUsd: 350 } });
  assert.equal(result.allowed, false);
  assert.equal(result.checks.n2, false);
});

test('blocks new entries after N3 daily drawdown breach', () => {
  const result = evaluateEntryRisk(policy, { ...snapshot, account: { ...snapshot.account, currentEquityUsd: 790 } });
  assert.equal(result.allowed, false);
  assert.equal(result.checks.n3, false);
});

test('includes unbooked costs in N3 daily loss without double-counting equity loss', () => {
  const result = evaluateEntryRisk(policy, {
    ...snapshot,
    account: { ...snapshot.account, unbookedCostsUsd: 191 },
  });
  assert.equal(result.allowed, false);
  assert.equal(result.checks.n3, false);
  assert.equal(result.thresholds.n3DailyLossUsd, 201);
});
test('enforces all N4 exposure, position-count, and overnight constraints together', () => {
  const cases = [
    { exposure: { ...snapshot.exposure, openPositions: 2 }, proposal: snapshot.proposal, failed: 'n4PositionCount' },
    { exposure: { ...snapshot.exposure, aggregateWorstCaseLossUsd: 110 }, proposal: snapshot.proposal, failed: 'n4AggregateWorstCaseLoss' },
    { exposure: { ...snapshot.exposure, grossExposureUsd: 700 }, proposal: snapshot.proposal, failed: 'n4GrossExposure' },
    { exposure: snapshot.exposure, proposal: { ...snapshot.proposal, willHoldOvernight: true }, failed: 'n4Overnight' },
  ];
  for (const change of cases) {
    const result = evaluateEntryRisk(policy, { ...snapshot, exposure: change.exposure, proposal: change.proposal });
    assert.equal(result.allowed, false);
    assert.equal(result.checks[change.failed as keyof typeof result.checks], false);
  }
});

test('fails closed on unknown exposure instead of treating missing data as zero', () => {
  const result = evaluateEntryRisk(policy, { ...snapshot, exposure: { ...snapshot.exposure, aggregateWorstCaseLossUsd: null as never } });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'risk_context_invalid');
});
