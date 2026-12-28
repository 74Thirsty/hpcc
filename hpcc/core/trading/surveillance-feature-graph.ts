import { averageTrueRange, simpleMovingAverage } from './indicators.ts';
import {
  IncrementalFeatureGraph,
  type FeatureCalculator,
  type FeatureInvalidationResult,
  type FeatureNodeDefinition,
  type FeatureProvenance,
  type FeatureReadResult,
  type FeatureUpdate,
  type FeatureValue,
} from './feature-graph.ts';
import type { DetectionContract, SurveillanceEvent } from './surveillance.ts';

export interface FeatureContribution {
  dependsOn: readonly string[];
  calculate: FeatureCalculator;
  version?: string;
  maxAgeMs?: number;
}

export interface DerivedFeatureDescriptor {
  featureId: string;
  source: 'computed' | 'external';
  strategyIds: readonly string[];
  dependencies: readonly string[];
  version?: string;
}

export interface ContractFeatureGraphOptions {
  contributions?: Readonly<Record<string, FeatureContribution>>;
  clock?: () => number;
}

export type ContractFeatureUpdate =
  | {
      accepted: true;
      scopeId: string;
      values: ReadonlyMap<string, FeatureValue>;
      recalculated: readonly string[];
      provenance: ReadonlyMap<string, FeatureProvenance>;
      invalidated: readonly string[];
    }
  | { accepted: false; scopeId: string; reason: 'duplicate_event' | 'out_of_order_event' };

interface NormalizedBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function parseBars(value: FeatureValue | undefined): NormalizedBar[] | null {
  if (!Array.isArray(value)) return null;
  const bars: NormalizedBar[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const row = item as Record<string, unknown>;
    if (!positive(row.high) || !positive(row.low) || !positive(row.close) || row.high < row.low) return null;
    const normalized: NormalizedBar = { high: row.high, low: row.low, close: row.close };
    if (finite(row.timestamp)) normalized.timestamp = row.timestamp;
    if (finite(row.open)) normalized.open = row.open;
    if (finite(row.volume)) normalized.volume = row.volume;
    bars.push(normalized);
  }
  return bars;
}

function barsFrom(inputs: Readonly<Record<string, FeatureValue>>): NormalizedBar[] {
  return parseBars(inputs.bars) ?? [];
}

function quoteMid(value: FeatureValue | undefined): number | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const quote = value as Record<string, unknown>;
  if (positive(quote.mid)) return quote.mid;
  if (positive(quote.bid) && positive(quote.ask) && quote.ask >= quote.bid) return (quote.bid + quote.ask) / 2;
  if (positive(quote.last)) return quote.last;
  if (positive(quote.price)) return quote.price;
  return null;
}

function emaLatest(values: readonly number[], period: number): number | null {
  if (!Number.isInteger(period) || period < 1 || values.length < period) return null;
  const seed = values.slice(0, period);
  if (seed.some((value) => !Number.isFinite(value))) return null;
  let ema = seed.reduce((sum, value) => sum + value, 0) / period;
  const multiplier = 2 / (period + 1);
  for (let index = period; index < values.length; index += 1) {
    ema = values[index]! * multiplier + ema * (1 - multiplier);
  }
  return ema;
}

function rsiLatest(values: readonly number[], period: number): number | null {
  if (!Number.isInteger(period) || period < 1 || values.length <= period) return null;
  if (values.some((value) => !Number.isFinite(value))) return null;
  let gains = 0;
  let losses = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = values[index]! - values[index - 1]!;
    if (change > 0) gains += change;
    else losses -= change;
  }
  let averageGain = gains / period;
  let averageLoss = losses / period;
  for (let index = period + 1; index < values.length; index += 1) {
    const change = values[index]! - values[index - 1]!;
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    averageGain = (averageGain * (period - 1) + gain) / period;
    averageLoss = (averageLoss * (period - 1) + loss) / period;
  }
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

function bollingerLatest(values: readonly number[], period = 20, stdDev = 2): Readonly<Record<string, unknown>> {
  const empty = { period, stdDev, middle: null, upper: null, lower: null };
  if (!Number.isInteger(period) || period < 2 || values.length < period) return empty;
  const window = values.slice(-period);
  const middle = window.reduce((sum, value) => sum + value, 0) / period;
  const variance = window.reduce((sum, value) => sum + (value - middle) ** 2, 0) / period;
  const deviation = Math.sqrt(variance);
  return { period, stdDev, middle, upper: middle + stdDev * deviation, lower: middle - stdDev * deviation };
}

function donchianLatest(bars: readonly NormalizedBar[], period = 20): Readonly<Record<string, unknown>> {
  if (!Number.isInteger(period) || period < 1 || bars.length < period) return { period, upper: null, lower: null };
  const window = bars.slice(-period);
  return {
    period,
    upper: Math.max(...window.map((bar) => bar.high)),
    lower: Math.min(...window.map((bar) => bar.low)),
  };
}

function zScoreLatest(values: readonly number[], period = 20): Readonly<Record<string, unknown>> {
  if (!Number.isInteger(period) || period < 2 || values.length < period) {
    return { period, mean: null, stddev: null, value: null };
  }
  const window = values.slice(-period);
  const mean = window.reduce((sum, value) => sum + value, 0) / period;
  const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
  const stddev = Math.sqrt(variance);
  return {
    period,
    mean,
    stddev,
    value: stddev === 0 ? null : (window.at(-1)! - mean) / stddev,
  };
}

function relativeVolumeLatest(bars: readonly NormalizedBar[], period = 20): Readonly<Record<string, unknown>> {
  if (!Number.isInteger(period) || period < 1 || bars.length <= period) return { period, value: null };
  const prior = bars.slice(-(period + 1), -1);
  if (prior.some((bar) => !finite(bar.volume) || bar.volume! < 0)) return { period, value: null };
  const latestVolume = bars.at(-1)!.volume;
  if (!finite(latestVolume) || latestVolume < 0) return { period, value: null };
  const average = prior.reduce((sum, bar) => sum + bar.volume!, 0) / period;
  return { period, value: average === 0 ? null : latestVolume / average };
}

/** Default shared calculators. Parameters are explicit so consumers can check compatibility. */
export const DEFAULT_FEATURE_CONTRIBUTIONS: Readonly<Record<string, FeatureContribution>> = Object.freeze({
  'quote.mid': {
    dependsOn: ['quote'],
    version: '1.0.0',
    calculate: (inputs) => quoteMid(inputs.quote),
  },
  'candle.ohlcv': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => barsFrom(inputs),
  },
  'candle.close': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => barsFrom(inputs).at(-1)?.close ?? null,
  },
  'atr.14': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => ({ period: 14, value: averageTrueRange(barsFrom(inputs), 14) }),
  },
  'indicator.atr': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => ({ period: 14, value: averageTrueRange(barsFrom(inputs), 14) }),
  },
  'indicator.sma': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => ({
      period: 20,
      value: simpleMovingAverage(barsFrom(inputs).map((bar) => bar.close), 20).at(-1) ?? null,
    }),
  },
  'indicator.ema': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => ({
      period: 20,
      value: emaLatest(barsFrom(inputs).map((bar) => bar.close), 20),
    }),
  },
  'indicator.rsi': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => ({
      period: 14,
      value: rsiLatest(barsFrom(inputs).map((bar) => bar.close), 14),
    }),
  },
  'indicator.roc': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => {
      const closes = barsFrom(inputs).map((bar) => bar.close);
      const period = 10;
      if (closes.length <= period) return { period, value: null };
      const previous = closes[closes.length - 1 - period]!;
      return { period, value: previous === 0 ? null : ((closes.at(-1)! - previous) / previous) * 100 };
    },
  },
  'indicator.bollinger': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => bollingerLatest(barsFrom(inputs).map((bar) => bar.close)),
  },
  'indicator.donchian': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => donchianLatest(barsFrom(inputs)),
  },
  'indicator.zScore': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => zScoreLatest(barsFrom(inputs).map((bar) => bar.close)),
  },
  'indicator.relativeVolume': {
    dependsOn: ['bars'],
    version: '1.0.0',
    calculate: (inputs) => relativeVolumeLatest(barsFrom(inputs)),
  },
});

/**
 * Derives one shared dependency graph from strategy surveillance contracts. Computed
 * features are cached per instrument/timeframe scope; unconverted dependencies remain
 * explicit external inputs. This graph never authorizes execution.
 */
export class ContractDerivedFeatureGraph {
  readonly graph: IncrementalFeatureGraph;
  private readonly descriptorsById: ReadonlyMap<string, DerivedFeatureDescriptor>;
  private readonly dependenciesByContract: ReadonlyMap<string, readonly string[]>;
  private readonly contractCount: number;
  private readonly lastEventByScope = new Map<string, { eventId: string; occurredAt: number; sequence?: number }>();

  constructor(contracts: readonly DetectionContract[], options: ContractFeatureGraphOptions = {}) {
    if (!Array.isArray(contracts)) throw new Error('surveillance contracts are required');
    if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('feature graph options are invalid');
    const contributions: Record<string, FeatureContribution> = {
      ...DEFAULT_FEATURE_CONTRIBUTIONS,
      ...(options.contributions ?? {}),
    };
    const strategyIdsByFeature = new Map<string, Set<string>>();
    const contractDeps = new Map<string, readonly string[]>();
    for (const contract of contracts) {
      if (!contract || !nonEmpty(contract.strategyId) || !Array.isArray(contract.dependencies)) {
        throw new Error('invalid surveillance contract for feature derivation');
      }
      if (contractDeps.has(contract.strategyId)) throw new Error(`duplicate contract strategy id ${contract.strategyId}`);
      const deps = [...new Set<string>(contract.dependencies as readonly string[])].sort();
      contractDeps.set(contract.strategyId, deps);
      for (const dependency of deps) {
        if (!nonEmpty(dependency)) throw new Error(`invalid feature dependency for ${contract.strategyId}`);
        const owners = strategyIdsByFeature.get(dependency) ?? new Set<string>();
        owners.add(contract.strategyId);
        strategyIdsByFeature.set(dependency, owners);
      }
    }
    const descriptors = new Map<string, DerivedFeatureDescriptor>();
    const nodeDefinitions: FeatureNodeDefinition[] = [];
    const externalInputs: string[] = [];
    for (const featureId of [...strategyIdsByFeature.keys()].sort()) {
      const contribution = contributions[featureId];
      const strategyIds = Object.freeze([...(strategyIdsByFeature.get(featureId) ?? [])].sort());
      if (contribution) {
        if (!Array.isArray(contribution.dependsOn) || contribution.dependsOn.length === 0 || !contribution.dependsOn.every(nonEmpty)) {
          throw new Error(`invalid calculator dependencies for ${featureId}`);
        }
        if (typeof contribution.calculate !== 'function') throw new Error(`invalid calculator for ${featureId}`);
        nodeDefinitions.push({
          id: featureId,
          dependsOn: [...contribution.dependsOn],
          calculate: contribution.calculate,
          version: contribution.version ?? '1.0.0',
          ...(contribution.maxAgeMs === undefined ? {} : { maxAgeMs: contribution.maxAgeMs }),
        });
        descriptors.set(featureId, Object.freeze({
          featureId, source: 'computed', strategyIds, dependencies: Object.freeze([...contribution.dependsOn]),
          version: contribution.version ?? '1.0.0',
        }));
      } else {
        externalInputs.push(featureId);
        descriptors.set(featureId, Object.freeze({
          featureId, source: 'external', strategyIds, dependencies: Object.freeze([]),
        }));
      }
    }
    this.descriptorsById = descriptors;
    this.dependenciesByContract = contractDeps;
    this.contractCount = contracts.length;
    this.graph = new IncrementalFeatureGraph(nodeDefinitions, {
      ...(options.clock === undefined ? {} : { clock: options.clock }),
      externalInputs,
    });
  }

  descriptors(): readonly DerivedFeatureDescriptor[] {
    return [...this.descriptorsById.values()];
  }

  descriptor(featureId: string): DerivedFeatureDescriptor | undefined {
    return this.descriptorsById.get(featureId);
  }

  dependenciesForContract(strategyId: string): readonly string[] {
    const dependencies = this.dependenciesByContract.get(strategyId);
    if (!dependencies) throw new Error(`unknown strategy contract: ${strategyId}`);
    return dependencies;
  }

  describe(): { contracts: number; features: number; computed: number; external: number } {
    let computed = 0;
    let external = 0;
    for (const descriptor of this.descriptorsById.values()) {
      if (descriptor.source === 'computed') computed += 1;
      else external += 1;
    }
    return { contracts: this.contractCount, features: this.descriptorsById.size, computed, external };
  }

  updateFromEvent(event: SurveillanceEvent): ContractFeatureUpdate {
    if (!event || !nonEmpty(event.id) || !nonEmpty(event.instrument) || !finite(event.occurredAt)
        || !event.payload || typeof event.payload !== 'object' || Array.isArray(event.payload)) {
      throw new Error('valid surveillance event is required for feature update');
    }
    const timeframe = typeof event.payload.timeframe === 'string' && event.payload.timeframe.trim() !== ''
      ? event.payload.timeframe
      : event.kind.toLowerCase();
    const scopeId = `${event.instrument}:${timeframe}`;
    const previous = this.lastEventByScope.get(scopeId);
    if (previous?.eventId === event.id) return { accepted: false, scopeId, reason: 'duplicate_event' };
    if (previous && (event.occurredAt < previous.occurredAt
      || event.sequence !== undefined && previous.sequence !== undefined && event.sequence <= previous.sequence)) {
      return { accepted: false, scopeId, reason: 'out_of_order_event' };
    }
    const payload = event.payload as Record<string, unknown>;
    const rawInputs: Record<string, FeatureValue> = {};
    const invalidated: string[] = [];
    if (payload.bars !== undefined) {
      const bars = parseBars(payload.bars as FeatureValue);
      if (!bars) {
        invalidated.push(...this.graph.invalidate(scopeId, ['bars'], 'invalid_bars').invalidated);
      } else {
        rawInputs.bars = bars;
      }
    }
    if (payload.quote !== undefined) {
      const quote = payload.quote;
      let quoteInvalidation: string | null = null;
      if (!quote || typeof quote !== 'object' || Array.isArray(quote)) {
        quoteInvalidation = 'invalid_quote';
      } else {
        const record = quote as Record<string, unknown>;
        if (finite(record.observedAt) && finite(record.maxAge)) {
          const age = event.occurredAt - record.observedAt;
          if (record.maxAge < 0 || age < 0 || age > record.maxAge) quoteInvalidation = 'stale_quote';
        }
        if (!quoteInvalidation && quoteMid(quote as FeatureValue) === null) quoteInvalidation = 'invalid_quote';
      }
      if (quoteInvalidation) {
        invalidated.push(...this.graph.invalidate(scopeId, ['quote.mid'], quoteInvalidation).invalidated);
      } else {
        rawInputs.quote = quote as FeatureValue;
      }
    }
    for (const descriptor of this.descriptorsById.values()) {
      if (descriptor.source !== 'external') continue;
      if (payload[descriptor.featureId] !== undefined) {
        rawInputs[descriptor.featureId] = payload[descriptor.featureId] as FeatureValue;
      }
    }
    const update: FeatureUpdate = this.graph.update(scopeId, rawInputs, {
      eventId: event.id,
      occurredAt: event.occurredAt,
      version: '1.0.0',
    });
    this.lastEventByScope.set(scopeId, {
      eventId: event.id,
      occurredAt: event.occurredAt,
      ...(event.sequence === undefined ? {} : { sequence: event.sequence }),
    });
    return {
      accepted: true,
      scopeId,
      values: update.values,
      recalculated: update.recalculated,
      provenance: update.provenance,
      invalidated: [...new Set(invalidated)],
    };
  }

  read(scopeId: string, featureId: string, options?: { now?: number; maxAgeMs?: number }): FeatureReadResult {
    return this.graph.readFresh(scopeId, featureId, options);
  }

  invalidate(scopeId: string, featureIds: readonly string[], reason?: string): FeatureInvalidationResult {
    return this.graph.invalidate(scopeId, featureIds, reason);
  }

  snapshot(scopeId: string): {
    values: ReadonlyMap<string, FeatureValue>;
    provenance: ReadonlyMap<string, FeatureProvenance>;
  } {
    return this.graph.snapshot(scopeId);
  }
}
