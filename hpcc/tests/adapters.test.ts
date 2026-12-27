import test from 'node:test';
import assert from 'node:assert/strict';
import type { AdapterAuthorization } from '../adapters/contracts.ts';
import { createDiscordAdapter, type DiscordTransportRequest } from '../adapters/discord/adapter.ts';
import { createHermesAdapter, type HermesTransportRequest } from '../adapters/hermes/adapter.ts';
import { createMcpAdapter, type McpTransportCallRequest } from '../adapters/mcp/adapter.ts';
import { createProviderAdapter, type ProviderTransportRequest } from '../adapters/providers/adapter.ts';
import { createSupabaseStateAdapter, type SupabaseRestRequest, type SupabaseRestResponse } from '../adapters/supabase/adapter.ts';
import { StateConflictError } from '../core/persistence/state-store.ts';

const auth = (capability: string, overrides: Partial<AdapterAuthorization> = {}): AdapterAuthorization => ({
  decisionId: 'decision-1', capability, allowed: true, ...overrides,
});

test('discord adapter requires authorization, validates payloads, and sanitizes transport failures', async () => {
  const sent: DiscordTransportRequest[] = [];
  let fail = false;
  const adapter = createDiscordAdapter({
    clock: () => 700,
    transport: {
      async send(request) {
        if (fail) throw new Error('transport included secret token-123');
        sent.push(request);
        return { messageId: 'msg-1' };
      },
      async health() { return { ok: true, detail: 'connected' }; },
    },
  });
  const message = await adapter.send({
    authorization: auth('communication:send'), channelId: 'chan-1', content: 'Alert', correlationId: 'corr-1',
  });
  assert.deepEqual(message, { id: 'msg-1', channelId: 'chan-1', content: 'Alert', sentAt: 700, correlationId: 'corr-1' });
  assert.deepEqual(sent, [{ channelId: 'chan-1', content: 'Alert', correlationId: 'corr-1' }]);
  assert.equal((await adapter.health()).ok, true);
  await assert.rejects(() => adapter.send({
    authorization: auth('communication:send', { allowed: false }), channelId: 'chan-1', content: 'x',
  }), /authorization_required/);
  await assert.rejects(() => adapter.send({
    authorization: auth('order:submit'), channelId: 'chan-1', content: 'x',
  }), /authorization_required/);
  await assert.rejects(() => adapter.send({
    authorization: auth('communication:send'), channelId: 'chan-1', content: 'x', credential: 'raw',
  } as never), /invalid discord message request/);
  await assert.rejects(() => adapter.send({
    authorization: auth('communication:send'), channelId: 'chan-1', content: 'x'.repeat(2001),
  }), /invalid discord message content/);
  fail = true;
  await assert.rejects(() => adapter.send({
    authorization: auth('communication:send'), channelId: 'chan-1', content: 'x',
  }), (error: Error) => error.message === 'discord_delivery_failed');
  let verified = false;
  const verifierAdapter = createDiscordAdapter({
    transport: { async send() { return { messageId: 'm' }; } },
    verifyAuthorization() { return verified; },
  });
  await assert.rejects(() => verifierAdapter.send({
    authorization: auth('communication:send'), channelId: 'c', content: 'x',
  }), /authorization_denied/);
  verified = true;
  assert.equal((await verifierAdapter.send({
    authorization: auth('communication:send'), channelId: 'c', content: 'x',
  })).id, 'm');
  assert.equal((await adapter.health()).ok, true);
});

test('hermes adapter passes context references, surfaces pending capability requests, and contains failures', async () => {
  const turns: HermesTransportRequest[] = [];
  const adapter = createHermesAdapter({
    clock: () => 800,
    transport: {
      async runTurn(request) {
        turns.push(request);
        if (request.assignmentId === 'fail') throw new Error('runtime secret-token');
        if (request.assignmentId === 'timeout') return await new Promise(() => {});
        return {
          turnId: 'turn-1', status: 'COMPLETED', output: 'Done', requestedCapabilities: ['order:submit', 'order:submit', 'model:invoke'],
          usage: { inputTokens: 10, outputTokens: 5 },
        };
      },
      async health() { return { ok: false, detail: 'degraded' }; },
    },
  });
  const request = {
    authorization: auth('agent:run'), assignmentId: 'assign-1', positionId: 'trader', jurisdiction: 'trading',
    contextManifestId: 'manifest-1', contextDigest: 'abc123',
    messages: [{ role: 'user' as const, content: 'Review risk' }],
    authorizedCapabilities: ['strategy:evaluate'], timeoutMs: 50,
  };
  const result = await adapter.runTurn(request);
  assert.deepEqual(result, {
    turnId: 'turn-1', status: 'COMPLETED', output: 'Done',
    pendingCapabilityRequests: ['model:invoke', 'order:submit'],
    usage: { inputTokens: 10, outputTokens: 5 }, completedAt: 800,
  });
  assert.equal('authorization' in result, false);
  assert.equal(turns[0]?.authorizationDecisionId, 'decision-1');
  assert.deepEqual(turns[0]?.authorizedCapabilities, ['strategy:evaluate']);
  const failed = await adapter.runTurn({ ...request, assignmentId: 'fail' });
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.error, 'agent_turn_failed');
  assert.equal(failed.pendingCapabilityRequests.length, 0);
  const timedOut = await adapter.runTurn({ ...request, assignmentId: 'timeout', timeoutMs: 5 });
  assert.equal(timedOut.status, 'TIMEOUT');
  assert.equal(timedOut.error, 'agent_turn_timeout');
  await assert.rejects(() => adapter.runTurn({ ...request, authorization: auth('wrong') }), /authorization_required/);
  await assert.rejects(() => adapter.runTurn({ ...request, credential: 'raw' } as never), /invalid hermes turn request/);
  await assert.rejects(() => adapter.runTurn({ ...request, contextManifestId: '' }), /invalid hermes turn request/);
  assert.equal((await adapter.health()).ok, false);
});

test('mcp adapter authorizes calls, bounds arguments, supports discovery and contains errors', async () => {
  const calls: McpTransportCallRequest[] = [];
  let mode: 'ok' | 'tool_error' | 'throw' = 'ok';
  const adapter = createMcpAdapter({
    clock: () => 900,
    transport: {
      async call(request) {
        calls.push(request);
        if (mode === 'throw') throw new Error('secret token-999');
        if (mode === 'tool_error') return { isError: true };
        return { content: { rows: [1, 2] } };
      },
      async listTools() {
        return [
          { name: 'z-tool', description: 'Last' },
          { name: 'a-tool', description: 'First', inputSchema: { type: 'object' } },
        ];
      },
      async health() { return { ok: true }; },
    },
  });
  const request = {
    authorization: auth('order:submit'), serverId: 'mcp-1', toolName: 'submit', arguments: { symbol: 'AAPL' },
  };
  const ok = await adapter.call(request);
  assert.equal(ok.status, 'OK');
  assert.equal(ok.serverId, 'mcp-1');
  assert.deepEqual(ok.content, { rows: [1, 2] });
  assert.equal(calls[0]?.arguments.symbol, 'AAPL');
  mode = 'tool_error';
  assert.equal((await adapter.call(request)).status, 'TOOL_ERROR');
  mode = 'throw';
  const failed = await adapter.call(request);
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.error, 'mcp_call_failed');
  assert.doesNotMatch(JSON.stringify(failed), /token-999/);
  await assert.rejects(() => adapter.call({ ...request, authorization: auth('', { decisionId: '' }) }), /authorization_required/);
  await assert.rejects(() => adapter.call({ ...request, credential: 'raw' } as never), /invalid mcp call request/);
  await assert.rejects(() => adapter.call({ ...request, arguments: [] as never }), /invalid mcp call arguments/);
  await assert.rejects(() => adapter.call({ ...request, arguments: { huge: 'x'.repeat(300_000) } }), /arguments too large/);
  assert.deepEqual((await adapter.discover('mcp-1')).map((tool) => tool.name), ['a-tool', 'z-tool']);
  assert.equal((await adapter.health('mcp-1')).ok, true);
  const noDiscovery = createMcpAdapter({ transport: { async call() { return {}; } } });
  await assert.rejects(() => noDiscovery.discover('s'), /discovery unavailable/);
});

test('provider adapter requires model:invoke authorization, rejects credential fields, and sanitizes failures', async () => {
  const requests: ProviderTransportRequest[] = [];
  let mode: 'ok' | 'throw' | 'invalid' = 'ok';
  const adapter = createProviderAdapter({
    clock: () => 1000,
    transport: {
      async complete(request) {
        requests.push(request);
        if (mode === 'throw') throw new Error('upstream secret-key');
        if (mode === 'invalid') return { content: 42 } as never;
        return { responseId: 'resp-1', content: 'answer', usage: { inputTokens: 12, outputTokens: 4 } };
      },
    },
  });
  const request = {
    authorization: auth('model:invoke'), modelId: 'model-a', providerId: 'provider-a',
    messages: [{ role: 'user' as const, content: 'hello' }], maxOutputTokens: 100, temperature: 0.2,
  };
  const result = await adapter.complete(request);
  assert.deepEqual(result, {
    responseId: 'resp-1', modelId: 'model-a', providerId: 'provider-a', status: 'COMPLETED',
    content: 'answer', usage: { inputTokens: 12, outputTokens: 4 }, completedAt: 1000,
  });
  assert.equal(requests[0]?.authorizationDecisionId, 'decision-1');
  mode = 'throw';
  const failed = await adapter.complete(request);
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.error, 'provider_request_failed');
  assert.doesNotMatch(JSON.stringify(failed), /secret-key/);
  mode = 'invalid';
  assert.equal((await adapter.complete(request)).error, 'provider_invalid_response');
  await assert.rejects(() => adapter.complete({ ...request, authorization: auth('agent:run') }), /authorization_required/);
  await assert.rejects(() => adapter.complete({ ...request, apiKey: 'raw' } as never), /invalid model inference request/);
  await assert.rejects(() => adapter.complete({ ...request, messages: [] }), /invalid model inference request/);
  await assert.rejects(() => adapter.complete({ ...request, temperature: 3 }), /invalid model inference request/);
  const timeoutAdapter = createProviderAdapter({
    transport: { complete() { return new Promise(() => {}); } },
  });
  const timedOut = await timeoutAdapter.complete({ ...request, timeoutMs: 5 });
  assert.equal(timedOut.error, 'provider_timeout');
});

test('supabase adapter implements canonical optimistic state get/save over injected REST transport', async () => {
  interface Row { tenant_id: string; namespace: string; record_id: string; version: number; payload: unknown }
  const rows: Row[] = [];
  let failNext = false;
  const requests: SupabaseRestRequest[] = [];
  const transport = {
    async request(request: SupabaseRestRequest): Promise<SupabaseRestResponse> {
      requests.push(request);
      if (failNext) { failNext = false; throw new Error('network secret-token'); }
      const eqValue = (query: Record<string, string>, key: string): string | undefined =>
        query[key]?.startsWith('eq.') ? query[key]!.slice(3) : undefined;
      if (request.method === 'GET') {
        const query = request.query ?? {};
        const matched = rows.filter((row) =>
          row.tenant_id === eqValue(query, 'tenant_id') &&
          row.namespace === eqValue(query, 'namespace') &&
          row.record_id === eqValue(query, 'record_id'));
        return { status: 200, body: matched.slice(0, Number(query.limit ?? 1)).map((row) => ({ ...row, payload: structuredClone(row.payload) })) };
      }
      if (request.method === 'POST') {
        const body = request.body as Row;
        if (rows.some((row) => row.tenant_id === body.tenant_id && row.namespace === body.namespace && row.record_id === body.record_id)) {
          return { status: 409, body: { message: 'duplicate' } };
        }
        const created = { ...body, payload: structuredClone(body.payload) };
        rows.push(created);
        return { status: 201, body: [{ ...created, payload: structuredClone(created.payload) }] };
      }
      const query = request.query ?? {};
      const index = rows.findIndex((row) =>
        row.tenant_id === eqValue(query, 'tenant_id') &&
        row.namespace === eqValue(query, 'namespace') &&
        row.record_id === eqValue(query, 'record_id') &&
        String(row.version) === eqValue(query, 'version'));
      if (index < 0) return { status: 200, body: [] };
      const body = request.body as { version: number; payload: unknown };
      const updated = { ...rows[index]!, version: body.version, payload: structuredClone(body.payload) };
      rows[index] = updated;
      return { status: 200, body: [{ ...updated, payload: structuredClone(updated.payload) }] };
    },
  };
  const adapter = createSupabaseStateAdapter({ transport });
  assert.equal(await adapter.get('tenant-a', 'runtime', 'state-1'), null);
  const created = await adapter.save({ tenantId: 'tenant-a', namespace: 'runtime', id: 'state-1', payload: { count: 1 } }, null);
  assert.deepEqual(created, { tenantId: 'tenant-a', namespace: 'runtime', id: 'state-1', version: 1, payload: { count: 1 } });
  assert.deepEqual(await adapter.get('tenant-a', 'runtime', 'state-1'), created);
  assert.equal(await adapter.get('tenant-b', 'runtime', 'state-1'), null);
  const updated = await adapter.save({ tenantId: 'tenant-a', namespace: 'runtime', id: 'state-1', payload: { count: 2 } }, 1);
  assert.equal(updated.version, 2);
  assert.deepEqual(updated.payload, { count: 2 });
  await assert.rejects(() => adapter.save({ tenantId: 'tenant-a', namespace: 'runtime', id: 'state-1', payload: { count: 3 } }, 1), StateConflictError);
  await assert.rejects(() => adapter.save({ tenantId: 'tenant-a', namespace: 'runtime', id: 'state-1', payload: { count: 3 } }, null), StateConflictError);
  assert.ok(requests.some((request) => request.method === 'PATCH' && request.prefer === 'return=representation'));
  failNext = true;
  await assert.rejects(() => adapter.get('tenant-a', 'runtime', 'state-1'), (error: Error) => error.message === 'supabase_state_unavailable');
  await assert.rejects(() => adapter.get('', 'runtime', 'state-1'), /required/);
  await assert.rejects(() => adapter.save({ tenantId: 't', namespace: 'n', id: 'i', payload: 1n as never }, null), /JSON-serializable/);
  assert.throws(() => createSupabaseStateAdapter({ transport, table: 'bad table!' }), /invalid supabase state table/);
  const invalidAdapter = createSupabaseStateAdapter({ transport: { async request() { return { status: 200, body: [{ bad: true }] }; } } });
  await assert.rejects(() => invalidAdapter.get('t', 'n', 'i'), /supabase_invalid_state_row/);
});
