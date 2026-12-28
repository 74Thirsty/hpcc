import { createHash } from 'node:crypto';
import type { OrganizationGraph } from '../organization/registry.ts';
import { authorizeOrThrow, type ApprovalAuthority, type ApprovalRecord, type GovernanceAuditEvent } from '../governance/authorization.ts';
import type { SopRegistry } from './sop.ts';
import type { WorkflowRegistry } from './pipelines.ts';
import type { WorkflowScheduler } from './scheduler.ts';
import {
  StateConflictError,
} from '../persistence/state-store.ts';
import {
  createWorkflowRun,
  type WorkflowAuditEvent,
  type WorkflowDefinition,
  type WorkflowRun,
  type WorkflowRunRepository,
  type WorkflowStatus,
  type WorkflowStep,
} from './state.ts';

export interface StepHandlerContext {
  run: WorkflowRun;
  definition: WorkflowDefinition;
  step: WorkflowStep;
  attempt: number;
  tenantId: string;
}

export interface StepHandlerResult {
  status?: 'COMPLETED' | 'SKIPPED';
  output?: unknown;
  context?: Record<string, unknown>;
}

export type StepHandler = (context: StepHandlerContext) => Promise<StepHandlerResult | void>;

export interface WorkflowExecutorOptions {
  organization: OrganizationGraph;
  repository: WorkflowRunRepository;
  workflows: WorkflowRegistry;
  handlers: Readonly<Record<string, StepHandler>>;
  scheduler?: WorkflowScheduler;
  sops?: SopRegistry;
  approvalLedger?: ApprovalAuthority;
  audit?: (event: WorkflowAuditEvent | GovernanceAuditEvent) => void;
  clock?: () => number;
  defaultMaxAttempts?: number;
  onEscalated?: (run: WorkflowRun, error: string) => Promise<void> | void;
}

interface ActiveRunState {
  pauseRequested?: { reason: string; preemptedBy?: string };
  waiters: Array<() => void>;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export class WorkflowExecutor {
  private readonly organization: OrganizationGraph;
  private readonly repository: WorkflowRunRepository;
  private readonly workflows: WorkflowRegistry;
  private readonly handlers: Readonly<Record<string, StepHandler>>;
  private readonly scheduler?: WorkflowScheduler;
  private readonly sops?: SopRegistry;
  private readonly approvalLedger?: ApprovalAuthority;
  private readonly audit?: (event: WorkflowAuditEvent | GovernanceAuditEvent) => void;
  private readonly clock: () => number;
  private readonly defaultMaxAttempts: number;
  private readonly onEscalated?: (run: WorkflowRun, error: string) => Promise<void> | void;
  private readonly active = new Map<string, ActiveRunState>();

  constructor(options: WorkflowExecutorOptions) {
    if (!options?.organization || !options.repository || !options.workflows || !options.handlers) {
      throw new Error('workflow executor requires organization, repository, workflows and handlers');
    }
    this.organization = options.organization;
    this.repository = options.repository;
    this.workflows = options.workflows;
    this.handlers = options.handlers;
    this.scheduler = options.scheduler;
    this.sops = options.sops;
    this.approvalLedger = options.approvalLedger;
    this.audit = options.audit;
    this.clock = options.clock ?? (() => Date.now());
    this.defaultMaxAttempts = options.defaultMaxAttempts ?? 1;
    this.onEscalated = options.onEscalated;
  }

  async start(input: {
    workflowId: string;
    tenantId: string;
    positionId: string;
    jurisdiction: string;
    input: Record<string, unknown>;
    context?: Record<string, unknown>;
    idempotencyKey?: string;
    runId?: string;
    /** Untrusted caller claims are ignored; approval authority comes from the injected ledger. */
    approvals?: readonly ApprovalRecord[];
  }): Promise<WorkflowRun> {
    if (!input || !nonEmpty(input.workflowId) || !nonEmpty(input.tenantId) || !nonEmpty(input.positionId) || !nonEmpty(input.jurisdiction)) {
      throw new Error('workflow start requires workflow, tenant, position and jurisdiction');
    }
    const definition = this.workflows.getOrThrow(input.workflowId);
    if (input.idempotencyKey !== undefined) {
      if (!nonEmpty(input.idempotencyKey)) throw new Error('idempotency key cannot be empty');
      const existing = await this.repository.findByRunKey(input.tenantId, definition.id, input.idempotencyKey);
      if (existing) return existing;
    }
    const deterministicRunId = input.runId ?? (input.idempotencyKey
      ? createHash('sha256').update(JSON.stringify([input.tenantId, definition.id, input.idempotencyKey])).digest('hex')
      : `wf_${createHash('sha256').update(JSON.stringify([input.tenantId, definition.id, this.clock(), Math.random()])).digest('hex').slice(0, 24)}`);
    const run = createWorkflowRun({
      runId: deterministicRunId,
      tenantId: input.tenantId,
      definition,
      positionId: input.positionId,
      jurisdiction: input.jurisdiction,
      input: input.input,
      context: {
        ...(input.context ?? {}),
      },
      ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
      now: this.clock(),
    });
    // Workflow-level authorization occurs before persistence or any handler dispatch.
    const decision = authorizeOrThrow(this.organization, {
      tenantId: run.tenantId,
      positionId: run.positionId,
      jurisdiction: run.jurisdiction,
      capability: definition.capability,
      now: run.createdAt,
    }, this.audit, this.approvalLedger ? { approvalLedger: this.approvalLedger } : {});
    run.context.__startAuthorizationId = decision.decisionId;
    let saved: WorkflowRun;
    try {
      saved = await this.repository.save(run, null);
    } catch (error) {
      if (error instanceof StateConflictError && input.idempotencyKey !== undefined) {
        const existing = await this.repository.findByRunKey(input.tenantId, definition.id, input.idempotencyKey);
        if (existing) return existing;
      }
      throw error;
    }
    this.scheduler?.enqueue({ runId: saved.runId, tenantId: saved.tenantId, workflowId: saved.workflowId, priority: saved.priority });
    await this.emit({ kind: 'workflow', event: 'started', tenantId: saved.tenantId, runId: saved.runId, workflowId: saved.workflowId, sopId: saved.sopId, positionId: saved.positionId, jurisdiction: saved.jurisdiction, occurredAt: this.clock() });
    return this.execute(saved.tenantId, saved.runId);
  }

  async execute(tenantId: string, runId: string): Promise<WorkflowRun> {
    const key = this.activeKey(tenantId, runId);
    if (this.active.has(key)) throw new Error(`workflow run is already active: ${runId}`);
    let run = await this.requireRun(tenantId, runId);
    if (run.status === 'COMPLETED' || run.status === 'CANCELLED') return run;
    if (run.status === 'FAILED') throw new Error(`workflow run failed: ${runId}`);
    const definition = this.workflows.getOrThrow(run.workflowId);
    const active: ActiveRunState = { waiters: [] };
    this.active.set(key, active);
    try {
      if (run.status !== 'RUNNING') {
        run = await this.persistTransition(run, { ...run, status: 'RUNNING', updatedAt: this.clock() });
        this.trackScheduler(() => this.scheduler?.markRunning(run.runId, run.tenantId));
      }
      while (run.currentStepIndex < definition.steps.length) {
        const step = definition.steps[run.currentStepIndex];
        if (active.pauseRequested) {
          return await this.checkpointPause(run, active);
        }
        if (run.status === 'PAUSED' || run.status === 'CANCELLED') return run;
        const sop = this.sops?.resolve(run.sopId);
        const maxAttempts = step.maxAttempts ?? (sop ? Math.max(1, sop.failureHandling.retryLimit + 1) : this.defaultMaxAttempts);
        let lastError = 'step failed';
        let completed = false;
        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          const startedAt = this.clock();
          await this.emit({ kind: 'workflow', event: 'step_started', tenantId: run.tenantId, runId: run.runId, workflowId: run.workflowId, sopId: run.sopId, positionId: run.positionId, jurisdiction: run.jurisdiction, stepId: step.id, occurredAt: startedAt });
          try {
            const decision = authorizeOrThrow(this.organization, {
              tenantId: run.tenantId,
              positionId: run.positionId,
              jurisdiction: run.jurisdiction,
              capability: step.capability ?? definition.capability,
              approvalRequired: step.requiresApproval === true,
              approvalScopeId: run.runId,
              now: startedAt,
            }, this.audit, this.approvalLedger ? { approvalLedger: this.approvalLedger } : {});
            const handler = this.handlers[step.handler];
            if (!handler) throw new Error(`workflow handler is not registered: ${step.handler}`);
            const result = await handler({ run: structuredClone(run), definition, step, attempt, tenantId: run.tenantId }) ?? {};
            const status = result.status ?? 'COMPLETED';
            const completedAt = this.clock();
            const nextResults = {
              ...run.stepResults,
              [step.id]: {
                stepId: step.id,
                status,
                attempts: attempt,
                startedAt,
                completedAt,
                ...(result.output === undefined ? {} : { output: result.output }),
              },
            };
            const nextContext = {
              ...run.context,
              ...(result.context ?? {}),
              __lastAuthorizationId: decision.decisionId,
            };
            run = await this.persistTransition(run, {
              ...run,
              status: 'RUNNING',
              currentStepIndex: run.currentStepIndex + 1,
              stepResults: nextResults,
              context: nextContext,
              output: result.output === undefined ? run.output : { ...run.output, [step.id]: result.output },
              updatedAt: completedAt,
            });
            await this.emit({ kind: 'workflow', event: 'step_completed', tenantId: run.tenantId, runId: run.runId, workflowId: run.workflowId, sopId: run.sopId, positionId: run.positionId, jurisdiction: run.jurisdiction, stepId: step.id, occurredAt: completedAt });
            completed = true;
            break;
          } catch (error) {
            lastError = error instanceof Error ? error.message : 'step failed';
            const completedAt = this.clock();
            if (attempt < maxAttempts) {
              await this.emit({ kind: 'workflow', event: 'step_failed', tenantId: run.tenantId, runId: run.runId, workflowId: run.workflowId, sopId: run.sopId, positionId: run.positionId, jurisdiction: run.jurisdiction, stepId: step.id, reason: `${lastError}; retrying`, occurredAt: completedAt });
              continue;
            }
            const failedResult = {
              stepId: step.id, status: 'FAILED' as const, attempts: attempt, startedAt, completedAt, error: lastError,
            };
            const failureStatus = this.failureStatus(run);
            run = await this.persistTransition(run, {
              ...run,
              status: failureStatus,
              stepResults: { ...run.stepResults, [step.id]: failedResult },
              error: lastError,
              updatedAt: completedAt,
            });
            await this.emit({ kind: 'workflow', event: 'step_failed', tenantId: run.tenantId, runId: run.runId, workflowId: run.workflowId, sopId: run.sopId, positionId: run.positionId, jurisdiction: run.jurisdiction, stepId: step.id, reason: lastError, occurredAt: completedAt });
            if (failureStatus === 'ESCALATED') {
              await this.emit({ kind: 'workflow', event: 'escalated', tenantId: run.tenantId, runId: run.runId, workflowId: run.workflowId, sopId: run.sopId, positionId: run.positionId, jurisdiction: run.jurisdiction, stepId: step.id, reason: lastError, occurredAt: completedAt });
              await this.onEscalated?.(run, lastError);
              this.trackScheduler(() => this.scheduler?.markDone(run.runId, run.tenantId));
            } else if (failureStatus === 'PAUSED') {
              await this.emit({ kind: 'workflow', event: 'paused', tenantId: run.tenantId, runId: run.runId, workflowId: run.workflowId, sopId: run.sopId, positionId: run.positionId, jurisdiction: run.jurisdiction, stepId: step.id, reason: `recovery_required:${lastError}`, occurredAt: completedAt });
              this.trackScheduler(() => this.scheduler?.markPaused(run.runId, run.tenantId));
            } else {
              await this.emit({ kind: 'workflow', event: 'failed', tenantId: run.tenantId, runId: run.runId, workflowId: run.workflowId, sopId: run.sopId, positionId: run.positionId, jurisdiction: run.jurisdiction, stepId: step.id, reason: lastError, occurredAt: completedAt });
              this.trackScheduler(() => this.scheduler?.markDone(run.runId, run.tenantId));
            }
            return run;
          }
        }
        if (!completed) {
          throw new Error(`workflow step did not complete: ${step.id}`);
        }
        if (active.pauseRequested) return await this.checkpointPause(run, active);
      }
      const completedAt = this.clock();
      run = await this.persistTransition(run, { ...run, status: 'COMPLETED', updatedAt: completedAt });
      this.trackScheduler(() => this.scheduler?.markDone(run.runId, run.tenantId));
      await this.emit({ kind: 'workflow', event: 'completed', tenantId: run.tenantId, runId: run.runId, workflowId: run.workflowId, sopId: run.sopId, positionId: run.positionId, jurisdiction: run.jurisdiction, occurredAt: completedAt });
      return run;
    } catch (error) {
      // Unexpected infrastructure failure leaves a checkpointed run rather than pretending success.
      const latest = await this.repository.get(tenantId, runId).catch(() => null);
      if (latest && (latest.status === 'RUNNING' || latest.status === 'PENDING')) {
        const paused = await this.persistTransition(latest, {
          ...latest,
          status: 'PAUSED',
          checkpointReason: `executor_error:${error instanceof Error ? error.message : 'unknown'}`,
          updatedAt: this.clock(),
        });
        this.trackScheduler(() => this.scheduler?.markPaused(paused.runId, paused.tenantId));
        return paused;
      }
      throw error;
    } finally {
      this.active.delete(key);
      for (const resolve of active.waiters.splice(0)) resolve();
    }
  }

  async pause(tenantId: string, runId: string, reason: string, preemptedBy?: string): Promise<WorkflowRun> {
    if (!nonEmpty(tenantId) || !nonEmpty(runId) || !nonEmpty(reason)) throw new Error('tenant, run id and pause reason are required');
    const key = this.activeKey(tenantId, runId);
    const active = this.active.get(key);
    if (active) {
      if (!active.pauseRequested) active.pauseRequested = { reason, ...(preemptedBy === undefined ? {} : { preemptedBy }) };
      await new Promise<void>((resolve) => active.waiters.push(resolve));
      return this.requireRun(tenantId, runId);
    }
    const run = await this.requireRun(tenantId, runId);
    if (run.status === 'COMPLETED' || run.status === 'CANCELLED' || run.status === 'FAILED') return run;
    if (run.status === 'PAUSED') return run;
    const paused = await this.persistTransition(run, {
      ...run,
      status: 'PAUSED',
      checkpointReason: reason,
      ...(preemptedBy === undefined ? {} : { preemptedBy }),
      updatedAt: this.clock(),
    });
    this.trackScheduler(() => this.scheduler?.markPaused(paused.runId, paused.tenantId, preemptedBy));
    await this.emit({ kind: 'workflow', event: 'paused', tenantId: paused.tenantId, runId: paused.runId, workflowId: paused.workflowId, sopId: paused.sopId, positionId: paused.positionId, jurisdiction: paused.jurisdiction, reason, occurredAt: paused.updatedAt });
    return paused;
  }

  async resume(tenantId: string, runId: string): Promise<WorkflowRun> {
    const run = await this.requireRun(tenantId, runId);
    if (run.status === 'COMPLETED') return run;
    if (run.status === 'CANCELLED') throw new Error(`cannot resume cancelled workflow run: ${runId}`);
    if (run.status === 'FAILED') throw new Error(`cannot resume failed workflow run without recovery: ${runId}`);
    if (run.status !== 'PAUSED' && run.status !== 'PENDING' && run.status !== 'ESCALATED') {
      throw new Error(`workflow run is not resumable: ${run.status}`);
    }
    if (this.scheduler?.has(run.runId, run.tenantId)) this.scheduler.requeuePaused(run.runId, run.tenantId);
    const { preemptedBy: _preemptedBy, ...rest } = run;
    const next = await this.persistTransition(run, {
      ...rest,
      status: 'RUNNING',
      updatedAt: this.clock(),
    });
    await this.emit({ kind: 'workflow', event: 'resumed', tenantId: next.tenantId, runId: next.runId, workflowId: next.workflowId, sopId: next.sopId, positionId: next.positionId, jurisdiction: next.jurisdiction, occurredAt: this.clock() });
    return this.execute(tenantId, next.runId);
  }

  async cancel(tenantId: string, runId: string, reason = 'cancelled'): Promise<WorkflowRun> {
    const run = await this.requireRun(tenantId, runId);
    if (run.status === 'COMPLETED' || run.status === 'CANCELLED') return run;
    const cancelled = await this.persistTransition(run, {
      ...run,
      status: 'CANCELLED',
      checkpointReason: reason,
      updatedAt: this.clock(),
    });
    this.trackScheduler(() => this.scheduler?.markCancelled(cancelled.runId, cancelled.tenantId));
    await this.emit({ kind: 'workflow', event: 'cancelled', tenantId: cancelled.tenantId, runId: cancelled.runId, workflowId: cancelled.workflowId, sopId: cancelled.sopId, positionId: cancelled.positionId, jurisdiction: cancelled.jurisdiction, reason, occurredAt: cancelled.updatedAt });
    return cancelled;
  }

  async getRun(tenantId: string, runId: string): Promise<WorkflowRun | null> {
    return this.repository.get(tenantId, runId);
  }

  async listRuns(tenantId: string, filter?: { status?: WorkflowStatus }): Promise<WorkflowRun[]> {
    return this.repository.list(tenantId, filter);
  }

  async findByIdempotencyKey(tenantId: string, workflowId: string, idempotencyKey: string): Promise<WorkflowRun | null> {
    return this.repository.findByRunKey(tenantId, workflowId, idempotencyKey);
  }

  private failureStatus(run: WorkflowRun): WorkflowStatus {
    const sop = this.sops?.resolve(run.sopId);
    if (sop?.failureHandling.onFailure === 'ESCALATE') return 'ESCALATED';
    if (sop?.failureHandling.onFailure === 'RECOVER' || sop?.failureHandling.onFailure === 'RECONCILE') return 'PAUSED';
    return 'FAILED';
  }

  private async checkpointPause(run: WorkflowRun, active: ActiveRunState): Promise<WorkflowRun> {
    const request = active.pauseRequested!;
    const updatedAt = this.clock();
    const paused = await this.persistTransition(run, {
      ...run,
      status: 'PAUSED',
      checkpointReason: request.reason,
      ...(request.preemptedBy === undefined ? {} : { preemptedBy: request.preemptedBy }),
      updatedAt,
    });
    this.trackScheduler(() => this.scheduler?.markPaused(paused.runId, paused.tenantId, request.preemptedBy));
    await this.emit({ kind: 'workflow', event: 'paused', tenantId: paused.tenantId, runId: paused.runId, workflowId: paused.workflowId, sopId: paused.sopId, positionId: paused.positionId, jurisdiction: paused.jurisdiction, reason: request.reason, occurredAt: updatedAt });
    if (request.preemptedBy !== undefined) {
      await this.emit({ kind: 'workflow', event: 'preempted', tenantId: paused.tenantId, runId: paused.runId, workflowId: paused.workflowId, sopId: paused.sopId, positionId: paused.positionId, jurisdiction: paused.jurisdiction, reason: request.preemptedBy, occurredAt: updatedAt });
    }
    return paused;
  }

  private async persistTransition(previous: WorkflowRun, next: WorkflowRun): Promise<WorkflowRun> {
    try {
      return await this.repository.save(next, previous.version);
    } catch (error) {
      if (error instanceof StateConflictError) {
        const latest = await this.repository.get(previous.tenantId, previous.runId);
        if (latest && latest.version !== previous.version) {
          return await this.repository.save({ ...next, version: latest.version }, latest.version);
        }
      }
      throw error;
    }
  }

  private async requireRun(tenantId: string, runId: string): Promise<WorkflowRun> {
    const run = await this.repository.get(tenantId, runId);
    if (!run) throw new Error(`unknown workflow run: ${runId}`);
    return run;
  }

  private trackScheduler(action: () => void): void {
    try {
      action();
    } catch (error) {
      // Persisted runs can outlive an in-memory scheduler instance (for example after restart).
      // Checkpoint persistence remains authoritative; ignore only missing-task tracking errors.
      if (!(error instanceof Error) || !/^unknown scheduled task:/.test(error.message)) throw error;
    }
  }

  private activeKey(tenantId: string, runId: string): string {
    return `${tenantId}\0${runId}`;
  }

  private async emit(event: WorkflowAuditEvent): Promise<void> {
    this.audit?.(event);
  }
}
