import type {
  MarketEventKind,
  StrategyAlert,
  SurveillanceEvent,
  SurveillanceState,
} from './surveillance.ts';
import { SURVEILLANCE_STATES } from './surveillance.ts';

export interface SurveillanceCadencePolicy {
  dormantIntervalMs: number;
  monitoringIntervalMs: number;
  formingIntervalMs: number;
  armedIntervalMs: number;
  triggeredIntervalMs: number;
  qualifiedIntervalMs: number;
  dispatchedIntervalMs: number;
  protectiveIntervalMs: number;
  terminalIntervalMs: number;
}

export const DEFAULT_SURVEILLANCE_CADENCE_POLICY: SurveillanceCadencePolicy = Object.freeze({
  dormantIntervalMs: 60_000,
  monitoringIntervalMs: 15_000,
  formingIntervalMs: 5_000,
  armedIntervalMs: 2_000,
  triggeredIntervalMs: 1_000,
  qualifiedIntervalMs: 500,
  dispatchedIntervalMs: 500,
  protectiveIntervalMs: 250,
  terminalIntervalMs: 30_000,
});

export interface CadenceTaskInput {
  strategyId: string;
  instrument: string;
  state: SurveillanceState;
  eventKinds: readonly MarketEventKind[];
  maximumLatencyMs?: number;
  lastEvaluatedAt?: number;
  priority?: number;
}

export interface SurveillanceCadenceRequest {
  now: number;
  tasks: readonly CadenceTaskInput[];
  protectiveInstruments?: readonly string[];
}

export interface PlannedCadenceTask {
  strategyId: string;
  instrument: string;
  state: SurveillanceState;
  eventKinds: readonly MarketEventKind[];
  maximumLatencyMs?: number;
  priority: number;
  intervalMs: number;
  nextDueAt: number;
  due: boolean;
  overdueMs: number;
  protective: boolean;
  latencyConstrained: boolean;
  reasons: readonly string[];
}

export interface SurveillanceCadencePlan {
  now: number;
  tasks: readonly PlannedCadenceTask[];
  due: readonly PlannedCadenceTask[];
  metrics: {
    totalTasks: number;
    dueTasks: number;
    protectiveTasks: number;
    latencyConstrainedTasks: number;
    maxScheduledIntervalMs: number;
    minScheduledIntervalMs: number;
    maxOverdueMs: number;
  };
  executionAuthorized: false;
}

export interface SurveillanceAcquisitionRequest {
  strategyId: string;
  instrument: string;
  eventKinds: readonly MarketEventKind[];
  dueAt: number;
  now: number;
  maximumLatencyMs?: number;
}

export type SurveillanceAcquisition = (
  request: SurveillanceAcquisitionRequest,
) => Promise<readonly SurveillanceEvent[]> | readonly SurveillanceEvent[];

export interface SurveillanceCycleRequest {
  now: number;
  instruments: readonly string[];
  acquire: SurveillanceAcquisition;
  maxTasks?: number;
  policy?: Partial<SurveillanceCadencePolicy>;
}

export interface SurveillanceCycleTaskResult {
  strategyId: string;
  instrument: string;
  status: 'ACQUIRED' | 'FAILED';
  events: number;
  alerts: number;
  error?: string;
}

export interface SurveillanceCycleError {
  strategyId: string;
  instrument: string;
  error: string;
}

export interface SurveillanceCycleResult {
  now: number;
  planned: number;
  due: number;
  attempted: number;
  acquiredEvents: number;
  alerts: readonly StrategyAlert[];
  tasks: readonly SurveillanceCycleTaskResult[];
  errors: readonly SurveillanceCycleError[];
  truncated: number;
  executionAuthorized: false;
}

const STATE_RANK: Readonly<Record<SurveillanceState, number>> = {
  QUALIFIED: 0, TRIGGERED: 1, DISPATCHED: 2, ARMED: 3, FORMING: 4,
  MONITORING: 5, DORMANT: 6, RESOLVED: 7, INVALIDATED: 7, EXPIRED: 7,
};

const STATE_INTERVAL_KEY: Readonly<Record<SurveillanceState, keyof SurveillanceCadencePolicy>> = {
  DORMANT: 'dormantIntervalMs',
  MONITORING: 'monitoringIntervalMs',
  FORMING: 'formingIntervalMs',
  ARMED: 'armedIntervalMs',
  TRIGGERED: 'triggeredIntervalMs',
  QUALIFIED: 'qualifiedIntervalMs',
  DISPATCHED: 'dispatchedIntervalMs',
  RESOLVED: 'terminalIntervalMs',
  INVALIDATED: 'terminalIntervalMs',
  EXPIRED: 'terminalIntervalMs',
};

const STATES = new Set<string>(SURVEILLANCE_STATES);
const NON_EMPTY = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const POSITIVE_FINITE = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isNonEmptyStringArray = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item: unknown) => typeof item === 'string' && item.trim().length > 0);

function stateRank(state: SurveillanceState): number {
  return STATE_RANK[state];
}

function validatePolicy(policy: Partial<SurveillanceCadencePolicy>): SurveillanceCadencePolicy {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    throw new Error('surveillance cadence policy is invalid');
  }
  const merged = { ...DEFAULT_SURVEILLANCE_CADENCE_POLICY, ...policy };
  for (const key of Object.keys(DEFAULT_SURVEILLANCE_CADENCE_POLICY) as Array<keyof SurveillanceCadencePolicy>) {
    if (!POSITIVE_FINITE(merged[key])) throw new Error(`surveillance cadence policy interval is invalid: ${key}`);
  }
  return merged;
}

export class SurveillanceCadencePlanner {
  readonly policy: SurveillanceCadencePolicy;

  constructor(policy?: Partial<SurveillanceCadencePolicy>) {
    this.policy = validatePolicy(policy ?? {});
  }

  plan(request: SurveillanceCadenceRequest): SurveillanceCadencePlan {
    if (!request || typeof request !== 'object' || Array.isArray(request)) {
      throw new Error('surveillance cadence request is required');
    }
    if (typeof request.now !== 'number' || !Number.isFinite(request.now)) {
      throw new Error('surveillance cadence timestamp is invalid');
    }
    if (!Array.isArray(request.tasks)) throw new Error('surveillance cadence tasks are required');
    const protective = new Set<string>();
    const protectiveInstruments = request.protectiveInstruments as readonly string[] | undefined;
    if (protectiveInstruments !== undefined) {
      if (!isNonEmptyStringArray(protectiveInstruments)) {
        throw new Error('protective instruments are invalid');
      }
      for (const instrument of protectiveInstruments) protective.add(instrument);
    }
    const keys = new Set<string>();
    const planned: PlannedCadenceTask[] = [];
    const tasks = request.tasks as readonly CadenceTaskInput[];
    for (const task of tasks) {
      if (!task || typeof task !== 'object' || !NON_EMPTY(task.strategyId) || !NON_EMPTY(task.instrument)) {
        throw new Error('cadence task requires strategy id and instrument');
      }
      const key = `${task.strategyId}\0${task.instrument}`;
      if (keys.has(key)) throw new Error(`duplicate cadence subscription: ${task.strategyId}:${task.instrument}`);
      keys.add(key);
      if (!STATES.has(task.state)) throw new Error(`invalid surveillance state: ${String(task.state)}`);
      if (!isNonEmptyStringArray(task.eventKinds)) {
        throw new Error(`cadence task event kinds are invalid: ${task.strategyId}:${task.instrument}`);
      }
      if (task.maximumLatencyMs !== undefined && !POSITIVE_FINITE(task.maximumLatencyMs)) {
        throw new Error(`cadence task maximum latency is invalid: ${task.strategyId}:${task.instrument}`);
      }
      if (task.lastEvaluatedAt !== undefined && (typeof task.lastEvaluatedAt !== 'number' || !Number.isFinite(task.lastEvaluatedAt))) {
        throw new Error(`cadence task last evaluation timestamp is invalid: ${task.strategyId}:${task.instrument}`);
      }
      if (task.priority !== undefined && (typeof task.priority !== 'number' || !Number.isFinite(task.priority))) {
        throw new Error(`cadence task priority is invalid: ${task.strategyId}:${task.instrument}`);
      }

      const intervalKey = STATE_INTERVAL_KEY[task.state];
      let intervalMs = this.policy[intervalKey];
      const reasons = [task.state === 'RESOLVED' || task.state === 'INVALIDATED' || task.state === 'EXPIRED'
        ? 'terminal_lifecycle_state'
        : `lifecycle_${task.state.toLowerCase()}`];
      const isProtective = protective.has(task.instrument);
      if (isProtective && this.policy.protectiveIntervalMs < intervalMs) {
        intervalMs = this.policy.protectiveIntervalMs;
        reasons.push('protective_position_cap');
      }
      const latencyConstrained = task.maximumLatencyMs !== undefined && task.maximumLatencyMs < intervalMs;
      if (latencyConstrained) {
        intervalMs = task.maximumLatencyMs!;
        reasons.push('contract_latency_cap');
      }
      const nextDueAt = task.lastEvaluatedAt === undefined ? request.now : task.lastEvaluatedAt + intervalMs;
      const due = nextDueAt <= request.now;
      planned.push({
        strategyId: task.strategyId,
        instrument: task.instrument,
        state: task.state,
        eventKinds: [...task.eventKinds],
        ...(task.maximumLatencyMs === undefined ? {} : { maximumLatencyMs: task.maximumLatencyMs }),
        priority: task.priority ?? 0,
        intervalMs,
        nextDueAt,
        due,
        overdueMs: due ? Math.max(0, request.now - nextDueAt) : 0,
        protective: isProtective,
        latencyConstrained,
        reasons,
      });
    }
    planned.sort((left, right) => {
      if (left.protective !== right.protective) return left.protective ? -1 : 1;
      const leftRank = stateRank(left.state);
      const rightRank = stateRank(right.state);
      if (leftRank !== rightRank) return leftRank - rightRank;
      if (left.priority !== right.priority) return right.priority - left.priority;
      if (left.nextDueAt !== right.nextDueAt) return left.nextDueAt - right.nextDueAt;
      const strategy = left.strategyId.localeCompare(right.strategyId);
      if (strategy !== 0) return strategy;
      return left.instrument.localeCompare(right.instrument);
    });
    const due = planned.filter((task) => task.due);
    const intervals = planned.map((task) => task.intervalMs);
    return {
      now: request.now,
      tasks: planned,
      due,
      metrics: {
        totalTasks: planned.length,
        dueTasks: due.length,
        protectiveTasks: planned.filter((task) => task.protective).length,
        latencyConstrainedTasks: planned.filter((task) => task.latencyConstrained).length,
        maxScheduledIntervalMs: intervals.length === 0 ? 0 : Math.max(...intervals),
        minScheduledIntervalMs: intervals.length === 0 ? 0 : Math.min(...intervals),
        maxOverdueMs: due.length === 0 ? 0 : Math.max(...due.map((task) => task.overdueMs)),
      },
      executionAuthorized: false,
    };
  }
}
