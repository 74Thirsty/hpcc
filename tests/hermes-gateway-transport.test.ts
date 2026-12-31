import test from 'node:test';
import assert from 'node:assert/strict';
import { createHermesGatewayTransport } from '../adapters/hermes/gateway-transport.ts';

const requestUrl = (url: RequestInfo | URL): string => typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url;

test('Hermes gateway transport creates, polls, and returns a completed run', async () => {
  const requests: string[] = [];
  let poll = 0;
  const transport = createHermesGatewayTransport({ baseUrl: 'http://127.0.0.1:8642/api', apiKey: 'test', pollIntervalMs: 1, fetchImpl: async (url, init) => {
    const target = requestUrl(url);
    requests.push(`${init?.method ?? 'GET'} ${target}`);
    if (target.endsWith('/v1/runs')) return new Response(JSON.stringify({ run_id: 'run-1' }), { status: 201 });
    if (target.endsWith('/v1/runs/run-1')) return new Response(JSON.stringify(poll++ === 0 ? { status: 'running' } : { status: 'completed', output: 'done', usage: { input_tokens: 3, output_tokens: 2 } }), { status: 200 });
    throw new Error(`unexpected request ${target}`);
  } });
  const result = await transport.runTurn({ authorizationDecisionId: 'd', assignmentId: 'a', positionId: 'ceo', jurisdiction: 'org:all', contextManifestId: 'm', contextDigest: 'h', messages: [{ role: 'user', content: 'hello' }], authorizedCapabilities: [] });
  assert.deepEqual(result, { turnId: 'run-1', status: 'COMPLETED', output: 'done', usage: { inputTokens: 3, outputTokens: 2 } });
  assert.deepEqual(requests, ['POST http://127.0.0.1:8642/v1/runs', 'GET http://127.0.0.1:8642/v1/runs/run-1', 'GET http://127.0.0.1:8642/v1/runs/run-1']);
});

test('Hermes gateway transport stops a run after timeout', async () => {
  const requests: string[] = [];
  const transport = createHermesGatewayTransport({ baseUrl: 'http://127.0.0.1:8642', apiKey: 'test', timeoutMs: 2, pollIntervalMs: 10, fetchImpl: async (url, init) => {
    const target = requestUrl(url);
    requests.push(`${init?.method ?? 'GET'} ${target}`);
    if (target.endsWith('/v1/runs')) return new Response(JSON.stringify({ run_id: 'run-timeout' }), { status: 201 });
    if (target.endsWith('/v1/runs/run-timeout')) return new Response(JSON.stringify({ status: 'running' }), { status: 200 });
    if (target.endsWith('/v1/runs/run-timeout/stop')) return new Response(JSON.stringify({ status: 'stopped' }), { status: 200 });
    throw new Error('unexpected request');
  } });
  await assert.rejects(() => transport.runTurn({ authorizationDecisionId: 'd', assignmentId: 'a', positionId: 'ceo', jurisdiction: 'org:all', contextManifestId: 'm', contextDigest: 'h', messages: [{ role: 'user', content: 'hello' }], authorizedCapabilities: [] }), /timeout/i);
  assert.ok(requests.some((request) => request.startsWith('POST http://127.0.0.1:8642/v1/runs/run-timeout/stop')));
});

test('Hermes gateway health uses /health when /api/health is unavailable', async () => {
  const paths: string[] = [];
  const transport = createHermesGatewayTransport({ baseUrl: 'http://127.0.0.1:8642', apiKey: 'test', fetchImpl: async (url) => {
    const target = requestUrl(url);
    paths.push(target);
    return target.endsWith('/health') && !target.endsWith('/api/health') ? new Response(JSON.stringify({ status: 'ok', version: '1.0' }), { status: 200 }) : new Response('', { status: 404 });
  } });
  assert.deepEqual(await transport.health!(), { ok: true, detail: 'Hermes gateway healthy at /health (1.0)' });
  assert.deepEqual(paths, ['http://127.0.0.1:8642/api/health', 'http://127.0.0.1:8642/health']);
});
