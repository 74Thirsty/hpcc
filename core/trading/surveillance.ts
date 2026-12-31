export const SURVEILLANCE_STATES = [
  'DORMANT', 'MONITORING', 'FORMING', 'ARMED', 'TRIGGERED', 'QUALIFIED',
  'DISPATCHED', 'RESOLVED', 'INVALIDATED', 'EXPIRED',
] as const;
export type SurveillanceState = typeof SURVEILLANCE_STATES[number];
export type MarketEventKind =
  | 'PRICE' | 'QUOTE' | 'CANDLE' | 'VOLUME' | 'ORDER_BOOK' | 'OPTIONS_CHAIN'
  | 'VOLATILITY' | 'REGIME' | 'CROSS_ASSET' | 'NEWS' | 'ECONOMIC_CALENDAR'
  | 'SCHEDULE' | 'ACCOUNT' | 'POSITION' | 'ORDER' | 'EXECUTION';

export interface SurveillanceEvent {
  id: string;
  kind: MarketEventKind;
  instrument: string;
  occurredAt: number;
  receivedAt: number;
  sequence?: number;
  payload: Readonly<Record<string, unknown>>;
}

export interface DetectionContract {
  strategyId: string;
  version: string;
  eventKinds: readonly MarketEventKind[];
  dependencies: readonly string[];
  maximumLatencyMs?: number;
  evaluate(event: SurveillanceEvent, state: SurveillanceState): DetectionTransition | undefined;
}

export interface DetectionTransition {
  state: SurveillanceState;
  reason: string;
  expiresAt?: number;
  evidence: Readonly<Record<string, unknown>>;
}

export interface StrategyAlert {
  alertId: string;
  strategyId: string;
  strategyVersion: string;
  instrument: string;
  eventId: string;
  detectedAt: number;
  state: SurveillanceState;
  reason: string;
  expiresAt?: number;
  evidence: Readonly<Record<string, unknown>>;
  executionAuthorized: false;
}

export interface SurveillanceEngineOptions {
  contracts: readonly DetectionContract[];
  maxEvents: number;
  onAlert?: (alert: StrategyAlert) => void;
  onOutOfOrder?: (event: SurveillanceEvent) => void;
}

const TERMINAL = new Set<SurveillanceState>(['RESOLVED', 'INVALIDATED', 'EXPIRED']);

/** In-process event router and detector lifecycle kernel. Not a durable queue or broker. */
export class SurveillanceEngine {
  private readonly byKind = new Map<MarketEventKind, DetectionContract[]>();
  private readonly state = new Map<string, SurveillanceState>();
  private readonly seen = new Set<string>();
  private readonly latestEvent = new Map<string, { occurredAt: number; sequence?: number }>();
  private readonly alerts = new Map<string, StrategyAlert>();
  private readonly onAlert?: (alert: StrategyAlert) => void;
  private readonly onOutOfOrder?: (event: SurveillanceEvent) => void;
  private readonly maxEvents: number;
  private processed = 0;
  private duplicates = 0;

  constructor(options: SurveillanceEngineOptions) {
    if (!options || !Array.isArray(options.contracts)) throw new Error('contracts are required');
    if (!Number.isSafeInteger(options.maxEvents) || options.maxEvents < 1) throw new Error('maxEvents must be a positive safe integer');
    const ids = new Set<string>();
    for (const contract of options.contracts) {
      if (!contract.strategyId.trim() || !contract.version.trim() || ids.has(contract.strategyId)) throw new Error('strategy contracts require unique non-empty ids and versions');
      if (contract.maximumLatencyMs !== undefined && (!Number.isFinite(contract.maximumLatencyMs) || contract.maximumLatencyMs <= 0)) throw new Error(`invalid latency for ${contract.strategyId}`);
      if (!contract.eventKinds.length || !contract.dependencies.every((d: string) => typeof d === 'string' && d.trim())) throw new Error(`invalid subscriptions for ${contract.strategyId}`);
      ids.add(contract.strategyId);
      for (const kind of contract.eventKinds) this.byKind.set(kind, [...(this.byKind.get(kind) ?? []), contract]);
    }
    this.maxEvents = options.maxEvents;
    this.onAlert = options.onAlert;
    this.onOutOfOrder = options.onOutOfOrder;
  }

  ingest(event: SurveillanceEvent): readonly StrategyAlert[] {
    validateSurveillanceEvent(event);
    if (this.seen.has(event.id)) { this.duplicates += 1; return []; }
    if (this.processed >= this.maxEvents) throw new Error('surveillance backpressure: event capacity reached');
    this.seen.add(event.id);
    this.processed += 1;
    const orderKey = `${event.instrument}\0${event.kind}`;
    const previous = this.latestEvent.get(orderKey);
    if (previous && (event.occurredAt < previous.occurredAt
      || (event.sequence !== undefined && previous.sequence !== undefined && event.sequence <= previous.sequence))) {
      this.onOutOfOrder?.(event);
      return [];
    }
    this.latestEvent.set(orderKey, {
      occurredAt: event.occurredAt,
      ...(event.sequence === undefined ? {} : { sequence: event.sequence }),
    });
    const emitted: StrategyAlert[] = [];
    for (const contract of this.byKind.get(event.kind) ?? []) {
      const key = `${contract.strategyId}\0${event.instrument}`;
      const current = this.state.get(key) ?? 'DORMANT';
      const prior = this.alerts.get(key);
      if (prior?.expiresAt !== undefined && prior.expiresAt <= event.occurredAt && !TERMINAL.has(current)) {
        this.state.set(key, 'EXPIRED');
      }
      const next = contract.evaluate(event, this.state.get(key) ?? current);
      if (!next) continue;
      if (!SURVEILLANCE_STATES.includes(next.state) || !next.reason.trim()) throw new Error(`invalid detector transition: ${contract.strategyId}`);
      this.state.set(key, next.state);
      if (next.state === 'TRIGGERED' || next.state === 'QUALIFIED') {
        const alert: StrategyAlert = Object.freeze({
          alertId: `${contract.strategyId}:${event.instrument}:${event.id}`,
          strategyId: contract.strategyId,
          strategyVersion: contract.version,
          instrument: event.instrument,
          eventId: event.id,
          detectedAt: event.occurredAt,
          state: next.state,
          reason: next.reason,
          ...(next.expiresAt === undefined ? {} : { expiresAt: next.expiresAt }),
          evidence: Object.freeze({ ...next.evidence }),
          executionAuthorized: false,
        });
        this.alerts.set(key, alert);
        emitted.push(alert);
        this.onAlert?.(alert);
      }
    }
    return emitted;
  }

  snapshot(): { processedEvents: number; duplicateEvents: number; activeSetups: number; alertCount: number } {
    let activeSetups = 0;
    for (const state of this.state.values()) if (!TERMINAL.has(state)) activeSetups += 1;
    return { processedEvents: this.processed, duplicateEvents: this.duplicates, activeSetups, alertCount: this.alerts.size };
  }

  /** Current lifecycle state for a strategy/instrument subscription; unseen pairs are dormant. */
  stateFor(strategyId: string, instrument: string): SurveillanceState {
    if (typeof strategyId !== 'string' || strategyId.trim() === '' || typeof instrument !== 'string' || instrument.trim() === '') {
      throw new Error('strategy id and instrument are required');
    }
    return this.state.get(`${strategyId}\0${instrument}`) ?? 'DORMANT';
  }
}

export function validateSurveillanceEvent(event: SurveillanceEvent): void {
  if (!event || typeof event !== 'object' || typeof event.id !== 'string' || !event.id.trim()
      || typeof event.instrument !== 'string' || !event.instrument.trim()) {
    throw new Error('event id and instrument are required');
  }
  if (!Number.isFinite(event.occurredAt) || !Number.isFinite(event.receivedAt) || event.receivedAt < event.occurredAt) {
    throw new Error('event timestamps are invalid');
  }
  if (!event.payload || typeof event.payload !== 'object' || Array.isArray(event.payload)) {
    throw new Error('event payload must be an object');
  }
}
