import type { WorkflowExecutor } from './executor.ts';
import type { WorkflowRunRepository, WorkflowRun, WorkflowStatus } from './state.ts';
import type { SopRegistry } from './sop.ts';

export interface RecoveryAuditEvent {
  kind: 'recovery';
  tenantId: string;
  runId?: string;
  action: 'INSPECT' | 'RESUME' | 'PAUSE_AND_RESUME' | 'AWAITING_RECONCILIATION' | 'SKIP' | 'FAILURE' | 'COMPLETE';
  status?: WorkflowStatus;
  reason?: string;
  occurredAt: number;
}

export interface RecoveryCandidate {
  runId: string;
  workflowId: string;
  status: WorkflowStatus;
  priority: number;
  currentStepIndex: number;
  updatedAt: number;
  action: 'RESUME' | 'PAUSE_AND_RESUME' | 'AWAITING_RECONCILIATION';
}

export interface RecoverySkip {
  runId: string;
  workflowId: string;
  status: WorkflowStatus;
  reason: string;
}

export interface RecoveryInspection {
  tenantId: string;
  inspectedAt: number;
  candidates: RecoveryCandidate[];
  skipped: RecoverySkip[];
}

export interface RecoveryAction {
  runId: string;
  workflowId: string;
  fromStatus: WorkflowStatus;
  toStatus: WorkflowStatus;
  action: 'RESUMED' | 'PAUSED_AND_RESUMED' | 'AWAITING_RECONCILIATION';
  reason?: string;
}

export interface RecoveryFailure {
  runId: string;
  error: string;
}

export interface WorkflowRecoveryReport {
  tenantId: string;
  startedAt: number;
  completedAt: number;
  recovered: RecoveryAction[];
  skipped: RecoverySkip[];
  failed: RecoveryFailure[];
}

export interface WorkflowRecoveryCoordinatorOptions {
  executor: WorkflowExecutor;
  repository: WorkflowRunRepository;
  sops?: SopRegistry;
  clock?: () => number;
  staleAfterMs?: number;
  maxRecover?: number;
  audit?: (event: RecoveryAuditEvent) => void;
}

const TERMINAL: ReadonlySet<WorkflowStatus> = new Set(['COMPLETED', 'CANCELLED', 'FAILED']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Durable workflow recovery with preemption awareness and checkpoint preservation. */
export class WorkflowRecoveryCoordinator {
  private readonly options: WorkflowRecoveryCoordinatorOptions;
  private readonly clock: () => number;
  private readonly staleAfterMs: number;
  private readonly maxRecover: number;
  private readonly activeTenants = new Set<string>();

  constructor(options: WorkflowRecoveryCoordinatorOptions) {
    if (!options?.executor || !options.repository) {
      throw new Error('workflow recovery requires executor and repository');
    }
    const staleAfterMs = options.staleAfterMs ?? 60_000;
    const maxRecover = options.maxRecover ?? 100;
    if (!Number.isFinite(staleAfterMs) || staleAfterMs < 0) throw new Error('invalid staleAfterMs');
    if (!Number.isSafeInteger(maxRecover) || maxRecover < 1) throw new Error('invalid maxRecover');
    this.options = options;
    this.clock = options.clock ?? (() => Date.now());
    this.staleAfterMs = staleAfterMs;
    this.maxRecover = maxRecover;
  }

  async inspect(tenantId: string, options: { now?: number } = {}): Promise<RecoveryInspection> {
    if (!nonEmpty(tenantId)) throw new Error('tenant id is required for recovery inspection');
    const now = options.now ?? this.clock();
    if (!Number.isFinite(now)) throw new Error('recovery clock is invalid');
    const runs = await this.options.repository.list(tenantId);
    const byRunId = new Map(runs.map((run) => [run.runId, run]));
    const candidates: RecoveryCandidate[] = [];
    const skipped: RecoverySkip[] = [];
    for (const run of runs) {
      if (run.tenantId !== tenantId) {
        skipped.push({ runId: run.runId, workflowId: run.workflowId, status: run.status, reason: 'tenant_isolation_violation' });
        continue;
      }
      if (run.status === 'COMPLETED' || run.status === 'CANCELLED') continue;
      if (run.status === 'FAILED') {
        skipped.push({ runId: run.runId, workflowId: run.workflowId, status: run.status, reason: 'failed_requires_manual_recovery' });
        continue;
      }
      if (run.status === 'RUNNING') {
        if (now - run.updatedAt < this.staleAfterMs) {
          skipped.push({ runId: run.runId, workflowId: run.workflowId, status: run.status, reason: 'running_not_stale' });
          continue;
        }
        const sop = this.options.sops?.resolve(run.sopId);
        const action = sop?.recovery.strategy === 'RECONCILE' ? 'AWAITING_RECONCILIATION' : 'PAUSE_AND_RESUME';
        candidates.push({
          runId: run.runId, workflowId: run.workflowId, status: run.status, priority: run.priority,
          currentStepIndex: run.currentStepIndex, updatedAt: run.updatedAt, action,
        });
        continue;
      }
      if (run.preemptedBy !== undefined) {
        const preemptor = byRunId.get(run.preemptedBy);
        if (!preemptor) {
          skipped.push({ runId: run.runId, workflowId: run.workflowId, status: run.status, reason: `preemptor_missing:${run.preemptedBy}` });
          continue;
        }
        if (!TERMINAL.has(preemptor.status)) {
          skipped.push({ runId: run.runId, workflowId: run.workflowId, status: run.status, reason: `preempted_by_active:${preemptor.runId}` });
          continue;
        }
      }
      if (run.status === 'PAUSED' || run.status === 'PENDING' || run.status === 'ESCALATED') {
        candidates.push({
          runId: run.runId, workflowId: run.workflowId, status: run.status, priority: run.priority,
          currentStepIndex: run.currentStepIndex, updatedAt: run.updatedAt, action: 'RESUME',
        });
        continue;
      }
      skipped.push({ runId: run.runId, workflowId: run.workflowId, status: run.status, reason: 'unsupported_recovery_status' });
    }
    candidates.sort((left, right) => right.priority - left.priority ||
      left.updatedAt - right.updatedAt || left.runId.localeCompare(right.runId));
    skipped.sort((left, right) => left.runId.localeCompare(right.runId));
    this.emit({ kind: 'recovery', tenantId, action: 'INSPECT', reason: `candidates=${candidates.length};skipped=${skipped.length}`, occurredAt: now });
    return { tenantId, inspectedAt: now, candidates, skipped };
  }

  async recover(tenantId: string, options: { now?: number } = {}): Promise<WorkflowRecoveryReport> {
    if (!nonEmpty(tenantId)) throw new Error('tenant id is required for recovery');
    if (this.activeTenants.has(tenantId)) throw new Error(`workflow recovery already active for tenant: ${tenantId}`);
    this.activeTenants.add(tenantId);
    const startedAt = options.now ?? this.clock();
    if (!Number.isFinite(startedAt)) {
      this.activeTenants.delete(tenantId);
      throw new Error('recovery clock is invalid');
    }
    const recovered: RecoveryAction[] = [];
    const failed: RecoveryFailure[] = [];
    let skipped: RecoverySkip[] = [];
    try {
      const inspection = await this.inspect(tenantId, { now: startedAt });
      skipped = [...inspection.skipped];
      const budgeted = inspection.candidates.slice(0, this.maxRecover);
      const overflow = inspection.candidates.slice(this.maxRecover);
      for (const candidate of overflow) {
        skipped.push({ runId: candidate.runId, workflowId: candidate.workflowId, status: candidate.status, reason: 'max_recover_reached' });
        this.emit({ kind: 'recovery', tenantId, runId: candidate.runId, action: 'SKIP', status: candidate.status, reason: 'max_recover_reached', occurredAt: this.clock() });
      }
      for (const candidate of budgeted) {
        try {
          let fromStatus = candidate.status;
          let toStatus: WorkflowStatus = candidate.status;
          let action: RecoveryAction['action'];
          if (candidate.action === 'AWAITING_RECONCILIATION') {
            const paused = await this.options.executor.pause(
              tenantId, candidate.runId, 'recovery_stale_running_requires_reconciliation',
            );
            fromStatus = candidate.status;
            toStatus = paused.status;
            action = 'AWAITING_RECONCILIATION';
            this.emit({ kind: 'recovery', tenantId, runId: candidate.runId, action: 'AWAITING_RECONCILIATION', status: toStatus, reason: 'reconcile_before_resume', occurredAt: this.clock() });
          } else {
            if (candidate.action === 'PAUSE_AND_RESUME') {
              const paused = await this.options.executor.pause(tenantId, candidate.runId, 'recovery_stale_running');
              if (paused.status === 'COMPLETED' || paused.status === 'CANCELLED') {
                toStatus = paused.status;
                action = 'PAUSED_AND_RESUMED';
              } else {
                const resumed = await this.options.executor.resume(tenantId, candidate.runId);
                toStatus = resumed.status;
                action = 'PAUSED_AND_RESUMED';
              }
              this.emit({ kind: 'recovery', tenantId, runId: candidate.runId, action: 'PAUSE_AND_RESUME', status: toStatus, occurredAt: this.clock() });
            } else {
              const resumed = await this.options.executor.resume(tenantId, candidate.runId);
              toStatus = resumed.status;
              action = 'RESUMED';
              this.emit({ kind: 'recovery', tenantId, runId: candidate.runId, action: 'RESUME', status: toStatus, occurredAt: this.clock() });
            }
          }
          recovered.push({
            runId: candidate.runId, workflowId: candidate.workflowId, fromStatus, toStatus, action,
            ...(toStatus === 'PAUSED' ? { reason: 'awaiting_reconciliation' } : {}),
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : 'recovery failed';
          failed.push({ runId: candidate.runId, error: message });
          this.emit({ kind: 'recovery', tenantId, runId: candidate.runId, action: 'FAILURE', status: candidate.status, reason: message, occurredAt: this.clock() });
        }
      }
      const completedAt = this.clock();
      this.emit({ kind: 'recovery', tenantId, action: 'COMPLETE', reason: `recovered=${recovered.length};failed=${failed.length};skipped=${skipped.length}`, occurredAt: completedAt });
      return { tenantId, startedAt, completedAt, recovered, skipped, failed };
    } finally {
      this.activeTenants.delete(tenantId);
    }
  }

  private emit(event: RecoveryAuditEvent): void {
    this.options.audit?.(event);
  }
}
