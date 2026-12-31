import { authorizeCapability, type CapabilityGrant } from './governance.ts';

type ApprovalState = 'not-required' | 'approved' | 'required-pending';

export type WorkflowStepDefinition = {
  id: string;
  positionId: string;
  capability: string;
  jurisdiction: string;
  approval: ApprovalState;
  requiredPayloadKeys: string[];
  requiredOutputKeys: string[];
  timeoutMs: number;
};

export type WorkflowPreparationInput = {
  workflowId: string;
  correlationId: string;
  tenantId: string;
  compiledContext: { text: string; sourceIds: string[] };
  payload: Record<string, unknown>;
  completedStepIds: string[];
  stepOutputs: Record<string, Record<string, unknown>>;
  steps: WorkflowStepDefinition[];
  principalPositionId: string;
  grants: CapabilityGrant[];
};

export type BoundedStepInput = {
  workflowId: string;
  correlationId: string;
  tenantId: string;
  positionId: string;
  context: { text: string; sourceIds: string[] };
  payload: Record<string, unknown>;
  outputs: Record<string, unknown>;
};

export type PreparedStep =
  | { status: 'ready'; step: WorkflowStepDefinition; input: BoundedStepInput }
  | { status: 'complete' }
  | {
      status: 'denied';
      reason:
        | 'invalid-workflow'
        | 'workflow-order-invalid'
        | 'required-input-missing'
        | 'position-identity-mismatch'
        | 'capability-denied';
    };

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const hasUniqueNonEmptyStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(nonEmpty) && new Set(value).size === value.length;

function cloneData(value: unknown, ancestors = new Set<object>()): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object' || ancestors.has(value)) throw new Error('invalid workflow data');
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    throw new Error('invalid workflow data');
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => cloneData(item, ancestors));
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (!copyDataProperty(copy, key, (value as Record<string, unknown>)[key], ancestors)) {
        throw new Error('invalid workflow data');
      }
    }
    return copy;
  } finally {
    ancestors.delete(value);
  }
}

function copyDataProperty(
  target: Record<string, unknown>,
  key: string,
  value: unknown,
  ancestors = new Set<object>(),
): boolean {
  try {
    Object.defineProperty(target, key, {
      value: cloneData(value, ancestors),
      enumerable: true,
      configurable: true,
      writable: true,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Prepare exactly the next position-bound workflow step. Only explicitly named
 * payload/output fields cross the handoff; the already-compiled context and its
 * source IDs are carried intact. This is a planner, not a production executor.
 */
export function prepareNextStep(input: WorkflowPreparationInput): PreparedStep {
  if (
    !nonEmpty(input?.workflowId) || !nonEmpty(input?.correlationId) || !nonEmpty(input?.tenantId) ||
    !nonEmpty(input?.principalPositionId) || !isRecord(input?.payload) ||
    !isRecord(input?.stepOutputs) || !Array.isArray(input?.steps) ||
    !hasUniqueNonEmptyStrings(input?.completedStepIds) ||
    !input.compiledContext || !nonEmpty(input.compiledContext.text) ||
    !hasUniqueNonEmptyStrings(input.compiledContext.sourceIds)
  ) return { status: 'denied', reason: 'invalid-workflow' };

  const stepIds = input.steps.map((step) => step?.id);
  if (
    input.steps.some((step) =>
      !nonEmpty(step?.id) || !nonEmpty(step?.positionId) || !nonEmpty(step?.capability) ||
      !nonEmpty(step?.jurisdiction) || !Number.isFinite(step?.timeoutMs) || step.timeoutMs <= 0 ||
      !['not-required', 'approved', 'required-pending'].includes(step?.approval) ||
      !hasUniqueNonEmptyStrings(step?.requiredPayloadKeys) ||
      !hasUniqueNonEmptyStrings(step?.requiredOutputKeys)
    ) || new Set(stepIds).size !== stepIds.length
  ) return { status: 'denied', reason: 'invalid-workflow' };

  const completed = input.completedStepIds;
  if (completed.length > input.steps.length ||
      completed.some((id, index) => input.steps[index]?.id !== id)) {
    return { status: 'denied', reason: 'workflow-order-invalid' };
  }
  if (completed.length === input.steps.length) return { status: 'complete' };

  const step = input.steps[completed.length];
  if (input.principalPositionId !== step.positionId) {
    return { status: 'denied', reason: 'position-identity-mismatch' };
  }

  const decision = authorizeCapability({
    positionId: input.principalPositionId,
    capability: step.capability,
    jurisdiction: step.jurisdiction,
    approval: step.approval,
    grants: input.grants,
  });
  if (!decision.allowed) return { status: 'denied', reason: 'capability-denied' };

  const payload: Record<string, unknown> = {};
  for (const key of step.requiredPayloadKeys) {
    if (!Object.hasOwn(input.payload, key)) return { status: 'denied', reason: 'required-input-missing' };
    if (!copyDataProperty(payload, key, input.payload[key])) return { status: 'denied', reason: 'invalid-workflow' };
  }

  const outputs: Record<string, unknown> = {};
  for (const key of step.requiredOutputKeys) {
    let found = false;
    for (const completedStepId of completed) {
      const priorOutput = input.stepOutputs[completedStepId];
      if (priorOutput && Object.hasOwn(priorOutput, key)) {
        if (found) return { status: 'denied', reason: 'invalid-workflow' };
        if (!copyDataProperty(outputs, key, priorOutput[key])) return { status: 'denied', reason: 'invalid-workflow' };
        found = true;
      }
    }
    if (!found) return { status: 'denied', reason: 'required-input-missing' };
  }

  return {
    status: 'ready',
    step,
    input: {
      workflowId: input.workflowId,
      correlationId: input.correlationId,
      tenantId: input.tenantId,
      positionId: step.positionId,
      context: { text: input.compiledContext.text, sourceIds: [...input.compiledContext.sourceIds] },
      payload,
      outputs,
    },
  };
}
