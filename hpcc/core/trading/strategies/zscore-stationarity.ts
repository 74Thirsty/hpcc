import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface ZscoreStationarityInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'quant_zscore_stationarity';
  strategyVersion: '1.0.0';
  reason: string;
  instrument: string;
  timeframe: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

type Signal = {
  status: 'SIGNAL';
  strategyId: 'quant_zscore_stationarity';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: 0.45;
  expectedHoldingPeriod: '1-5d';
  evidence: { source: 'stratagem:agent/strategies/STRATEGY-046.md'; zscore: number; atr14: number };
};

export type ZscoreStationarityResult = Decline | Signal;

const ID = 'quant_zscore_stationarity' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-046.md' as const;
const decline = (
  input: ZscoreStationarityInput,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline => ({
  status, strategyId: ID, strategyVersion: '1.0.0', reason, instrument: input.instrument, timeframe: input.timeframe,
  ...(missingData ? { missingData } : {}), ...(evidence ? { evidence } : {}),
});
const positive = (n: number): boolean => Number.isFinite(n) && n > 0;

/** Source-grounded STRATEGY-046: zScore(close,20), ±1.5 thresholds, ATR(14) 1x/1.5x. */
export function detectZscoreStationarity(input: ZscoreStationarityInput, now = Date.now()): ZscoreStationarityResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid strategy input');
  }
  if (input.bars.length < 60) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge)
    || input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']);
  }
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid
    || input.bars.some((b) => (b.timestamp !== undefined && !Number.isFinite(b.timestamp)) || !positive(b.high)
      || !positive(b.low) || !positive(b.close) || b.high < b.low
      || (b.volume !== undefined && (!Number.isFinite(b.volume) || b.volume < 0)))) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  }
  const closes = input.bars.map((bar) => bar.close);
  const window = closes.slice(-20);
  const mean = window.reduce((sum, value) => sum + value, 0) / 20;
  const standardDeviation = Math.sqrt(window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / 20);
  if (!positive(standardDeviation)) return decline(input, 'INSUFFICIENT_DATA', 'missing_zscore', ['zscore']);
  const zscore = (closes.at(-1)! - mean) / standardDeviation;
  const direction = zscore <= -1.5 ? 'LONG' : zscore >= 1.5 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'zscore_neutral', undefined, { source: SOURCE, zscore });
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 == null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  const entry = (input.quote.bid + input.quote.ask) / 2 || closes.at(-1)!;
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop, target, strength: 0.45, expectedHoldingPeriod: '1-5d',
    evidence: { source: SOURCE, zscore, atr14 },
  };
}
