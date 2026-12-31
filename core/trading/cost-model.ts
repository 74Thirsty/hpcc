export type CostEstimate =
  | { ok: true; assetClass: 'equity' | 'crypto'; spreadCost: number; slippageCost: number; slippageDepthPenaltyBps: number; fees: number; totalCost: number; riskPerUnit: number; costToRiskRatio: number | null; feeRateVerified: boolean }
  | { ok: false; reason: string };

export interface ExecutionCostInput {
  assetClass?: string;
  entry: number;
  stop: number;
  quantity: number;
  spread?: number;
  slippageBps?: number;
  feePerShare?: number;
  feeFlat?: number;
  feeScheduleVerified?: boolean;
  bidDepth?: number | null;
  askDepth?: number | null;
  feeRate?: number;
  feeRateVerified?: boolean;
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const nonNegative = (value: unknown): value is number => finite(value) && value >= 0;

export function estimateExecutionCosts(input: ExecutionCostInput): CostEstimate {
  if (!input || !finite(input.entry) || input.entry <= 0 || !finite(input.stop) || input.stop <= 0 || !finite(input.quantity) || input.quantity <= 0) {
    return { ok: false, reason: 'invalid_cost_inputs' };
  }
  const assetClass = (input.assetClass ?? 'equity').toLowerCase();
  if (assetClass !== 'equity' && assetClass !== 'crypto') return { ok: false, reason: 'unsupported_asset_class' };
  const spread = input.spread ?? 0;
  const slippageBps = input.slippageBps ?? (assetClass === 'crypto' ? 8 : 5);
  const feeFlat = input.feeFlat ?? 0;
  if (!nonNegative(spread) || !nonNegative(slippageBps) || !nonNegative(feeFlat)) return { ok: false, reason: 'invalid_cost_assumptions' };
  const spreadCost = spread * input.quantity;
  let slippageDepthPenaltyBps = 0;
  let fees: number;
  let feeRateVerified = input.feeScheduleVerified === true;
  if (assetClass === 'equity') {
    const feePerShare = input.feePerShare ?? 0;
    if (!nonNegative(feePerShare)) return { ok: false, reason: 'invalid_fee_assumption' };
    fees = feeFlat + feePerShare * input.quantity * 2;
  } else {
    const feeRate = input.feeRate ?? 0.0015;
    if (!nonNegative(feeRate)) return { ok: false, reason: 'invalid_fee_assumption' };
    const depths = [input.bidDepth, input.askDepth].filter((depth): depth is number => finite(depth));
    if (depths.some((depth) => depth <= 0)) return { ok: false, reason: 'invalid_visible_depth' };
    const visibleDepth = depths.length ? Math.min(...depths) : null;
    slippageDepthPenaltyBps = visibleDepth === null ? 5 : Math.min(20, (input.quantity / visibleDepth) * 10);
    fees = feeFlat + input.entry * input.quantity * feeRate * 2;
    feeRateVerified = input.feeRateVerified === true;
  }
  const slippageCost = input.entry * ((slippageBps + slippageDepthPenaltyBps) / 10000) * input.quantity * 2;
  const totalCost = spreadCost + slippageCost + fees;
  const riskPerUnit = Math.abs(input.entry - input.stop);
  return { ok: true, assetClass, spreadCost, slippageCost, slippageDepthPenaltyBps, fees, totalCost, riskPerUnit, costToRiskRatio: riskPerUnit > 0 ? totalCost / (riskPerUnit * input.quantity) : null, feeRateVerified };
}

export type ExpectedValueResult =
  | { ok: true; expectedValue: number; netAverageWin: number; netAverageLoss: number; costPerTrade: number }
  | { ok: false; reason: string };

export function netExpectedValue(input: { winProbability: number; averageWinGross: number; averageLossGross: number; costPerTrade?: number }): ExpectedValueResult {
  if (!input || !finite(input.winProbability) || input.winProbability < 0 || input.winProbability > 1 ||
      !finite(input.averageWinGross) || input.averageWinGross < 0 || !finite(input.averageLossGross) || input.averageLossGross < 0 ||
      (input.costPerTrade !== undefined && !nonNegative(input.costPerTrade))) return { ok: false, reason: 'invalid_ev_inputs' };
  const costPerTrade = input.costPerTrade ?? 0;
  const netAverageWin = input.averageWinGross - costPerTrade;
  const netAverageLoss = input.averageLossGross + costPerTrade;
  return { ok: true, expectedValue: input.winProbability * netAverageWin - (1 - input.winProbability) * netAverageLoss, netAverageWin, netAverageLoss, costPerTrade };
}
