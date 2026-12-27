import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface MomentumUniverseReturn {
  symbol: string;
  return: number;
}

export interface MomentumRankingInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  quote: Quote;
  universeReturns?: readonly MomentumUniverseReturn[];
  universe?: readonly MomentumUniverseReturn[];
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'quant_momentum_ranking';
  strategyVersion: '1.0.0';
  reason: string;
  instrument: string;
  timeframe: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

type Signal = {
  status: 'SIGNAL';
  strategyId: 'quant_momentum_ranking';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: 0.44;
  expectedHoldingPeriod: '5-20d';
  evidence: {
    source: 'stratagem:agent/strategies/STRATEGY-043.md';
    lookback: 60;
    lookbackReturn: number;
    atr14: number;
    rank?: number;
    pct?: number;
    universeSize?: number;
  };
};

export type MomentumRankingResult = Decline | Signal;
const ID = 'quant_momentum_ranking' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-043.md' as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: number) => Number.isFinite(value) && value > 0;

const decline = (
  input: MomentumRankingInput,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline => ({
  status, strategyId: ID, strategyVersion: '1.0.0', reason, instrument: input.instrument, timeframe: input.timeframe,
  ...(missingData ? { missingData } : {}), ...(evidence ? { evidence } : {}),
});

/** STRATEGY-043 source-grounded momentum detector with optional cross-sectional universe ranking. */
export function detectMomentumRanking(input: MomentumRankingInput, now = Date.now()): MomentumRankingResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid strategy input');
  }
  if (!['1d', '1h', '15m', '5m'].includes(input.timeframe)) {
    return decline(input, 'NO_SIGNAL', 'unsupported_timeframe', ['supported_timeframe']);
  }
  if (input.bars.length < 61) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  const q = input.quote;
  if (!finite(now) || !finite(q.observedAt) || !finite(q.maxAge) || q.maxAge < 0 || now < q.observedAt || now - q.observedAt > q.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']);
  }
  if (!positive(q.bid) || !positive(q.ask) || q.ask < q.bid || input.bars.some((b, i) => !finite(b.timestamp) || !positive(b.high)
    || !positive(b.low) || !positive(b.close) || !finite(b.volume) || b.volume < 0 || b.high < b.low
    || (i > 0 && b.timestamp <= input.bars[i - 1].timestamp))) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  }
  const close = input.bars.at(-1)!.close;
  const lookbackReturn = (close - input.bars.at(-61)!.close) / input.bars.at(-61)!.close;
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);

  let direction: 'LONG' | 'SHORT' | null;
  let crossSection: { rank: number; pct: number; universeSize: number } | null = null;
  const universe = input.universeReturns ?? input.universe;
  if (universe !== undefined) {
    if (!Array.isArray(universe) || universe.length < 5) {
      return decline(input, 'INSUFFICIENT_DATA', 'missing_universe_returns', ['universe_returns']);
    }
    const valid = universe.filter((entry) => entry && typeof entry.symbol === 'string' && entry.symbol.trim() && finite(entry.return));
    if (valid.length < 5) return decline(input, 'INSUFFICIENT_DATA', 'malformed_universe_returns', ['universe_returns']);
    const sorted = [...valid].sort((left, right) => right.return - left.return);
    const rank = sorted.findIndex((entry) => entry.symbol === input.instrument);
    if (rank < 0) return decline(input, 'NO_SIGNAL', 'instrument_not_in_universe');
    const pct = 1 - rank / sorted.length;
    direction = pct >= 0.8 ? 'LONG' : pct <= 0.2 ? 'SHORT' : null;
    crossSection = { rank, pct, universeSize: sorted.length };
    if (direction === null) {
      return decline(input, 'NO_SIGNAL', 'momentum_rank_neutral', undefined, { source: SOURCE, lookback: 60, lookbackReturn, ...crossSection });
    }
  } else {
    direction = lookbackReturn > 0.05 ? 'LONG' : lookbackReturn < -0.05 ? 'SHORT' : null;
    if (!direction) {
      return decline(input, 'NO_SIGNAL', 'momentum_rank_neutral', undefined, { source: SOURCE, lookback_return: lookbackReturn, lookback: 60 });
    }
  }

  const entry = (q.bid + q.ask) / 2 || close;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry,
    stop: direction === 'LONG' ? entry - atr14 * 1.2 : entry + atr14 * 1.2,
    target: direction === 'LONG' ? entry + atr14 * 2 : entry - atr14 * 2, strength: 0.44,
    expectedHoldingPeriod: '5-20d',
    evidence: { source: SOURCE, lookback: 60, lookbackReturn, atr14, ...(crossSection ?? {}) },
  };
}
