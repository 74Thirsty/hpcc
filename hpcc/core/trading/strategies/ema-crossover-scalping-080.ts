import type { MarketBar, Quote } from './vwap-reclaim.ts';
import { averageTrueRange } from '../indicators.ts';

export interface EmaCrossoverScalpingInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE'; strategyId: 'strat_scalp_ema_cross'; reason: string; instrument: string; timeframe: string };
export type EmaCrossoverScalpingResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_scalp_ema_cross'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.52; expectedHoldingPeriod: '5-60m';
  evidence: { source: 'stratagem:agent/strategies/STRATEGY-080.md'; ema9: number; ema21: number };
};
const ID = 'strat_scalp_ema_cross' as const;
const TIMEFRAMES = new Set(['1m', '5m', '15m']);
const decline = (input: EmaCrossoverScalpingInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });
const positive = (n: number): boolean => Number.isFinite(n) && n > 0;
function ema(values: readonly number[], period: number): Array<number | null> {
  const output: Array<number | null> = Array(values.length).fill(null);
  const alpha = 2 / (period + 1);
  let previous: number | null = null;
  for (let index = 0; index < values.length; index += 1) {
    if (previous === null) {
      if (index === period - 1) {
        previous = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
        output[index] = previous;
      }
    } else {
      previous = values[index] * alpha + previous * (1 - alpha);
      output[index] = previous;
    }
  }
  return output;
}

/** Source-ported signal-only STRATEGY-080 EMA(9/21) scalper. */
export function detectEmaCrossoverScalping(input: EmaCrossoverScalpingInput, now = Date.now()): EmaCrossoverScalpingResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 50) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  const { bid, ask, observedAt, maxAge } = input.quote;
  if (![now, observedAt, maxAge].every(Number.isFinite) || maxAge < 0 || now < observedAt || now - observedAt > maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(bid) || !positive(ask) || ask < bid || input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const fast = ema(closes, 9), slow = ema(closes, 21), last = closes.length - 1;
  const lf = fast[last], pf = fast[last - 1], ls = slow[last], ps = slow[last - 1];
  if ([lf, pf, ls, ps].some((value) => value === null)) return decline(input, 'NO_SIGNAL', 'missing_ema');
  let direction: 'LONG' | 'SHORT' | null = null;
  if ((pf! <= ps! && lf! > ls!) || (fast[last - 2]! <= slow[last - 2]! && pf! > ps! && lf! > ls!)) direction = 'LONG';
  if ((pf! >= ps! && lf! < ls!) || (fast[last - 2]! >= slow[last - 2]! && pf! < ps! && lf! < ls!)) direction = 'SHORT';
  if (!direction) return decline(input, 'NO_SIGNAL', 'no_ema_cross');
  const atr = averageTrueRange(input.bars, 14);
  if (atr === null || !positive(atr)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const entry = (bid + ask) / 2 || closes[last];
  const stop = direction === 'LONG' ? entry - atr * 0.8 : entry + atr * 0.8;
  const target = direction === 'LONG' ? entry + atr * 1.2 : entry - atr * 1.2;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.52, expectedHoldingPeriod: '5-60m', evidence: { source: 'stratagem:agent/strategies/STRATEGY-080.md', ema9: lf!, ema21: ls! } };
}
