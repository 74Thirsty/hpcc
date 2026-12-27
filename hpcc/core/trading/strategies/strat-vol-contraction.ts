export interface StrategyBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface StrategyQuote {
  bid?: number;
  ask?: number;
  mid?: number;
  observedAt?: number;
  maxAge?: number;
}

export interface VolContractionInput {
  instrument: string;
  timeframe: string;
  bars: readonly StrategyBar[];
  quote?: StrategyQuote;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: typeof ID;
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type VolContractionResult = Decline | {
  status: 'SIGNAL';
  strategyId: typeof ID;
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: number;
  expectedHoldingPeriod?: string;
  evidence: Readonly<Record<string, unknown>>;
};

const ID = 'strat_vol_contraction' as const;
const REQUIRED_BARS = 60;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-094.md';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

function decline(
  input: Partial<VolContractionInput> | null | undefined,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline {
  return {
    status,
    strategyId: ID,
    strategyVersion: '1.0.0',
    instrument: typeof input?.instrument === 'string' ? input.instrument : '',
    timeframe: typeof input?.timeframe === 'string' ? input.timeframe : '',
    reason,
    ...(missingData && missingData.length ? { missingData } : {}),
    ...(evidence ? { evidence } : {}),
  };
}

function validateBars(bars: readonly StrategyBar[]): boolean {
  return bars.every((bar) => {
    if (!bar || typeof bar !== 'object') return false;
    if (!positive(bar.high) || !positive(bar.low) || !positive(bar.close) || bar.high < bar.low) return false;
    if (bar.timestamp !== undefined && !finite(bar.timestamp)) return false;
    if (bar.volume !== undefined && (!finite(bar.volume) || bar.volume < 0)) return false;
    if (bar.open !== undefined && !positive(bar.open)) return false;
    return true;
  });
}

function validateQuote(quote: StrategyQuote | undefined, now: number): { reason: string; missing: readonly string[] } | null {
  if (quote === undefined || quote === null) return null;
  if (typeof quote !== 'object') return { reason: 'malformed_quote', missing: ['quote'] };
  for (const field of ['bid', 'ask', 'mid'] as const) {
    const value = quote[field];
    if (value !== undefined && !positive(value)) return { reason: 'malformed_quote', missing: ['quote'] };
  }
  if (quote.bid !== undefined && quote.ask !== undefined && quote.ask < quote.bid) return { reason: 'malformed_quote', missing: ['quote'] };
  const hasObserved = quote.observedAt !== undefined;
  const hasMaxAge = quote.maxAge !== undefined;
  if (hasObserved || hasMaxAge) {
    if (!hasObserved || !hasMaxAge || !finite(quote.observedAt) || !finite(quote.maxAge) || quote.maxAge < 0 || !finite(now)) {
      return { reason: 'malformed_quote', missing: ['quote'] };
    }
    if (now < quote.observedAt || now - quote.observedAt > quote.maxAge) {
      return { reason: 'stale_quote', missing: ['quote'] };
    }
  }
  return null;
}

function historicalVolatility(values: readonly number[], period = 20): Array<number | null> {
  const output: Array<number | null> = Array(values.length).fill(null);
  for (let index = period; index < values.length; index += 1) {
    const returns: number[] = [];
    let valid = true;
    for (let cursor = index - period + 1; cursor <= index; cursor += 1) {
      const previous = values[cursor - 1];
      const current = values[cursor];
      if (!positive(previous) || !positive(current)) {
        valid = false;
        break;
      }
      returns.push(Math.log(current / previous));
    }
    if (!valid || returns.length !== period) continue;
    const mean = returns.reduce((sum, value) => sum + value, 0) / period;
    const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (period - 1);
    output[index] = Math.sqrt(variance) * Math.sqrt(252);
  }
  return output;
}

/**
 * Source-ported STRATEGY-094 volatility-contraction evaluator.
 * The upstream evaluator intentionally emits setup-only (non-directional) evidence
 * because no breakout-confirmation rule exists in the source definition.
 */
export function detectVolContraction(input: VolContractionInput, now = Date.now()): VolContractionResult {
  if (!input || typeof input !== 'object') return decline(undefined, 'INSUFFICIENT_DATA', 'missing_input', ['input']);
  if (typeof input.instrument !== 'string' || !input.instrument.trim() || typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_identity', ['instrument', 'timeframe']);
  }
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'missing_bars', ['bars']);
  if (input.bars.length < REQUIRED_BARS) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  if (!validateBars(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const quoteError = validateQuote(input.quote, now);
  if (quoteError) return decline(input, 'INSUFFICIENT_DATA', quoteError.reason, quoteError.missing);

  const closes = input.bars.map((bar) => bar.close);
  const hv = historicalVolatility(closes, 20);
  const currentHv = hv.at(-1);
  const priorHv = hv.length >= 11 ? hv.at(-11) : null;
  if (currentHv === null || currentHv === undefined || priorHv === null || priorHv === undefined) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_hv', ['bars']);
  }
  const contractionRatio = priorHv > 0 ? currentHv / priorHv : null;
  const metrics = {
    source: SOURCE,
    hv20: currentHv,
    priorHv,
    contractionRatio,
    threshold: 0.8,
    directional: false,
  };
  if (!(currentHv < priorHv * 0.8)) {
    return decline(input, 'NO_SIGNAL', 'no_vol_contraction', undefined, {
      ...metrics,
      setupDetected: false,
      note: 'Historical volatility has not contracted by at least 20% over the comparison window',
    });
  }
  return decline(
    input,
    'NO_SIGNAL',
    'vol_contraction_setup_only',
    ['breakout_confirmation'],
    {
      ...metrics,
      setupDetected: true,
      note: 'Setup detected; directional signal requires breakout confirmation',
    },
  );
}
