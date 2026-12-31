import {
  validateSurveillanceEvent,
  type MarketEventKind,
  type SurveillanceEvent,
} from './surveillance.ts';

export interface TemporalSequenceStep {
  id: string;
  eventKinds: readonly MarketEventKind[];
  predicate?: (event: SurveillanceEvent) => boolean;
}

export interface TemporalSequencePattern {
  patternId: string;
  strategyId: string;
  version: string;
  steps: readonly TemporalSequenceStep[];
  maxSpanMs: number;
  expiresAfterMs?: number;
}

export interface TemporalMatchedStep {
  stepId: string;
  eventId: string;
  occurredAt: number;
}

export interface TemporalSequenceMatch {
  matchId: string;
  patternId: string;
  strategyId: string;
  strategyVersion: string;
  instrument: string;
  reason: 'sequence_completed';
  startedAt: number;
  completedAt: number;
  expiresAt: number;
  eventIds: readonly string[];
  steps: readonly TemporalMatchedStep[];
  evidence: Readonly<Record<string, unknown>>;
  executionAuthorized: false;
}

export interface TemporalSequenceSnapshot {
  processedEvents: number;
  duplicateEvents: number;
  outOfOrderEvents: number;
  activeSequences: number;
  completedMatches: number;
  expiredSequences: number;
  invalidatedSequences: number;
}

export interface TemporalSequenceEngineOptions {
  patterns: readonly TemporalSequencePattern[];
  maxEvents: number;
  onMatch?: (match: TemporalSequenceMatch) => void;
  onOutOfOrder?: (event: SurveillanceEvent) => void;
}

export interface TemporalInvalidationFilter {
  patternId?: string;
  instrument?: string;
}

interface PartialSequence {
  startedAt: number;
  steps: TemporalMatchedStep[];
}

const EVENT_KINDS = new Set<MarketEventKind>([
  'PRICE', 'QUOTE', 'CANDLE', 'VOLUME', 'ORDER_BOOK', 'OPTIONS_CHAIN',
  'VOLATILITY', 'REGIME', 'CROSS_ASSET', 'NEWS', 'ECONOMIC_CALENDAR',
  'SCHEDULE', 'ACCOUNT', 'POSITION', 'ORDER', 'EXECUTION',
]);

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const positiveFinite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isEventKindArray = (value: unknown): value is readonly MarketEventKind[] =>
  Array.isArray(value) && value.length > 0 &&
  value.every((kind: unknown) => typeof kind === 'string' && EVENT_KINDS.has(kind as MarketEventKind));

function validatePattern(pattern: TemporalSequencePattern): void {
  if (!pattern || typeof pattern !== 'object' || Array.isArray(pattern)) {
    throw new Error('temporal sequence pattern is required');
  }
  if (!nonEmpty(pattern.patternId) || !nonEmpty(pattern.strategyId) || !nonEmpty(pattern.version)) {
    throw new Error('temporal sequence pattern requires patternId, strategyId and version');
  }
  if (!positiveFinite(pattern.maxSpanMs)) throw new Error('temporal sequence pattern maxSpanMs is invalid');
  if (pattern.expiresAfterMs !== undefined && !positiveFinite(pattern.expiresAfterMs)) {
    throw new Error('temporal sequence pattern expiresAfterMs is invalid');
  }
  if (!Array.isArray(pattern.steps) || pattern.steps.length < 2) {
    throw new Error('temporal sequence pattern requires at least two steps');
  }
  const stepIds = new Set<string>();
  for (const step of pattern.steps as readonly TemporalSequenceStep[]) {
    if (!step || typeof step !== 'object' || !nonEmpty(step.id)) throw new Error('temporal sequence step id is required');
    if (stepIds.has(step.id)) throw new Error(`temporal sequence duplicate step id: ${step.id}`);
    stepIds.add(step.id);
    if (!isEventKindArray(step.eventKinds)) {
      throw new Error(`temporal sequence step ${step.id} has invalid event kinds`);
    }
    if (step.predicate !== undefined && typeof step.predicate !== 'function') {
      throw new Error(`temporal sequence step ${step.id} predicate must be a function`);
    }
  }
}

function stepMatches(step: TemporalSequenceStep, event: SurveillanceEvent): boolean {
  if (!step.eventKinds.includes(event.kind)) return false;
  if (!step.predicate) return true;
  try {
    return step.predicate(event) === true;
  } catch {
    return false;
  }
}

/** Ordered, bounded temporal-sequence matcher. Outputs are evidence and never execution authority. */
export class TemporalSequenceEngine {
  private readonly patterns: TemporalSequencePattern[] = [];
  private readonly patternById = new Map<string, TemporalSequencePattern>();
  private readonly partials = new Map<string, PartialSequence>();
  private readonly seen = new Set<string>();
  private readonly latestEvent = new Map<string, { occurredAt: number; sequence?: number }>();
  private readonly maxEvents: number;
  private readonly onMatch?: (match: TemporalSequenceMatch) => void;
  private readonly onOutOfOrder?: (event: SurveillanceEvent) => void;
  private processed = 0;
  private duplicates = 0;
  private outOfOrder = 0;
  private completed = 0;
  private expired = 0;
  private invalidated = 0;

  constructor(options: TemporalSequenceEngineOptions) {
    if (!options || typeof options !== 'object' || !Array.isArray(options.patterns)) {
      throw new Error('temporal sequence patterns are required');
    }
    if (!Number.isSafeInteger(options.maxEvents) || options.maxEvents < 1) {
      throw new Error('temporal sequence maxEvents must be a positive safe integer');
    }
    this.maxEvents = options.maxEvents;
    this.onMatch = options.onMatch;
    this.onOutOfOrder = options.onOutOfOrder;
    for (const pattern of options.patterns) this.registerPattern(pattern);
  }

  registerPattern(pattern: TemporalSequencePattern): void {
    validatePattern(pattern);
    if (this.patternById.has(pattern.patternId)) {
      throw new Error(`temporal sequence pattern id must be unique: ${pattern.patternId}`);
    }
    this.patterns.push(pattern);
    this.patternById.set(pattern.patternId, pattern);
  }

  ingest(event: SurveillanceEvent): readonly TemporalSequenceMatch[] {
    validateSurveillanceEvent(event);
    if (this.seen.has(event.id)) {
      this.duplicates += 1;
      return [];
    }
    if (this.processed >= this.maxEvents) throw new Error('temporal sequence backpressure: event capacity reached');
    const previous = this.latestEvent.get(event.instrument);
    if (previous && (event.occurredAt < previous.occurredAt
      || (event.sequence !== undefined && previous.sequence !== undefined && event.sequence <= previous.sequence))) {
      this.outOfOrder += 1;
      this.onOutOfOrder?.(event);
      return [];
    }
    this.seen.add(event.id);
    this.processed += 1;
    this.latestEvent.set(event.instrument, {
      occurredAt: event.occurredAt,
      ...(event.sequence === undefined ? {} : { sequence: event.sequence }),
    });

    const matches: TemporalSequenceMatch[] = [];
    for (const pattern of this.patterns) {
      const key = `${pattern.patternId}\0${event.instrument}`;
      let partial = this.partials.get(key);
      if (partial && event.occurredAt - partial.startedAt > pattern.maxSpanMs) {
        this.partials.delete(key);
        this.expired += 1;
        partial = undefined;
      }
      const first = pattern.steps[0]!;
      if (!partial) {
        if (stepMatches(first, event)) {
          this.partials.set(key, {
            startedAt: event.occurredAt,
            steps: [{ stepId: first.id, eventId: event.id, occurredAt: event.occurredAt }],
          });
        }
        continue;
      }
      const next = pattern.steps[partial.steps.length]!;
      if (stepMatches(next, event)) {
        partial.steps.push({ stepId: next.id, eventId: event.id, occurredAt: event.occurredAt });
        if (partial.steps.length === pattern.steps.length) {
          const match = this.completeMatch(pattern, event.instrument, partial, event);
          this.partials.delete(key);
          this.completed += 1;
          matches.push(match);
          this.onMatch?.(match);
        }
      } else if (stepMatches(first, event)) {
        this.partials.set(key, {
          startedAt: event.occurredAt,
          steps: [{ stepId: first.id, eventId: event.id, occurredAt: event.occurredAt }],
        });
      }
    }
    return matches;
  }

  invalidate(filter?: TemporalInvalidationFilter, _reason?: string): number {
    if (filter !== undefined) {
      if (!filter || typeof filter !== 'object' || Array.isArray(filter)) {
        throw new Error('temporal invalidation filter is invalid');
      }
      if (filter.patternId !== undefined && !nonEmpty(filter.patternId)) {
        throw new Error('temporal invalidation patternId is invalid');
      }
      if (filter.instrument !== undefined && !nonEmpty(filter.instrument)) {
        throw new Error('temporal invalidation instrument is invalid');
      }
      if (filter.patternId !== undefined && !this.patternById.has(filter.patternId)) {
        throw new Error(`unknown temporal sequence pattern: ${filter.patternId}`);
      }
    }
    let count = 0;
    for (const key of [...this.partials.keys()]) {
      const [patternId, instrument] = key.split('\0') as [string, string];
      if (filter?.patternId !== undefined && filter.patternId !== patternId) continue;
      if (filter?.instrument !== undefined && filter.instrument !== instrument) continue;
      this.partials.delete(key);
      count += 1;
    }
    this.invalidated += count;
    return count;
  }

  expire(now: number): number {
    if (typeof now !== 'number' || !Number.isFinite(now)) throw new Error('temporal expiration timestamp is invalid');
    let count = 0;
    for (const key of [...this.partials.keys()]) {
      const [patternId] = key.split('\0') as [string, string];
      const pattern = this.patternById.get(patternId)!;
      const partial = this.partials.get(key)!;
      if (now - partial.startedAt > pattern.maxSpanMs) {
        this.partials.delete(key);
        count += 1;
      }
    }
    this.expired += count;
    return count;
  }

  snapshot(): TemporalSequenceSnapshot {
    return {
      processedEvents: this.processed,
      duplicateEvents: this.duplicates,
      outOfOrderEvents: this.outOfOrder,
      activeSequences: this.partials.size,
      completedMatches: this.completed,
      expiredSequences: this.expired,
      invalidatedSequences: this.invalidated,
    };
  }

  private completeMatch(
    pattern: TemporalSequencePattern,
    instrument: string,
    partial: PartialSequence,
    event: SurveillanceEvent,
  ): TemporalSequenceMatch {
    const steps = partial.steps.map((step) => ({ ...step }));
    const eventIds = steps.map((step) => step.eventId);
    const expiresAt = event.occurredAt + (pattern.expiresAfterMs ?? pattern.maxSpanMs);
    return Object.freeze({
      matchId: `sequence:${pattern.patternId}:${instrument}:${event.id}`,
      patternId: pattern.patternId,
      strategyId: pattern.strategyId,
      strategyVersion: pattern.version,
      instrument,
      reason: 'sequence_completed' as const,
      startedAt: steps[0]!.occurredAt,
      completedAt: event.occurredAt,
      expiresAt,
      eventIds,
      steps,
      evidence: Object.freeze({
        patternId: pattern.patternId,
        strategyId: pattern.strategyId,
        eventIds,
        steps: steps.map((step) => ({ ...step })),
      }),
      executionAuthorized: false as const,
    });
  }
}
