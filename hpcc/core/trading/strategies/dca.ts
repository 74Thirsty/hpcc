import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface DcaInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
export type DcaResult =
  | { status: 'NO_SIGNAL'; strategyId: 'adv_dca'; reason: 'dca_is_schedule_policy_not_price_signal'; instrument: string; timeframe: string; missingRequirements: ['dca_schedule_policy', 'owner_authorization'] }
  | { status: 'INSUFFICIENT_DATA' | 'INAPPLICABLE'; strategyId: 'adv_dca'; reason: string; instrument: string; timeframe: string };

const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: DcaInput, status: 'INSUFFICIENT_DATA' | 'INAPPLICABLE', reason: string): DcaResult => ({
  status, strategyId: 'adv_dca', reason, instrument: input.instrument, timeframe: input.timeframe,
});

/** Source-defined DCA contract: scheduling policy, not a directional price signal. */
export function detectDca(input: DcaInput, now = Date.now()): DcaResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid DCA input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 10) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  const quote = input.quote;
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
      quote.maxAge < 0 || now < quote.observedAt || now - quote.observedAt > quote.maxAge ||
      !positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid ||
      input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_or_stale_market_data');
  }
  return {
    status: 'NO_SIGNAL', strategyId: 'adv_dca', reason: 'dca_is_schedule_policy_not_price_signal',
    instrument: input.instrument, timeframe: input.timeframe,
    missingRequirements: ['dca_schedule_policy', 'owner_authorization'],
  };
}
