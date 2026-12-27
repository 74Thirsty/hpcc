import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface MomentumScalpingInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE'; strategyId: 'strat_scalp_momentum'; reason: string; instrument: string; timeframe: string };
export type MomentumScalpingResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_scalp_momentum'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.5;
  expectedHoldingPeriod: '5-30m'; evidence: { source: 'stratagem:agent/strategies/STRATEGY-081.md'; roc5: number; prevRoc: number };
};
const ID = 'strat_scalp_momentum' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const decline = (input: MomentumScalpingInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;

/** STRATEGY-081 signal-only port; source specifies ROC direction and ATR exits. */
export function detectMomentumScalping(input: MomentumScalpingInput, now = Date.now()): MomentumScalpingResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 40) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  const { bid, ask, observedAt, maxAge } = input.quote;
  if (![now, observedAt, maxAge].every(Number.isFinite) || maxAge < 0 || now < observedAt || now - observedAt > maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(bid) || !positive(ask) || ask < bid || input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const roc = (index: number): number | null => index < 5 || closes[index - 5] === 0 ? null : (closes[index] - closes[index - 5]) / closes[index - 5] * 100;
  const roc5 = roc(closes.length - 1), prevRoc = roc(closes.length - 2);
  if (roc5 === null || prevRoc === null) return decline(input, 'NO_SIGNAL', 'missing_roc');
  const close = closes.at(-1)!, previousClose = closes.at(-2)!;
  let direction: 'LONG' | 'SHORT' | null = null;
  if (roc5 > 0.1 && roc5 >= prevRoc && close >= previousClose) direction = 'LONG';
  if (roc5 < -0.1 && roc5 <= prevRoc && close <= previousClose) direction = 'SHORT';
  if (!direction) return decline(input, 'NO_SIGNAL', 'no_momentum_scalp');
  const ranges: number[] = [];
  for (let index = 1; index < input.bars.length; index += 1) {
    const bar = input.bars[index], prior = input.bars[index - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - prior), Math.abs(bar.low - prior)));
  }
  const recent = ranges.slice(-14);
  const atr14 = recent.reduce((sum, range) => sum + range, 0) / 14;
  if (recent.length !== 14 || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const entry = (bid + ask) / 2 || close;
  const stop = direction === 'LONG' ? entry - atr14 * 0.8 : entry + atr14 * 0.8;
  const target = direction === 'LONG' ? entry + atr14 * 1.1 : entry - atr14 * 1.1;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.5, expectedHoldingPeriod: '5-30m', evidence: { source: 'stratagem:agent/strategies/STRATEGY-081.md', roc5, prevRoc } };
}
