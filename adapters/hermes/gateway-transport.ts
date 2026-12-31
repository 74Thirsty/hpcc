import type { HermesRawTurn, HermesTransport, HermesTransportRequest } from './adapter.ts';

export interface HermesGatewayTransportOptions {
  baseUrl: string;
  profileBaseUrlTemplate?: string;
  apiKey: string;
  sessionKey?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  fetchImpl?: typeof fetch;
}

const TERMINAL = new Set(['completed', 'complete', 'failed', 'error', 'cancelled', 'canceled', 'stopped', 'timeout']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function normalizedBaseUrl(value: string): string {
  const parsed = new URL(value.trim());
  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  if (parsed.port === '9119' && (pathname === '/' || pathname === '/chat')) parsed.pathname = '/api';
  else parsed.pathname = pathname;
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString().replace(/\/$/, '');
}

function endpoint(baseUrl: string, path: string): string {
  const relative = baseUrl.endsWith('/v1') && path.startsWith('/v1/') ? path.slice(3) : path;
  return `${baseUrl}${relative}`;
}

function statusOf(value: unknown): string | null {
  return record(value) && nonEmpty(value.status) ? value.status.toLowerCase() : null;
}

function outputOf(value: unknown): string | undefined {
  if (!record(value)) return undefined;
  for (const key of ['output', 'result', 'text', 'summary', 'message']) if (typeof value[key] === 'string') return value[key] as string;
  const nested = record(value.data) ? outputOf(value.data) : record(value.payload) ? outputOf(value.payload) : undefined;
  return nested;
}

function usageOf(value: unknown): { inputTokens?: number; outputTokens?: number } | undefined {
  const source = record(value) ? (record(value.usage) ? value.usage : value) : undefined;
  if (!record(source)) return undefined;
  const inputTokens = Number(source.input_tokens ?? source.inputTokens ?? source.input);
  const outputTokens = Number(source.output_tokens ?? source.outputTokens ?? source.output);
  return Number.isSafeInteger(inputTokens) && inputTokens >= 0 && Number.isSafeInteger(outputTokens) && outputTokens >= 0
    ? { inputTokens, outputTokens } : undefined;
}

async function json(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) return null;
  try { return JSON.parse(text) as unknown; } catch { return { text }; }
}

export function createHermesGatewayTransport(options: HermesGatewayTransportOptions): HermesTransport {
  if (!options || !nonEmpty(options.baseUrl) || !nonEmpty(options.apiKey)) throw new Error('Hermes gateway endpoint and API key are required');
  const baseUrl = normalizedBaseUrl(options.baseUrl);
  const profileTemplate = options.profileBaseUrlTemplate?.trim();
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 600_000;
  const pollIntervalMs = options.pollIntervalMs ?? 500;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || !Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 1) throw new Error('invalid Hermes gateway timing');
  const headers = { Authorization: `Bearer ${options.apiKey}`, Accept: 'application/json', 'Content-Type': 'application/json' };

  const request = async (requestBaseUrl: string, path: string, init: RequestInit = {}): Promise<unknown> => {
    const response = await fetchImpl(endpoint(requestBaseUrl, path), { ...init, headers: { ...headers, ...(options.sessionKey ? { 'X-Hermes-Session-Key': options.sessionKey } : {}), ...(init.headers ?? {}) } });
    const body = await json(response);
    if (!response.ok) throw new Error(`hermes_gateway_http_${response.status}`);
    return body;
  };

  return {
    async runTurn(input: HermesTransportRequest): Promise<HermesRawTurn> {
      const runBaseUrl = profileTemplate
        ? normalizedBaseUrl(profileTemplate.replaceAll('{profile}', encodeURIComponent(input.positionId)))
        : baseUrl;
      const prompt = input.messages.map((message) => `${message.role.toUpperCase()}: ${message.content}`).join('\n\n');
      const created = await request(runBaseUrl, '/v1/runs', { method: 'POST', headers: { 'Idempotency-Key': input.correlationId ?? input.assignmentId }, body: JSON.stringify({
        input: prompt,
        instructions: `HPCC position ${input.positionId}; assignment ${input.assignmentId}; context ${input.contextManifestId}/${input.contextDigest}.`,
        ...(options.sessionKey ? { session_id: options.sessionKey } : {}),
      }) });
      const runId = record(created) ? (nonEmpty(created.run_id) ? created.run_id : nonEmpty(created.runId) ? created.runId : nonEmpty(created.id) ? created.id : null) : null;
      if (!runId) throw new Error('hermes_gateway_missing_run_id');
      const deadline = Date.now() + timeoutMs;
      let latest: unknown = created;
      try {
        while (Date.now() < deadline) {
          latest = await request(runBaseUrl, `/v1/runs/${encodeURIComponent(runId)}`);
          const status = statusOf(latest);
          if (status && TERMINAL.has(status)) {
            const failed = !['completed', 'complete'].includes(status);
            return { turnId: runId, status: failed ? 'FAILED' : 'COMPLETED', ...(outputOf(latest) === undefined ? {} : { output: outputOf(latest) }), ...(usageOf(latest) ? { usage: usageOf(latest) } : {}) };
          }
          await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
        }
        throw new Error('hermes_gateway_timeout');
      } catch (error) {
        await request(runBaseUrl, `/v1/runs/${encodeURIComponent(runId)}/stop`, { method: 'POST' }).catch(() => undefined);
        throw error;
      }
    },
    async health() {
      const healthPaths = baseUrl.endsWith('/api') ? ['/health'] : ['/api/health', '/health'];
      for (const path of healthPaths) {
        try {
          const body = await request(baseUrl, path);
          return { ok: true, detail: `Hermes gateway healthy at ${path}${record(body) && typeof body.version === 'string' ? ` (${body.version})` : ''}` };
        } catch { /* try the supported fallback */ }
      }
      return { ok: false, detail: 'Hermes gateway health unavailable' };
    },
  };
}
