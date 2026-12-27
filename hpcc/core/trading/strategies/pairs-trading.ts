export type PairsTradingResult = { direction: 'LONG' | 'SHORT' | null; zScore: number | null };

/** STRATEGY-074 ratio-reversion core: latest 30 paired price ratios, threshold ±2. */
export function evaluatePairsTrading(ratios: readonly number[]): PairsTradingResult {
  if (ratios.length < 30) return { direction: null, zScore: null };
  const window = ratios.slice(-30);
  if (window.some((value) => !Number.isFinite(value) || value <= 0)) return { direction: null, zScore: null };
  const mean = window.reduce((sum, value) => sum + value, 0) / window.length;
  const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / window.length;
  const deviation = Math.sqrt(variance);
  if (deviation === 0) return { direction: null, zScore: 0 };
  const zScore = (window.at(-1)! - mean) / deviation;
  return { direction: zScore <= -2 ? 'LONG' : zScore >= 2 ? 'SHORT' : null, zScore };
}
