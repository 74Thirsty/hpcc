import { averageTrueRange } from '../indicators.ts';

export interface MarketProfileBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface MarketProfileQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface ProfileLevel {
  price: number;
  volume?: number | null;
  tpo?: number | null;
}

export type ProfileInput = readonly ProfileLevel[] | {
  levels?: readonly ProfileLevel[] | null;
  volumeAtPrice?: readonly ProfileLevel[] | null;
  tpo?: readonly ProfileLevel[] | null;
  poc?: number | null;
  valueAreaLow?: number | null;
  valueAreaHigh?: number | null;
};

export interface MarketProfileInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketProfileBar[];
  quote?: MarketProfileQuote | null;
  volumeProfile?: ProfileInput | null;
  marketProfile?: ProfileInput | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'adv_market_profile';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type MarketProfileResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'adv_market_profile';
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

const ID = 'adv_market_profile' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-007.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

type ParsedProfile = {
  poc: number;
  valueAreaLow: number;
  valueAreaHigh: number;
  totalWeight: number;
  levelCount: number;
};

type ProfileContainer = {
  levels?: readonly ProfileLevel[] | null;
  volumeAtPrice?: readonly ProfileLevel[] | null;
  tpo?: readonly ProfileLevel[] | null;
  poc?: number | null;
  valueAreaLow?: number | null;
  valueAreaHigh?: number | null;
};

function parseProfile(profile: ProfileInput): ParsedProfile | null {
  const container: ProfileContainer | null = Array.isArray(profile) ? null : profile as ProfileContainer;
  const rawLevels: readonly ProfileLevel[] | null | undefined = Array.isArray(profile)
    ? profile
    : container?.levels ?? container?.volumeAtPrice ?? container?.tpo;

  const levels = (rawLevels ?? [])
    .filter((level) => finite(level.price) && level.price > 0)
    .map((level) => {
      const volume = finite(level.volume) && level.volume >= 0 ? level.volume : null;
      const tpo = finite(level.tpo) && level.tpo >= 0 ? level.tpo : null;
      const weight = volume ?? tpo ?? 0;
      return { price: level.price, weight };
    })
    .filter((level) => level.weight > 0)
    .sort((a, b) => a.price - b.price);

  const explicitPoc = container && finite(container.poc) && container.poc > 0 ? container.poc : null;
  const explicitVal = container && finite(container.valueAreaLow) && container.valueAreaLow > 0 ? container.valueAreaLow : null;
  const explicitVah = container && finite(container.valueAreaHigh) && container.valueAreaHigh > 0 ? container.valueAreaHigh : null;

  if (levels.length === 0) {
    if (explicitPoc === null || explicitVal === null || explicitVah === null || explicitVal > explicitVah) return null;
    return {
      poc: explicitPoc,
      valueAreaLow: explicitVal,
      valueAreaHigh: explicitVah,
      totalWeight: 0,
      levelCount: 0,
    };
  }

  const totalWeight = levels.reduce((sum, level) => sum + level.weight, 0);
  if (!(totalWeight > 0)) return null;

  let pocIndex = 0;
  for (let index = 1; index < levels.length; index += 1) {
    if (levels[index].weight > levels[pocIndex].weight) pocIndex = index;
  }
  const poc = explicitPoc ?? levels[pocIndex].price;

  const valueTarget = totalWeight * 0.7;
  let low = pocIndex;
  let high = pocIndex;
  let accumulated = levels[pocIndex].weight;
  while (accumulated < valueTarget && (low > 0 || high < levels.length - 1)) {
    const leftWeight = low > 0 ? levels[low - 1].weight : -1;
    const rightWeight = high < levels.length - 1 ? levels[high + 1].weight : -1;
    if (rightWeight >= leftWeight && high < levels.length - 1) {
      high += 1;
      accumulated += levels[high].weight;
    } else if (low > 0) {
      low -= 1;
      accumulated += levels[low].weight;
    } else if (high < levels.length - 1) {
      high += 1;
      accumulated += levels[high].weight;
    } else {
      break;
    }
  }

  const valueAreaLow = explicitVal ?? levels[low].price;
  const valueAreaHigh = explicitVah ?? levels[high].price;
  if (valueAreaLow > valueAreaHigh) return null;

  return {
    poc,
    valueAreaLow,
    valueAreaHigh,
    totalWeight,
    levelCount: levels.length,
  };
}

/** Source-grounded STRATEGY-007 market-profile/TPO value-area detector; emits proposals only. */
export function detectMarketProfile(input: MarketProfileInput): MarketProfileResult {
  const base = {
    strategyId: ID,
    strategyVersion: '1.0.0' as const,
    instrument: input.instrument,
    timeframe: input.timeframe,
  };
  if (!Array.isArray(input.bars) || input.bars.length < 60) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'insufficient_bars',
      missingData: ['bars'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, requiredBars: 60, receivedBars: Array.isArray(input.bars) ? input.bars.length : 0 },
    };
  }

  const rawProfile = input.marketProfile ?? input.volumeProfile;
  if (!rawProfile) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_market_profile',
      missingData: ['volume_at_price_or_tpo_profile'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }
  const profile = parseProfile(rawProfile);
  if (!profile) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'invalid_market_profile',
      missingData: ['volume_at_price_or_tpo_profile'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !finite(atr14) || atr14 <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_atr',
      missingData: ['atr14'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, poc: profile.poc, valueAreaLow: profile.valueAreaLow, valueAreaHigh: profile.valueAreaHigh },
    };
  }

  const lastClose = input.bars.at(-1)?.close;
  const reference = input.quote?.mid ?? input.quote?.last ?? lastClose;
  if (!finite(reference) || reference <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_reference_price',
      missingData: ['quote_or_close'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const evaluation = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    poc: profile.poc,
    valueAreaLow: profile.valueAreaLow,
    valueAreaHigh: profile.valueAreaHigh,
    referencePrice: reference,
    profileLevels: profile.levelCount,
    profileWeight: profile.totalWeight,
    atr14,
    profileBasis: input.marketProfile ? 'market_profile_tpo_or_volume' : 'volume_profile',
  };

  if (reference <= profile.valueAreaHigh && reference >= profile.valueAreaLow) {
    const position = reference > profile.poc ? 'above_poc' : reference < profile.poc ? 'below_poc' : 'at_poc';
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'inside_value_area',
      evidence: { ...evaluation, position, note: 'Price is inside the 70% value area; no acceptance breakout.' },
    };
  }

  const direction = reference > profile.valueAreaHigh ? 'LONG' : 'SHORT';
  if (direction === 'LONG' && reference <= profile.poc) {
    return { ...base, status: 'NO_SIGNAL', reason: 'inside_value_area', evidence: { ...evaluation, position: 'above_va_below_poc' } };
  }
  if (direction === 'SHORT' && reference >= profile.poc) {
    return { ...base, status: 'NO_SIGNAL', reason: 'inside_value_area', evidence: { ...evaluation, position: 'below_va_above_poc' } };
  }

  const distance = direction === 'LONG' ? reference - profile.valueAreaHigh : profile.valueAreaLow - reference;
  const strength = Math.min(1, 0.4 + Math.min(0.6, distance / (atr14 * 2)));
  const entry = reference;
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;

  return {
    ...base,
    status: 'SIGNAL',
    direction,
    entry,
    stop,
    target,
    strength,
    expectedHoldingPeriod: '1h-1d',
    evidence: {
      ...evaluation,
      distanceFromValueArea: distance,
      note: 'Acceptance outside the 70% market-profile value area in the direction of the POC.',
    },
  };
}
