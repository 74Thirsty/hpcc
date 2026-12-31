import { randomUUID } from 'node:crypto';
import type { AdapterAuthorization } from '../contracts.ts';

export type ProviderMessageRole = 'system' | 'user' | 'assistant';

export interface ProviderMessage {
  role: ProviderMessageRole;
  content: string;
}

export interface ProviderTransportRequest {
  authorizationDecisionId: string;
  modelId: string;
  providerId: string;
  messages: ProviderMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  correlationId?: string;
}

export interface ProviderTransport {
  complete(request: ProviderTransportRequest): Promise<{
    responseId?: string;
    content: string;
    usage?: { inputTokens?: number; outputTokens?: number };
  }>;
  health?(providerId: string): Promise<{ ok: boolean; detail?: string }>;
}

export interface ModelInferenceRequest {
  authorization: AdapterAuthorization;
  modelId: string;
  providerId: string;
  messages: readonly ProviderMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  correlationId?: string;
  timeoutMs?: number;
}

export interface ModelInferenceResult {
  responseId: string;
  modelId: string;
  providerId: string;
  status: 'COMPLETED' | 'FAILED';
  content?: string;
  usage: { inputTokens: number; outputTokens: number };
  completedAt: number;
  error?: string;
}

export interface ProviderAdapterOptions {
  transport: ProviderTransport;
  clock?: () => number;
  verifyAuthorization?: (authorization: AdapterAuthorization) => Promise<boolean> | boolean;
}

export interface ProviderAdapter {
  readonly kind: 'model_inference';
  complete(request: ModelInferenceRequest): Promise<ModelInferenceResult>;
  health(providerId: string): Promise<{ ok: boolean; adapter: 'model_inference'; providerId: string; checkedAt: number; detail?: string }>;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const AUTH_KEYS = new Set(['decisionId', 'capability', 'allowed']);
const REQUEST_KEYS = new Set([
  'authorization', 'modelId', 'providerId', 'messages', 'maxOutputTokens', 'temperature', 'correlationId', 'timeoutMs',
]);
const ROLES = new Set<ProviderMessageRole>(['system', 'user', 'assistant']);

function tokenCount(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

async function authorize(options: ProviderAdapterOptions, authorization: unknown): Promise<void> {
  if (!record(authorization) || Object.keys(authorization).some((key) => !AUTH_KEYS.has(key)) ||
      !nonEmpty(authorization.decisionId) || authorization.capability !== 'model:invoke' ||
      authorization.allowed !== true) {
    throw new Error('authorization_required');
  }
  if (options.verifyAuthorization && !(await options.verifyAuthorization(authorization as unknown as AdapterAuthorization))) {
    throw new Error('authorization_denied');
  }
}

function validateRequest(request: unknown): asserts request is ModelInferenceRequest {
  if (!record(request) || Object.keys(request).some((key) => !REQUEST_KEYS.has(key))) {
    throw new Error('invalid model inference request');
  }
  const item = request as Partial<ModelInferenceRequest>;
  if (!nonEmpty(item.modelId) || !nonEmpty(item.providerId) ||
      !Array.isArray(item.messages) || item.messages.length === 0 || item.messages.length > 200 ||
      item.messages.some((message) => !record(message) || Object.keys(message).some((key) => !['role', 'content'].includes(key)) ||
        !ROLES.has(message.role as ProviderMessageRole) || !nonEmpty(message.content)) ||
      (item.maxOutputTokens !== undefined && (!Number.isSafeInteger(item.maxOutputTokens) || item.maxOutputTokens < 1)) ||
      (item.temperature !== undefined && (typeof item.temperature !== 'number' || !Number.isFinite(item.temperature) || item.temperature < 0 || item.temperature > 2)) ||
      (item.correlationId !== undefined && !nonEmpty(item.correlationId)) ||
      (item.timeoutMs !== undefined && (typeof item.timeoutMs !== 'number' || !Number.isFinite(item.timeoutMs) || item.timeoutMs < 1))) {
    throw new Error('invalid model inference request');
  }
}

/**
 * Provider-neutral model inference adapter. Credentials and network transport
 * are injected externally; raw credentials are rejected in request payloads.
 * Model output is untrusted content and never authorizes further actions.
 */
export function createProviderAdapter(options: ProviderAdapterOptions): ProviderAdapter {
  if (!options?.transport || typeof options.transport.complete !== 'function') {
    throw new Error('provider adapter requires an injected transport');
  }
  const clock = options.clock ?? (() => Date.now());
  const failure = (request: ModelInferenceRequest, error: string): ModelInferenceResult => ({
    responseId: randomUUID(),
    modelId: request.modelId,
    providerId: request.providerId,
    status: 'FAILED',
    usage: { inputTokens: 0, outputTokens: 0 },
    completedAt: clock(),
    error,
  });
  return {
    kind: 'model_inference',
    async complete(request) {
      validateRequest(request);
      await authorize(options, request.authorization);
      const transportRequest: ProviderTransportRequest = {
        authorizationDecisionId: request.authorization.decisionId,
        modelId: request.modelId,
        providerId: request.providerId,
        messages: request.messages.map((message) => ({ role: message.role, content: message.content })),
        ...(request.maxOutputTokens === undefined ? {} : { maxOutputTokens: request.maxOutputTokens }),
        ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
        ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      let raw: unknown;
      try {
        if (request.timeoutMs === undefined) {
          raw = await options.transport.complete(transportRequest);
        } else {
          raw = await Promise.race([
            options.transport.complete(transportRequest),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error('timeout')), request.timeoutMs);
            }),
          ]);
        }
      } catch (error) {
        return failure(request, error instanceof Error && error.message === 'timeout' ? 'provider_timeout' : 'provider_request_failed');
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
      if (!record(raw) || typeof raw.content !== 'string') return failure(request, 'provider_invalid_response');
      const inputTokens = tokenCount(raw.usage && record(raw.usage) ? raw.usage.inputTokens : undefined);
      const outputTokens = tokenCount(raw.usage && record(raw.usage) ? raw.usage.outputTokens : undefined);
      return {
        responseId: nonEmpty(raw.responseId) ? raw.responseId : randomUUID(),
        modelId: request.modelId,
        providerId: request.providerId,
        status: 'COMPLETED',
        content: raw.content,
        usage: { inputTokens, outputTokens },
        completedAt: clock(),
      };
    },
    async health(providerId) {
      const checkedAt = clock();
      if (!nonEmpty(providerId)) throw new Error('provider id is required');
      if (typeof options.transport.health !== 'function') {
        return { ok: false, adapter: 'model_inference', providerId, checkedAt, detail: 'health_check_unavailable' };
      }
      try {
        const result = await options.transport.health(providerId);
        return {
          ok: result?.ok === true, adapter: 'model_inference', providerId, checkedAt,
          ...(typeof result?.detail === 'string' && result.detail.trim() ? { detail: result.detail.slice(0, 200) } : {}),
        };
      } catch {
        return { ok: false, adapter: 'model_inference', providerId, checkedAt, detail: 'health_check_failed' };
      }
    },
  };
}
