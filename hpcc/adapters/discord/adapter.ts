import type { AdapterAuthorization } from '../contracts.ts';

export type { AdapterAuthorization } from '../contracts.ts';

export interface DiscordTransportRequest {
  channelId: string;
  content: string;
  correlationId?: string;
}

export interface DiscordTransport {
  send(request: DiscordTransportRequest): Promise<{ messageId: string }>;
  health?(): Promise<{ ok: boolean; detail?: string }>;
}

export interface DiscordSendRequest {
  authorization: AdapterAuthorization;
  channelId: string;
  content: string;
  correlationId?: string;
}

export interface DiscordMessage {
  id: string;
  channelId: string;
  content: string;
  sentAt: number;
  correlationId?: string;
}

export interface DiscordAdapterOptions {
  transport: DiscordTransport;
  clock?: () => number;
  verifyAuthorization?: (authorization: AdapterAuthorization) => Promise<boolean> | boolean;
}

export interface DiscordAdapter {
  readonly kind: 'discord';
  send(request: DiscordSendRequest): Promise<DiscordMessage>;
  health(): Promise<{ ok: boolean; adapter: 'discord'; checkedAt: number; detail?: string }>;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const SEND_KEYS = new Set(['authorization', 'channelId', 'content', 'correlationId']);
const AUTH_KEYS = new Set(['decisionId', 'capability', 'allowed']);

async function authorize(options: DiscordAdapterOptions, authorization: unknown): Promise<void> {
  if (!record(authorization) || Object.keys(authorization).some((key) => !AUTH_KEYS.has(key)) ||
      !nonEmpty(authorization.decisionId) || authorization.capability !== 'communication:send' ||
      authorization.allowed !== true) {
    throw new Error('authorization_required');
  }
  if (options.verifyAuthorization && !(await options.verifyAuthorization(authorization as unknown as AdapterAuthorization))) {
    throw new Error('authorization_denied');
  }
}

/**
 * Replaceable communication adapter contract. Transport connectivity and
 * credentials are injected outside HPCC; this adapter only formats/validates
 * authorized outbound notifications and never treats Discord as authority.
 */
export function createDiscordAdapter(options: DiscordAdapterOptions): DiscordAdapter {
  if (!options?.transport || typeof options.transport.send !== 'function') {
    throw new Error('discord adapter requires an injected transport');
  }
  const clock = options.clock ?? (() => Date.now());
  return {
    kind: 'discord',
    async send(request) {
      if (!record(request) || Object.keys(request).some((key) => !SEND_KEYS.has(key))) {
        throw new Error('invalid discord message request');
      }
      await authorize(options, request.authorization);
      if (!nonEmpty(request.channelId) || !nonEmpty(request.content) || request.content.length > 2000) {
        throw new Error('invalid discord message content or channel');
      }
      if (request.correlationId !== undefined && !nonEmpty(request.correlationId)) {
        throw new Error('invalid discord correlation id');
      }
      let receipt: unknown;
      try {
        receipt = await options.transport.send({
          channelId: request.channelId,
          content: request.content,
          ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
        });
      } catch {
        throw new Error('discord_delivery_failed');
      }
      if (!record(receipt) || !nonEmpty(receipt.messageId)) throw new Error('discord_invalid_receipt');
      return {
        id: receipt.messageId,
        channelId: request.channelId,
        content: request.content,
        sentAt: clock(),
        ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
      };
    },
    async health() {
      const checkedAt = clock();
      if (typeof options.transport.health !== 'function') {
        return { ok: false, adapter: 'discord', checkedAt, detail: 'health_check_unavailable' };
      }
      try {
        const result = await options.transport.health();
        return {
          ok: result?.ok === true,
          adapter: 'discord',
          checkedAt,
          ...(typeof result?.detail === 'string' && result.detail.trim() ? { detail: result.detail.slice(0, 200) } : {}),
        };
      } catch {
        return { ok: false, adapter: 'discord', checkedAt, detail: 'health_check_failed' };
      }
    },
  };
}
