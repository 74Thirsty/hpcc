import type { SqlClient } from '../persistence/state-store.ts';
import type { SurveillanceEvent } from './surveillance.ts';

export interface ReplayCursor { occurredAt: number; eventId: string }
export interface SurveillanceReplayPage { events: readonly SurveillanceEvent[]; nextCursor: ReplayCursor | null }
export interface SurveillanceEventJournal {
  append(tenantId: string, event: SurveillanceEvent): Promise<boolean>;
  replay(tenantId: string): Promise<readonly SurveillanceEvent[]>;
  replayPage(tenantId: string, cursor: ReplayCursor | undefined, limit: number): Promise<SurveillanceReplayPage>;
}
const required = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Tenant-scoped idempotent event journal; consumers replay only through their detector engine. */
export class PostgresSurveillanceEventJournal implements SurveillanceEventJournal {
  private readonly client: SqlClient;
  constructor(client: SqlClient) {
    if (!client || typeof client.query !== 'function') throw new Error('SQL client is required');
    this.client = client;
  }
  async append(tenantId: string, event: SurveillanceEvent): Promise<boolean> {
    if (!required(tenantId) || !event || !required(event.id) || !required(event.instrument) || !Number.isFinite(event.occurredAt) || !Number.isFinite(event.receivedAt)) {
      throw new Error('tenant and valid surveillance event are required');
    }
    const result = await this.client.query(
      `INSERT INTO hpcc_surveillance_events (tenant_id, event_id, event_kind, instrument, occurred_at_ms, received_at_ms, sequence, payload)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       ON CONFLICT (tenant_id, event_id) DO NOTHING
       RETURNING event_id`,
      [tenantId, event.id, event.kind, event.instrument, event.occurredAt, event.receivedAt, event.sequence ?? null, JSON.stringify(event.payload)],
    );
    return result.rows.length === 1;
  }
  async replay(tenantId: string): Promise<readonly SurveillanceEvent[]> {
    const events: SurveillanceEvent[] = [];
    let cursor: ReplayCursor | undefined;
    while (true) {
      const page = await this.replayPage(tenantId, cursor, 500);
      events.push(...page.events);
      if (!page.nextCursor) return events;
      cursor = page.nextCursor;
    }
  }
  async replayPage(tenantId: string, cursor: ReplayCursor | undefined, limit: number): Promise<SurveillanceReplayPage> {
    if (!required(tenantId)) throw new Error('tenant is required');
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) throw new Error('replay limit must be an integer from 1 through 5000');
    if (cursor !== undefined && (!Number.isSafeInteger(cursor.occurredAt) || !required(cursor.eventId))) throw new Error('replay cursor is invalid');
    const result = cursor === undefined
      ? await this.client.query(
        `SELECT event_id AS id, event_kind AS kind, instrument, occurred_at_ms AS "occurredAt", received_at_ms AS "receivedAt", sequence, payload
         FROM hpcc_surveillance_events WHERE tenant_id = $1 ORDER BY occurred_at_ms, event_id LIMIT $2`,
        [tenantId, limit + 1],
      )
      : await this.client.query(
        `SELECT event_id AS id, event_kind AS kind, instrument, occurred_at_ms AS "occurredAt", received_at_ms AS "receivedAt", sequence, payload
         FROM hpcc_surveillance_events WHERE tenant_id = $1 AND (occurred_at_ms, event_id) > ($2, $3)
         ORDER BY occurred_at_ms, event_id LIMIT $4`,
        [tenantId, cursor.occurredAt, cursor.eventId, limit + 1],
      );
    const hasMore = result.rows.length > limit;
    const pageEvents = decodeEvents(result.rows.slice(0, limit));
    const last = pageEvents.at(-1);
    return {
      events: pageEvents,
      nextCursor: hasMore && last ? { occurredAt: last.occurredAt, eventId: last.id } : null,
    };
  }
}

function decodeEvents(rows: readonly unknown[]): SurveillanceEvent[] {
  return rows.map((row) => {
    const value = row as Record<string, unknown>;
    const occurredAt = Number(value.occurredAt);
    const receivedAt = Number(value.receivedAt);
    const sequence = value.sequence === null || value.sequence === undefined ? undefined : Number(value.sequence);
    if (!Number.isSafeInteger(occurredAt) || !Number.isSafeInteger(receivedAt) || sequence !== undefined && !Number.isSafeInteger(sequence)) {
      throw new Error('persisted surveillance event contains invalid integer timestamps or sequence');
    }
    return {
      id: String(value.id), kind: value.kind as SurveillanceEvent['kind'], instrument: String(value.instrument), occurredAt, receivedAt,
      ...(sequence === undefined ? {} : { sequence }), payload: value.payload as Readonly<Record<string, unknown>>,
    };
  });
}

