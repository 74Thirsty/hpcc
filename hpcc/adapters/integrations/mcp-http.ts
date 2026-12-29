import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { McpTransport, McpTransportCallRequest } from '../mcp/adapter.ts';

export interface McpHttpTransportOptions {
  endpoint: string;
  authorization?: () => Promise<string | undefined> | string | undefined;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Reads an existing owner-managed OAuth store at call time; never copies or logs the token. */
export function createFileTokenProvider(path: string, serverId: string): () => Promise<string | undefined> {
  if (!path.trim() || !serverId.trim()) throw new Error('MCP token file and server id are required');
  return async () => {
    try {
      const parsed = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
      const entry = (parsed[serverId] as Record<string, unknown> | undefined) ?? parsed;
      const token = entry?.accessToken ?? entry?.access_token ?? entry?.token;
      return typeof token === 'string' && token.trim() ? token : undefined;
    } catch { return undefined; }
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function responseBody(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  const candidates = text.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).filter(Boolean);
  for (const candidate of [text, ...candidates].reverse()) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (object(parsed)) return parsed;
    } catch { /* try the next JSON/SSE frame */ }
  }
  throw new Error('mcp_invalid_http_response');
}

export function createMcpHttpTransport(options: McpHttpTransportOptions): McpTransport {
  if (!options || typeof options.endpoint !== 'string' || options.endpoint.trim() === '') throw new Error('mcp http endpoint is required');
  const endpoint = new URL(options.endpoint);
  if (endpoint.protocol !== 'https:') throw new Error('mcp http endpoint must use HTTPS');
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 30_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw new Error('mcp http timeout must be positive');
  let sessionId: string | undefined;
  let initialized = false;

  async function request(method: string, params: Record<string, unknown>, notification = false): Promise<Record<string, unknown>> {
    const token = await options.authorization?.();
    const headers: Record<string, string> = { accept: 'application/json, text/event-stream', 'content-type': 'application/json', 'MCP-Protocol-Version': '2025-06-18', 'user-agent': 'hpcc/0.1.0' };
    if (token) headers.authorization = `Bearer ${token}`;
    if (sessionId) headers['MCP-Session-Id'] = sessionId;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(endpoint, { method: 'POST', headers, signal: controller.signal,
        body: JSON.stringify(notification
          ? { jsonrpc: '2.0', method, params }
          : { jsonrpc: '2.0', id: randomUUID(), method, params }) });
      if (!response.ok) throw new Error(`mcp_http_status_${response.status}`);
      const returnedSessionId = response.headers.get('MCP-Session-Id') ?? response.headers.get('mcp-session-id');
      if (returnedSessionId) sessionId = returnedSessionId;
      if (notification || response.status === 202) return {};
      const body = await responseBody(response);
      if (body.error) throw new Error('mcp_remote_error');
      return object(body.result) ? body.result : body;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('mcp_')) throw error;
      throw new Error('mcp_http_unavailable');
    } finally { clearTimeout(timer); }
  }

  async function ensureInitialized(): Promise<void> {
    if (initialized) return;
    await request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'hpcc', version: '0.1.0' },
    });
    await request('notifications/initialized', {}, true);
    initialized = true;
  }

  return {
    async call(input: McpTransportCallRequest) {
      await ensureInitialized();
      const result = await request('tools/call', { name: input.toolName, arguments: input.arguments });
      return { content: result.structuredContent ?? result.content ?? result, isError: result.isError === true };
    },
    async listTools(serverId: string) {
      void serverId;
      await ensureInitialized();
      const result = await request('tools/list', {});
      return Array.isArray(result.tools) ? result.tools : [];
    },
    async health(serverId: string) {
      try { await ensureInitialized(); await request('tools/list', {}); return { ok: true, detail: `mcp server ${serverId} responded` }; }
      catch (error) { return { ok: false, detail: error instanceof Error ? error.message : 'mcp health failed' }; }
    },
  };
}
