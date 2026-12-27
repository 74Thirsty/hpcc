import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { HpccRuntime, OwnerInterventionKind, OwnerInterventionRequest } from '../core/application/runtime.ts';
import type { OwnerCommandAction, OwnerCommandReport, OwnerCommandRequest, OwnerOrderType } from '../core/application/owner-commands.ts';
import type { WorkflowRun } from '../core/execution/state.ts';

export interface WebOwnerIdentity {
  tenantId: string;
  ownerPositionId: string;
  jurisdiction?: string;
}

export interface WebAuthenticationInput {
  authorization?: string;
}

export type WebOwnerAuthenticator = (
  input: WebAuthenticationInput,
) => Promise<WebOwnerIdentity | null> | WebOwnerIdentity | null;

export interface WebCommandCenterOptions {
  runtime: HpccRuntime;
  authenticate: WebOwnerAuthenticator;
  now?: () => number;
}

export interface WebWorkflowRunSummary {
  runId: string;
  workflowId: string;
  workflowVersion: string;
  sopId: string;
  status: WorkflowRun['status'];
  priority: number;
  positionId: string;
  jurisdiction: string;
  currentStepIndex: number;
  createdAt: number;
  updatedAt: number;
  version: number;
  idempotencyKey?: string;
  error?: string;
  checkpointReason?: string;
  preemptedBy?: string;
  steps: Record<string, { status: string; attempts: number; startedAt: number; completedAt: number; error?: string }>;
  report?: Record<string, unknown>;
}

export interface WebCommandCenterSnapshot {
  generatedAt: number;
  health: ReturnType<HpccRuntime['health']>;
  execution: ReturnType<HpccRuntime['executionDiagnostics']>;
  resources: ReturnType<HpccRuntime['resourceDiagnostics']>;
  context: ReturnType<HpccRuntime['contextDiagnostics']>;
  sops: Array<{
    id: string;
    action: string;
    title: string;
    version: string;
    workflowId: string;
    requiredCapabilities: readonly string[];
  }>;
  workflows: WebWorkflowRunSummary[];
}

export interface WebCommandCenter {
  snapshot(): Promise<WebCommandCenterSnapshot>;
  handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
}

export interface WebCommandCenterServer {
  center: WebCommandCenter;
  server: Server;
}

const MAX_BODY_BYTES = 64 * 1024;

class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const staticAssets: Readonly<Record<string, { file: string; contentType: string }>> = {
  '/': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/control': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/app.js': { file: 'app.js', contentType: 'text/javascript; charset=utf-8' },
  '/styles.css': { file: 'styles.css', contentType: 'text/css; charset=utf-8' },
};

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function singleHeader(value: string | readonly string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value as string | undefined;
}

function bearerToken(header: string | undefined): string | null {
  if (!nonEmpty(header)) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

async function requireOwner(
  request: IncomingMessage,
  authenticate: WebOwnerAuthenticator,
): Promise<{ identity: WebOwnerIdentity; token: string }> {
  const authorization = singleHeader(request.headers.authorization);
  if (!nonEmpty(authorization)) throw new HttpError(401, 'authentication_required');
  const token = bearerToken(authorization);
  if (!token) throw new HttpError(401, 'bearer_token_required');
  const identity = await authenticate({ authorization });
  if (!identity || !nonEmpty(identity.tenantId) || !nonEmpty(identity.ownerPositionId)) {
    throw new HttpError(401, 'authentication_denied');
  }
  return { identity, token };
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'request_body_too_large');
    chunks.push(buffer);
  }
  if (size === 0) throw new HttpError(400, 'json_body_required');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
}

const UNTRUSTED_IDENTITY_FIELDS: readonly string[] = [
  'credential',
  'actorPositionId',
  'tenantId',
  'ownerPositionId',
  'positionId',
];

function rejectIdentityFields(body: Record<string, unknown>): void {
  for (const field of UNTRUSTED_IDENTITY_FIELDS) {
    if (field in body) throw new HttpError(400, `untrusted_identity_field:${field}`);
  }
}

function parseOwnerCommandPayload(body: unknown, credential: string): OwnerCommandRequest {
  if (!isRecord(body)) throw new HttpError(400, 'owner_command_object_required');
  rejectIdentityFields(body);
  return {
    commandId: body.commandId as string,
    action: body.action as OwnerCommandAction,
    accountId: body.accountId as string,
    instrument: body.instrument as string,
    quantity: body.quantity as number,
    orderType: body.orderType as OwnerOrderType,
    ...(body.limitPrice === undefined ? {} : { limitPrice: body.limitPrice as number }),
    jurisdiction: body.jurisdiction as string,
    submittedAt: body.submittedAt as number,
    credential,
  };
}

const INTERVENTIONS: readonly OwnerInterventionKind[] = ['PAUSE', 'RESUME', 'CANCEL', 'RECOVER'];

function parseInterventionPayload(body: unknown, identity: WebOwnerIdentity): OwnerInterventionRequest {
  if (!isRecord(body)) throw new HttpError(400, 'intervention_object_required');
  rejectIdentityFields(body);
  const intervention = typeof body.intervention === 'string' && INTERVENTIONS.includes(body.intervention as OwnerInterventionKind)
    ? body.intervention as OwnerInterventionKind
    : null;
  if (!intervention) throw new HttpError(400, 'unsupported_intervention');
  const jurisdiction = typeof body.jurisdiction === 'string' ? body.jurisdiction : identity.jurisdiction;
  if (!nonEmpty(jurisdiction)) throw new HttpError(400, 'jurisdiction_required');
  const runId = typeof body.runId === 'string' && nonEmpty(body.runId) ? body.runId : undefined;
  if (intervention !== 'RECOVER' && !runId) throw new HttpError(400, 'run_id_required');
  const reason = typeof body.reason === 'string' && nonEmpty(body.reason) ? body.reason : undefined;
  return {
    positionId: identity.ownerPositionId,
    jurisdiction,
    intervention,
    ...(runId === undefined ? {} : { runId }),
    ...(reason === undefined ? {} : { reason }),
  };
}

function sanitizeReport(value: unknown): Record<string, unknown> | undefined {
  if (!isRecord(value)) return undefined;
  const scalarFields = [
    'commandId', 'action', 'status', 'message', 'runId', 'orderId', 'instrument',
    'requestedQuantity', 'approvedQuantity', 'reconciledStatus', 'filledQuantity',
    'averagePrice', 'completedAt',
  ] as const;
  const report: Record<string, unknown> = {};
  for (const field of scalarFields) {
    if (value[field] !== undefined) report[field] = value[field];
  }
  for (const listField of ['preemptedRunIds', 'resumedRunIds'] as const) {
    const list = value[listField];
    if (Array.isArray(list) && list.every((item) => typeof item === 'string')) {
      report[listField] = [...list];
    }
  }
  return Object.keys(report).length > 0 ? report : undefined;
}

function sanitizeRun(run: WorkflowRun): WebWorkflowRunSummary {
  const steps: WebWorkflowRunSummary['steps'] = {};
  for (const [stepId, step] of Object.entries(run.stepResults)) {
    steps[stepId] = {
      status: step.status,
      attempts: step.attempts,
      startedAt: step.startedAt,
      completedAt: step.completedAt,
      ...(step.error === undefined ? {} : { error: step.error }),
    };
  }
  const report = sanitizeReport(run.output.report_owner);
  return {
    runId: run.runId,
    workflowId: run.workflowId,
    workflowVersion: run.workflowVersion,
    sopId: run.sopId,
    status: run.status,
    priority: run.priority,
    positionId: run.positionId,
    jurisdiction: run.jurisdiction,
    currentStepIndex: run.currentStepIndex,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    version: run.version,
    ...(run.idempotencyKey === undefined ? {} : { idempotencyKey: run.idempotencyKey }),
    ...(run.error === undefined ? {} : { error: run.error }),
    ...(run.checkpointReason === undefined ? {} : { checkpointReason: run.checkpointReason }),
    ...(run.preemptedBy === undefined ? {} : { preemptedBy: run.preemptedBy }),
    steps,
    ...(report === undefined ? {} : { report }),
  };
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  response.end(payload);
}

function sendText(response: ServerResponse, status: number, contentType: string, body: string | Buffer): void {
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
}

const COMMAND_HTTP_STATUS: Readonly<Record<OwnerCommandReport['status'], number>> = {
  EXECUTED: 200,
  REJECTED: 200,
  PENDING_RECOVERY: 202,
  DENIED: 403,
  DUPLICATE_CONFLICT: 409,
  FAILED: 500,
};

/**
 * Zero-dependency HPCC web command center. State is read from the canonical
 * runtime on every request; no parallel store or UI-owned trade state exists.
 * Bearer credentials are verified by the injected authenticator and are never
 * accepted from request bodies or rendered back to the browser.
 */
export function createWebCommandCenter(options: WebCommandCenterOptions): WebCommandCenter {
  if (!options?.runtime || typeof options.runtime.health !== 'function' || typeof options.authenticate !== 'function') {
    throw new Error('web command center requires a canonical runtime and owner authenticator');
  }
  const now = options.now ?? (() => Date.now());
  const assetCache = new Map<string, Buffer>();

  async function loadAsset(file: string): Promise<Buffer> {
    const cached = assetCache.get(file);
    if (cached) return cached;
    const content = await readFile(new URL(`./public/${file}`, import.meta.url));
    assetCache.set(file, content);
    return content;
  }

  async function snapshot(): Promise<WebCommandCenterSnapshot> {
    const [sops, runs] = await Promise.all([
      Promise.resolve(options.runtime.listSops()),
      options.runtime.listWorkflowRuns(),
    ]);
    return {
      generatedAt: now(),
      health: options.runtime.health(),
      execution: options.runtime.executionDiagnostics(),
      resources: options.runtime.resourceDiagnostics(),
      context: options.runtime.contextDiagnostics(),
      sops: sops.map((sop) => ({
        id: sop.id,
        action: sop.action,
        title: sop.title,
        version: sop.version,
        workflowId: sop.workflowId,
        requiredCapabilities: [...sop.requiredCapabilities],
      })),
      workflows: runs.map(sanitizeRun),
    };
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const method = request.method ?? 'GET';
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const path = url.pathname;

    if (method === 'GET' && Object.hasOwn(staticAssets, path)) {
      const asset = staticAssets[path]!;
      sendText(response, 200, asset.contentType, await loadAsset(asset.file));
      return;
    }

    if (method === 'GET' && path === '/api/state') {
      await requireOwner(request, options.authenticate);
      sendJson(response, 200, await snapshot());
      return;
    }

    if (method === 'POST' && path === '/api/owner-command') {
      const { token } = await requireOwner(request, options.authenticate);
      const payload = await readJsonBody(request);
      const ownerRequest = parseOwnerCommandPayload(payload, token);
      const report = await options.runtime.processOwnerCommand(ownerRequest);
      sendJson(response, COMMAND_HTTP_STATUS[report.status], { report });
      return;
    }

    if (method === 'POST' && path === '/api/intervene') {
      const { identity } = await requireOwner(request, options.authenticate);
      const payload = await readJsonBody(request);
      const intervention = parseInterventionPayload(payload, identity);
      try {
        const result = await options.runtime.ownerIntervene(intervention);
        sendJson(response, result.allowed ? 200 : 403, result);
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (/^unknown workflow run:/.test(message)) {
          sendJson(response, 404, { error: 'workflow_run_not_found' });
          return;
        }
        if (/cannot resume|not resumable|unknown workflow run/.test(message)) {
          sendJson(response, 409, { error: 'intervention_conflict' });
          return;
        }
        throw error;
      }
      return;
    }

    if (Object.hasOwn(staticAssets, path) || path === '/api/state' || path === '/api/owner-command' || path === '/api/intervene') {
      sendJson(response, 405, { error: 'method_not_allowed' });
      return;
    }
    sendJson(response, 404, { error: 'not_found' });
  }

  return {
    snapshot,
    async handle(request, response) {
      try {
        await handle(request, response);
      } catch (error) {
        if (response.headersSent) {
          response.end();
          return;
        }
        if (error instanceof HttpError) {
          sendJson(response, error.status, { error: error.code });
          return;
        }
        sendJson(response, 500, { error: 'internal_server_error' });
      }
    },
  };
}

export function createWebCommandCenterServer(options: WebCommandCenterOptions): WebCommandCenterServer {
  const center = createWebCommandCenter(options);
  const server = createServer((request, response) => {
    void center.handle(request, response);
  });
  return { center, server };
}
