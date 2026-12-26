export interface MarketBar {
  timestamp: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}
export interface Quote { bid: number; ask: number; observedAt: number; maxAge: number }
export interface VwapReclaimInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
export type VwapSignal =
  | { status: 'NO_SIGNAL'; strategyId: 'scalp_vwap_reclaim'; reason: string; instrument: string; timeframe: string }
  | { status: 'SIGNAL'; strategyId: 'scalp_vwap_reclaim'; strategyVersion: '1.0.0'; instrument: string; timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; quantity: 1; qualified: boolean; evidence: { source: string; vwap: number; previousClose: number; close: number; relativeVolume: number; atr14: number; spread: number } };

const noSignal = (input: VwapReclaimInput, reason: string): VwapSignal => ({
  status: 'NO_SIGNAL', strategyId: 'scalp_vwap_reclaim', reason, instrument: input.instrument, timeframe: input.timeframe,
});
const finitePositive = (value: number): boolean => Number.isFinite(value) && value > 0;

/** Source-ported deterministic implementation of STRATEGY-052; it emits signals only. */
export function detectVwapReclaim(input: VwapReclaimInput): VwapSignal {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid strategy input');
  }
  if (input.bars.length < 30) return noSignal(input, 'insufficient_bars');
  if (!Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) || input.quote.maxAge < 0 ||
      input.bars[input.bars.length - 1].timestamp - input.quote.observedAt > input.quote.maxAge) {
    return noSignal(input, 'stale_quote');
  }
  if (!finitePositive(input.quote.bid) || !finitePositive(input.quote.ask) || input.quote.ask < input.quote.bid ||
      input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !finitePositive(bar.high) ||
        !finitePositive(bar.low) || !finitePositive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) {
    return noSignal(input, 'malformed_market_data');
  }

  let priceVolume = 0;
  let volumeSum = 0;
  for (const bar of input.bars) {
    const typicalPrice = (bar.high + bar.low + bar.close) / 3;
    priceVolume += typicalPrice * bar.volume;
    volumeSum += bar.volume;
  }
  if (volumeSum <= 0) return noSignal(input, 'missing_features');
  const vwap = priceVolume / volumeSum;
  const previousClose = input.bars[input.bars.length - 2].close;
  const close = input.bars[input.bars.length - 1].close;
  const ranges: number[] = [];
  for (let index = 1; index < input.bars.length; index += 1) {
    const bar = input.bars[index];
    const priorClose = input.bars[index - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - priorClose), Math.abs(bar.low - priorClose)));
  }
  const atr14 = ranges.slice(-14).reduce((sum, value) => sum + value, 0) / 14;
  const priorVolumes = input.bars.slice(-21, -1).map((bar) => bar.volume);
  const averageVolume = priorVolumes.reduce((sum, value) => sum + value, 0) / priorVolumes.length;
  const relativeVolume = averageVolume > 0 ? input.bars[input.bars.length - 1].volume / averageVolume : 0;
  if (!Number.isFinite(vwap) || !finitePositive(atr14) || !Number.isFinite(relativeVolume)) return noSignal(input, 'missing_features');

  const long = previousClose <= vwap && close >= vwap && relativeVolume >= 1;
  const short = previousClose >= vwap && close <= vwap && relativeVolume >= 1;
  if (!long && !short) return noSignal(input, 'no_reclaim_or_rejection');
  const direction = long ? 'LONG' : 'SHORT';
  const spread = input.quote.ask - input.quote.bid;
  const entry = direction === 'LONG' ? input.quote.ask : input.quote.bid;
  const stop = direction === 'LONG'
    ? Math.min(previousClose, vwap) - atr14 * 0.25
    : Math.max(previousClose, vwap) + atr14 * 0.25;
  const target = direction === 'LONG' ? entry + atr14 * 0.8 : entry - atr14 * 0.8;
  const qualified = Math.abs(target - entry) > spread;
  return {
    status: 'SIGNAL', strategyId: 'scalp_vwap_reclaim', strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, quantity: 1, qualified,
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-052.md', vwap, previousClose, close, relativeVolume, atr14, spread },
  };
}
