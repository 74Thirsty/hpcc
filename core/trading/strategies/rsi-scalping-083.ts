import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface RsiScalpingInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE'; strategyId: 'strat_scalp_rsi'; reason: string; instrument: string; timeframe: string };
export type RsiScalpingResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_scalp_rsi'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.5;
  expectedHoldingPeriod: '5-45m'; evidence: { source: 'stratagem:agent/scripts/strategy/engines/scalping_breakout_mr.mjs'; rsi: number; prevRsi: number };
};
const ID = 'strat_scalp_rsi' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const decline = (input: RsiScalpingInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;

/** STRATEGY-083 port: source RSI(7) reversal conditions and ATR(14) exits. */
export function detectRsiScalping(input: RsiScalpingInput, now = Date.now()): RsiScalpingResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 50) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  const { bid, ask, observedAt, maxAge } = input.quote;
  if (![now, observedAt, maxAge].every(Number.isFinite) || maxAge < 0 || now < observedAt || now - observedAt > maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(bid) || !positive(ask) || ask < bid || input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const rsiAt = (end: number): number | null => {
    if (end < 7) return null;
    let gains = 0, losses = 0;
    for (let index = end - 6; index <= end; index += 1) {
      const delta = closes[index] - closes[index - 1];
      if (delta > 0) gains += delta; else losses -= delta;
    }
    if (losses === 0) return gains === 0 ? 50 : 100;
    return 100 - 100 / (1 + gains / losses);
  };
  const rv = rsiAt(closes.length - 1), prv = rsiAt(closes.length - 2);
  if (rv === null || prv === null) return decline(input, 'NO_SIGNAL', 'missing_rsi');
  let direction: 'LONG' | 'SHORT' | null = null;
  if ((prv < 30 && rv >= 30) || rv < 30) direction = rv > prv ? 'LONG' : direction;
  if ((prv > 70 && rv <= 70) || rv > 70) direction = rv < prv ? 'SHORT' : direction;
  if (!direction) return decline(input, 'NO_SIGNAL', 'no_rsi_scalp_reversal');
  const ranges: number[] = [];
  for (let index = 1; index < input.bars.length; index += 1) {
    const bar = input.bars[index], prior = input.bars[index - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - prior), Math.abs(bar.low - prior)));
  }
  const recent = ranges.slice(-14);
  const atr14 = recent.reduce((sum, range) => sum + range, 0) / 14;
  if (recent.length !== 14 || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const close = closes.at(-1)!;
  const entry = (bid + ask) / 2 || close;
  const stop = direction === 'LONG' ? entry - atr14 * 0.8 : entry + atr14 * 0.8;
  const target = direction === 'LONG' ? entry + atr14 : entry - atr14;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.5, expectedHoldingPeriod: '5-45m', evidence: { source: 'stratagem:agent/scripts/strategy/engines/scalping_breakout_mr.mjs', rsi: rv, prevRsi: prv } };
}
