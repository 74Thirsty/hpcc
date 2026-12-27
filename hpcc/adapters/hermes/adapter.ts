import { randomUUID } from 'node:crypto';
import type { AdapterAuthorization } from '../contracts.ts';

export interface HermesMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface HermesTransportRequest {
  authorizationDecisionId: string;
  assignmentId: string;
  positionId: string;
  jurisdiction: string;
  contextManifestId: string;
  contextDigest: string;
  messages: HermesMessage[];
  authorizedCapabilities: string[];
  maxTurns?: number;
  correlationId?: string;
}

export interface HermesRawTurn {
  turnId?: string;
  status?: 'COMPLETED' | 'FAILED';
  output?: string;
  requestedCapabilities?: string[];
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface HermesTransport {
  runTurn(request: HermesTransportRequest): Promise<HermesRawTurn>;
  health?(): Promise<{ ok: boolean; detail?: string }>;
}

export interface HermesTurnRequest {
  authorization: AdapterAuthorization;
  assignmentId: string;
  positionId: string;
  jurisdiction: string;
  contextManifestId: string;
  contextDigest: string;
  messages: readonly HermesMessage[];
  authorizedCapabilities: readonly string[];
  maxTurns?: number;
  correlationId?: string;
  timeoutMs?: number;
}

export interface HermesTurnResult {
  turnId: string;
  status: 'COMPLETED' | 'FAILED' | 'TIMEOUT';
  output?: string;
  /** Requests are surfaced for fresh HPCC authorization; they are never granted by the adapter. */
  pendingCapabilityRequests: string[];
  usage: { inputTokens: number; outputTokens: number };
  completedAt: number;
  error?: string;
}

export interface HermesAdapterOptions {
  transport: HermesTransport;
  clock?: () => number;
  verifyAuthorization?: (authorization: AdapterAuthorization) => Promise<boolean> | boolean;
}

export interface HermesAdapter {
  readonly kind: 'hermes';
  runTurn(request: HermesTurnRequest): Promise<HermesTurnResult>;
  health(): Promise<{ ok: boolean; adapter: 'hermes'; checkedAt: number; detail?: string }>;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);
const REQUEST_KEYS = new Set([
  'authorization', 'assignmentId', 'positionId', 'jurisdiction', 'contextManifestId',
  'contextDigest', 'messages', 'authorizedCapabilities', 'maxTurns', 'correlationId', 'timeoutMs',
]);
const AUTH_KEYS = new Set(['decisionId', 'capability', 'allowed']);
const ROLES = new Set(['system', 'user', 'assistant']);

function tokenCount(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function usageOf(raw: Record<string, unknown>): { inputTokens: number; outputTokens: number } {
  const usage = raw.usage;
  return record(usage)
    ? { inputTokens: tokenCount(usage.inputTokens), outputTokens: tokenCount(usage.outputTokens) }
    : { inputTokens: 0, outputTokens: 0 };
}

async function authorize(options: HermesAdapterOptions, authorization: unknown): Promise<void> {
  if (!record(authorization) || Object.keys(authorization).some((key) => !AUTH_KEYS.has(key)) ||
      !nonEmpty(authorization.decisionId) || authorization.capability !== 'agent:run' ||
      authorization.allowed !== true) {
    throw new Error('authorization_required');
  }
  if (options.verifyAuthorization && !(await options.verifyAuthorization(authorization as unknown as AdapterAuthorization))) {
    throw new Error('authorization_denied');
  }
}

function validateRequest(request: unknown): asserts request is HermesTurnRequest {
  if (!record(request) || Object.keys(request).some((key) => !REQUEST_KEYS.has(key))) {
    throw new Error('invalid hermes turn request');
  }
  const item = request as Partial<HermesTurnRequest>;
  if (!nonEmpty(item.assignmentId) || !nonEmpty(item.positionId) || !nonEmpty(item.jurisdiction) ||
      !nonEmpty(item.contextManifestId) || !nonEmpty(item.contextDigest) ||
      !Array.isArray(item.messages) || item.messages.length === 0 || item.messages.length > 200 ||
      item.messages.some((message) => !record(message) || Object.keys(message).some((key) => !['role', 'content'].includes(key)) ||
        !ROLES.has(message.role as string) || !nonEmpty(message.content)) ||
      !Array.isArray(item.authorizedCapabilities) || !stringArray(item.authorizedCapabilities) ||
      (item.maxTurns !== undefined && (!Number.isSafeInteger(item.maxTurns) || item.maxTurns < 1)) ||
      (item.correlationId !== undefined && !nonEmpty(item.correlationId)) ||
      (item.timeoutMs !== undefined && (!Number.isFinite(item.timeoutMs) || item.timeoutMs < 1))) {
    throw new Error('invalid hermes turn request');
  }
}

/**
 * Replaceable agent-runtime adapter. HPCC-owned identity, context and
 * authorization references must be present before dispatch; capability
 * requests emitted by the runtime are returned as pending and never granted.
 */
export function createHermesAdapter(options: HermesAdapterOptions): HermesAdapter {
  if (!options?.transport || typeof options.transport.runTurn !== 'function') {
    throw new Error('hermes adapter requires an injected transport');
  }
  const clock = options.clock ?? (() => Date.now());
  return {
    kind: 'hermes',
    async runTurn(request) {
      validateRequest(request);
      await authorize(options, request.authorization);
      const transportRequest: HermesTransportRequest = {
        authorizationDecisionId: request.authorization.decisionId,
        assignmentId: request.assignmentId,
        positionId: request.positionId,
        jurisdiction: request.jurisdiction,
        contextManifestId: request.contextManifestId,
        contextDigest: request.contextDigest,
        messages: request.messages.map((message) => ({ role: message.role, content: message.content })),
        authorizedCapabilities: [...request.authorizedCapabilities],
        ...(request.maxTurns === undefined ? {} : { maxTurns: request.maxTurns }),
        ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      let raw: HermesRawTurn;
      try {
        if (request.timeoutMs === undefined) {
          raw = await options.transport.runTurn(transportRequest);
        } else {
          raw = await Promise.race([
            options.transport.runTurn(transportRequest),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error('timeout')), request.timeoutMs);
            }),
          ]);
        }
      } catch (error) {
        const timedOut = error instanceof Error && error.message === 'timeout';
        return {
          turnId: randomUUID(),
          status: timedOut ? 'TIMEOUT' : 'FAILED',
          pendingCapabilityRequests: [],
          usage: { inputTokens: 0, outputTokens: 0 },
          completedAt: clock(),
          error: timedOut ? 'agent_turn_timeout' : 'agent_turn_failed',
        };
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
      if (!record(raw)) {
        return {
          turnId: randomUUID(), status: 'FAILED', pendingCapabilityRequests: [],
          usage: { inputTokens: 0, outputTokens: 0 }, completedAt: clock(), error: 'agent_invalid_response',
        };
      }
      if (raw.status === 'FAILED') {
        return {
          turnId: nonEmpty(raw.turnId) ? raw.turnId : randomUUID(),
          status: 'FAILED',
          pendingCapabilityRequests: [],
          usage: usageOf(raw),
          completedAt: clock(),
          error: 'agent_turn_failed',
        };
      }
      if (raw.output !== undefined && typeof raw.output !== 'string') {
        return {
          turnId: nonEmpty(raw.turnId) ? raw.turnId : randomUUID(),
          status: 'FAILED',
          pendingCapabilityRequests: [],
          usage: usageOf(raw),
          completedAt: clock(),
          error: 'agent_invalid_response',
        };
      }
      const requested = raw.requestedCapabilities === undefined
        ? []
        : Array.isArray(raw.requestedCapabilities) && raw.requestedCapabilities.every(nonEmpty)
          ? [...new Set(raw.requestedCapabilities)].sort()
          : null;
      if (requested === null) {
        return {
          turnId: nonEmpty(raw.turnId) ? raw.turnId : randomUUID(),
          status: 'FAILED',
          pendingCapabilityRequests: [],
          usage: usageOf(raw),
          completedAt: clock(),
          error: 'agent_invalid_response',
        };
      }
      return {
        turnId: nonEmpty(raw.turnId) ? raw.turnId : randomUUID(),
        status: 'COMPLETED',
        ...(raw.output === undefined ? {} : { output: raw.output }),
        pendingCapabilityRequests: requested,
        usage: usageOf(raw),
        completedAt: clock(),
      };
    },
    async health() {
      const checkedAt = clock();
      if (typeof options.transport.health !== 'function') {
        return { ok: false, adapter: 'hermes', checkedAt, detail: 'health_check_unavailable' };
      }
      try {
        const result = await options.transport.health();
        return {
          ok: result?.ok === true,
          adapter: 'hermes',
          checkedAt,
          ...(typeof result?.detail === 'string' && result.detail.trim() ? { detail: result.detail.slice(0, 200) } : {}),
        };
      } catch {
        return { ok: false, adapter: 'hermes', checkedAt, detail: 'health_check_failed' };
      }
    },
  };
}
