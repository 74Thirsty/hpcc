import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface ZscoreReversion078Input { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'strat_mr_zscore'; reason: string; instrument: string; timeframe: string };
export type ZscoreReversion078Result = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_mr_zscore'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: number; expectedHoldingPeriod: '1-5d';
  evidence: { source: 'stratagem:agent/strategies/STRATEGY-078.md'; zscore: number };
};
const ID = 'strat_mr_zscore' as const;
const positive = (n: number): boolean => Number.isFinite(n) && n > 0;
const decline = (input: ZscoreReversion078Input, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });

/** Exact executable signal rules from STRATEGY-078; does not place orders. */
export function detectZscoreReversion078(input: ZscoreReversion078Input, now = Date.now()): ZscoreReversion078Result {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (input.bars.length < 60) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  const { quote } = input;
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) || quote.maxAge < 0 || now < quote.observedAt || now - quote.observedAt > quote.maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid || input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const values = closes.slice(-20);
  const mean = values.reduce((sum, value) => sum + value, 0) / 20;
  const deviation = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / 20);
  if (!positive(deviation)) return decline(input, 'NO_SIGNAL', 'missing_zscore');
  const zscore = (closes.at(-1)! - mean) / deviation;
  const direction = zscore <= -1.5 ? 'LONG' : zscore >= 1.5 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'zscore_not_extreme');
  const ranges: number[] = [];
  for (let i = 1; i < input.bars.length; i += 1) {
    const bar = input.bars[i], previousClose = input.bars[i - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose)));
  }
  const recent = ranges.slice(-14);
  if (recent.length !== 14) return decline(input, 'NO_SIGNAL', 'missing_atr');
  const atr = recent.reduce((sum, value) => sum + value, 0) / 14;
  if (!positive(atr)) return decline(input, 'NO_SIGNAL', 'missing_atr');
  const entry = (quote.bid + quote.ask) / 2 || closes.at(-1)!;
  const stop = direction === 'LONG' ? entry - atr : entry + atr;
  const target = direction === 'LONG' ? entry + atr * 1.5 : entry - atr * 1.5;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: Math.min(0.8, 0.45 + Math.abs(zscore) / 10), expectedHoldingPeriod: '1-5d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-078.md', zscore } };
}
