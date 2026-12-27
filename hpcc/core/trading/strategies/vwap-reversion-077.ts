import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface VwapReversionInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'strat_mr_vwap'; reason: string; instrument: string; timeframe: string };
export type VwapReversionResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_mr_vwap'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.5;
  expectedHoldingPeriod: 'intraday-2d'; evidence: { source: 'stratagem:agent/strategies/STRATEGY-077.md'; close: number; vwap: number; deviation: number; atr14: number };
};
const ID = 'strat_mr_vwap' as const;
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: VwapReversionInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });

/** Source-grounded STRATEGY-077 VWAP deviation reversion detector; emits signals only. */
export function detectVwapReversion(input: VwapReversionInput, now = Date.now()): VwapReversionResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() || typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (input.bars.length < 30) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  const quote = input.quote;
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) || quote.maxAge < 0 || now < quote.observedAt || now - quote.observedAt > quote.maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid || input.bars.some((bar, index) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low || (index > 0 && bar.timestamp <= input.bars[index - 1].timestamp))) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  let priceVolume = 0;
  let volume = 0;
  for (const bar of input.bars) {
    priceVolume += ((bar.high + bar.low + bar.close) / 3) * bar.volume;
    volume += bar.volume;
  }
  const vwap = volume > 0 ? priceVolume / volume : (input.bars.at(-1)!.high + input.bars.at(-1)!.low + input.bars.at(-1)!.close) / 3;
  const close = input.bars.at(-1)!.close;
  const deviation = (close - vwap) / vwap;
  if (Math.abs(deviation) < 0.003) return decline(input, 'NO_SIGNAL', 'too_close_to_vwap');
  const direction = deviation < 0 ? 'LONG' : 'SHORT';
  const entry = (quote.bid + quote.ask) / 2 || close;
  const ranges: number[] = [];
  for (let index = 1; index < input.bars.length; index += 1) {
    const bar = input.bars[index];
    const previousClose = input.bars[index - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose)));
  }
  if (ranges.length < 14) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const atr14 = ranges.slice(-14).reduce((sum, range) => sum + range, 0) / 14;
  if (!positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const stop = direction === 'LONG' ? entry - atr14 * 0.8 : entry + atr14 * 0.8;
  const rawTarget = direction === 'LONG' ? entry + atr14 * 1.2 : entry - atr14 * 1.2;
  const target = direction === 'LONG' ? Math.min(vwap, rawTarget) : Math.max(vwap, rawTarget);
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.5, expectedHoldingPeriod: 'intraday-2d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-077.md', close, vwap, deviation, atr14 } };
}
