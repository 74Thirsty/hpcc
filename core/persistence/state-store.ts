export interface StateRecord<T = unknown> {
  tenantId: string;
  namespace: string;
  id: string;
  version: number;
  payload: T;
}
export interface StateWrite<T = unknown> {
  tenantId: string;
  namespace: string;
  id: string;
  payload: T;
}
export interface SqlResult { rows: unknown[] }
export interface SqlClient {
  query(text: string, values?: readonly unknown[]): Promise<SqlResult>;
}

export class StateConflictError extends Error {
  constructor(message = 'state version conflict') { super(message); this.name = 'StateConflictError'; }
}

const validKey = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** PostgreSQL-backed, tenant-keyed state store. It accepts an injected SQL client;
 * credentials and connection construction remain outside HPCC state records. */
export interface ExecutionReservationWrite {
  tenantId: string;
  accountId: string;
  idempotencyKey: string;
  assignmentId: string;
}

export type ExecutionReservationStatus = 'RESERVED' | 'SUBMITTED' | 'FILLED' | 'REJECTED' | 'UNKNOWN';
export interface ExecutionReservationTransition {
  tenantId: string;
  accountId: string;
  idempotencyKey: string;
  from: ExecutionReservationStatus;
  to: ExecutionReservationStatus;
}

export class PostgresStateStore {
  private readonly client: SqlClient;

  constructor(client: SqlClient) {
    if (!client || typeof client.query !== 'function') throw new Error('SQL client is required');
    this.client = client;
  }

  async get<T = unknown>(tenantId: string, namespace: string, id: string): Promise<StateRecord<T> | null> {
    this.validateKey(tenantId, namespace, id);
    const result = await this.client.query(
      `SELECT tenant_id AS "tenantId", namespace, record_id AS id, version, payload
       FROM hpcc_state WHERE tenant_id = $1 AND namespace = $2 AND record_id = $3`,
      [tenantId, namespace, id],
    );
    return (result.rows[0] as StateRecord<T> | undefined) ?? null;
  }

  async reserveExecution(input: ExecutionReservationWrite): Promise<boolean> {
    if (!input || typeof input !== 'object') throw new Error('execution reservation is required');
    this.validateKey(input.tenantId, input.accountId, input.idempotencyKey);
    this.validateKey(input.assignmentId, 'execution', 'reservation');
    const result = await this.client.query(
      `INSERT INTO hpcc_execution_reservations (tenant_id, account_id, idempotency_key, assignment_id, status)
       VALUES ($1, $2, $3, $4, 'RESERVED')
       ON CONFLICT (tenant_id, account_id, idempotency_key) DO NOTHING
       RETURNING account_id AS "accountId", idempotency_key AS "idempotencyKey"`,
      [input.tenantId, input.accountId, input.idempotencyKey, input.assignmentId],
    );
    return result.rows.length === 1;
  }

  async transitionExecutionReservation(input: ExecutionReservationTransition): Promise<boolean> {
    if (!input || typeof input !== 'object') throw new Error('execution reservation transition is required');
    this.validateKey(input.tenantId, input.accountId, input.idempotencyKey);
    this.validateReservationTransition(input.from, input.to);
    const result = await this.client.query(
      `UPDATE hpcc_execution_reservations SET status = $5, updated_at = now()
       WHERE tenant_id = $1 AND account_id = $2 AND idempotency_key = $3 AND status = $4
       RETURNING status`,
      [input.tenantId, input.accountId, input.idempotencyKey, input.from, input.to],
    );
    return result.rows.length === 1;
  }

  async save<T = unknown>(record: StateWrite<T>, expectedVersion: number | null): Promise<StateRecord<T>> {
    if (!record || typeof record !== 'object') throw new Error('state record is required');
    this.validateKey(record.tenantId, record.namespace, record.id);
    if (expectedVersion !== null && (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1)) {
      throw new Error('expectedVersion must be null or a positive safe integer');
    }
    let payload: string | undefined;
    try { payload = JSON.stringify(record.payload); } catch { throw new Error('state payload must be JSON-serializable'); }
    if (payload === undefined) throw new Error('state payload must be JSON-serializable');
    const result = await this.client.query(
      `INSERT INTO hpcc_state (tenant_id, namespace, record_id, version, payload)
       SELECT $1, $2, $3, 1, $4::jsonb WHERE $5::bigint IS NULL
       ON CONFLICT (tenant_id, namespace, record_id) DO UPDATE
       SET version = hpcc_state.version + 1, payload = EXCLUDED.payload, updated_at = now()
       WHERE hpcc_state.version = $5
       RETURNING tenant_id AS "tenantId", namespace, record_id AS id, version, payload`,
      [record.tenantId, record.namespace, record.id, payload, expectedVersion],
    );
    const saved = result.rows[0] as StateRecord<T> | undefined;
    if (!saved) throw new StateConflictError();
    return saved;
  }

  private validateReservationTransition(from: ExecutionReservationStatus, to: ExecutionReservationStatus): void {
    const allowed: Record<ExecutionReservationStatus, readonly ExecutionReservationStatus[]> = {
      RESERVED: ['SUBMITTED', 'FILLED', 'REJECTED', 'UNKNOWN'],
      SUBMITTED: ['FILLED', 'REJECTED', 'UNKNOWN'],
      FILLED: [],
      REJECTED: [],
      UNKNOWN: ['SUBMITTED', 'FILLED', 'REJECTED'],
    };
    if (!allowed[from].includes(to)) throw new Error(`invalid execution reservation transition: ${from} -> ${to}`);
  }

  private validateKey(tenantId: unknown, namespace: unknown, id: unknown): asserts tenantId is string {
    if (!validKey(tenantId) || !validKey(namespace) || !validKey(id)) throw new Error('tenant, namespace and record id are required');
  }
}
