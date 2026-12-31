import { estimateExecutionCosts, netExpectedValue, type ExecutionCostInput, type CostEstimate } from './cost-model.ts';
import { rankOpportunities, type OpportunityCandidate, type RankedOpportunity } from './opportunity-ranking.ts';
import type { StrategyAlert } from './surveillance.ts';

export interface AlertQualificationInput {
  alert: StrategyAlert;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  quantity: number;
  requiredCapital: number;
  marketRegime: string;
  posterior: { mean: number; stddev: number; observations: number };
  cost: Omit<ExecutionCostInput, 'entry' | 'stop' | 'quantity'>;
  missingDataCount: number;
  quoteIssueCount: number;
}
export type AlertQualificationResult =
  | { ok: true; candidate: OpportunityCandidate; ranked: RankedOpportunity; cost: Extract<CostEstimate, { ok: true }>; feeVerified: boolean; executionAuthorized: false }
  | { ok: false; reason: string; executionAuthorized: false };

/** Deterministic alert→posterior+cost→net-EV→rank path; never creates execution authority. */
export function qualifyStrategyAlert(input: AlertQualificationInput): AlertQualificationResult {
  if (!input?.alert || input.alert.executionAuthorized !== false || input.alert.state !== 'TRIGGERED' && input.alert.state !== 'QUALIFIED') {
    return { ok: false, reason: 'alert_not_eligible', executionAuthorized: false };
  }
  if (!input.marketRegime.trim()) return { ok: false, reason: 'market_regime_required', executionAuthorized: false };
  const cost = estimateExecutionCosts({ ...input.cost, entry: input.entry, stop: input.stop, quantity: input.quantity });
  if (!cost.ok) return { ok: false, reason: cost.reason, executionAuthorized: false };
  if (!cost.feeRateVerified) return { ok: false, reason: 'fee_schedule_unverified', executionAuthorized: false };
  if (!Number.isFinite(input.target) || input.target <= 0 || !Number.isFinite(input.requiredCapital) || input.requiredCapital <= 0) {
    return { ok: false, reason: 'invalid_reward_or_capital', executionAuthorized: false };
  }
  const grossWin = Math.abs(input.target - input.entry) * input.quantity;
  const grossLoss = Math.abs(input.entry - input.stop) * input.quantity;
  const expected = netExpectedValue({ winProbability: input.posterior.mean, averageWinGross: grossWin, averageLossGross: grossLoss, costPerTrade: cost.totalCost });
  if (!expected.ok) return { ok: false, reason: expected.reason, executionAuthorized: false };
  if (cost.costToRiskRatio === null) return { ok: false, reason: 'zero_risk_distance', executionAuthorized: false };
  const candidate: OpportunityCandidate = {
    strategyId: input.alert.strategyId, instrument: input.alert.instrument, direction: input.direction,
    qualified: expected.expectedValue > 0, expectedValue: expected.expectedValue, requiredCapital: input.requiredCapital,
    costToRiskRatio: cost.costToRiskRatio,
    missingDataCount: input.missingDataCount, quoteIssueCount: input.quoteIssueCount,
    posterior: input.posterior,
  };
  if (!Number.isFinite(candidate.costToRiskRatio)) return { ok: false, reason: 'zero_risk_distance', executionAuthorized: false };
  const ranked = rankOpportunities([candidate])[0];
  return { ok: true, candidate, ranked, cost, feeVerified: true, executionAuthorized: false };
}
