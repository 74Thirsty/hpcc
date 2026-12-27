import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface StatisticalArbitrageBasketAsset {
  instrument: string;
  closes?: readonly number[];
  prices?: readonly number[];
  bars?: readonly MarketBar[];
}

export interface StatisticalArbitrageInput {
  instrument: string;
  timeframe: string;
  bars?: readonly MarketBar[];
  quote?: Quote & { mid?: number; last?: number; price?: number };
  basket?: readonly StatisticalArbitrageBasketAsset[];
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'quant_statistical_arbitrage';
  strategyVersion: '1.0.0';
  reason: string;
  instrument: string;
  timeframe: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

type Signal = {
  status: 'SIGNAL';
  strategyId: 'quant_statistical_arbitrage';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: number;
  expectedHoldingPeriod?: string;
  evidence: {
    source: 'stratagem:agent/strategies/STRATEGY-045.md';
    zscore: number;
    beta: number;
    alpha: number;
    basketSize: number;
    spreadWindow: number;
    atr14: number;
  };
};

export type StatisticalArbitrageResult = Decline | Signal;

const ID = 'quant_statistical_arbitrage' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-045.md' as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

const decline = (
  input: StatisticalArbitrageInput,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline => ({
  status, strategyId: ID, strategyVersion: '1.0.0', reason, instrument: input.instrument, timeframe: input.timeframe,
  ...(missingData ? { missingData } : {}), ...(evidence ? { evidence } : {}),
});

function quoteIsValid(quote: (Quote & { mid?: number; last?: number; price?: number }) | undefined): boolean {
  if (quote === undefined || quote === null) return true;
  if (typeof quote !== 'object') return false;
  for (const value of [quote.bid, quote.ask, quote.mid, quote.last, quote.price]) {
    if (value !== undefined && value !== null && !positive(value)) return false;
  }
  if (positive(quote.bid) && positive(quote.ask) && quote.ask < quote.bid) return false;
  if (quote.observedAt !== undefined && quote.observedAt !== null && !finite(quote.observedAt)) return false;
  if (quote.maxAge !== undefined && quote.maxAge !== null && (!finite(quote.maxAge) || quote.maxAge < 0)) return false;
  return true;
}

function resolveEntry(quote: (Quote & { mid?: number; last?: number; price?: number }) | undefined, fallback: number): number {
  if (quote) {
    if (positive(quote.mid)) return quote.mid;
    if (positive(quote.bid) && positive(quote.ask) && quote.ask >= quote.bid) return (quote.bid + quote.ask) / 2;
    if (positive(quote.last)) return quote.last;
    if (positive(quote.price)) return quote.price;
  }
  return fallback;
}

function resolveCloses(asset: StatisticalArbitrageBasketAsset): number[] | null {
  if (Array.isArray(asset.closes)) return [...asset.closes];
  if (Array.isArray(asset.prices)) return [...asset.prices];
  if (Array.isArray(asset.bars)) {
    const closes: number[] = [];
    for (const bar of asset.bars) {
      if (!bar || typeof bar !== 'object' || !positive(bar.close)) return null;
      closes.push(bar.close);
    }
    return closes;
  }
  return null;
}

function zScoreLast(values: readonly number[], period: number): number | null {
  if (values.length < period) return null;
  const window = values.slice(-period);
  const mean = window.reduce((sum, value) => sum + value, 0) / period;
  const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
  const deviation = Math.sqrt(variance);
  if (!(deviation > 0)) return 0;
  return (values[values.length - 1] - mean) / deviation;
}

/** STRATEGY-045 deterministic basket spread mean-reversion detector; emits signals only. */
export function detectStatisticalArbitrage(input: StatisticalArbitrageInput): StatisticalArbitrageResult {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim()
    || typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
  if (input.basket !== undefined && !Array.isArray(input.basket)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_basket', ['multi_asset_basket']);
  }
  if (!Array.isArray(input.basket) || input.basket.length < 2) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_basket', ['multi_asset_basket'], {
      source: SOURCE, note: 'Provide basket with correlated asset price histories',
    });
  }
  if (input.basket.some((asset) => !asset || typeof asset !== 'object' || typeof asset.instrument !== 'string' || !asset.instrument.trim())) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_basket', ['multi_asset_basket']);
  }
  const basketSeries: { instrument: string; closes: number[] }[] = [];
  for (const asset of input.basket) {
    const closes = resolveCloses(asset);
    if (!closes || closes.length < 30 || closes.some((value) => !positive(value))) {
      return decline(input, 'INSUFFICIENT_DATA', 'missing_basket_price_histories', ['basket_price_histories'], {
        source: SOURCE, basketSize: input.basket.length,
      });
    }
    basketSeries.push({ instrument: asset.instrument, closes });
  }
  if (!quoteIsValid(input.quote)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote']);

  const targetAsset = input.basket.find((asset) => asset.instrument === input.instrument);
  const targetFromBasket = basketSeries.find((asset) => asset.instrument === input.instrument);
  let barsForAtr: readonly MarketBar[];
  let targetCloses: number[];
  if (input.bars !== undefined) {
    if (!Array.isArray(input.bars) || input.bars.length === 0) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
    }
    if (input.bars.some((bar, index) => !bar || !positive(bar.high) || !positive(bar.low) || !positive(bar.close)
      || bar.high < bar.low || (bar.timestamp !== undefined && !finite(bar.timestamp))
      || (bar.volume !== undefined && (!finite(bar.volume) || bar.volume < 0))
      || (index > 0 && finite(bar.timestamp) && finite(input.bars![index - 1].timestamp) && bar.timestamp <= input.bars![index - 1].timestamp!))) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
    }
    barsForAtr = input.bars;
    targetCloses = input.bars.map((bar) => bar.close);
  } else if (targetAsset?.bars && Array.isArray(targetAsset.bars) && targetFromBasket) {
    barsForAtr = targetAsset.bars;
    targetCloses = targetFromBasket.closes;
  } else {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_instrument_bars', ['bars']);
  }
  const atr14 = averageTrueRange(barsForAtr, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);

  const commonLength = Math.min(targetCloses.length, ...basketSeries.map((asset) => asset.closes.length));
  if (commonLength < 30) {
    return decline(input, 'INSUFFICIENT_DATA', 'insufficient_basket_history', ['basket_price_histories']);
  }
  const targetSlice = targetCloses.slice(-commonLength);
  const assetSlices = basketSeries.map((asset) => asset.closes.slice(-commonLength));
  const composite: number[] = [];
  for (let index = 0; index < commonLength; index += 1) {
    let total = 0;
    for (const series of assetSlices) total += series[index] / series[0];
    composite.push(total / assetSlices.length);
  }
  const logTarget = targetSlice.map((value) => Math.log(value));
  const logComposite = composite.map((value) => Math.log(value));
  const meanTarget = logTarget.reduce((sum, value) => sum + value, 0) / commonLength;
  const meanComposite = logComposite.reduce((sum, value) => sum + value, 0) / commonLength;
  let numerator = 0;
  let denominator = 0;
  for (let index = 0; index < commonLength; index += 1) {
    numerator += (logComposite[index] - meanComposite) * (logTarget[index] - meanTarget);
    denominator += (logComposite[index] - meanComposite) ** 2;
  }
  const beta = denominator !== 0 ? numerator / denominator : 0;
  const alpha = meanTarget - beta * meanComposite;
  const spread = logTarget.map((value, index) => value - (alpha + beta * logComposite[index]));
  const spreadWindow = 20;
  const zscore = zScoreLast(spread, spreadWindow);
  if (zscore === null) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_basket_history', ['basket_price_histories']);
  const direction: 'LONG' | 'SHORT' | null = zscore <= -1.5 ? 'LONG' : zscore >= 1.5 ? 'SHORT' : null;
  if (direction === null) {
    return decline(input, 'NO_SIGNAL', 'stat_arb_spread_neutral', undefined, {
      source: SOURCE, zscore, beta, alpha, basketSize: basketSeries.length, spreadWindow,
    });
  }
  const entry = resolveEntry(input.quote, targetCloses[targetCloses.length - 1]);
  const stop = direction === 'LONG' ? entry - atr14 * 1.0 : entry + atr14 * 1.0;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop, target, strength: 0.45, expectedHoldingPeriod: '1-10d',
    evidence: { source: SOURCE, zscore, beta, alpha, basketSize: basketSeries.length, spreadWindow, atr14 },
  };
}
