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

  private validateKey(tenantId: unknown, namespace: unknown, id: unknown): asserts tenantId is string {
    if (!validKey(tenantId) || !validKey(namespace) || !validKey(id)) throw new Error('tenant, namespace and record id are required');
  }
}
