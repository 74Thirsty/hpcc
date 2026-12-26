export type StratagemRiskPolicy = {
  maxPerTradeLossPct: number;
  maxDeployPctSettledCash: number;
  allowMargin: boolean;
  maxDailyLossPct: number;
  maxOpenPositions: number;
  maxAggregateWorstCaseLossPct: number;
  maxGrossExposurePct: number;
  allowOvernight: boolean;
};

export type EntryRiskSnapshot = {
  observedAtMs: number;
  nowMs: number;
  maxDataAgeMs: number;
  complete: boolean;
  account: {
    equityUsd: number;
    settledCashUsd: number;
    dailyStartEquityUsd: number;
    currentEquityUsd: number;
    unbookedCostsUsd: number;
  };
  exposure: {
    openPositions: number;
    pendingOrders: number;
    pendingReservedCashUsd: number;
    aggregateWorstCaseLossUsd: number;
    grossExposureUsd: number;
  };
  proposal: {
    maxLossUsd: number;
    estimatedFeesUsd: number;
    deploymentUsd: number;
    usesMargin: boolean;
    willHoldOvernight: boolean;
  };
};

export type RiskDecision = {
  allowed: boolean;
  reason: string | null;
  reasons: string[];
  checks: {
    n1: boolean;
    n2: boolean;
    n3: boolean;
    n4PositionCount: boolean;
    n4AggregateWorstCaseLoss: boolean;
    n4GrossExposure: boolean;
    n4Overnight: boolean;
  };
  thresholds: {
    n1MaxLossUsd: number;
    n2AvailableCashUsd: number;
    n3DailyLossUsd: number;
    n3MaxDailyLossUsd: number;
    n4AggregateWorstCaseLossUsd: number;
    n4GrossExposureUsd: number;
  };
};

type LooseObject = Record<string, unknown>;
const object = (value: unknown): LooseObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as LooseObject : {};
const finiteNonNegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
const fraction = (value: unknown): value is number => finiteNonNegative(value) && value <= 1;

/** Map the current Trader's approved N1-N4 document without copying policy values into HPCC core. */
export function stratagemRiskPolicyFromConfig(raw: unknown): StratagemRiskPolicy {
  const config = object(raw);
  if (config.schema !== 'stratagem.risk_governance' || object(config.owner_approval).status !== 'APPROVED') {
    throw new Error('risk policy not approved');
  }
  const limits = object(config.limits);
  const n1 = object(limits.N1);
  const n2 = object(limits.N2);
  const n3 = object(limits.N3);
  const n4 = object(limits.N4);
  const aggregate = object(n4.max_aggregate_worst_case_loss);
  const gross = object(n4.max_gross_exposure);
  if ([n1, n2, n3, n4].some((limit) => limit.approved !== true)) throw new Error('risk policy not approved');
  if (
    !fraction(n1.value) || !fraction(n2.value) || typeof n2.allow_margin !== 'boolean' ||
    !fraction(n3.value) || !Number.isInteger(n4.max_open_positions) || (n4.max_open_positions as number) < 0 ||
    !fraction(aggregate.value) || !fraction(gross.value) || !finiteNonNegative(n4.max_overnight_exposure)
  ) throw new Error('risk policy invalid');
  if (n4.max_overnight_exposure !== 0) throw new Error('risk policy unsupported: non-zero overnight exposure');
  return {
    maxPerTradeLossPct: n1.value,
    maxDeployPctSettledCash: n2.value,
    allowMargin: n2.allow_margin,
    maxDailyLossPct: n3.value,
    maxOpenPositions: n4.max_open_positions as number,
    maxAggregateWorstCaseLossPct: aggregate.value,
    maxGrossExposurePct: gross.value,
    allowOvernight: false,
  };
}

const roundUsd = (value: number) => Math.round((value + Number.EPSILON) * 100_000_000) / 100_000_000;

/** Entry-only N1-N4 gate. Management and exits need separate lifecycle policy. */
export function evaluateEntryRisk(policy: StratagemRiskPolicy, snapshot: EntryRiskSnapshot): RiskDecision {
  if (!snapshot?.complete) return denied('risk_context_incomplete');
  if (!policy || typeof policy !== 'object') return denied('risk_policy_invalid');
  if (!snapshot.account || !snapshot.exposure || !snapshot.proposal) return denied('risk_context_invalid');
  if (
    !finiteNonNegative(snapshot.observedAtMs) || !finiteNonNegative(snapshot.nowMs) ||
    !finiteNonNegative(snapshot.maxDataAgeMs) || snapshot.observedAtMs > snapshot.nowMs
  ) return denied('risk_context_invalid_time');
  if (snapshot.nowMs - snapshot.observedAtMs > snapshot.maxDataAgeMs) return denied('risk_context_stale');
  const values = [
    snapshot.account?.equityUsd, snapshot.account?.settledCashUsd,
    snapshot.account?.dailyStartEquityUsd, snapshot.account?.currentEquityUsd, snapshot.account?.unbookedCostsUsd,
    snapshot.exposure?.openPositions, snapshot.exposure?.pendingOrders,
    snapshot.exposure?.pendingReservedCashUsd, snapshot.exposure?.aggregateWorstCaseLossUsd,
    snapshot.exposure.grossExposureUsd, snapshot.proposal?.maxLossUsd,
    snapshot.proposal?.estimatedFeesUsd, snapshot.proposal?.deploymentUsd,
  ];
  if (
    values.some((value) => !finiteNonNegative(value)) ||
    !Number.isInteger(snapshot.exposure.openPositions) || !Number.isInteger(snapshot.exposure.pendingOrders) ||
    typeof snapshot.proposal.usesMargin !== 'boolean' || typeof snapshot.proposal.willHoldOvernight !== 'boolean' ||
    !fraction(policy.maxPerTradeLossPct) || !fraction(policy.maxDeployPctSettledCash) ||
    typeof policy.allowMargin !== 'boolean' || !fraction(policy.maxDailyLossPct) ||
    !Number.isInteger(policy.maxOpenPositions) || policy.maxOpenPositions < 0 ||
    !fraction(policy.maxAggregateWorstCaseLossPct) || !fraction(policy.maxGrossExposurePct) ||
    typeof policy.allowOvernight !== 'boolean'
  ) return denied('risk_context_invalid');

  const account = snapshot.account;
  const exposure = snapshot.exposure;
  const proposal = snapshot.proposal;
  const n1MaxLossUsd = roundUsd(account.equityUsd * policy.maxPerTradeLossPct);
  const n2AvailableCashUsd = roundUsd(Math.max(0, account.settledCashUsd - exposure.pendingReservedCashUsd));
  const n2MaxDeployUsd = roundUsd(account.settledCashUsd * policy.maxDeployPctSettledCash);
  const n3DailyLossUsd = roundUsd(Math.max(0, account.dailyStartEquityUsd - account.currentEquityUsd + account.unbookedCostsUsd));
  const n3MaxDailyLossUsd = roundUsd(account.dailyStartEquityUsd * policy.maxDailyLossPct);
  const n4AggregateWorstCaseLossUsd = roundUsd(account.equityUsd * policy.maxAggregateWorstCaseLossPct);
  const n4GrossExposureUsd = roundUsd(account.equityUsd * policy.maxGrossExposurePct);
  const totalRiskUsd = roundUsd(proposal.maxLossUsd + proposal.estimatedFeesUsd);
  const totalDeploymentUsd = roundUsd(proposal.deploymentUsd + proposal.estimatedFeesUsd);
  const checks = {
    n1: totalRiskUsd <= n1MaxLossUsd,
    n2: (policy.allowMargin || !proposal.usesMargin) && totalDeploymentUsd <= Math.min(n2AvailableCashUsd, n2MaxDeployUsd),
    n3: n3DailyLossUsd <= n3MaxDailyLossUsd,
    n4PositionCount: exposure.openPositions + exposure.pendingOrders + 1 <= policy.maxOpenPositions,
    n4AggregateWorstCaseLoss: exposure.aggregateWorstCaseLossUsd + totalRiskUsd <= n4AggregateWorstCaseLossUsd,
    n4GrossExposure: exposure.grossExposureUsd + proposal.deploymentUsd <= n4GrossExposureUsd,
    n4Overnight: !proposal.willHoldOvernight || policy.allowOvernight,
  };
  const reasons = Object.entries(checks).filter(([, pass]) => !pass).map(([name]) => `${name}_denied`);
  return {
    allowed: reasons.length === 0,
    reason: reasons[0] ?? null,
    reasons,
    checks,
    thresholds: {
      n1MaxLossUsd,
      n2AvailableCashUsd,
      n3DailyLossUsd,
      n3MaxDailyLossUsd,
      n4AggregateWorstCaseLossUsd,
      n4GrossExposureUsd,
    },
  };
}

function denied(reason: string): RiskDecision {
  return {
    allowed: false,
    reason,
    reasons: [reason],
    checks: {
      n1: false, n2: false, n3: false, n4PositionCount: false,
      n4AggregateWorstCaseLoss: false, n4GrossExposure: false, n4Overnight: false,
    },
    thresholds: {
      n1MaxLossUsd: 0, n2AvailableCashUsd: 0, n3DailyLossUsd: 0,
      n3MaxDailyLossUsd: 0, n4AggregateWorstCaseLossUsd: 0, n4GrossExposureUsd: 0,
    },
  };
}
