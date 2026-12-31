import { StateConflictError, type SqlClient } from '../persistence/state-store.ts';

export type WorkflowStatus =
  | 'PENDING' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'ESCALATED';

export interface WorkflowStep {
  id: string;
  handler: string;
  capability?: string;
  requiresApproval?: boolean;
  maxAttempts?: number;
}

export interface WorkflowDefinition {
  id: string;
  version: string;
  name: string;
  sopId: string;
  priority: number;
  capability: string;
  steps: readonly WorkflowStep[];
}

export interface WorkflowStepResult {
  stepId: string;
  status: 'COMPLETED' | 'SKIPPED' | 'FAILED';
  attempts: number;
  startedAt: number;
  completedAt: number;
  output?: unknown;
  error?: string;
}

export interface WorkflowAuditEvent {
  kind: 'workflow';
  event: 'started' | 'step_started' | 'step_completed' | 'step_failed' | 'paused' | 'resumed'
    | 'completed' | 'failed' | 'escalated' | 'cancelled' | 'preempted';
  tenantId: string;
  runId: string;
  workflowId: string;
  sopId: string;
  positionId: string;
  jurisdiction: string;
  stepId?: string;
  reason?: string;
  occurredAt: number;
}

export interface WorkflowRun {
  runId: string;
  tenantId: string;
  workflowId: string;
  workflowVersion: string;
  sopId: string;
  positionId: string;
  jurisdiction: string;
  priority: number;
  status: WorkflowStatus;
  currentStepIndex: number;
  input: Record<string, unknown>;
  context: Record<string, unknown>;
  output: Record<string, unknown>;
  stepResults: Record<string, WorkflowStepResult>;
  idempotencyKey?: string;
  preemptedBy?: string;
  checkpointReason?: string;
  error?: string;
  approvalId?: string;
  createdAt: number;
  updatedAt: number;
  version: number;
}

export interface WorkflowRunRepository {
  get(tenantId: string, runId: string): Promise<WorkflowRun | null>;
  findByRunKey(tenantId: string, workflowId: string, idempotencyKey: string): Promise<WorkflowRun | null>;
  save(run: WorkflowRun, expectedVersion: number | null): Promise<WorkflowRun>;
  list(tenantId: string, filter?: { status?: WorkflowStatus }): Promise<WorkflowRun[]>;
}

const WORKFLOW_NAMESPACE = 'workflows';
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export function validateWorkflowDefinition(definition: WorkflowDefinition): void {
  if (!definition || !nonEmpty(definition.id) || !nonEmpty(definition.version) || !nonEmpty(definition.name) ||
      !nonEmpty(definition.sopId) || !nonEmpty(definition.capability) ||
      !Number.isFinite(definition.priority) || !Array.isArray(definition.steps) || definition.steps.length === 0) {
    throw new Error('invalid workflow definition');
  }
  const seen = new Set<string>();
  for (const step of definition.steps) {
    if (!step || !nonEmpty(step.id) || !nonEmpty(step.handler) || seen.has(step.id)) {
      throw new Error(`invalid workflow step in ${definition.id}`);
    }
    if (step.maxAttempts !== undefined && (!Number.isSafeInteger(step.maxAttempts) || step.maxAttempts < 1)) {
      throw new Error(`invalid maxAttempts for step ${step.id}`);
    }
    seen.add(step.id);
  }
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class InMemoryWorkflowRunRepository implements WorkflowRunRepository {
  private readonly runs = new Map<string, WorkflowRun>();

  private key(tenantId: string, runId: string): string {
    if (!nonEmpty(tenantId) || !nonEmpty(runId)) throw new Error('tenant and run id are required');
    return `${tenantId}\0${runId}`;
  }

  async get(tenantId: string, runId: string): Promise<WorkflowRun | null> {
    const run = this.runs.get(this.key(tenantId, runId));
    return run ? clone(run) : null;
  }

  async findByRunKey(tenantId: string, workflowId: string, idempotencyKey: string): Promise<WorkflowRun | null> {
    if (!nonEmpty(tenantId) || !nonEmpty(workflowId) || !nonEmpty(idempotencyKey)) throw new Error('tenant, workflow and idempotency key are required');
    for (const run of this.runs.values()) {
      if (run.tenantId === tenantId && run.workflowId === workflowId && run.idempotencyKey === idempotencyKey) return clone(run);
    }
    return null;
  }

  async save(run: WorkflowRun, expectedVersion: number | null): Promise<WorkflowRun> {
    if (!run || !nonEmpty(run.tenantId) || !nonEmpty(run.runId)) throw new Error('tenant and run id are required');
    const key = this.key(run.tenantId, run.runId);
    const existing = this.runs.get(key);
    if (expectedVersion === null) {
      if (existing) throw new StateConflictError('workflow run already exists');
    } else {
      if (!existing || existing.version !== expectedVersion) throw new StateConflictError();
    }
    const next = clone({ ...run, version: expectedVersion === null ? 1 : expectedVersion + 1 });
    this.runs.set(key, next);
    return clone(next);
  }

  async list(tenantId: string, filter: { status?: WorkflowStatus } = {}): Promise<WorkflowRun[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    return [...this.runs.values()]
      .filter((run) => run.tenantId === tenantId)
      .filter((run) => filter.status === undefined || run.status === filter.status)
      .sort((left, right) => left.createdAt - right.createdAt || left.runId.localeCompare(right.runId))
      .map(clone);
  }
}

/** Durable workflow repository using tenant-scoped hpcc_state rows. */
export class PostgresWorkflowRunRepository implements WorkflowRunRepository {
  private readonly client: SqlClient;

  constructor(client: SqlClient) {
    if (!client || typeof client.query !== 'function') throw new Error('PostgreSQL SQL client is required');
    this.client = client;
  }

  async get(tenantId: string, runId: string): Promise<WorkflowRun | null> {
    if (!nonEmpty(tenantId) || !nonEmpty(runId)) throw new Error('tenant and run id are required');
    const result = await this.client.query(
      `SELECT version, payload FROM hpcc_state
       WHERE tenant_id = $1 AND namespace = $2 AND record_id = $3`,
      [tenantId, WORKFLOW_NAMESPACE, runId],
    );
    const row = result.rows[0] as { version: number | string; payload: WorkflowRun } | undefined;
    if (!row) return null;
    return { ...row.payload, version: Number(row.version) };
  }

  async findByRunKey(tenantId: string, workflowId: string, idempotencyKey: string): Promise<WorkflowRun | null> {
    if (!nonEmpty(tenantId) || !nonEmpty(workflowId) || !nonEmpty(idempotencyKey)) throw new Error('tenant, workflow and idempotency key are required');
    const result = await this.client.query(
      `SELECT version, payload FROM hpcc_state
       WHERE tenant_id = $1 AND namespace = $2
         AND payload->>'workflowId' = $3 AND payload->>'idempotencyKey' = $4
       ORDER BY updated_at, record_id LIMIT 1`,
      [tenantId, WORKFLOW_NAMESPACE, workflowId, idempotencyKey],
    );
    const row = result.rows[0] as { version: number | string; payload: WorkflowRun } | undefined;
    if (!row) return null;
    return { ...row.payload, version: Number(row.version) };
  }

  async save(run: WorkflowRun, expectedVersion: number | null): Promise<WorkflowRun> {
    if (!run || !nonEmpty(run.tenantId) || !nonEmpty(run.runId)) throw new Error('tenant and run id are required');
    const payload = JSON.stringify({ ...run, version: expectedVersion === null ? 1 : expectedVersion + 1 });
    let result;
    if (expectedVersion === null) {
      result = await this.client.query(
        `INSERT INTO hpcc_state (tenant_id, namespace, record_id, version, payload)
         VALUES ($1, $2, $3, 1, $4::jsonb)
         ON CONFLICT (tenant_id, namespace, record_id) DO NOTHING
         RETURNING version, payload`,
        [run.tenantId, WORKFLOW_NAMESPACE, run.runId, payload],
      );
    } else {
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new Error('expectedVersion must be a positive integer or null');
      result = await this.client.query(
        `UPDATE hpcc_state SET version = version + 1, payload = $4::jsonb, updated_at = now()
         WHERE tenant_id = $1 AND namespace = $2 AND record_id = $3 AND version = $5
         RETURNING version, payload`,
        [run.tenantId, WORKFLOW_NAMESPACE, run.runId, payload, expectedVersion],
      );
    }
    const row = result.rows[0] as { version: number | string; payload: WorkflowRun } | undefined;
    if (!row) throw new StateConflictError();
    return { ...row.payload, version: Number(row.version) };
  }

  async list(tenantId: string, filter: { status?: WorkflowStatus } = {}): Promise<WorkflowRun[]> {
    if (!nonEmpty(tenantId)) throw new Error('tenant is required');
    const result = filter.status === undefined
      ? await this.client.query(
        `SELECT version, payload FROM hpcc_state WHERE tenant_id = $1 AND namespace = $2 ORDER BY updated_at, record_id`,
        [tenantId, WORKFLOW_NAMESPACE],
      )
      : await this.client.query(
        `SELECT version, payload FROM hpcc_state WHERE tenant_id = $1 AND namespace = $2 AND payload->>'status' = $3 ORDER BY updated_at, record_id`,
        [tenantId, WORKFLOW_NAMESPACE, filter.status],
      );
    return (result.rows as Array<{ version: number | string; payload: WorkflowRun }>)
      .map((row) => ({ ...row.payload, version: Number(row.version) }));
  }
}

export function createWorkflowRun(input: {
  runId: string;
  tenantId: string;
  definition: WorkflowDefinition;
  positionId: string;
  jurisdiction: string;
  input: Record<string, unknown>;
  context?: Record<string, unknown>;
  idempotencyKey?: string;
  now?: number;
}): WorkflowRun {
  const timestamp = input.now ?? Date.now();
  if (!nonEmpty(input.runId) || !nonEmpty(input.tenantId) || !nonEmpty(input.positionId) || !nonEmpty(input.jurisdiction)) {
    throw new Error('workflow run identity is required');
  }
  validateWorkflowDefinition(input.definition);
  return {
    runId: input.runId,
    tenantId: input.tenantId,
    workflowId: input.definition.id,
    workflowVersion: input.definition.version,
    sopId: input.definition.sopId,
    positionId: input.positionId,
    jurisdiction: input.jurisdiction,
    priority: input.definition.priority,
    status: 'PENDING',
    currentStepIndex: 0,
    input: clone(input.input ?? {}),
    context: clone(input.context ?? {}),
    output: {},
    stepResults: {},
    ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
    createdAt: timestamp,
    updatedAt: timestamp,
    version: 0,
  };
}
