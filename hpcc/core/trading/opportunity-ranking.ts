export interface OpportunityCandidate {
  strategyId: string;
  instrument: string;
  direction: 'LONG' | 'SHORT';
  qualified: boolean;
  expectedValue: number;
  requiredCapital: number;
  costToRiskRatio: number;
  missingDataCount: number;
  quoteIssueCount: number;
  posterior: { mean: number; stddev: number; observations: number };
}
export interface RankedOpportunity extends OpportunityCandidate {
  score: number;
  returnOnCapital: number;
  uncertaintyPenalty: number;
  costPenalty: number;
  dataPenalty: number;
  reason: string;
}
const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function rankOpportunities(candidates: readonly OpportunityCandidate[]): RankedOpportunity[] {
  if (!Array.isArray(candidates)) throw new Error('opportunity candidates must be an array');
  return candidates.map((candidate) => {
    const inputsValid = candidate && typeof candidate.strategyId === 'string' && candidate.strategyId.length > 0 &&
      typeof candidate.instrument === 'string' && candidate.instrument.length > 0 &&
      (candidate.direction === 'LONG' || candidate.direction === 'SHORT') &&
      valid(candidate.expectedValue) && valid(candidate.requiredCapital) && candidate.requiredCapital > 0 &&
      valid(candidate.costToRiskRatio) && candidate.costToRiskRatio >= 0 &&
      Number.isSafeInteger(candidate.missingDataCount) && candidate.missingDataCount >= 0 &&
      Number.isSafeInteger(candidate.quoteIssueCount) && candidate.quoteIssueCount >= 0 &&
      valid(candidate.posterior?.mean) && candidate.posterior.mean >= 0 && candidate.posterior.mean <= 1 &&
      valid(candidate.posterior?.stddev) && candidate.posterior.stddev >= 0 &&
      Number.isSafeInteger(candidate.posterior?.observations) && candidate.posterior.observations >= 0;
    if (!inputsValid) throw new Error('opportunity ranking input is invalid');
    const returnOnCapital = candidate.expectedValue / candidate.requiredCapital;
    const uncertaintyPenalty = candidate.posterior.stddev * 0.5;
    const costPenalty = candidate.costToRiskRatio * 0.1;
    const dataPenalty = candidate.missingDataCount * 0.03 + candidate.quoteIssueCount * 0.01;
    const qualified = candidate.qualified && candidate.expectedValue > 0;
    const score = qualified
      ? candidate.posterior.mean * 0.4 + returnOnCapital * 3 + candidate.expectedValue * 0.2 - uncertaintyPenalty - costPenalty - dataPenalty
      : -Infinity;
    return { ...candidate, qualified, score, returnOnCapital, uncertaintyPenalty, costPenalty, dataPenalty, reason: qualified ? 'qualified' : candidate.qualified ? 'non_positive_expected_value' : 'setup_unqualified' };
  }).sort((a, b) => b.score - a.score || a.strategyId.localeCompare(b.strategyId) || a.instrument.localeCompare(b.instrument));
}

export function selectOpportunities(candidates: readonly OpportunityCandidate[], limits: { maxPositions: number; maxPerInstrument: number }): { ranked: RankedOpportunity[]; selected: RankedOpportunity[] } {
  if (!Number.isSafeInteger(limits.maxPositions) || limits.maxPositions < 1 || !Number.isSafeInteger(limits.maxPerInstrument) || limits.maxPerInstrument < 1) {
    throw new Error('opportunity selection limits must be positive integers');
  }
  const ranked = rankOpportunities(candidates);
  const selected: RankedOpportunity[] = [];
  const perInstrument = new Map<string, number>();
  for (const item of ranked) {
    if (!item.qualified) continue;
    const count = perInstrument.get(item.instrument) ?? 0;
    if (count >= limits.maxPerInstrument) continue;
    selected.push(item);
    perInstrument.set(item.instrument, count + 1);
    if (selected.length >= limits.maxPositions) break;
  }
  return { ranked, selected };
}
