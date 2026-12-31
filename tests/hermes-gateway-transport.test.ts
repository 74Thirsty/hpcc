import test from 'node:test';
import assert from 'node:assert/strict';
import { createHermesGatewayTransport } from '../adapters/hermes/gateway-transport.ts';

const requestUrl = (url: RequestInfo | URL): string => typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url;

test('Hermes gateway transport creates, polls, and returns a completed run', async () => {
  const requests: string[] = [];
  let poll = 0;
  const transport = createHermesGatewayTransport({ baseUrl: 'http://127.0.0.1:9121/api', apiKey: 'test', pollIntervalMs: 1, fetchImpl: async (url, init) => {
    const target = requestUrl(url);
    requests.push(`${init?.method ?? 'GET'} ${target}`);
    if (target.endsWith('/v1/runs')) return new Response(JSON.stringify({ run_id: 'run-1' }), { status: 201 });
    if (target.endsWith('/v1/runs/run-1')) return new Response(JSON.stringify(poll++ === 0 ? { status: 'running' } : { status: 'completed', output: 'done', usage: { input_tokens: 3, output_tokens: 2 } }), { status: 200 });
    throw new Error(`unexpected request ${target}`);
  } });
  const result = await transport.runTurn({ authorizationDecisionId: 'd', assignmentId: 'a', positionId: 'ceo', jurisdiction: 'org:all', contextManifestId: 'm', contextDigest: 'h', messages: [{ role: 'user', content: 'hello' }], authorizedCapabilities: [] });
  assert.deepEqual(result, { turnId: 'run-1', status: 'COMPLETED', output: 'done', usage: { inputTokens: 3, outputTokens: 2 } });
  assert.deepEqual(requests, ['POST http://127.0.0.1:9121/api/v1/runs', 'GET http://127.0.0.1:9121/api/v1/runs/run-1', 'GET http://127.0.0.1:9121/api/v1/runs/run-1']);
});

test('Hermes gateway transport stops a run after a post-create transport failure', async () => {
  const requests: string[] = [];
  let polls = 0;
  const transport = createHermesGatewayTransport({ baseUrl: 'http://127.0.0.1:9121', apiKey: 'test', pollIntervalMs: 1, fetchImpl: async (url, init) => {
    const target = requestUrl(url);
    requests.push(`${init?.method ?? 'GET'} ${target}`);
    if (target.endsWith('/v1/runs')) return new Response(JSON.stringify({ run_id: 'run-timeout' }), { status: 201 });
    if (target.endsWith('/v1/runs/run-timeout') && polls++ === 0) return new Response(JSON.stringify({ status: 'running' }), { status: 200 });
    if (target.endsWith('/v1/runs/run-timeout/stop')) return new Response(JSON.stringify({ status: 'stopped' }), { status: 200 });
    throw new Error('unexpected request');
  } });
  await assert.rejects(() => transport.runTurn({ authorizationDecisionId: 'd', assignmentId: 'a', positionId: 'ceo', jurisdiction: 'org:all', contextManifestId: 'm', contextDigest: 'h', messages: [{ role: 'user', content: 'hello' }], authorizedCapabilities: [] }), /unexpected request/i);
  assert.ok(requests.some((request) => request.startsWith('POST http://127.0.0.1:9121/v1/runs/run-timeout/stop')));
});

test('Hermes gateway transport allows concurrent assignments with distinct idempotency keys', async () => {
  const keys: string[] = [];
  const transport = createHermesGatewayTransport({ baseUrl: 'http://127.0.0.1:9121', apiKey: 'test', pollIntervalMs: 1, fetchImpl: async (url, init) => {
    const target = requestUrl(url);
    if (target.endsWith('/v1/runs')) {
      keys.push(new Headers(init?.headers).get('Idempotency-Key') ?? '');
      const key = keys.at(-1);
      return new Response(JSON.stringify({ run_id: `run-${key}` }), { status: 202 });
    }
    return new Response(JSON.stringify({ status: 'completed', output: 'done' }), { status: 200 });
  } });
  const request = (assignmentId: string) => transport.runTurn({ authorizationDecisionId: 'd', assignmentId, positionId: 'ceo', jurisdiction: 'org:all', contextManifestId: 'm', contextDigest: 'h', correlationId: `correlation-${assignmentId}`, messages: [{ role: 'user', content: assignmentId }], authorizedCapabilities: [] });
  const results = await Promise.all([request('a-1'), request('a-2')]);
  assert.deepEqual(results.map((result) => result.status), ['COMPLETED', 'COMPLETED']);
  assert.deepEqual(keys.sort(), ['correlation-a-1', 'correlation-a-2']);
});

test('Hermes gateway health uses /health when /api/health is unavailable', async () => {
  const paths: string[] = [];
  const transport = createHermesGatewayTransport({ baseUrl: 'http://127.0.0.1:9121', apiKey: 'test', fetchImpl: async (url) => {
    const target = requestUrl(url);
    paths.push(target);
    return target.endsWith('/health') && !target.endsWith('/api/health') ? new Response(JSON.stringify({ status: 'ok', version: '1.0' }), { status: 200 }) : new Response('', { status: 404 });
  } });
  assert.deepEqual(await transport.health!(), { ok: true, detail: 'Hermes gateway healthy at /health (1.0)' });
  assert.deepEqual(paths, ['http://127.0.0.1:9121/api/health', 'http://127.0.0.1:9121/health']);
});

test('Hermes gateway transport preserves the /api base and maps the dashboard root', async () => {
  const paths: string[] = [];
  const transport = createHermesGatewayTransport({ baseUrl: 'http://127.0.0.1:9119', apiKey: 'test', fetchImpl: async (url) => {
    const target = requestUrl(url);
    paths.push(target);
    return target.endsWith('/health') ? new Response(JSON.stringify({ status: 'ok' }), { status: 200 }) : new Response('', { status: 404 });
  } });
  assert.deepEqual(await transport.health!(), { ok: true, detail: 'Hermes gateway healthy at /health' });
  assert.deepEqual(paths, ['http://127.0.0.1:9119/api/health']);
});

test('Hermes gateway transport routes a position through the multiplexed /p/{profile}/v1 base', async () => {
  const paths: string[] = [];
  let poll = false;
  const transport = createHermesGatewayTransport({
    baseUrl: 'http://127.0.0.1:9121',
    profileBaseUrlTemplate: 'http://127.0.0.1:9121/p/{profile}/v1',
    apiKey: 'test',
    pollIntervalMs: 1,
    fetchImpl: async (url, init) => {
      const target = requestUrl(url);
      paths.push(`${init?.method ?? 'GET'} ${target}`);
      if (target.endsWith('/p/ceo/v1/runs')) return new Response(JSON.stringify({ run_id: 'run-profile' }), { status: 202 });
      if (target.endsWith('/p/ceo/v1/runs/run-profile')) return new Response(JSON.stringify(poll ? { status: 'completed', output: 'ok' } : (poll = true, { status: 'running' })), { status: 200 });
      throw new Error(`unexpected request ${target}`);
    },
  });
  const result = await transport.runTurn({ authorizationDecisionId: 'd', assignmentId: 'a', positionId: 'ceo', jurisdiction: 'org:all', contextManifestId: 'm', contextDigest: 'h', messages: [{ role: 'user', content: 'hello' }], authorizedCapabilities: [] });
  assert.equal(result.status, 'COMPLETED');
  assert.deepEqual(paths, ['POST http://127.0.0.1:9121/p/ceo/v1/runs', 'GET http://127.0.0.1:9121/p/ceo/v1/runs/run-profile', 'GET http://127.0.0.1:9121/p/ceo/v1/runs/run-profile']);
});
