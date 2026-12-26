import test from 'node:test';
import assert from 'node:assert/strict';
import { createMcpRegistry } from '../core/resources/mcp.ts';
import type { McpServerDefinition, McpToolDefinition } from '../core/resources/mcp.ts';

const server: McpServerDefinition = {
  id: 'mcp:prices', purpose: 'Market quotes', connection: { method: 'https', endpoint: 'https://mcp.example.test' },
  authentication: { required: true, method: 'oauth' }, available: true, health: 'HEALTHY', verification: 'TEST_VERIFIED',
  rateLimit: { requestsPerMinute: 30 }, cost: { unit: 'request', amount: 0 }, version: 1,
};
const tool: McpToolDefinition = {
  id: 'mcp:prices::quote', serverId: server.id, name: 'quote', description: 'Read a quote',
  inputSchema: { type: 'object', properties: { symbol: { type: 'string' } }, required: ['symbol'] },
  outputSchema: { type: 'object', properties: { price: { type: 'number' } } }, operationalCapabilities: ['market-data.read'],
  allowedPositionIds: ['market-scout'], classification: 'READ', sideEffects: [], version: 1,
};

test('discovers only healthy verified tools in the requested position scope', () => {
  const registry = createMcpRegistry([server], [tool]);
  assert.deepEqual(registry.discover({ positionId: 'market-scout', capabilities: ['market-data.read'] }).map((item) => item.id), [tool.id]);
  assert.deepEqual(registry.discover({ positionId: 'trader', capabilities: ['market-data.read'] }), []);
});

test('keeps unavailable or unverified servers visible in inventory but not discoverable for use', () => {
  const registry = createMcpRegistry([{ ...server, verification: 'UNVERIFIED' }], [tool]);
  assert.equal(registry.listServers().length, 1);
  assert.deepEqual(registry.discover({ positionId: 'market-scout', capabilities: ['market-data.read'] }), []);
});

test('rejects embedded credentials and duplicate or orphaned tool records', () => {
  assert.throws(() => createMcpRegistry([{ ...server, connection: { method: 'https', endpoint: 'https://u:p@mcp.example.test' } }], [tool]), /credentials must not appear/i);
  assert.throws(() => createMcpRegistry([server, server], [tool]), /duplicate mcp server/i);
  assert.throws(() => createMcpRegistry([server], [{ ...tool, serverId: 'missing' }]), /unknown server/i);
});

test('rejects credential-like URL query parameters and undeclared secret fields', () => {
  assert.throws(() => createMcpRegistry([{ ...server, connection: { method: 'https', endpoint: 'https://mcp.example.test/connect?api_key=secret' } }], [tool]), /credentials must not appear/i);
  assert.throws(() => createMcpRegistry([{ ...server, authentication: { required: true, method: 'oauth', token: 'secret' } as never }], [tool]), /credentials must not appear/i);
});
