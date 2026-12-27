export interface SpreadDynamicsBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface SpreadQuoteSnapshot {
  timestamp?: number;
  observedAt?: number;
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
}

export interface SpreadDynamicsQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface SpreadDynamicsInput {
  instrument: string;
  timeframe: string;
  bars: readonly SpreadDynamicsBar[];
  quote?: SpreadDynamicsQuote | null;
  quoteHistory?: readonly SpreadQuoteSnapshot[] | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'micro_spread_dynamics';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type SpreadDynamicsResult = Decline;

const ID = 'micro_spread_dynamics' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-018.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Source-grounded STRATEGY-018 spread-history dynamics diagnostic; non-directional. */
export function detectSpreadDynamics(input: SpreadDynamicsInput): SpreadDynamicsResult {
  const base = {
    strategyId: ID,
    strategyVersion: '1.0.0' as const,
    instrument: input.instrument,
    timeframe: input.timeframe,
  };
  if (!Array.isArray(input.bars) || input.bars.length < 20) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'insufficient_bars',
      missingData: ['bars'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, requiredBars: 20, receivedBars: Array.isArray(input.bars) ? input.bars.length : 0 },
    };
  }
  const history = input.quoteHistory;
  if (!Array.isArray(history) || history.length === 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_quote_history',
      missingData: ['quote_history_time_series'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const observations: Array<{ spread: number; mid: number | null }> = [];
  for (const snapshot of history) {
    const bid = finite(snapshot.bid) && snapshot.bid > 0 ? snapshot.bid : null;
    const ask = finite(snapshot.ask) && snapshot.ask > 0 ? snapshot.ask : null;
    const derivedSpread = bid !== null && ask !== null && ask >= bid ? ask - bid : null;
    const spread = finite(snapshot.spread) && snapshot.spread >= 0 ? snapshot.spread : derivedSpread;
    if (!finite(spread)) continue;
    const mid = finite(snapshot.mid) && snapshot.mid > 0
      ? snapshot.mid
      : bid !== null && ask !== null
        ? (bid + ask) / 2
        : finite(snapshot.last) && snapshot.last > 0
          ? snapshot.last
          : null;
    observations.push({ spread, mid });
  }
  if (observations.length < 5) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'insufficient_quote_history',
      missingData: ['quote_history_time_series'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, validObservations: observations.length, requiredObservations: 5 },
    };
  }

  const spreads = observations.map((observation) => observation.spread);
  const currentSpread = spreads[spreads.length - 1];
  const averageSpread = spreads.reduce((sum, value) => sum + value, 0) / spreads.length;
  const sorted = [...spreads].sort((a, b) => a - b);
  const medianIndex = Math.floor(sorted.length / 2);
  const medianSpread = sorted.length % 2 === 1 ? sorted[medianIndex] : (sorted[medianIndex - 1] + sorted[medianIndex]) / 2;
  const variance = spreads.reduce((sum, value) => sum + (value - averageSpread) ** 2, 0) / spreads.length;
  const stdDev = Math.sqrt(variance);
  const zScore = stdDev > 0 ? (currentSpread - averageSpread) / stdDev : 0;
  const relativeToAverage = averageSpread > 0 ? currentSpread / averageSpread : null;
  const trendSlopePerObservation = (spreads[spreads.length - 1] - spreads[0]) / (spreads.length - 1);
  const regime = relativeToAverage !== null && relativeToAverage > 1.25
    ? 'widening'
    : relativeToAverage !== null && relativeToAverage < 0.75
      ? 'tightening'
      : 'stable';

  const lastMid = input.quote?.mid
    ?? observations[observations.length - 1].mid
    ?? input.bars.at(-1)?.close
    ?? null;
  const spreadBps = finite(lastMid) && lastMid! > 0 ? (currentSpread / lastMid!) * 10_000 : null;

  return {
    ...base,
    status: 'NO_SIGNAL',
    reason: regime === 'widening' ? 'spread_widening' : regime === 'tightening' ? 'spread_tightening' : 'spread_stable',
    evidence: {
      source: SOURCE,
      implementationSource: IMPLEMENTATION_SOURCE,
      currentSpread,
      averageSpread,
      medianSpread,
      stdDev,
      zScore,
      spreadBps,
      relativeToAverage,
      trendSlopePerObservation,
      regime,
      observations: observations.length,
      mid: lastMid,
      note: 'Spread-history diagnostic only; STRATEGY-018 defines no standalone directional trigger.',
    },
  };
}
