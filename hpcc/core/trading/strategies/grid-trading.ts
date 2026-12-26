import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface GridInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  quote: Quote;
}

type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type GridResult = {
  status: DeclineStatus; strategyId: 'adv_grid_trading'; reason: string; instrument: string; timeframe: string;
  evidence?: { bandwidth: number; required: string[]; note?: string };
};

const ID = 'adv_grid_trading' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: GridInput, status: DeclineStatus, reason: string, evidence?: { bandwidth: number; required: string[]; note?: string }): GridResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
  ...(evidence ? { evidence } : {}),
});

function bollingerBandwidth(closes: readonly number[], period = 20, multiplier = 2): number | null {
  if (closes.length < period) return null;
  const values = closes.slice(-period);
  const mean = values.reduce((sum, value) => sum + value, 0) / period;
  if (mean === 0) return null;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
  const deviation = Math.sqrt(variance);
  return ((mean + multiplier * deviation) - (mean - multiplier * deviation)) / Math.abs(mean);
}

/** Source-defined setup gate: no order/signal is emitted without grid execution management. */
export function detectGridTrading(input: GridInput, now = Date.now()): GridResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid grid trading input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 30) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) ||
      input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  }
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid ||
      input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }
  const bandwidth = bollingerBandwidth(input.bars.map((bar) => bar.close));
  if (bandwidth === null) return decline(input, 'NO_SIGNAL', 'missing_bollinger');
  if (bandwidth > 0.08) return decline(input, 'NO_SIGNAL', 'too_trending_for_grid', { bandwidth, required: [] });
  return decline(input, 'NO_SIGNAL', 'grid_setup_requires_execution_manager', {
    bandwidth,
    required: ['grid_execution_manager', 'continuous_order_management'],
    note: 'Ranging setup detected but grid execution requires dedicated order manager; not auto-executed',
  });
}
