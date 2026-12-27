import { randomUUID } from 'node:crypto';
import type { AdapterAuthorization } from '../contracts.ts';

export interface McpTransportCallRequest {
  serverId: string;
  toolName: string;
  arguments: Record<string, unknown>;
}

export interface McpTransport {
  call(request: McpTransportCallRequest): Promise<{ content?: unknown; isError?: boolean }>;
  listTools?(serverId: string): Promise<unknown[]>;
  health?(serverId: string): Promise<{ ok: boolean; detail?: string }>;
}

export interface McpCallRequest {
  authorization: AdapterAuthorization;
  serverId: string;
  toolName: string;
  arguments: Record<string, unknown>;
}

export interface McpCallResult {
  callId: string;
  serverId: string;
  toolName: string;
  status: 'OK' | 'TOOL_ERROR' | 'FAILED';
  content?: unknown;
  error?: string;
  completedAt: number;
}

export interface McpDiscoveredTool {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpAdapterOptions {
  transport: McpTransport;
  clock?: () => number;
  verifyAuthorization?: (authorization: AdapterAuthorization) => Promise<boolean> | boolean;
}

export interface McpAdapter {
  readonly kind: 'mcp';
  call(request: McpCallRequest): Promise<McpCallResult>;
  discover(serverId: string): Promise<McpDiscoveredTool[]>;
  health(serverId: string): Promise<{ ok: boolean; adapter: 'mcp'; serverId: string; checkedAt: number; detail?: string }>;
}

const MAX_ARGUMENT_BYTES = 256 * 1024;
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const AUTH_KEYS = new Set(['decisionId', 'capability', 'allowed']);
const CALL_KEYS = new Set(['authorization', 'serverId', 'toolName', 'arguments']);

async function authorize(options: McpAdapterOptions, authorization: unknown): Promise<void> {
  if (!record(authorization) || Object.keys(authorization).some((key) => !AUTH_KEYS.has(key)) ||
      !nonEmpty(authorization.decisionId) || !nonEmpty(authorization.capability) ||
      authorization.allowed !== true) {
    throw new Error('authorization_required');
  }
  if (options.verifyAuthorization && !(await options.verifyAuthorization(authorization as unknown as AdapterAuthorization))) {
    throw new Error('authorization_denied');
  }
}

function validateArguments(input: unknown): Record<string, unknown> {
  if (!record(input)) throw new Error('invalid mcp call arguments');
  let serialized: string;
  try {
    serialized = JSON.stringify(input);
  } catch {
    throw new Error('invalid mcp call arguments');
  }
  if (Buffer.byteLength(serialized, 'utf8') > MAX_ARGUMENT_BYTES) throw new Error('mcp call arguments too large');
  return structuredClone(input);
}

/**
 * Replaceable MCP transport adapter. Every call carries an HPCC authorization
 * decision reference; discovery never grants authority and credentials live
 * only in the injected transport.
 */
export function createMcpAdapter(options: McpAdapterOptions): McpAdapter {
  if (!options?.transport || typeof options.transport.call !== 'function') {
    throw new Error('mcp adapter requires an injected transport');
  }
  const clock = options.clock ?? (() => Date.now());
  return {
    kind: 'mcp',
    async call(request) {
      if (!record(request) || Object.keys(request).some((key) => !CALL_KEYS.has(key))) {
        throw new Error('invalid mcp call request');
      }
      await authorize(options, request.authorization);
      if (!nonEmpty(request.serverId) || !nonEmpty(request.toolName)) throw new Error('invalid mcp server or tool');
      const args = validateArguments(request.arguments);
      let raw: unknown;
      try {
        raw = await options.transport.call({ serverId: request.serverId, toolName: request.toolName, arguments: args });
      } catch {
        return {
          callId: randomUUID(), serverId: request.serverId, toolName: request.toolName,
          status: 'FAILED', error: 'mcp_call_failed', completedAt: clock(),
        };
      }
      if (!record(raw)) {
        return {
          callId: randomUUID(), serverId: request.serverId, toolName: request.toolName,
          status: 'FAILED', error: 'mcp_invalid_response', completedAt: clock(),
        };
      }
      if (raw.isError === true) {
        return {
          callId: randomUUID(), serverId: request.serverId, toolName: request.toolName,
          status: 'TOOL_ERROR', error: 'mcp_tool_error', completedAt: clock(),
        };
      }
      if (raw.isError !== undefined && typeof raw.isError !== 'boolean') {
        return {
          callId: randomUUID(), serverId: request.serverId, toolName: request.toolName,
          status: 'FAILED', error: 'mcp_invalid_response', completedAt: clock(),
        };
      }
      return {
        callId: randomUUID(), serverId: request.serverId, toolName: request.toolName,
        status: 'OK',
        ...(raw.content === undefined ? {} : { content: structuredClone(raw.content) }),
        completedAt: clock(),
      };
    },
    async discover(serverId) {
      if (!nonEmpty(serverId)) throw new Error('mcp server id is required');
      if (typeof options.transport.listTools !== 'function') throw new Error('mcp discovery unavailable');
      let raw: unknown;
      try {
        raw = await options.transport.listTools(serverId);
      } catch {
        throw new Error('mcp_discovery_failed');
      }
      if (!Array.isArray(raw)) throw new Error('mcp_invalid_discovery_response');
      return raw.map((tool) => {
        if (!record(tool) || !nonEmpty(tool.name) || !nonEmpty(tool.description) ||
            (tool.inputSchema !== undefined && !record(tool.inputSchema))) {
          throw new Error('mcp_invalid_discovery_response');
        }
        return {
          name: tool.name,
          description: tool.description,
          ...(tool.inputSchema === undefined ? {} : { inputSchema: structuredClone(tool.inputSchema) }),
        };
      }).sort((left, right) => left.name.localeCompare(right.name));
    },
    async health(serverId) {
      const checkedAt = clock();
      if (!nonEmpty(serverId)) throw new Error('mcp server id is required');
      if (typeof options.transport.health !== 'function') {
        return { ok: false, adapter: 'mcp', serverId, checkedAt, detail: 'health_check_unavailable' };
      }
      try {
        const result = await options.transport.health(serverId);
        return {
          ok: result?.ok === true, adapter: 'mcp', serverId, checkedAt,
          ...(typeof result?.detail === 'string' && result.detail.trim() ? { detail: result.detail.slice(0, 200) } : {}),
        };
      } catch {
        return { ok: false, adapter: 'mcp', serverId, checkedAt, detail: 'health_check_failed' };
      }
    },
  };
}
