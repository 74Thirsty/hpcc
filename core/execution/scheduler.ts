export type ScheduledTaskStatus = 'QUEUED' | 'RUNNING' | 'PAUSED' | 'DONE' | 'CANCELLED';

export interface ScheduledTask {
  runId: string;
  tenantId: string;
  workflowId: string;
  priority: number;
  sequence: number;
  enqueuedAt: number;
  status: ScheduledTaskStatus;
  preemptedBy?: string;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Deterministic priority scheduler with explicit suspension of lower-priority work. */
export class WorkflowScheduler {
  private readonly tasks = new Map<string, ScheduledTask>();
  private sequence = 0;
  private clock: () => number;

  constructor(options: { clock?: () => number } = {}) {
    this.clock = options.clock ?? (() => Date.now());
  }

  enqueue(input: { runId: string; tenantId: string; workflowId: string; priority: number }): ScheduledTask {
    if (!input || !nonEmpty(input.runId) || !nonEmpty(input.tenantId) || !nonEmpty(input.workflowId) ||
        !Number.isFinite(input.priority)) {
      throw new Error('invalid scheduled task');
    }
    const existing = this.tasks.get(input.runId);
    if (existing && existing.status !== 'DONE' && existing.status !== 'CANCELLED') {
      if (existing.tenantId !== input.tenantId) throw new Error('task run id is tenant-scoped');
      return { ...existing };
    }
    const task: ScheduledTask = {
      runId: input.runId,
      tenantId: input.tenantId,
      workflowId: input.workflowId,
      priority: input.priority,
      sequence: ++this.sequence,
      enqueuedAt: this.clock(),
      status: 'QUEUED',
    };
    this.tasks.set(input.runId, task);
    return { ...task };
  }

  markRunning(runId: string, tenantId?: string): ScheduledTask {
    return this.transition(runId, tenantId, 'RUNNING', ['QUEUED', 'PAUSED']);
  }

  markDone(runId: string, tenantId?: string): ScheduledTask {
    return this.transition(runId, tenantId, 'DONE', ['QUEUED', 'RUNNING', 'PAUSED']);
  }

  markCancelled(runId: string, tenantId?: string): ScheduledTask {
    return this.transition(runId, tenantId, 'CANCELLED', ['QUEUED', 'RUNNING', 'PAUSED']);
  }

  markPaused(runId: string, tenantId?: string, preemptedBy?: string): ScheduledTask {
    if (!nonEmpty(runId)) throw new Error('run id is required');
    const task = this.tasks.get(runId);
    if (!task || (tenantId !== undefined && task.tenantId !== tenantId)) throw new Error(`unknown scheduled task: ${runId}`);
    if (task.status === 'DONE' || task.status === 'CANCELLED') throw new Error(`task is terminal: ${runId}`);
    task.status = 'PAUSED';
    if (preemptedBy !== undefined) task.preemptedBy = preemptedBy;
    return { ...task };
  }

  requeuePaused(runId: string, tenantId?: string): ScheduledTask {
    if (!nonEmpty(runId)) throw new Error('run id is required');
    const task = this.tasks.get(runId);
    if (!task || (tenantId !== undefined && task.tenantId !== tenantId)) throw new Error(`unknown scheduled task: ${runId}`);
    if (task.status !== 'PAUSED' && task.status !== 'QUEUED') throw new Error(`task is not paused: ${runId}`);
    task.status = 'QUEUED';
    delete task.preemptedBy;
    return { ...task };
  }

  next(tenantId?: string): ScheduledTask | undefined {
    const candidates = [...this.tasks.values()]
      .filter((task) => task.status === 'QUEUED' && (tenantId === undefined || task.tenantId === tenantId))
      .sort((left, right) => right.priority - left.priority || left.sequence - right.sequence || left.runId.localeCompare(right.runId));
    const next = candidates[0];
    return next ? { ...next } : undefined;
  }

  /** Report whether a run is currently tracked by this scheduler instance. */
  has(runId: string, tenantId?: string): boolean {
    if (!nonEmpty(runId)) return false;
    const task = this.tasks.get(runId);
    return task !== undefined && (tenantId === undefined || task.tenantId === tenantId);
  }

  list(tenantId?: string, status?: ScheduledTaskStatus): ScheduledTask[] {
    return [...this.tasks.values()]
      .filter((task) => (tenantId === undefined || task.tenantId === tenantId) && (status === undefined || task.status === status))
      .sort((left, right) => right.priority - left.priority || left.sequence - right.sequence || left.runId.localeCompare(right.runId))
      .map((task) => ({ ...task }));
  }

  /** Suspend all lower-priority queued or running work before higher-priority work starts. */
  async preemptBelow(
    threshold: number,
    preemptedBy: string,
    pauseRun: (runId: string) => Promise<void>,
    tenantId?: string,
  ): Promise<ScheduledTask[]> {
    if (!Number.isFinite(threshold) || !nonEmpty(preemptedBy) || typeof pauseRun !== 'function') {
      throw new Error('invalid preemption request');
    }
    const candidates = [...this.tasks.values()]
      .filter((task) => (tenantId === undefined || task.tenantId === tenantId) &&
        task.priority < threshold && task.status !== 'DONE' && task.status !== 'CANCELLED' &&
        task.status !== 'PAUSED')
      .sort((left, right) => right.priority - left.priority || left.sequence - right.sequence);
    const preempted: ScheduledTask[] = [];
    for (const task of candidates) {
      await pauseRun(task.runId);
      task.status = 'PAUSED';
      task.preemptedBy = preemptedBy;
      preempted.push({ ...task });
    }
    return preempted;
  }

  snapshot(): { total: number; queued: number; running: number; paused: number; done: number; cancelled: number } {
    const counts = { total: this.tasks.size, queued: 0, running: 0, paused: 0, done: 0, cancelled: 0 };
    for (const task of this.tasks.values()) {
      if (task.status === 'QUEUED') counts.queued += 1;
      else if (task.status === 'RUNNING') counts.running += 1;
      else if (task.status === 'PAUSED') counts.paused += 1;
      else if (task.status === 'DONE') counts.done += 1;
      else if (task.status === 'CANCELLED') counts.cancelled += 1;
    }
    return counts;
  }

  private transition(runId: string, tenantId: string | undefined, status: ScheduledTaskStatus, from: readonly ScheduledTaskStatus[]): ScheduledTask {
    if (!nonEmpty(runId)) throw new Error('run id is required');
    const task = this.tasks.get(runId);
    if (!task || (tenantId !== undefined && task.tenantId !== tenantId)) throw new Error(`unknown scheduled task: ${runId}`);
    if (!from.includes(task.status)) throw new Error(`invalid task transition ${task.status} -> ${status}`);
    task.status = status;
    return { ...task };
  }
}
