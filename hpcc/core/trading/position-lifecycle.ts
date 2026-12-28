import { estimateExecutionCosts, type ExecutionCostInput } from './cost-model.ts';
import type { OpenPosition } from './lifecycle.ts';
import { StateConflictError, type SqlClient } from '../persistence/state-store.ts';
import type {
  PerformanceObservationKind,
  StrategyPerformanceService,
} from './strategy-performance.ts';

export interface PositionExit {
  price: number;
  reason: 'profit_target' | 'stop_loss';
  at: number;
  grossPnl: number;
  totalCost: number;
  netPnl: number;
  outcomeBinaryNet: boolean;
  outcomeId: string;
}

export interface ManagedPositionRecord {
  tenantId: string;
  accountId: string;
  assignmentId: string;
  positionId: string;
  strategyId: string;
  instrument: string;
  direction: 'LONG' | 'SHORT';
  quantity: number;
  entry: number;
  stop: number;
  target: number;
  marketRegime: string;
  observationKind: PerformanceObservationKind;
  cost: Omit<ExecutionCostInput, 'entry' | 'stop' | 'quantity'>;
  status: 'OPEN' | 'CLOSED';
  openedAt: number;
  updatedAt: number;
  version: number;
  exit?: PositionExit;
}

export interface PositionRepository {
  get(tenantId: string, positionId: string): Promise<ManagedPositionRecord | null>;
  save(record: ManagedPositionRecord, expectedVersion: number | null): Promise<ManagedPositionRecord>;
  listOpen(tenantId: string, accountId?: string, instrument?: string): Promise<ManagedPositionRecord[]>;
}

export interface RegisterPositionInput {
  tenantId: string;
  accountId: string;
  assignmentId: string;
  position: OpenPosition;
  marketRegime: string;
  observationKind: PerformanceObservationKind;
  cost: Omit<ExecutionCostInput, 'entry' | 'stop' | 'quantity'>;
  openedAt: number;
}

export interface PositionQuoteInput {
  tenantId: string;
  accountId?: string;
  instrument: string;
  price: number;
  now?: number;
}

export interface PositionQuoteUpdate {
  positionId: string;
  action: 'HOLD' | 'CLOSED';
  record: ManagedPositionRecord;
  outcomeRecorded?: boolean;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const positiveFinite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const POSITION_NAMESPACE = 'positions';

export class InMemoryPositionRepository implements PositionRepository {
  private readonly records = new Map<string, ManagedPositionRecord>();

  private key(tenantId: string, positionId: string): string {
    if (!nonEmpty(tenantId) || !nonEmpty(positionId)) throw new Error('tenant and position id are required');
    return `${tenantId}\0${positionId}`;
  }

  async get(tenantId: string, positionId: string): Promise<ManagedPositionRecord | null> {
    const record = this.records.get(this.key(tenantId, positionId));
    return record ? structuredClone(record) : null;
  }

  async save(record: ManagedPositionRecord, expectedVersion: number | null): Promise<ManagedPositionRecord> {
    if (!record || !nonEmpty(record.tenantId) || !nonEmpty(record.positionId)) throw new Error('tenant and position id are required');
    const key = this.key(record.tenantId, record.positionId);
    const existing = this.records.get(key);
    if (expectedVersion === null) {
      if (existing) throw new StateConflictError('position already exists');
    } else if (!existing || existing.version !== expectedVersion) {
      throw new StateConflictError();
    }
    const next = structuredClone({
      ...record,
      version: expectedVersion === null ? 1 : expectedVersion + 1,
    });
    this.records.set(key, next);
    return structuredClone(next);
  }

  async listOpen(tenantId: string, accountId?: string, instrument?: string): Promise<ManagedPositionRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    return [...this.records.values()]
      .filter((record) => record.tenantId === tenantId && record.status === 'OPEN')
      .filter((record) => accountId === undefined || record.accountId === accountId)
      .filter((record) => instrument === undefined || record.instrument === instrument)
      .sort((left, right) => left.openedAt - right.openedAt || left.positionId.localeCompare(right.positionId))
      .map((record) => structuredClone(record));
  }
}

/** Durable tenant-scoped positions backed by hpcc_state; outcome writes remain uniquely deduplicated per account. */
export class PostgresPositionRepository implements PositionRepository {
  private readonly client: SqlClient;

  constructor(client: SqlClient) {
    if (!client || typeof client.query !== 'function') throw new Error('PostgreSQL SQL client is required');
    this.client = client;
  }

  async get(tenantId: string, positionId: string): Promise<ManagedPositionRecord | null> {
    if (!nonEmpty(tenantId) || !nonEmpty(positionId)) throw new Error('tenant and position id are required');
    const result = await this.client.query(
      `SELECT version, payload FROM hpcc_state
       WHERE tenant_id = $1 AND namespace = $2 AND record_id = $3`,
      [tenantId, POSITION_NAMESPACE, positionId],
    );
    const row = result.rows[0] as { version: number | string; payload: ManagedPositionRecord } | undefined;
    if (!row) return null;
    return { ...row.payload, version: Number(row.version) };
  }

  async save(record: ManagedPositionRecord, expectedVersion: number | null): Promise<ManagedPositionRecord> {
    if (!record || !nonEmpty(record.tenantId) || !nonEmpty(record.positionId)) throw new Error('tenant and position id are required');
    const nextVersion = expectedVersion === null ? 1 : expectedVersion + 1;
    if (expectedVersion !== null && (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1)) {
      throw new Error('expectedVersion must be a positive safe integer or null');
    }
    const payload = JSON.stringify({ ...record, version: nextVersion });
    const result = expectedVersion === null
      ? await this.client.query(
        `INSERT INTO hpcc_state (tenant_id, namespace, record_id, version, payload)
         VALUES ($1, $2, $3, 1, $4::jsonb)
         ON CONFLICT (tenant_id, namespace, record_id) DO NOTHING
         RETURNING version, payload`,
        [record.tenantId, POSITION_NAMESPACE, record.positionId, payload],
      )
      : await this.client.query(
        `UPDATE hpcc_state SET version = version + 1, payload = $4::jsonb, updated_at = now()
         WHERE tenant_id = $1 AND namespace = $2 AND record_id = $3 AND version = $5
         RETURNING version, payload`,
        [record.tenantId, POSITION_NAMESPACE, record.positionId, payload, expectedVersion],
      );
    const row = result.rows[0] as { version: number | string; payload: ManagedPositionRecord } | undefined;
    if (!row) throw new StateConflictError();
    return { ...row.payload, version: Number(row.version) };
  }

  async listOpen(tenantId: string, accountId?: string, instrument?: string): Promise<ManagedPositionRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    const result = await this.client.query(
      `SELECT version, payload FROM hpcc_state
       WHERE tenant_id = $1 AND namespace = $2 AND payload->>'status' = 'OPEN'
         AND ($3::text IS NULL OR payload->>'accountId' = $3)
         AND ($4::text IS NULL OR payload->>'instrument' = $4)
       ORDER BY updated_at, record_id`,
      [tenantId, POSITION_NAMESPACE, accountId ?? null, instrument ?? null],
    );
    return (result.rows as Array<{ version: number | string; payload: ManagedPositionRecord }>)
      .map((row) => ({ ...row.payload, version: Number(row.version) }));
  }
}

/** Tracks simulated positions and records net strategy outcomes automatically when protective levels trigger. */
export class PositionOutcomeTracker {
  private readonly repository: PositionRepository;
  private readonly performance: StrategyPerformanceService;
  private readonly clock: () => number;

  constructor(options: { repository: PositionRepository; performance: StrategyPerformanceService; clock?: () => number }) {
    if (!options?.repository || !options.performance) throw new Error('position repository and strategy performance service are required');
    this.repository = options.repository;
    this.performance = options.performance;
    this.clock = options.clock ?? (() => Date.now());
  }

  async registerFromFill(input: RegisterPositionInput): Promise<ManagedPositionRecord> {
    if (!input || !nonEmpty(input.tenantId) || !nonEmpty(input.accountId) || !nonEmpty(input.assignmentId) ||
        !nonEmpty(input.marketRegime) || !input.position || !nonEmpty(input.position.id)) {
      throw new Error('tenant, account, assignment, market regime and position are required');
    }
    if (!['live', 'paper', 'replay'].includes(input.observationKind)) {
      throw new Error('unsupported strategy outcome observation kind');
    }
    const position = input.position;
    if (position.status !== 'OPEN' || (position.direction !== 'LONG' && position.direction !== 'SHORT') ||
        !positiveFinite(position.quantity) || !positiveFinite(position.entry) ||
        !positiveFinite(position.stop) || !positiveFinite(position.target) || !nonEmpty(position.strategyId) || !nonEmpty(position.instrument)) {
      throw new Error('invalid open position');
    }
    if (!Number.isFinite(input.openedAt)) throw new Error('position openedAt timestamp is invalid');
    const estimated = estimateExecutionCosts({ ...input.cost, entry: position.entry, stop: position.stop, quantity: position.quantity });
    if (!estimated.ok) throw new Error(`invalid execution cost inputs: ${estimated.reason}`);
    if (!estimated.feeRateVerified) throw new Error('verified fee schedule is required before recording strategy outcomes');
    const existing = await this.repository.get(input.tenantId, position.id);
    if (existing) return existing;
    const record: ManagedPositionRecord = {
      tenantId: input.tenantId,
      accountId: input.accountId,
      assignmentId: input.assignmentId,
      positionId: position.id,
      strategyId: position.strategyId,
      instrument: position.instrument,
      direction: position.direction,
      quantity: position.quantity,
      entry: position.entry,
      stop: position.stop,
      target: position.target,
      marketRegime: input.marketRegime,
      observationKind: input.observationKind,
      cost: { ...input.cost },
      status: 'OPEN',
      openedAt: input.openedAt,
      updatedAt: input.openedAt,
      version: 0,
    };
    return this.repository.save(record, null);
  }

  async applyQuote(input: PositionQuoteInput): Promise<PositionQuoteUpdate[]> {
    if (!input || !nonEmpty(input.tenantId) || !nonEmpty(input.instrument) || !positiveFinite(input.price)) {
      throw new Error('tenant, instrument and positive finite price are required');
    }
    const now = input.now ?? this.clock();
    if (!Number.isFinite(now)) throw new Error('quote timestamp is invalid');
    const open = await this.repository.listOpen(input.tenantId, input.accountId, input.instrument);
    const updates: PositionQuoteUpdate[] = [];
    for (const record of open) {
      const reason = this.exitReason(record, input.price);
      if (!reason) {
        updates.push({ positionId: record.positionId, action: 'HOLD', record });
        continue;
      }
      const cost = estimateExecutionCosts({
        ...record.cost, entry: record.entry, stop: record.stop, quantity: record.quantity,
      });
      if (!cost.ok || !cost.feeRateVerified) throw new Error('verified execution costs are required to close a position');
      const grossPnl = (record.direction === 'LONG' ? input.price - record.entry : record.entry - input.price) * record.quantity;
      const netPnl = grossPnl - cost.totalCost;
      const outcomeBinaryNet = netPnl > 0;
      const outcomeId = `position:${record.positionId}`;
      const outcomeRecorded = (await this.performance.record({
        tenantId: record.tenantId,
        accountId: record.accountId,
        outcomeId,
        strategyId: record.strategyId,
        marketRegime: record.marketRegime,
        observationKind: record.observationKind,
        outcomeBinaryNet,
      })).recorded;
      const closed: ManagedPositionRecord = {
        ...record,
        status: 'CLOSED',
        updatedAt: now,
        exit: {
          price: input.price,
          reason,
          at: now,
          grossPnl,
          totalCost: cost.totalCost,
          netPnl,
          outcomeBinaryNet,
          outcomeId,
        },
      };
      const saved = await this.repository.save(closed, record.version);
      updates.push({ positionId: record.positionId, action: 'CLOSED', record: saved, outcomeRecorded });
    }
    return updates;
  }

  private exitReason(record: ManagedPositionRecord, price: number): PositionExit['reason'] | null {
    if (record.direction === 'LONG') {
      if (price <= record.stop) return 'stop_loss';
      if (price >= record.target) return 'profit_target';
    } else {
      if (price >= record.stop) return 'stop_loss';
      if (price <= record.target) return 'profit_target';
    }
    return null;
  }
}
