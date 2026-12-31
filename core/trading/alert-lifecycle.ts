import { StateConflictError, type SqlClient } from '../persistence/state-store.ts';
import type { StrategyAlert } from './surveillance.ts';

export const ALERT_LIFECYCLE_STATES = [
  'TRIGGERED', 'QUALIFIED', 'DISPATCHED', 'RESOLVED', 'INVALIDATED', 'EXPIRED',
] as const;
export type AlertLifecycleState = typeof ALERT_LIFECYCLE_STATES[number];
export type ActiveAlertState = 'TRIGGERED' | 'QUALIFIED' | 'DISPATCHED';

export interface AlertTransitionRecord {
  state: AlertLifecycleState;
  reason: string;
  at: number;
}

export interface StrategyAlertRecord {
  tenantId: string;
  alertId: string;
  strategyId: string;
  strategyVersion: string;
  instrument: string;
  eventId: string;
  correlationId: string;
  detectedAt: number;
  state: AlertLifecycleState;
  reason: string;
  expiresAt?: number;
  evidence: Readonly<Record<string, unknown>>;
  executionAuthorized: false;
  version: number;
  updatedAt: number;
  transitions: readonly AlertTransitionRecord[];
}

export type StrategyAlertDraft = Omit<StrategyAlertRecord, 'version'>;

export interface AlertQueryFilter {
  states?: readonly AlertLifecycleState[];
  strategyId?: string;
  instrument?: string;
  correlationId?: string;
}

export interface StrategyAlertRepository {
  insert(draft: StrategyAlertDraft): Promise<{ record: StrategyAlertRecord; created: boolean }>;
  get(tenantId: string, alertId: string): Promise<StrategyAlertRecord | null>;
  save(record: StrategyAlertRecord, expectedVersion: number): Promise<StrategyAlertRecord>;
  list(tenantId: string, filter?: AlertQueryFilter): Promise<StrategyAlertRecord[]>;
}

const ALERT_STATES = new Set<string>(ALERT_LIFECYCLE_STATES);
const ACTIVE_STATES = new Set<AlertLifecycleState>(['TRIGGERED', 'QUALIFIED', 'DISPATCHED']);
const TERMINAL_STATES = new Set<AlertLifecycleState>(['RESOLVED', 'INVALIDATED', 'EXPIRED']);
const ALLOWED_TRANSITIONS: Readonly<Record<AlertLifecycleState, readonly AlertLifecycleState[]>> = {
  TRIGGERED: ['QUALIFIED', 'DISPATCHED', 'RESOLVED', 'INVALIDATED', 'EXPIRED'],
  QUALIFIED: ['DISPATCHED', 'RESOLVED', 'INVALIDATED', 'EXPIRED'],
  DISPATCHED: ['RESOLVED', 'INVALIDATED', 'EXPIRED'],
  RESOLVED: [],
  INVALIDATED: [],
  EXPIRED: [],
};
const STATE_PRIORITY: Readonly<Record<AlertLifecycleState, number>> = {
  QUALIFIED: 0, TRIGGERED: 1, DISPATCHED: 2, RESOLVED: 3, INVALIDATED: 3, EXPIRED: 3,
};

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finiteTimestamp = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Deterministic alert ordering: state urgency, detection time, expiry, then stable id. */
export function compareAlertPriority(left: StrategyAlertRecord, right: StrategyAlertRecord): number {
  const state = STATE_PRIORITY[left.state] - STATE_PRIORITY[right.state];
  if (state !== 0) return state;
  const detected = left.detectedAt - right.detectedAt;
  if (detected !== 0) return detected;
  const leftExpiry = left.expiresAt ?? Number.POSITIVE_INFINITY;
  const rightExpiry = right.expiresAt ?? Number.POSITIVE_INFINITY;
  if (leftExpiry !== rightExpiry) return leftExpiry < rightExpiry ? -1 : 1;
  return left.alertId.localeCompare(right.alertId);
}

function cloneRecord(record: StrategyAlertRecord): StrategyAlertRecord {
  return structuredClone(record);
}

function validateFilter(filter: AlertQueryFilter | undefined): void {
  if (filter === undefined) return;
  if (!filter || typeof filter !== 'object' || Array.isArray(filter)) throw new Error('alert filter is invalid');
  if (filter.states !== undefined) {
    if (!Array.isArray(filter.states) || filter.states.length === 0 || !filter.states.every((state) => ALERT_STATES.has(state))) {
      throw new Error('alert filter states are invalid');
    }
  }
  for (const key of ['strategyId', 'instrument', 'correlationId'] as const) {
    if (filter[key] !== undefined && !nonEmpty(filter[key])) throw new Error(`alert filter ${key} is invalid`);
  }
}

function validateDraft(draft: StrategyAlertDraft): void {
  if (!draft || typeof draft !== 'object') throw new Error('alert draft is required');
  for (const key of ['tenantId', 'alertId', 'strategyId', 'strategyVersion', 'instrument', 'eventId', 'correlationId', 'reason'] as const) {
    if (!nonEmpty(draft[key])) throw new Error(`alert ${key} is required`);
  }
  if (!finiteTimestamp(draft.detectedAt) || !finiteTimestamp(draft.updatedAt)) throw new Error('alert timestamps are invalid');
  if (draft.expiresAt !== undefined && !finiteTimestamp(draft.expiresAt)) throw new Error('alert expiry is invalid');
  if (!ALERT_STATES.has(draft.state)) throw new Error('alert state is invalid');
  if (draft.executionAuthorized !== false) throw new Error('alerts never authorize execution');
  if (!draft.evidence || typeof draft.evidence !== 'object' || Array.isArray(draft.evidence)) throw new Error('alert evidence must be an object');
  if (!Array.isArray(draft.transitions)) throw new Error('alert transition history is required');
}

export class InMemoryStrategyAlertRepository implements StrategyAlertRepository {
  private readonly records = new Map<string, StrategyAlertRecord>();

  private key(tenantId: string, alertId: string): string {
    if (!nonEmpty(tenantId) || !nonEmpty(alertId)) throw new Error('tenant and alert id are required');
    return `${tenantId}\0${alertId}`;
  }

  async insert(draft: StrategyAlertDraft): Promise<{ record: StrategyAlertRecord; created: boolean }> {
    validateDraft(draft);
    const key = this.key(draft.tenantId, draft.alertId);
    const existing = this.records.get(key);
    if (existing) return { record: cloneRecord(existing), created: false };
    const record = cloneRecord({ ...structuredClone(draft), version: 1 });
    this.records.set(key, record);
    return { record: cloneRecord(record), created: true };
  }

  async get(tenantId: string, alertId: string): Promise<StrategyAlertRecord | null> {
    const record = this.records.get(this.key(tenantId, alertId));
    return record ? cloneRecord(record) : null;
  }

  async save(record: StrategyAlertRecord, expectedVersion: number): Promise<StrategyAlertRecord> {
    validateDraft(record);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new Error('expected alert version is invalid');
    const key = this.key(record.tenantId, record.alertId);
    const existing = this.records.get(key);
    if (!existing || existing.version !== expectedVersion) throw new StateConflictError('alert version conflict');
    const next = cloneRecord({ ...structuredClone(record), version: expectedVersion + 1 });
    this.records.set(key, next);
    return cloneRecord(next);
  }

  async list(tenantId: string, filter?: AlertQueryFilter): Promise<StrategyAlertRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    validateFilter(filter);
    return [...this.records.values()]
      .filter((record) => record.tenantId === tenantId)
      .filter((record) => filter?.states === undefined || filter.states.includes(record.state))
      .filter((record) => filter?.strategyId === undefined || record.strategyId === filter.strategyId)
      .filter((record) => filter?.instrument === undefined || record.instrument === filter.instrument)
      .filter((record) => filter?.correlationId === undefined || record.correlationId === filter.correlationId)
      .sort((left, right) => left.detectedAt - right.detectedAt || left.alertId.localeCompare(right.alertId))
      .map(cloneRecord);
  }
}

/** Tenant-scoped durable alert lifecycle store backed by hpcc_strategy_alerts. */
export class PostgresStrategyAlertRepository implements StrategyAlertRepository {
  private readonly client: SqlClient;

  constructor(client: SqlClient) {
    if (!client || typeof client.query !== 'function') throw new Error('PostgreSQL SQL client is required');
    this.client = client;
  }

  async insert(draft: StrategyAlertDraft): Promise<{ record: StrategyAlertRecord; created: boolean }> {
    validateDraft(draft);
    const recordWithVersion = { ...structuredClone(draft), version: 1 };
    const result = await this.client.query(
      `INSERT INTO hpcc_strategy_alerts
         (tenant_id, alert_id, strategy_id, instrument, event_id, correlation_id, state, detected_at_ms, expires_at_ms, version, payload)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, $10::jsonb)
       ON CONFLICT (tenant_id, alert_id) DO NOTHING
       RETURNING version, payload`,
      [
        draft.tenantId, draft.alertId, draft.strategyId, draft.instrument, draft.eventId, draft.correlationId,
        draft.state, draft.detectedAt, draft.expiresAt ?? null, JSON.stringify(recordWithVersion),
      ],
    );
    const row = result.rows[0] as { version: number | string; payload: StrategyAlertRecord } | undefined;
    if (row) return { record: decodeAlertRow(row), created: true };
    const existing = await this.get(draft.tenantId, draft.alertId);
    if (!existing) throw new Error('alert insert did not persist or find an existing record');
    return { record: existing, created: false };
  }

  async get(tenantId: string, alertId: string): Promise<StrategyAlertRecord | null> {
    if (!nonEmpty(tenantId) || !nonEmpty(alertId)) throw new Error('tenant and alert id are required');
    const result = await this.client.query(
      `SELECT version, payload FROM hpcc_strategy_alerts WHERE tenant_id = $1 AND alert_id = $2`,
      [tenantId, alertId],
    );
    const row = result.rows[0] as { version: number | string; payload: StrategyAlertRecord } | undefined;
    return row ? decodeAlertRow(row) : null;
  }

  async save(record: StrategyAlertRecord, expectedVersion: number): Promise<StrategyAlertRecord> {
    validateDraft(record);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new Error('expected alert version is invalid');
    const nextVersion = expectedVersion + 1;
    const payload = JSON.stringify({ ...structuredClone(record), version: nextVersion });
    const result = await this.client.query(
      `UPDATE hpcc_strategy_alerts
       SET state = $4, expires_at_ms = $5, version = $6, payload = $7::jsonb, updated_at = now()
       WHERE tenant_id = $1 AND alert_id = $2 AND version = $3
       RETURNING version, payload`,
      [record.tenantId, record.alertId, expectedVersion, record.state, record.expiresAt ?? null, nextVersion, payload],
    );
    const row = result.rows[0] as { version: number | string; payload: StrategyAlertRecord } | undefined;
    if (!row) throw new StateConflictError('alert version conflict');
    return decodeAlertRow(row);
  }

  async list(tenantId: string, filter?: AlertQueryFilter): Promise<StrategyAlertRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    validateFilter(filter);
    const values: unknown[] = [tenantId];
    let sql = 'SELECT version, payload FROM hpcc_strategy_alerts WHERE tenant_id = $1';
    if (filter?.strategyId !== undefined) {
      values.push(filter.strategyId);
      sql += ` AND strategy_id = $${values.length}`;
    }
    if (filter?.instrument !== undefined) {
      values.push(filter.instrument);
      sql += ` AND instrument = $${values.length}`;
    }
    if (filter?.correlationId !== undefined) {
      values.push(filter.correlationId);
      sql += ` AND correlation_id = $${values.length}`;
    }
    if (filter?.states !== undefined) {
      values.push(filter.states);
      sql += ` AND state = ANY($${values.length}::text[])`;
    }
    sql += ' ORDER BY detected_at_ms, alert_id';
    const result = await this.client.query(sql, values);
    return (result.rows as Array<{ version: number | string; payload: StrategyAlertRecord }>).map(decodeAlertRow);
  }
}

function decodeAlertRow(row: { version: number | string; payload: StrategyAlertRecord }): StrategyAlertRecord {
  const version = Number(row.version);
  if (!Number.isSafeInteger(version) || version < 1) throw new Error('persisted alert has an invalid version');
  if (!row.payload || typeof row.payload !== 'object') throw new Error('persisted alert payload is invalid');
  return cloneRecord({ ...row.payload, version });
}

/** Durable, idempotent alert lifecycle: record, transition, expire and prioritize without granting authority. */
export class StrategyAlertLifecycle {
  private readonly repository: StrategyAlertRepository;

  constructor(options: { repository: StrategyAlertRepository }) {
    if (!options?.repository) throw new Error('alert repository is required');
    this.repository = options.repository;
  }

  async record(tenantId: string, alert: StrategyAlert): Promise<{ record: StrategyAlertRecord; created: boolean }> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    if (!alert || typeof alert !== 'object') throw new Error('strategy alert is required');
    for (const key of ['alertId', 'strategyId', 'strategyVersion', 'instrument', 'eventId', 'reason'] as const) {
      if (!nonEmpty(alert[key])) throw new Error(`alert ${key} is required`);
    }
    if (!finiteTimestamp(alert.detectedAt)) throw new Error('alert detectedAt is invalid');
    if (alert.expiresAt !== undefined && !finiteTimestamp(alert.expiresAt)) throw new Error('alert expiresAt is invalid');
    if (alert.executionAuthorized !== false) throw new Error('alerts never authorize execution');
    if (alert.state !== 'TRIGGERED' && alert.state !== 'QUALIFIED') throw new Error('alert record state must be TRIGGERED or QUALIFIED');
    if (!alert.evidence || typeof alert.evidence !== 'object' || Array.isArray(alert.evidence)) throw new Error('alert evidence must be an object');
    const draft: StrategyAlertDraft = {
      tenantId,
      alertId: alert.alertId,
      strategyId: alert.strategyId,
      strategyVersion: alert.strategyVersion,
      instrument: alert.instrument,
      eventId: alert.eventId,
      correlationId: `${alert.strategyId}:${alert.instrument}`,
      detectedAt: alert.detectedAt,
      state: alert.state,
      reason: alert.reason,
      ...(alert.expiresAt === undefined ? {} : { expiresAt: alert.expiresAt }),
      evidence: structuredClone(alert.evidence),
      executionAuthorized: false,
      updatedAt: alert.detectedAt,
      transitions: [{ state: alert.state, reason: alert.reason, at: alert.detectedAt }],
    };
    return this.repository.insert(draft);
  }

  async get(tenantId: string, alertId: string): Promise<StrategyAlertRecord | null> {
    return this.repository.get(tenantId, alertId);
  }

  async transition(
    tenantId: string,
    alertId: string,
    nextState: AlertLifecycleState,
    reason: string,
    options: { now?: number; evidence?: Readonly<Record<string, unknown>> } = {},
  ): Promise<StrategyAlertRecord> {
    if (!nonEmpty(tenantId) || !nonEmpty(alertId)) throw new Error('tenant and alert id are required');
    if (!ALERT_STATES.has(nextState)) throw new Error('invalid alert target state');
    if (!nonEmpty(reason)) throw new Error('alert transition reason is required');
    const now = options.now ?? Date.now();
    if (!finiteTimestamp(now)) throw new Error('alert transition timestamp is invalid');
    if (options.evidence !== undefined && (!options.evidence || typeof options.evidence !== 'object' || Array.isArray(options.evidence))) {
      throw new Error('alert transition evidence must be an object');
    }
    const current = await this.repository.get(tenantId, alertId);
    if (!current) throw new Error(`alert not found: ${alertId}`);
    if (current.state === nextState) return current;
    if (TERMINAL_STATES.has(current.state)) throw new Error(`terminal alert cannot transition from ${current.state}`);
    if (!ALLOWED_TRANSITIONS[current.state].includes(nextState)) {
      throw new Error(`invalid alert transition: ${current.state} -> ${nextState}`);
    }
    const next: StrategyAlertRecord = {
      ...current,
      state: nextState,
      reason,
      updatedAt: now,
      ...(options.evidence === undefined ? {} : { evidence: { ...current.evidence, ...structuredClone(options.evidence) } }),
      transitions: [...current.transitions, { state: nextState, reason, at: now }],
    };
    return this.repository.save(next, current.version);
  }

  async expire(tenantId: string, now: number, filter?: AlertQueryFilter): Promise<StrategyAlertRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    if (!finiteTimestamp(now)) throw new Error('alert expiry timestamp is invalid');
    const due = (await this.repository.list(tenantId, filter))
      .filter((record) => !TERMINAL_STATES.has(record.state) && record.expiresAt !== undefined && record.expiresAt <= now)
      .sort((left, right) => left.expiresAt! - right.expiresAt! || left.alertId.localeCompare(right.alertId));
    const expired: StrategyAlertRecord[] = [];
    for (const record of due) {
      expired.push(await this.transition(tenantId, record.alertId, 'EXPIRED', 'expired', { now }));
    }
    return expired;
  }

  async listActive(tenantId: string, filter?: AlertQueryFilter): Promise<StrategyAlertRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    const records = await this.repository.list(tenantId, filter);
    return records.filter((record) => ACTIVE_STATES.has(record.state)).sort(compareAlertPriority);
  }
}
