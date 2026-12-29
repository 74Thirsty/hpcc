import { createHash } from 'node:crypto';
import { StateConflictError, type SqlClient } from '../persistence/state-store.ts';

export const ORDER_STATUSES = [
  'CREATED', 'RESERVED', 'SUBMITTED', 'PARTIALLY_FILLED', 'FILLED',
  'CANCEL_PENDING', 'CANCELLED', 'REJECTED', 'UNKNOWN', 'EXPIRED',
] as const;
export type OrderStatus = typeof ORDER_STATUSES[number];
const TERMINAL_STATUSES = new Set<OrderStatus>(['FILLED', 'CANCELLED', 'REJECTED', 'EXPIRED']);
const EXECUTION_UPDATE_STATUSES = new Set<string>([
  'ACCEPTED', 'SUBMITTED', 'PARTIALLY_FILLED', 'FILLED', 'CANCELLED', 'REJECTED', 'UNKNOWN', 'EXPIRED',
]);

export interface OrderTransitionRecord {
  from: OrderStatus | null;
  to: OrderStatus;
  reason: string;
  at: number;
}

export interface OrderFillRecord {
  fillId: string;
  quantity: number;
  price: number;
  fee: number;
  at: number;
}

export interface OrderReconciliationSnapshot {
  brokerStatus: OrderStatus;
  at: number;
  reason?: string;
}

export interface TradingOrderRecord {
  tenantId: string;
  orderId: string;
  accountId: string;
  assignmentId: string;
  strategyId: string;
  instrument: string;
  direction: 'LONG' | 'SHORT';
  orderType: 'MARKET' | 'LIMIT';
  quantity: number;
  referencePrice: number;
  limitPrice?: number;
  status: OrderStatus;
  idempotencyKey: string;
  requestDigest: string;
  reservedAmount: number;
  brokerOrderId?: string;
  filledQuantity: number;
  averageFillPrice: number | null;
  totalFees: number;
  fills: readonly OrderFillRecord[];
  transitions: readonly OrderTransitionRecord[];
  reconciliation?: OrderReconciliationSnapshot;
  reason?: string;
  lastError?: string;
  createdAt: number;
  updatedAt: number;
  version: number;
  simulated: true;
  liveExecution: false;
  executionAuthorized: false;
}

export type OrderDraft = Omit<TradingOrderRecord, 'version'> & { version?: number };

export interface OrderQueryFilter {
  statuses?: readonly OrderStatus[];
  accountId?: string;
  openOnly?: boolean;
}

export interface OrderRepository {
  insert(draft: OrderDraft): Promise<{ order: TradingOrderRecord; created: boolean }>;
  get(tenantId: string, orderId: string): Promise<TradingOrderRecord | null>;
  save(order: TradingOrderRecord, expectedVersion: number): Promise<TradingOrderRecord>;
  list(tenantId: string, filter?: OrderQueryFilter): Promise<TradingOrderRecord[]>;
}

export interface BuyingPowerReservation {
  reservationId: string;
  amount: number;
  capturedAmount: number;
  status: 'ACTIVE' | 'RELEASED' | 'CAPTURED';
  updatedAt: number;
}

export interface TradingAccountRecord {
  tenantId: string;
  accountId: string;
  brokerId: string;
  currency: string;
  buyingPower: number;
  reservedBuyingPower: number;
  reservations: Record<string, BuyingPowerReservation>;
  status: 'ACTIVE' | 'SUSPENDED';
  openedAt: number;
  updatedAt: number;
  version: number;
}

export type AccountDraft = Omit<TradingAccountRecord, 'version'> & { version?: number };

export interface AccountRepository {
  get(tenantId: string, accountId: string): Promise<TradingAccountRecord | null>;
  save(account: AccountDraft, expectedVersion: number | null): Promise<TradingAccountRecord>;
  list(tenantId: string): Promise<TradingAccountRecord[]>;
}

export interface OrderFillInput {
  fillId: string;
  quantity: number;
  price: number;
  fee?: number;
  at: number;
}

export interface OrderExecutionUpdate {
  status: Exclude<OrderStatus, 'CREATED' | 'RESERVED' | 'CANCEL_PENDING'> | 'ACCEPTED';
  brokerOrderId?: string;
  fills?: readonly OrderFillInput[];
  reason?: string;
  at?: number;
}

export interface OrderExecutionAdapter {
  submit(order: TradingOrderRecord): Promise<OrderExecutionUpdate>;
  cancel(order: TradingOrderRecord, reason: string): Promise<OrderExecutionUpdate>;
  reconcile(order: TradingOrderRecord): Promise<OrderExecutionUpdate>;
}

export interface SubmitOrderInput {
  tenantId: string;
  accountId: string;
  assignmentId: string;
  strategyId: string;
  instrument: string;
  direction: 'LONG' | 'SHORT';
  orderType: 'MARKET' | 'LIMIT';
  quantity: number;
  referencePrice?: number;
  limitPrice?: number;
  idempotencyKey: string;
  margin?: boolean;
  overnight?: boolean;
  extendedHours?: boolean;
  /** True only for an authorized reduction/exit; it never opens risk. */
  reduceOnly?: boolean;
  now?: number;
}

export interface SubmitOrderResult {
  order: TradingOrderRecord;
  created: boolean;
}

export interface ReconcileOrderResult {
  order: TradingOrderRecord;
  changed: boolean;
}

export interface OrderRecoveryResult {
  open: TradingOrderRecord[];
  unknown: TradingOrderRecord[];
  timedOut: TradingOrderRecord[];
}

export interface RegisterAccountInput {
  tenantId: string;
  accountId: string;
  brokerId: string;
  buyingPower: number;
  currency?: string;
  now?: number;
}

export interface AccountReservationRequest {
  tenantId: string;
  accountId: string;
  reservationKey: string;
  amount: number;
  now?: number;
}

export interface OrderLifecycleOptions {
  orders: OrderRepository;
  accounts: AccountRepository;
  execution: OrderExecutionAdapter;
  accountLedger?: AccountLedger;
  clock?: () => number;
  onOrderFilled?: (order: TradingOrderRecord) => Promise<void> | void;
}

interface ExecutionPayload {
  status: Exclude<OrderStatus, 'CREATED' | 'RESERVED' | 'CANCEL_PENDING'>;
  brokerOrderId?: string;
  fills: OrderFillRecord[];
  reason?: string;
  at: number;
}

const ALLOWED_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  CREATED: ['RESERVED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'UNKNOWN'],
  RESERVED: ['SUBMITTED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'UNKNOWN', 'CANCEL_PENDING'],
  SUBMITTED: ['PARTIALLY_FILLED', 'FILLED', 'CANCEL_PENDING', 'CANCELLED', 'REJECTED', 'UNKNOWN', 'EXPIRED'],
  PARTIALLY_FILLED: ['PARTIALLY_FILLED', 'FILLED', 'CANCEL_PENDING', 'CANCELLED', 'REJECTED', 'UNKNOWN', 'EXPIRED'],
  CANCEL_PENDING: ['CANCELLED', 'PARTIALLY_FILLED', 'FILLED', 'UNKNOWN', 'REJECTED', 'EXPIRED'],
  UNKNOWN: ['SUBMITTED', 'PARTIALLY_FILLED', 'FILLED', 'CANCELLED', 'REJECTED', 'EXPIRED', 'CANCEL_PENDING'],
  FILLED: [],
  CANCELLED: [],
  REJECTED: [],
  EXPIRED: [],
};
const STATUS_SET = new Set<string>(ORDER_STATUSES);
const EPSILON = 1e-9;

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;
const nonNegative = (value: unknown): value is number => finite(value) && value >= 0;

function cloneOrder(order: TradingOrderRecord): TradingOrderRecord {
  return structuredClone(order);
}

function cloneAccount(account: TradingAccountRecord): TradingAccountRecord {
  return structuredClone(account);
}

function validateOrderDraft(draft: OrderDraft): void {
  if (!draft || typeof draft !== 'object') throw new Error('order draft is required');
  for (const key of ['tenantId', 'orderId', 'accountId', 'assignmentId', 'strategyId', 'instrument', 'idempotencyKey', 'requestDigest'] as const) {
    if (!nonEmpty(draft[key])) throw new Error(`order ${key} is required`);
  }
  if (draft.direction !== 'LONG' && draft.direction !== 'SHORT') throw new Error('order direction is invalid');
  if (draft.orderType !== 'MARKET' && draft.orderType !== 'LIMIT') throw new Error('order type is invalid');
  if (!positive(draft.quantity) || !positive(draft.referencePrice)) throw new Error('order price and quantity are invalid');
  if (draft.limitPrice !== undefined && !positive(draft.limitPrice)) throw new Error('order limit price is invalid');
  if (!STATUS_SET.has(draft.status)) throw new Error('order status is invalid');
  if (!nonNegative(draft.reservedAmount) || !finite(draft.filledQuantity) || draft.filledQuantity < 0 ||
      draft.filledQuantity > draft.quantity + EPSILON) throw new Error('order fill state is invalid');
  if (draft.averageFillPrice !== null && !positive(draft.averageFillPrice)) throw new Error('order average fill price is invalid');
  if (!nonNegative(draft.totalFees)) throw new Error('order fees are invalid');
  if (!finite(draft.createdAt) || !finite(draft.updatedAt)) throw new Error('order timestamps are invalid');
  if (!Array.isArray(draft.fills) || !Array.isArray(draft.transitions)) throw new Error('order history is invalid');
  if (draft.simulated !== true || draft.liveExecution !== false || draft.executionAuthorized !== false) {
    throw new Error('orders remain simulated, non-live and non-authorizing');
  }
}

function validateAccountDraft(account: AccountDraft): void {
  if (!account || typeof account !== 'object') throw new Error('account record is required');
  for (const key of ['tenantId', 'accountId', 'brokerId', 'currency'] as const) {
    if (!nonEmpty(account[key])) throw new Error(`account ${key} is required`);
  }
  if (!nonNegative(account.buyingPower) || !nonNegative(account.reservedBuyingPower)) {
    throw new Error('account buying power is invalid');
  }
  if (account.reservedBuyingPower > account.buyingPower + EPSILON) {
    throw new Error('account reserved buying power exceeds buying power');
  }
  if (account.status !== 'ACTIVE' && account.status !== 'SUSPENDED') throw new Error('account status is invalid');
  if (!finite(account.openedAt) || !finite(account.updatedAt)) throw new Error('account timestamps are invalid');
  if (!account.reservations || typeof account.reservations !== 'object' || Array.isArray(account.reservations)) {
    throw new Error('account reservations are required');
  }
}

export class InMemoryOrderRepository implements OrderRepository {
  private readonly orders = new Map<string, TradingOrderRecord>();
  private readonly identity = new Map<string, string>();

  private key(tenantId: string, orderId: string): string {
    if (!nonEmpty(tenantId) || !nonEmpty(orderId)) throw new Error('tenant and order id are required');
    return `${tenantId}\0${orderId}`;
  }

  async insert(draft: OrderDraft): Promise<{ order: TradingOrderRecord; created: boolean }> {
    validateOrderDraft(draft);
    const key = this.key(draft.tenantId, draft.orderId);
    const duplicateKey = `${draft.tenantId}\0${draft.accountId}\0${draft.idempotencyKey}`;
    const existingId = this.identity.get(duplicateKey);
    if (existingId) {
      const existing = this.orders.get(this.key(draft.tenantId, existingId));
      if (!existing) throw new Error('order idempotency index is inconsistent');
      if (existing.requestDigest !== draft.requestDigest) throw new Error('order idempotency conflict');
      return { order: cloneOrder(existing), created: false };
    }
    const { version: _ignoredVersion, ...withoutVersion } = draft;
    const record = cloneOrder({ ...withoutVersion, version: 1 } as TradingOrderRecord);
    this.orders.set(key, record);
    this.identity.set(duplicateKey, draft.orderId);
    return { order: cloneOrder(record), created: true };
  }

  async get(tenantId: string, orderId: string): Promise<TradingOrderRecord | null> {
    const record = this.orders.get(this.key(tenantId, orderId));
    return record ? cloneOrder(record) : null;
  }

  async save(order: TradingOrderRecord, expectedVersion: number): Promise<TradingOrderRecord> {
    validateOrderDraft(order);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new Error('expected order version is invalid');
    const key = this.key(order.tenantId, order.orderId);
    const existing = this.orders.get(key);
    if (!existing || existing.version !== expectedVersion) throw new StateConflictError('order version conflict');
    const next = cloneOrder({ ...order, version: expectedVersion + 1 });
    this.orders.set(key, next);
    return cloneOrder(next);
  }

  async list(tenantId: string, filter?: OrderQueryFilter): Promise<TradingOrderRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    validateOrderFilter(filter);
    return [...this.orders.values()]
      .filter((order) => order.tenantId === tenantId)
      .filter((order) => filter?.statuses === undefined || filter.statuses.includes(order.status))
      .filter((order) => filter?.accountId === undefined || order.accountId === filter.accountId)
      .filter((order) => filter?.openOnly !== true || !TERMINAL_STATUSES.has(order.status))
      .sort((left, right) => left.updatedAt - right.updatedAt || left.orderId.localeCompare(right.orderId))
      .map(cloneOrder);
  }
}

function validateOrderFilter(filter: OrderQueryFilter | undefined): void {
  if (filter === undefined) return;
  if (!filter || typeof filter !== 'object' || Array.isArray(filter)) throw new Error('order filter is invalid');
  if (filter.statuses !== undefined) {
    if (!Array.isArray(filter.statuses) || filter.statuses.length === 0 || !filter.statuses.every((status) => STATUS_SET.has(status))) {
      throw new Error('order filter statuses are invalid');
    }
  }
  if (filter.accountId !== undefined && !nonEmpty(filter.accountId)) throw new Error('order filter account is invalid');
  if (filter.openOnly !== undefined && typeof filter.openOnly !== 'boolean') throw new Error('order filter openOnly is invalid');
}

function decodeOrderRow(row: { version: number | string; payload: TradingOrderRecord }): TradingOrderRecord {
  const version = Number(row.version);
  if (!Number.isSafeInteger(version) || version < 1) throw new Error('persisted order has an invalid version');
  if (!row.payload || typeof row.payload !== 'object') throw new Error('persisted order payload is invalid');
  const record = cloneOrder({ ...row.payload, version });
  validateOrderDraft(record);
  return record;
}

/** PostgreSQL-backed orders keyed by tenant/account/idempotency with CAS version updates. */
export class PostgresOrderRepository implements OrderRepository {
  private readonly client: SqlClient;

  constructor(client: SqlClient) {
    if (!client || typeof client.query !== 'function') throw new Error('PostgreSQL SQL client is required');
    this.client = client;
  }

  async insert(draft: OrderDraft): Promise<{ order: TradingOrderRecord; created: boolean }> {
    validateOrderDraft(draft);
    const payload = JSON.stringify({ ...structuredClone(draft), version: undefined });
    const result = await this.client.query(
      `INSERT INTO hpcc_orders
         (tenant_id, order_id, account_id, idempotency_key, status, updated_at_ms, version, payload)
       VALUES ($1, $2, $3, $4, $5, $6, 1, $7::jsonb)
       ON CONFLICT (tenant_id, account_id, idempotency_key) DO NOTHING
       RETURNING version, payload`,
      [draft.tenantId, draft.orderId, draft.accountId, draft.idempotencyKey, draft.status, draft.updatedAt, payload],
    );
    const row = result.rows[0] as { version: number | string; payload: TradingOrderRecord } | undefined;
    if (row) return { order: decodeOrderRow(row), created: true };
    const existing = await this.client.query(
      `SELECT version, payload FROM hpcc_orders
       WHERE tenant_id = $1 AND account_id = $2 AND idempotency_key = $3`,
      [draft.tenantId, draft.accountId, draft.idempotencyKey],
    );
    const existingRow = existing.rows[0] as { version: number | string; payload: TradingOrderRecord } | undefined;
    if (!existingRow) throw new Error('order insert did not persist or find an existing record');
    const order = decodeOrderRow(existingRow);
    if (order.requestDigest !== draft.requestDigest) throw new Error('order idempotency conflict');
    return { order, created: false };
  }

  async get(tenantId: string, orderId: string): Promise<TradingOrderRecord | null> {
    if (!nonEmpty(tenantId) || !nonEmpty(orderId)) throw new Error('tenant and order id are required');
    const result = await this.client.query(
      `SELECT version, payload FROM hpcc_orders WHERE tenant_id = $1 AND order_id = $2`,
      [tenantId, orderId],
    );
    const row = result.rows[0] as { version: number | string; payload: TradingOrderRecord } | undefined;
    return row ? decodeOrderRow(row) : null;
  }

  async save(order: TradingOrderRecord, expectedVersion: number): Promise<TradingOrderRecord> {
    validateOrderDraft(order);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new Error('expected order version is invalid');
    const nextVersion = expectedVersion + 1;
    const payload = JSON.stringify({ ...structuredClone(order), version: nextVersion });
    const result = await this.client.query(
      `UPDATE hpcc_orders
       SET status = $4, updated_at_ms = $5, version = $6, payload = $7::jsonb, updated_at = now()
       WHERE tenant_id = $1 AND order_id = $2 AND version = $3
       RETURNING version, payload`,
      [order.tenantId, order.orderId, expectedVersion, order.status, order.updatedAt, nextVersion, payload],
    );
    const row = result.rows[0] as { version: number | string; payload: TradingOrderRecord } | undefined;
    if (!row) throw new StateConflictError('order version conflict');
    return decodeOrderRow(row);
  }

  async list(tenantId: string, filter?: OrderQueryFilter): Promise<TradingOrderRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    validateOrderFilter(filter);
    const values: unknown[] = [tenantId];
    let sql = 'SELECT version, payload FROM hpcc_orders WHERE tenant_id = $1';
    if (filter?.accountId !== undefined) {
      values.push(filter.accountId);
      sql += ` AND account_id = $${values.length}`;
    }
    if (filter?.statuses !== undefined) {
      values.push(filter.statuses);
      sql += ` AND status = ANY($${values.length}::text[])`;
    }
    if (filter?.openOnly === true) {
      sql += ` AND status NOT IN ('FILLED', 'CANCELLED', 'REJECTED', 'EXPIRED')`;
    }
    sql += ' ORDER BY updated_at_ms, order_id';
    const result = await this.client.query(sql, values);
    return (result.rows as Array<{ version: number | string; payload: TradingOrderRecord }>).map(decodeOrderRow);
  }
}

export class InMemoryAccountRepository implements AccountRepository {
  private readonly accounts = new Map<string, TradingAccountRecord>();

  private key(tenantId: string, accountId: string): string {
    if (!nonEmpty(tenantId) || !nonEmpty(accountId)) throw new Error('tenant and account id are required');
    return `${tenantId}\0${accountId}`;
  }

  async get(tenantId: string, accountId: string): Promise<TradingAccountRecord | null> {
    const record = this.accounts.get(this.key(tenantId, accountId));
    return record ? cloneAccount(record) : null;
  }

  async save(account: AccountDraft, expectedVersion: number | null): Promise<TradingAccountRecord> {
    validateAccountDraft(account);
    const key = this.key(account.tenantId, account.accountId);
    const existing = this.accounts.get(key);
    if (expectedVersion === null) {
      if (existing) throw new StateConflictError('account already exists');
    } else if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new Error('expected account version is invalid');
    } else if (!existing || existing.version !== expectedVersion) {
      throw new StateConflictError('account version conflict');
    }
    const { version: _ignoredVersion, ...withoutVersion } = account;
    const next = cloneAccount({
      ...withoutVersion,
      version: expectedVersion === null ? 1 : expectedVersion + 1,
    } as TradingAccountRecord);
    this.accounts.set(key, next);
    return cloneAccount(next);
  }

  async list(tenantId: string): Promise<TradingAccountRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    return [...this.accounts.values()]
      .filter((account) => account.tenantId === tenantId)
      .sort((left, right) => left.openedAt - right.openedAt || left.accountId.localeCompare(right.accountId))
      .map(cloneAccount);
  }
}

/** Durable accounts stored in hpcc_state under the trading_accounts namespace. */
export class PostgresAccountRepository implements AccountRepository {
  private readonly client: SqlClient;
  private readonly namespace = 'trading_accounts';

  constructor(client: SqlClient) {
    if (!client || typeof client.query !== 'function') throw new Error('PostgreSQL SQL client is required');
    this.client = client;
  }

  async get(tenantId: string, accountId: string): Promise<TradingAccountRecord | null> {
    if (!nonEmpty(tenantId) || !nonEmpty(accountId)) throw new Error('tenant and account id are required');
    const result = await this.client.query(
      `SELECT version, payload FROM hpcc_state
       WHERE tenant_id = $1 AND namespace = $2 AND record_id = $3`,
      [tenantId, this.namespace, accountId],
    );
    const row = result.rows[0] as { version: number | string; payload: TradingAccountRecord } | undefined;
    return row ? cloneAccount({ ...row.payload, version: Number(row.version) }) : null;
  }

  async save(account: AccountDraft, expectedVersion: number | null): Promise<TradingAccountRecord> {
    validateAccountDraft(account);
    if (expectedVersion !== null && (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1)) {
      throw new Error('expected account version must be a positive safe integer or null');
    }
    const nextVersion = expectedVersion === null ? 1 : expectedVersion + 1;
    const payload = JSON.stringify({ ...structuredClone(account), version: nextVersion });
    const result = expectedVersion === null
      ? await this.client.query(
        `INSERT INTO hpcc_state (tenant_id, namespace, record_id, version, payload)
         VALUES ($1, $2, $3, 1, $4::jsonb)
         ON CONFLICT (tenant_id, namespace, record_id) DO NOTHING
         RETURNING version, payload`,
        [account.tenantId, this.namespace, account.accountId, payload],
      )
      : await this.client.query(
        `UPDATE hpcc_state SET version = version + 1, payload = $4::jsonb, updated_at = now()
         WHERE tenant_id = $1 AND namespace = $2 AND record_id = $3 AND version = $5
         RETURNING version, payload`,
        [account.tenantId, this.namespace, account.accountId, payload, expectedVersion],
      );
    const row = result.rows[0] as { version: number | string; payload: TradingAccountRecord } | undefined;
    if (!row) throw new StateConflictError('account version conflict');
    return cloneAccount({ ...row.payload, version: Number(row.version) });
  }

  async list(tenantId: string): Promise<TradingAccountRecord[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    const result = await this.client.query(
      `SELECT version, payload FROM hpcc_state
       WHERE tenant_id = $1 AND namespace = $2
       ORDER BY updated_at, record_id`,
      [tenantId, this.namespace],
    );
    return (result.rows as Array<{ version: number | string; payload: TradingAccountRecord }>)
      .map((row) => cloneAccount({ ...row.payload, version: Number(row.version) }));
  }
}

/** Optimistic-concurrency account ledger; reserves persist in account state for recovery. */
export class AccountLedger {
  private readonly repository: AccountRepository;
  private readonly clock: () => number;

  constructor(options: { repository: AccountRepository; clock?: () => number }) {
    if (!options?.repository) throw new Error('account repository is required');
    this.repository = options.repository;
    this.clock = options.clock ?? (() => Date.now());
  }

  async openAccount(input: RegisterAccountInput): Promise<TradingAccountRecord> {
    if (!input || !nonEmpty(input.tenantId) || !nonEmpty(input.accountId) || !nonEmpty(input.brokerId) ||
        !nonNegative(input.buyingPower)) {
      throw new Error('tenant, account, broker and non-negative buying power are required');
    }
    const now = input.now ?? this.clock();
    if (!finite(now)) throw new Error('account timestamp is invalid');
    const draft: AccountDraft = {
      tenantId: input.tenantId,
      accountId: input.accountId,
      brokerId: input.brokerId,
      currency: input.currency ?? 'USD',
      buyingPower: input.buyingPower,
      reservedBuyingPower: 0,
      reservations: {},
      status: 'ACTIVE',
      openedAt: now,
      updatedAt: now,
    };
    return this.repository.save(draft, null);
  }

  async getAccount(tenantId: string, accountId: string): Promise<TradingAccountRecord> {
    const account = await this.repository.get(tenantId, accountId);
    if (!account) throw new Error(`account not found: ${accountId}`);
    return account;
  }

  availableBuyingPower(account: TradingAccountRecord): number {
    return Math.max(0, account.buyingPower - account.reservedBuyingPower);
  }

  async setStatus(input: {
    tenantId: string;
    accountId: string;
    status: 'ACTIVE' | 'SUSPENDED';
    now?: number;
  }): Promise<TradingAccountRecord> {
    if (!input || !nonEmpty(input.tenantId) || !nonEmpty(input.accountId) ||
        (input.status !== 'ACTIVE' && input.status !== 'SUSPENDED')) {
      throw new Error('account status update is invalid');
    }
    const now = input.now ?? this.clock();
    return this.mutate(input.tenantId, input.accountId, async (account) => ({
      ...account,
      status: input.status,
      updatedAt: now,
    }));
  }

  async reserve(input: AccountReservationRequest): Promise<TradingAccountRecord> {
    if (!input || !nonEmpty(input.tenantId) || !nonEmpty(input.accountId) || !nonEmpty(input.reservationKey) ||
        !positive(input.amount)) {
      throw new Error('reservation tenant, account, key and positive amount are required');
    }
    const now = input.now ?? this.clock();
    if (!finite(now)) throw new Error('reservation timestamp is invalid');
    return this.mutate(input.tenantId, input.accountId, async (account) => {
      if (account.status !== 'ACTIVE') throw new Error('account is suspended');
      const existing = account.reservations[input.reservationKey];
      if (existing) {
        if (Math.abs(existing.amount - input.amount) > EPSILON) {
          throw new Error(`account reservation conflict for ${input.reservationKey}`);
        }
        return account;
      }
      if (account.buyingPower - account.reservedBuyingPower + EPSILON < input.amount) {
        throw new Error('insufficient_buying_power');
      }
      return {
        ...account,
        reservedBuyingPower: account.reservedBuyingPower + input.amount,
        reservations: {
          ...account.reservations,
          [input.reservationKey]: {
            reservationId: input.reservationKey,
            amount: input.amount,
            capturedAmount: 0,
            status: 'ACTIVE' as const,
            updatedAt: now,
          },
        },
        updatedAt: now,
      };
    });
  }

  async capture(input: AccountReservationRequest): Promise<TradingAccountRecord> {
    if (!input || !nonEmpty(input.tenantId) || !nonEmpty(input.accountId) || !nonEmpty(input.reservationKey) ||
        !positive(input.amount)) {
      throw new Error('capture tenant, account, key and positive amount are required');
    }
    const now = input.now ?? this.clock();
    return this.mutate(input.tenantId, input.accountId, async (account) => {
      if (account.status !== 'ACTIVE') throw new Error('account is suspended');
      const reservation = account.reservations[input.reservationKey];
      if (!reservation) throw new Error(`account reservation not found: ${input.reservationKey}`);
      if (reservation.status !== 'ACTIVE') throw new Error(`account reservation is not active: ${reservation.status}`);
      const remaining = reservation.amount - reservation.capturedAmount;
      if (input.amount > remaining + EPSILON) throw new Error('account reservation amount exceeded');
      const captured = reservation.capturedAmount + input.amount;
      const fullyCaptured = Math.abs(captured - reservation.amount) <= EPSILON;
      if (account.reservedBuyingPower + EPSILON < input.amount || account.buyingPower + EPSILON < input.amount) {
        throw new Error('insufficient_buying_power');
      }
      return {
        ...account,
        buyingPower: account.buyingPower - input.amount,
        reservedBuyingPower: Math.max(0, account.reservedBuyingPower - input.amount),
        reservations: {
          ...account.reservations,
          [input.reservationKey]: {
            ...reservation,
            capturedAmount: captured,
            status: fullyCaptured ? 'CAPTURED' as const : 'ACTIVE' as const,
            updatedAt: now,
          },
        },
        updatedAt: now,
      };
    });
  }

  async release(input: {
    tenantId: string;
    accountId: string;
    reservationKey: string;
    now?: number;
  }): Promise<TradingAccountRecord> {
    if (!input || !nonEmpty(input.tenantId) || !nonEmpty(input.accountId) || !nonEmpty(input.reservationKey)) {
      throw new Error('release tenant, account and key are required');
    }
    const now = input.now ?? this.clock();
    return this.mutate(input.tenantId, input.accountId, async (account) => {
      const reservation = account.reservations[input.reservationKey];
      if (!reservation) return account;
      if (reservation.status === 'RELEASED' || reservation.status === 'CAPTURED') return account;
      const remaining = Math.max(0, reservation.amount - reservation.capturedAmount);
      return {
        ...account,
        reservedBuyingPower: Math.max(0, account.reservedBuyingPower - remaining),
        reservations: {
          ...account.reservations,
          [input.reservationKey]: {
            ...reservation,
            status: 'RELEASED' as const,
            updatedAt: now,
          },
        },
        updatedAt: now,
      };
    });
  }

  private async mutate(
    tenantId: string,
    accountId: string,
    mutation: (account: TradingAccountRecord) => Promise<TradingAccountRecord>,
  ): Promise<TradingAccountRecord> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const current = await this.repository.get(tenantId, accountId);
      if (!current) throw new Error(`account not found: ${accountId}`);
      const candidate = await mutation(cloneAccount(current));
      if (candidate === current || JSON.stringify(candidate) === JSON.stringify(current)) return current;
      const { version: _version, ...draft } = candidate;
      try {
        return await this.repository.save(draft, current.version);
      } catch (error) {
        if (error instanceof StateConflictError && attempt < 7) continue;
        throw error;
      }
    }
    throw new StateConflictError('account update retries exhausted');
  }
}

function canonicalRequestDigest(input: SubmitOrderInput): string {
  return createHash('sha256').update(JSON.stringify([
    input.tenantId, input.accountId, input.assignmentId, input.strategyId, input.instrument,
    input.direction, input.orderType, input.quantity,
    input.referencePrice ?? null, input.limitPrice ?? null, input.idempotencyKey,
  ])).digest('hex');
}

function orderIdFor(tenantId: string, accountId: string, idempotencyKey: string): string {
  return `order:${createHash('sha256').update(JSON.stringify([tenantId, accountId, idempotencyKey])).digest('hex')}`;
}

function validateSubmitInput(input: SubmitOrderInput): void {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('order input is required');
  for (const key of ['tenantId', 'accountId', 'assignmentId', 'strategyId', 'instrument', 'idempotencyKey'] as const) {
    if (!nonEmpty(input[key])) throw new Error(`order ${key} is required`);
  }
  if (input.direction !== 'LONG' && input.direction !== 'SHORT') throw new Error('order direction is invalid');
  if (input.orderType !== 'MARKET' && input.orderType !== 'LIMIT') throw new Error('order type is invalid');
  if (!positive(input.quantity)) throw new Error('order quantity must be positive');
  if (input.limitPrice !== undefined && !positive(input.limitPrice)) throw new Error('order limit price is invalid');
  if (input.orderType === 'LIMIT' && !positive(input.limitPrice)) throw new Error('limit order requires a valid limit price');
  if (input.orderType === 'MARKET' && !positive(input.referencePrice)) {
    throw new Error('market order requires a valid reference price');
  }
  if (input.referencePrice !== undefined && !positive(input.referencePrice)) throw new Error('order reference price is invalid');
  if (input.now !== undefined && !finite(input.now)) throw new Error('order timestamp is invalid');
}

function validateExecutionUpdate(update: OrderExecutionUpdate, fallbackAt?: number): ExecutionPayload {
  if (!update || typeof update !== 'object' || Array.isArray(update)) throw new Error('execution update is required');
  if (!EXECUTION_UPDATE_STATUSES.has(update.status)) throw new Error('execution update status is invalid');
  const at = update.at ?? fallbackAt;
  if (!finite(at)) throw new Error('execution update timestamp is invalid');
  const status = (update.status === 'ACCEPTED' ? 'SUBMITTED' : update.status) as ExecutionPayload['status'];
  if (update.brokerOrderId !== undefined && !nonEmpty(update.brokerOrderId)) throw new Error('broker order id is invalid');
  if (update.reason !== undefined && !nonEmpty(update.reason)) throw new Error('execution update reason is invalid');
  if (update.fills !== undefined && !Array.isArray(update.fills)) throw new Error('execution fills are invalid');
  const fills: OrderFillRecord[] = [];
  const seen = new Set<string>();
  for (const fill of update.fills ?? []) {
    if (!fill || typeof fill !== 'object' || !nonEmpty(fill.fillId) || !positive(fill.quantity) ||
        !positive(fill.price) || !finite(fill.at) || (fill.fee !== undefined && !nonNegative(fill.fee))) {
      throw new Error('execution fill is invalid');
    }
    if (seen.has(fill.fillId)) throw new Error(`duplicate execution fill id: ${fill.fillId}`);
    seen.add(fill.fillId);
    fills.push({ fillId: fill.fillId, quantity: fill.quantity, price: fill.price, fee: fill.fee ?? 0, at: fill.at });
  }
  return {
    status,
    ...(update.brokerOrderId === undefined ? {} : { brokerOrderId: update.brokerOrderId }),
    ...(update.reason === undefined ? {} : { reason: update.reason }),
    at,
    fills,
  };
}

function sameFill(left: OrderFillRecord, right: OrderFillRecord): boolean {
  return left.fillId === right.fillId && left.quantity === right.quantity && left.price === right.price &&
    left.fee === right.fee && left.at === right.at;
}

export function createDeterministicOrderExecutor(): OrderExecutionAdapter {
  return {
    async submit(order) {
      const price = order.orderType === 'LIMIT' ? order.limitPrice! : order.referencePrice;
      return {
        status: 'FILLED',
        brokerOrderId: `sim:${order.orderId}`,
        at: order.createdAt,
        fills: [{
          fillId: `sim-fill:${order.orderId}`,
          quantity: order.quantity,
          price,
          fee: 0,
          at: order.createdAt,
        }],
      };
    },
    async cancel(order, reason) {
      return { status: 'CANCELLED', reason, at: order.updatedAt + 1 };
    },
    async reconcile() {
      return { status: 'UNKNOWN', at: Date.now() };
    },
  };
}

/** Durable simulated order lifecycle with account reservations, reconciliation and recovery. */
export class OrderLifecycle {
  private readonly orders: OrderRepository;
  private readonly ledger: AccountLedger;
  private readonly execution: OrderExecutionAdapter;
  private readonly clock: () => number;
  private readonly onOrderFilled?: (order: TradingOrderRecord) => Promise<void> | void;

  constructor(options: OrderLifecycleOptions) {
    if (!options?.orders || !options.accounts || !options.execution) {
      throw new Error('order repository, account repository and execution adapter are required');
    }
    this.orders = options.orders;
    this.clock = options.clock ?? (() => Date.now());
    this.ledger = options.accountLedger ?? new AccountLedger({ repository: options.accounts, clock: this.clock });
    this.execution = options.execution;
    this.onOrderFilled = options.onOrderFilled;
  }

  async submit(input: SubmitOrderInput): Promise<SubmitOrderResult> {
    validateSubmitInput(input);
    const now = input.now ?? this.clock();
    const digest = canonicalRequestDigest(input);
    const orderId = orderIdFor(input.tenantId, input.accountId, input.idempotencyKey);
    const referencePrice = input.referencePrice ?? input.limitPrice!;
    const effectiveLimitPrice = input.orderType === 'LIMIT' ? input.limitPrice : undefined;
    const reservedAmount = input.quantity * (effectiveLimitPrice ?? referencePrice);
    const draft: OrderDraft = {
      tenantId: input.tenantId,
      orderId,
      accountId: input.accountId,
      assignmentId: input.assignmentId,
      strategyId: input.strategyId,
      instrument: input.instrument,
      direction: input.direction,
      orderType: input.orderType,
      quantity: input.quantity,
      referencePrice,
      ...(effectiveLimitPrice === undefined ? {} : { limitPrice: effectiveLimitPrice }),
      status: 'CREATED',
      idempotencyKey: input.idempotencyKey,
      requestDigest: digest,
      reservedAmount,
      filledQuantity: 0,
      averageFillPrice: null,
      totalFees: 0,
      fills: [],
      transitions: [{ from: null, to: 'CREATED', reason: 'order_requested', at: now }],
      createdAt: now,
      updatedAt: now,
      simulated: true,
      liveExecution: false,
      executionAuthorized: false,
    };
    const inserted = await this.orders.insert(draft);
    if (!inserted.created) {
      if (inserted.order.requestDigest !== digest) throw new Error('order idempotency conflict');
      return { order: inserted.order, created: false };
    }
    let order = inserted.order;
    try {
      await this.ledger.reserve({
        tenantId: order.tenantId,
        accountId: order.accountId,
        reservationKey: order.orderId,
        amount: order.reservedAmount,
        now,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'account reservation failed';
      if (/insufficient_buying_power/.test(message)) {
        order = await this.transition(order, 'REJECTED', 'insufficient_buying_power', now, { reason: 'insufficient_buying_power' });
        return { order, created: true };
      }
      throw error;
    }
    order = await this.transition(order, 'RESERVED', 'account_reservation_secured', now);
    let update: OrderExecutionUpdate;
    try {
      update = await this.execution.submit(cloneOrder(order));
    } catch (error) {
      update = {
        status: 'UNKNOWN',
        reason: error instanceof Error ? error.message : 'submission_outcome_unknown',
        at: now,
      };
    }
    const validated = validateExecutionUpdate(update, now);
    const applied = await this.applyExecutionUpdate(order, validated);
    return { order: applied.order, created: true };
  }

  async getOrder(tenantId: string, orderId: string): Promise<TradingOrderRecord> {
    if (!nonEmpty(tenantId) || !nonEmpty(orderId)) throw new Error('tenant and order id are required');
    const order = await this.orders.get(tenantId, orderId);
    if (!order) throw new Error(`order not found: ${orderId}`);
    return order;
  }

  async listOrders(tenantId: string, filter?: OrderQueryFilter): Promise<TradingOrderRecord[]> {
    return this.orders.list(tenantId, filter);
  }

  async reconcile(tenantId: string, orderId: string, report: OrderExecutionUpdate): Promise<ReconcileOrderResult> {
    if (!nonEmpty(tenantId) || !nonEmpty(orderId)) throw new Error('tenant and order id are required');
    const order = await this.orders.get(tenantId, orderId);
    if (!order) throw new Error(`order not found: ${orderId}`);
    const validated = validateExecutionUpdate(report, order.updatedAt);
    return this.applyExecutionUpdate(order, validated);
  }

  async cancelOrder(
    tenantId: string,
    orderId: string,
    options: { reason: string; now?: number },
  ): Promise<ReconcileOrderResult> {
    if (!nonEmpty(tenantId) || !nonEmpty(orderId) || !options || !nonEmpty(options.reason)) {
      throw new Error('tenant, order id and cancellation reason are required');
    }
    const now = options.now ?? this.clock();
    if (!finite(now)) throw new Error('cancellation timestamp is invalid');
    const order = await this.orders.get(tenantId, orderId);
    if (!order) throw new Error(`order not found: ${orderId}`);
    if (TERMINAL_STATUSES.has(order.status)) throw new Error(`terminal order cannot be cancelled: ${order.status}`);
    let update: OrderExecutionUpdate;
    try {
      update = await this.execution.cancel(cloneOrder(order), options.reason);
    } catch (error) {
      update = {
        status: 'UNKNOWN',
        reason: `cancel_outcome_unknown:${error instanceof Error ? error.message : 'error'}`,
        at: now,
      };
    }
    const validated = validateExecutionUpdate(update, now);
    if (validated.status === 'CANCELLED' && validated.reason === undefined) validated.reason = options.reason;
    const applied = await this.applyExecutionUpdate(order, validated);
    if (applied.order.status !== 'CANCELLED' && applied.order.status === order.status) {
      const unknown = await this.transition(order, 'UNKNOWN', `cancel_unconfirmed:${applied.order.status}`, now, {
        lastError: 'cancel_unconfirmed',
      });
      return { order: unknown, changed: true };
    }
    return applied;
  }

  async recoverOrders(
    tenantId: string,
    options: { now: number; timeoutMs: number },
  ): Promise<OrderRecoveryResult> {
    if (!nonEmpty(tenantId) || !options || !finite(options.now) || !positive(options.timeoutMs)) {
      throw new Error('tenant, recovery timestamp and positive timeout are required');
    }
    const all = await this.orders.list(tenantId);
    const timedOut: TradingOrderRecord[] = [];
    for (const order of all) {
      if (TERMINAL_STATUSES.has(order.status)) {
        if (order.status === 'CANCELLED' || order.status === 'REJECTED' || order.status === 'EXPIRED' || order.status === 'FILLED') {
          await this.ledger.release({
            tenantId: order.tenantId, accountId: order.accountId, reservationKey: order.orderId, now: options.now,
          });
        }
        continue;
      }
      if (options.now - order.updatedAt < options.timeoutMs) continue;
      let updated: TradingOrderRecord;
      if (order.status === 'CREATED' || order.status === 'RESERVED') {
        updated = await this.transition(order, 'EXPIRED', 'reservation_timeout', options.now, {
          reason: 'reservation_timeout',
        });
        await this.ledger.release({
          tenantId: updated.tenantId, accountId: updated.accountId, reservationKey: updated.orderId, now: options.now,
        });
      } else if (order.status === 'SUBMITTED' || order.status === 'PARTIALLY_FILLED' || order.status === 'CANCEL_PENDING') {
        updated = await this.transition(order, 'UNKNOWN', 'recovery_timeout', options.now, {
          lastError: 'recovery_timeout',
        });
      } else {
        continue;
      }
      timedOut.push(updated);
    }
    const current = await this.orders.list(tenantId);
    const open = current.filter((order) => !TERMINAL_STATUSES.has(order.status));
    return {
      open,
      unknown: open.filter((order) => order.status === 'UNKNOWN'),
      timedOut,
    };
  }

  async expireOrders(
    tenantId: string,
    options: { now: number; timeoutMs: number; accountId?: string },
  ): Promise<TradingOrderRecord[]> {
    if (!nonEmpty(tenantId) || !options || !finite(options.now) || !positive(options.timeoutMs)) {
      throw new Error('tenant, expiration timestamp and positive timeout are required');
    }
    if (options.accountId !== undefined && !nonEmpty(options.accountId)) throw new Error('expiration account filter is invalid');
    const open = await this.orders.list(tenantId, {
      openOnly: true,
      ...(options.accountId === undefined ? {} : { accountId: options.accountId }),
    });
    const expired: TradingOrderRecord[] = [];
    for (const order of open) {
      if (!['CREATED', 'RESERVED', 'SUBMITTED', 'PARTIALLY_FILLED'].includes(order.status)) continue;
      if (options.now - order.updatedAt < options.timeoutMs) continue;
      const updated = await this.transition(order, 'EXPIRED', 'order_expired', options.now, { reason: 'order_expired' });
      await this.ledger.release({
        tenantId: updated.tenantId, accountId: updated.accountId, reservationKey: updated.orderId, now: options.now,
      });
      expired.push(updated);
    }
    return expired;
  }

  private async transition(
    order: TradingOrderRecord,
    target: OrderStatus,
    reason: string,
    at: number,
    patch: Partial<TradingOrderRecord> = {},
  ): Promise<TradingOrderRecord> {
    if (target !== order.status && !ALLOWED_TRANSITIONS[order.status].includes(target)) {
      throw new Error(`invalid order transition: ${order.status} -> ${target}`);
    }
    const transitions = target === order.status
      ? [...order.transitions]
      : [...order.transitions, { from: order.status, to: target, reason, at }];
    const next = cloneOrder({
      ...order,
      ...patch,
      status: target,
      updatedAt: at,
      transitions,
    });
    return this.orders.save(next, order.version);
  }

  private async applyExecutionUpdate(
    order: TradingOrderRecord,
    payload: ExecutionPayload,
  ): Promise<ReconcileOrderResult> {
    const existingById = new Map(order.fills.map((fill) => [fill.fillId, fill]));
    const newFills: OrderFillRecord[] = [];
    for (const fill of payload.fills) {
      const existing = existingById.get(fill.fillId);
      if (existing) {
        if (!sameFill(existing, fill)) throw new Error(`execution fill id conflict: ${fill.fillId}`);
        continue;
      }
      newFills.push(fill);
    }
    const newFilledQuantity = order.filledQuantity + newFills.reduce((sum, fill) => sum + fill.quantity, 0);
    if (newFilledQuantity > order.quantity + EPSILON) {
      throw new Error('execution fill exceeds remaining order quantity (overfill)');
    }
    if (TERMINAL_STATUSES.has(order.status)) {
      if (payload.status === order.status && newFills.length === 0 &&
          (payload.brokerOrderId === undefined || payload.brokerOrderId === order.brokerOrderId)) {
        return { order, changed: false };
      }
      throw new Error(`terminal order cannot be reconciled: ${order.status}`);
    }
    if (payload.status === 'FILLED' && Math.abs(newFilledQuantity - order.quantity) > EPSILON) {
      throw new Error('filled reconciliation does not account for full order quantity');
    }
    if (payload.status === 'PARTIALLY_FILLED' && (newFilledQuantity <= EPSILON || newFilledQuantity >= order.quantity - EPSILON)) {
      throw new Error('partial fill reconciliation quantity is inconsistent');
    }
    const brokerOrderId = payload.brokerOrderId ?? order.brokerOrderId;
    const statusChanged = payload.status !== order.status;
    const brokerChanged = payload.brokerOrderId !== undefined && payload.brokerOrderId !== order.brokerOrderId;
    if (newFills.length === 0 && !statusChanged && !brokerChanged) {
      return { order, changed: false };
    }

    const transitions: OrderTransitionRecord[] = [...order.transitions];
    let currentStatus = order.status;
    if (currentStatus === 'RESERVED' && payload.status !== 'REJECTED' && payload.status !== 'UNKNOWN' &&
        payload.status !== 'CANCELLED' && payload.status !== 'EXPIRED') {
      transitions.push({ from: 'RESERVED', to: 'SUBMITTED', reason: 'execution_accepted', at: payload.at });
      currentStatus = 'SUBMITTED';
    }
    if (payload.status !== currentStatus) {
      if (!ALLOWED_TRANSITIONS[currentStatus].includes(payload.status)) {
        throw new Error(`invalid order transition: ${currentStatus} -> ${payload.status}`);
      }
      transitions.push({
        from: currentStatus,
        to: payload.status,
        reason: payload.reason ?? `execution_${payload.status.toLowerCase()}`,
        at: payload.at,
      });
    }

    for (const fill of newFills) {
      await this.ledger.capture({
        tenantId: order.tenantId,
        accountId: order.accountId,
        reservationKey: order.orderId,
        amount: fill.quantity * fill.price + fill.fee,
        now: fill.at,
      });
    }
    const fills = [...order.fills, ...newFills];
    const previousNotional = order.averageFillPrice === null
      ? 0
      : order.averageFillPrice * order.filledQuantity;
    const newNotional = newFills.reduce((sum, fill) => sum + fill.price * fill.quantity, 0);
    const averageFillPrice = newFilledQuantity > 0 ? (previousNotional + newNotional) / newFilledQuantity : null;
    const totalFees = order.totalFees + newFills.reduce((sum, fill) => sum + fill.fee, 0);
    const terminal = TERMINAL_STATUSES.has(payload.status);
    const next = cloneOrder({
      ...order,
      ...(brokerOrderId === undefined ? {} : { brokerOrderId }),
      status: payload.status,
      filledQuantity: newFilledQuantity,
      averageFillPrice,
      totalFees,
      fills,
      transitions,
      reconciliation: {
        brokerStatus: payload.status,
        at: payload.at,
        ...(payload.reason === undefined ? {} : { reason: payload.reason }),
      },
      ...(terminal && payload.reason !== undefined ? { reason: payload.reason } : {}),
      ...(payload.status === 'UNKNOWN'
        ? { lastError: payload.reason ?? order.lastError ?? 'unknown_execution_state' }
        : terminal || payload.status === 'SUBMITTED' || newFills.length > 0
          ? { lastError: undefined }
          : {}),
      updatedAt: payload.at,
    });
    if (next.lastError === undefined) delete next.lastError;
    if (next.reason === undefined) delete next.reason;
    const saved = await this.orders.save(next, order.version);
    if (terminal) {
      await this.ledger.release({
        tenantId: saved.tenantId,
        accountId: saved.accountId,
        reservationKey: saved.orderId,
        now: payload.at,
      });
      if (saved.status === 'FILLED') await this.onOrderFilled?.(saved);
    }
    return { order: saved, changed: true };
  }
}
