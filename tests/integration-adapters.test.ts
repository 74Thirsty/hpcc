import test from 'node:test';
import assert from 'node:assert/strict';
import { createMcpHttpTransport } from '../adapters/integrations/mcp-http.ts';
import { createBrokerageMcpAdapter, DEFAULT_BROKERAGE_TOOL_MAP, parseBrokerageToolMap } from '../adapters/integrations/brokerage.ts';
import { createMcpAdapter, type McpCallRequest } from '../adapters/mcp/adapter.ts';

test('HTTPS MCP transport handles JSON-RPC tool discovery and calls without exposing authorization', async () => {
  const requests: Array<Record<string, unknown>> = [];
  const transport = createMcpHttpTransport({ endpoint: 'https://broker.example/mcp', authorization: () => 'test-token',
    fetchImpl: async (_input, init) => {
      requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      const method = requests.at(-1)?.method;
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: '1', result: method === 'tools/list'
        ? { tools: [{ name: 'get_accounts', description: 'accounts' }] }
        : { structuredContent: { ok: true } } }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.deepEqual(await transport.listTools?.('robinhood-trading'), [{ name: 'get_accounts', description: 'accounts' }]);
  assert.deepEqual(await transport.call({ serverId: 'robinhood-trading', toolName: 'get_accounts', arguments: {} }), { content: { ok: true }, isError: false });
  assert.equal(JSON.stringify(requests).includes('test-token'), false);
});

test('brokerage MCP adapter routes read and controlled execution operations through the canonical MCP boundary', async () => {
  const calls: string[] = [];
  const mcp = createMcpAdapter({ transport: { async call(request) { calls.push(request.toolName); return { content: { status: 'ACCEPTED' } }; } } });
  const tools = { accounts: 'get_accounts', portfolio: 'get_portfolio', positions: 'get_positions', orders: 'get_orders', transactions: 'get_transactions', preview: 'preview_order', submit: 'submit_order', cancel: 'cancel_order' };
  const adapter = createBrokerageMcpAdapter({ mcp, serverId: 'broker', tools, authorize: async (capability) => ({ decisionId: `decision-${capability}`, capability, allowed: true }) });
  const snapshot = await adapter.readSnapshot('acct');
  assert.equal(snapshot.retrievedAt > 0, true);
  const order = { tenantId: 't', orderId: 'o', accountId: 'acct', assignmentId: 'a', strategyId: 's', instrument: 'AAPL', direction: 'LONG', orderType: 'LIMIT', quantity: 1, referencePrice: 100, status: 'CREATED', idempotencyKey: 'i', requestDigest: 'd', reservedAmount: 100, filledQuantity: 0, averageFillPrice: null, totalFees: 0, fills: [], transitions: [], createdAt: 1, updatedAt: 1, version: 1, simulated: true, liveExecution: false, executionAuthorized: false } as never;
  assert.equal((await adapter.submit(order)).status, 'ACCEPTED');
  assert.deepEqual(calls, ['get_accounts', 'get_portfolio', 'get_positions', 'get_orders', 'get_transactions', 'submit_order']);
});

test('brokerage tool maps are strict and preserve configured external tool names', () => {
  assert.deepEqual(parseBrokerageToolMap(DEFAULT_BROKERAGE_TOOL_MAP), DEFAULT_BROKERAGE_TOOL_MAP);
  assert.equal(parseBrokerageToolMap({ ...DEFAULT_BROKERAGE_TOOL_MAP, submit: 'sandbox_submit' }).submit, 'sandbox_submit');
  assert.throws(() => parseBrokerageToolMap({ ...DEFAULT_BROKERAGE_TOOL_MAP, cancel: '' }), /cancel/);
  assert.throws(() => parseBrokerageToolMap({ ...DEFAULT_BROKERAGE_TOOL_MAP, accounts: undefined }), /accounts/);
});
