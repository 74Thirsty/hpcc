import { Pool } from 'pg';
import type { SqlClient, SqlResult } from './state-store.ts';

export interface ClosableSqlClient extends SqlClient {
  close(): Promise<void>;
}

/** PostgreSQL adapter; connection material is supplied by deployment configuration and never logged. */
export function createPostgresSqlClient(connectionString: string, options: { max?: number; applicationName?: string } = {}): ClosableSqlClient {
  if (typeof connectionString !== 'string' || connectionString.trim() === '') throw new Error('PostgreSQL connection string is required');
  const pool = new Pool({ connectionString, max: options.max ?? 8, application_name: options.applicationName ?? 'hpcc' });
  let closing: Promise<void> | undefined;
  return {
    async query(text: string, values?: readonly unknown[]): Promise<SqlResult> {
      const result = await pool.query(text, values ? [...values] : undefined);
      return { rows: result.rows };
    },
    async close(): Promise<void> { closing ??= pool.end(); await closing; },
  };
}
