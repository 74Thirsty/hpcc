export interface RegimeBar { timestamp: string; open: number; high: number; low: number; close: number; volume: number }
export type MarketRegime = 'TRENDING_UP' | 'TRENDING_DOWN' | 'RANGING' | 'INSUFFICIENT_DATA' | 'INVALID_DATA';
export type VolatilityRegime = 'HIGH_VOLATILITY' | 'NORMAL_VOLATILITY' | 'LOW_VOLATILITY' | 'UNKNOWN';
export interface MarketRegimeResult {
  regime: MarketRegime;
  volatilityRegime: VolatilityRegime;
  shortSma: number | null;
  longSma: number | null;
  last: number | null;
  realizedVolatilityAnnual: number | null;
  atr14: number | null;
  atrPct: number | null;
  reason?: string;
}
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const empty = (regime: MarketRegime, reason: string): MarketRegimeResult => ({ regime, volatilityRegime: 'UNKNOWN', shortSma: null, longSma: null, last: null, realizedVolatilityAnnual: null, atr14: null, atrPct: null, reason });

export function detectMarketRegime(bars: readonly RegimeBar[], options: { shortPeriod?: number; longPeriod?: number } = {}): MarketRegimeResult {
  const shortPeriod = options.shortPeriod ?? 20;
  const longPeriod = options.longPeriod ?? 50;
  if (!Number.isSafeInteger(shortPeriod) || !Number.isSafeInteger(longPeriod) || shortPeriod < 2 || longPeriod < shortPeriod) throw new Error('regime SMA periods are invalid');
  if (!Array.isArray(bars) || bars.length < longPeriod) return empty('INSUFFICIENT_DATA', 'need_longer_history');
  let priorTime = -Infinity;
  for (const bar of bars) {
    const time = Date.parse(bar?.timestamp ?? '');
    if (!Number.isFinite(time) || time <= priorTime || !finite(bar.open) || !finite(bar.high) || !finite(bar.low) || !finite(bar.close) || !finite(bar.volume) ||
        bar.low <= 0 || bar.open <= 0 || bar.close <= 0 || bar.high <= 0 || bar.volume < 0 || bar.low > Math.min(bar.open, bar.close) || bar.high < Math.max(bar.open, bar.close) || bar.high < bar.low) {
      return empty('INVALID_DATA', 'invalid_or_non_chronological_bar');
    }
    priorTime = time;
  }
  const closes = bars.map((bar) => bar.close);
  const sma = (period: number) => closes.slice(-period).reduce((sum, close) => sum + close, 0) / period;
  const shortSma = sma(shortPeriod);
  const longSma = sma(longPeriod);
  const last = closes[closes.length - 1];
  let regime: MarketRegime = 'RANGING';
  if (last > shortSma && shortSma > longSma) regime = 'TRENDING_UP';
  else if (last < shortSma && shortSma < longSma) regime = 'TRENDING_DOWN';
  const trueRanges = bars.slice(1).map((bar, index) => Math.max(bar.high - bar.low, Math.abs(bar.high - bars[index].close), Math.abs(bar.low - bars[index].close)));
  const atr14 = trueRanges.slice(-14).reduce((sum, range) => sum + range, 0) / 14;
  const atrPct = atr14 / last;
  const returnPeriod = Math.min(20, closes.length - 1);
  const returns = closes.slice(-returnPeriod).map((close, index) => Math.log(close / closes[closes.length - returnPeriod - 1 + index]));
  const averageReturn = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - averageReturn) ** 2, 0) / (returns.length - 1);
  const realizedVolatilityAnnual = Math.sqrt(variance * 252);
  const volatilityRegime: VolatilityRegime = atrPct > 0.03 ? 'HIGH_VOLATILITY' : atrPct < 0.01 ? 'LOW_VOLATILITY' : 'NORMAL_VOLATILITY';
  return { regime, volatilityRegime, shortSma, longSma, last, realizedVolatilityAnnual, atr14, atrPct };
}
