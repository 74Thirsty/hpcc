import { averageTrueRange } from '../indicators.ts';

export interface VolumeProfileBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface VolumeProfileQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface VolumeProfileLevel {
  price: number;
  volume?: number | null;
}

export type VolumeProfileInputData = readonly VolumeProfileLevel[] | {
  levels?: readonly VolumeProfileLevel[] | null;
  volumeAtPrice?: readonly VolumeProfileLevel[] | null;
  poc?: number | null;
  valueAreaLow?: number | null;
  valueAreaHigh?: number | null;
};

export interface VolumeProfileInput {
  instrument: string;
  timeframe: string;
  bars: readonly VolumeProfileBar[];
  quote?: VolumeProfileQuote | null;
  volumeProfile?: VolumeProfileInputData | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'adv_volume_profile';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type VolumeProfileResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'adv_volume_profile';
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

const ID = 'adv_volume_profile' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-011.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

type ParsedProfile = {
  poc: number;
  valueAreaLow: number;
  valueAreaHigh: number;
  totalVolume: number;
  levelCount: number;
};

type VolumeProfileContainer = {
  levels?: readonly VolumeProfileLevel[] | null;
  volumeAtPrice?: readonly VolumeProfileLevel[] | null;
  poc?: number | null;
  valueAreaLow?: number | null;
  valueAreaHigh?: number | null;
};

function parseVolumeProfile(profile: VolumeProfileInputData): ParsedProfile | null {
  const container: VolumeProfileContainer | null = Array.isArray(profile) ? null : profile as VolumeProfileContainer;
  const rawLevels: readonly VolumeProfileLevel[] | null | undefined = Array.isArray(profile)
    ? profile
    : container?.levels ?? container?.volumeAtPrice;
  const levels = (rawLevels ?? [])
    .filter((level) => finite(level.price) && level.price > 0 && finite(level.volume) && level.volume > 0)
    .map((level) => ({ price: level.price, volume: level.volume as number }))
    .sort((a, b) => a.price - b.price);

  const explicitPoc = container && finite(container.poc) && container.poc > 0 ? container.poc : null;
  const explicitVal = container && finite(container.valueAreaLow) && container.valueAreaLow > 0 ? container.valueAreaLow : null;
  const explicitVah = container && finite(container.valueAreaHigh) && container.valueAreaHigh > 0 ? container.valueAreaHigh : null;

  if (levels.length === 0) {
    if (explicitPoc === null || explicitVal === null || explicitVah === null || explicitVal > explicitVah) return null;
    return { poc: explicitPoc, valueAreaLow: explicitVal, valueAreaHigh: explicitVah, totalVolume: 0, levelCount: 0 };
  }

  const totalVolume = levels.reduce((sum, level) => sum + level.volume, 0);
  if (!(totalVolume > 0)) return null;

  let pocIndex = 0;
  for (let index = 1; index < levels.length; index += 1) {
    if (levels[index].volume > levels[pocIndex].volume) pocIndex = index;
  }
  const poc = explicitPoc ?? levels[pocIndex].price;

  const valueTarget = totalVolume * 0.7;
  let low = pocIndex;
  let high = pocIndex;
  let accumulated = levels[pocIndex].volume;
  while (accumulated < valueTarget && (low > 0 || high < levels.length - 1)) {
    const leftVolume = low > 0 ? levels[low - 1].volume : -1;
    const rightVolume = high < levels.length - 1 ? levels[high + 1].volume : -1;
    if (rightVolume >= leftVolume && high < levels.length - 1) {
      high += 1;
      accumulated += levels[high].volume;
    } else if (low > 0) {
      low -= 1;
      accumulated += levels[low].volume;
    } else if (high < levels.length - 1) {
      high += 1;
      accumulated += levels[high].volume;
    } else {
      break;
    }
  }
  const valueAreaLow = explicitVal ?? levels[low].price;
  const valueAreaHigh = explicitVah ?? levels[high].price;
  if (valueAreaLow > valueAreaHigh) return null;

  return { poc, valueAreaLow, valueAreaHigh, totalVolume, levelCount: levels.length };
}

/** Source-grounded STRATEGY-011 volume-profile POC cross detector; emits proposals only. */
export function detectVolumeProfile(input: VolumeProfileInput): VolumeProfileResult {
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
  if (!input.volumeProfile) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_volume_profile',
      missingData: ['volume_at_price_profile'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }
  const profile = parseVolumeProfile(input.volumeProfile);
  if (!profile) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'invalid_volume_profile',
      missingData: ['volume_at_price_profile'],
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
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, poc: profile.poc },
    };
  }

  const lastClose = input.bars.at(-1)?.close;
  const previousClose = input.bars.at(-2)?.close;
  const reference = input.quote?.mid ?? input.quote?.last ?? lastClose;
  if (!finite(reference) || reference <= 0 || !finite(previousClose) || previousClose <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_reference_prices',
      missingData: ['previous_close', 'quote_or_close'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const evaluation = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    poc: profile.poc,
    valueAreaLow: profile.valueAreaLow,
    valueAreaHigh: profile.valueAreaHigh,
    previousClose,
    referencePrice: reference,
    lastClose: finite(lastClose) ? lastClose : null,
    totalVolume: profile.totalVolume,
    profileLevels: profile.levelCount,
    atr14,
  };

  const crossedUp = previousClose <= profile.poc && reference > profile.poc;
  const crossedDown = previousClose >= profile.poc && reference < profile.poc;
  if (!crossedUp && !crossedDown) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'no_poc_cross',
      evidence: { ...evaluation, note: 'Reference price did not cross the volume-profile POC.' },
    };
  }

  const direction = crossedUp ? 'LONG' : 'SHORT';
  const distance = Math.abs(reference - profile.poc);
  const strength = Math.min(1, 0.4 + Math.min(0.6, distance / (atr14 * 2)));
  const entry = reference;
  const stop = direction === 'LONG' ? entry - atr14 * 0.8 : entry + atr14 * 0.8;
  const target = direction === 'LONG' ? entry + atr14 * 1.4 : entry - atr14 * 1.4;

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
      crossing: direction === 'LONG' ? 'below_to_above_poc' : 'above_to_below_poc',
      note: 'Price crossed the volume-at-price point of control (POC); value area boundaries supplied as context.',
    },
  };
}
