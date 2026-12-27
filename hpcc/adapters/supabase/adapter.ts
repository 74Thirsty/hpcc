import {
  StateConflictError,
  type StateRecord,
  type StateWrite,
} from '../../core/persistence/state-store.ts';

export interface SupabaseRestRequest {
  method: 'GET' | 'POST' | 'PATCH';
  path: string;
  query?: Record<string, string>;
  body?: unknown;
  prefer?: string;
}

export interface SupabaseRestResponse {
  status: number;
  body: unknown;
}

export interface SupabaseRestTransport {
  request(input: SupabaseRestRequest): Promise<SupabaseRestResponse>;
}

export interface SupabaseStateAdapterOptions {
  transport: SupabaseRestTransport;
  table?: string;
}

export interface SupabaseStateAdapter {
  get<T = unknown>(tenantId: string, namespace: string, id: string): Promise<StateRecord<T> | null>;
  save<T = unknown>(record: StateWrite<T>, expectedVersion: number | null): Promise<StateRecord<T>>;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;
const SELECT_COLUMNS = 'tenant_id,namespace,record_id,version,payload';

function validateIdentity(tenantId: unknown, namespace: unknown, id: unknown): asserts tenantId is string {
  if (!nonEmpty(tenantId) || !nonEmpty(namespace) || !nonEmpty(id)) {
    throw new Error('tenant, namespace and record id are required');
  }
}

function validatePayload(payload: unknown): string {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(payload);
  } catch {
    throw new Error('state payload must be JSON-serializable');
  }
  if (serialized === undefined) throw new Error('state payload must be JSON-serializable');
  return serialized;
}

function mapRow<T>(row: unknown, tenantId: string, namespace: string, id: string): StateRecord<T> {
  if (!record(row) || row.tenant_id !== tenantId || row.namespace !== namespace || row.record_id !== id ||
      !Number.isSafeInteger(row.version) || (row.version as number) < 1 || !('payload' in row)) {
    throw new Error('supabase_invalid_state_row');
  }
  return {
    tenantId: row.tenant_id,
    namespace: row.namespace,
    id: row.record_id,
    version: row.version as number,
    payload: structuredClone(row.payload) as T,
  };
}

/**
 * Replaceable Supabase/PostgREST state adapter implementing canonical
 * StateRecord optimistic-version writes. Network credentials and HTTP transport
 * are injected outside HPCC and are never stored in state payloads or query
 * diagnostics. Execution reservation methods remain on PostgresStateStore.
 */
export function createSupabaseStateAdapter(options: SupabaseStateAdapterOptions): SupabaseStateAdapter {
  if (!options?.transport || typeof options.transport.request !== 'function') {
    throw new Error('supabase adapter requires an injected REST transport');
  }
  const table = options.table ?? 'hpcc_state';
  if (!IDENTIFIER.test(table)) throw new Error('invalid supabase state table identifier');

  async function send(request: SupabaseRestRequest): Promise<SupabaseRestResponse> {
    try {
      const response = await options.transport.request(request);
      if (!response || typeof response !== 'object' || typeof response.status !== 'number' ||
          !Number.isFinite(response.status)) {
        throw new Error('supabase_invalid_response');
      }
      return response;
    } catch (error) {
      if (error instanceof StateConflictError) throw error;
      if (error instanceof Error && error.message.startsWith('supabase_')) throw error;
      throw new Error('supabase_state_unavailable');
    }
  }

  return {
    async get<T = unknown>(tenantId: string, namespace: string, id: string): Promise<StateRecord<T> | null> {
      validateIdentity(tenantId, namespace, id);
      const response = await send({
        method: 'GET',
        path: table,
        query: {
          select: SELECT_COLUMNS,
          tenant_id: `eq.${tenantId}`,
          namespace: `eq.${namespace}`,
          record_id: `eq.${id}`,
          limit: '1',
        },
      });
      if (response.status !== 200) throw new Error(`supabase_state_request_failed:${response.status}`);
      if (!Array.isArray(response.body)) throw new Error('supabase_invalid_response');
      if (response.body.length === 0) return null;
      if (response.body.length > 1) throw new Error('supabase_invalid_response');
      return mapRow<T>(response.body[0], tenantId, namespace, id);
    },
    async save<T = unknown>(input: StateWrite<T>, expectedVersion: number | null): Promise<StateRecord<T>> {
      if (!record(input)) throw new Error('state record is required');
      validateIdentity(input.tenantId, input.namespace, input.id);
      if (expectedVersion !== null && (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1)) {
        throw new Error('expectedVersion must be null or a positive safe integer');
      }
      const payload = validatePayload(input.payload);
      const parsedPayload = JSON.parse(payload) as unknown;
      let response: SupabaseRestResponse;
      if (expectedVersion === null) {
        response = await send({
          method: 'POST',
          path: table,
          prefer: 'return=representation',
          body: {
            tenant_id: input.tenantId,
            namespace: input.namespace,
            record_id: input.id,
            version: 1,
            payload: parsedPayload,
          },
        });
        if (response.status === 409) throw new StateConflictError();
        if (response.status !== 201 && response.status !== 200) {
          throw new Error(`supabase_state_request_failed:${response.status}`);
        }
        if (!Array.isArray(response.body) || response.body.length !== 1) throw new Error('supabase_invalid_response');
        return mapRow<T>(response.body[0], input.tenantId, input.namespace, input.id);
      }
      response = await send({
        method: 'PATCH',
        path: table,
        query: {
          tenant_id: `eq.${input.tenantId}`,
          namespace: `eq.${input.namespace}`,
          record_id: `eq.${input.id}`,
          version: `eq.${expectedVersion}`,
        },
        prefer: 'return=representation',
        body: { version: expectedVersion + 1, payload: parsedPayload },
      });
      if (response.status === 409) throw new StateConflictError();
      if (response.status !== 200) throw new Error(`supabase_state_request_failed:${response.status}`);
      if (!Array.isArray(response.body)) throw new Error('supabase_invalid_response');
      if (response.body.length === 0) throw new StateConflictError();
      if (response.body.length !== 1) throw new Error('supabase_invalid_response');
      const saved = mapRow<T>(response.body[0], input.tenantId, input.namespace, input.id);
      if (saved.version !== expectedVersion + 1) throw new Error('supabase_invalid_response');
      return saved;
    },
  };
}
