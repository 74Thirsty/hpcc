import { createHash } from 'node:crypto';

export interface OptimizationVariant {
  id: string;
  metrics: Record<string, number>;
  cost?: number;
  metadata?: Record<string, string | number | boolean>;
}

export interface OptimizationObjective {
  metric: string;
  direction: 'MAXIMIZE' | 'MINIMIZE';
  weight?: number;
}

export interface OptimizationConstraint {
  metric: string;
  operator: '>=' | '<=' | '>' | '<' | '==' | '!=';
  threshold: number;
}

export interface OptimizationRequest {
  subject: string;
  baselineVariantId: string;
  objective: OptimizationObjective;
  constraints?: readonly OptimizationConstraint[];
  variants: readonly OptimizationVariant[];
  minRelativeImprovement?: number;
}

export interface RejectedVariant {
  variantId: string;
  reasons: string[];
}

export interface OptimizationProposal {
  proposalId: string;
  subject: string;
  baselineVariantId: string;
  selectedVariantId?: string;
  improvement?: number;
  status: 'PROPOSED' | 'NO_SAFE_IMPROVEMENT' | 'NO_ELIGIBLE_VARIANT';
  eligibleVariantIds: string[];
  rejected: RejectedVariant[];
  explanation: string[];
  /** Optimization never mutates runtime or strategy state. Separate approval is always required. */
  requiresApproval: true;
  approved: false;
  applied: false;
}

const OPERATORS = new Set(['>=', '<=', '>', '<', '==', '!=']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function compare(actual: number, operator: OptimizationConstraint['operator'], threshold: number): boolean {
  if (operator === '>=') return actual >= threshold;
  if (operator === '<=') return actual <= threshold;
  if (operator === '>') return actual > threshold;
  if (operator === '<') return actual < threshold;
  if (operator === '==') return actual === threshold;
  return actual !== threshold;
}

function validateVariant(variant: unknown): asserts variant is OptimizationVariant {
  if (typeof variant !== 'object' || variant === null || Array.isArray(variant)) throw new Error('invalid optimization variant');
  const item = variant as Partial<OptimizationVariant>;
  if (!nonEmpty(item.id) || typeof item.metrics !== 'object' || item.metrics === null || Array.isArray(item.metrics) ||
      Object.entries(item.metrics).some(([key, value]) => !nonEmpty(key) || typeof value !== 'number' || !Number.isFinite(value)) ||
      (item.cost !== undefined && (typeof item.cost !== 'number' || !Number.isFinite(item.cost) || item.cost < 0))) {
    throw new Error('invalid optimization variant');
  }
}

function validateMetrics(metrics: Record<string, number>): void {
  if (typeof metrics !== 'object' || metrics === null || Array.isArray(metrics) ||
      Object.entries(metrics).some(([key, value]) => !nonEmpty(key) || typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error('invalid optimization metrics');
  }
}

/** Produce a deterministic, reviewable optimization proposal without applying anything. */
export function proposeOptimization(request: OptimizationRequest): OptimizationProposal {
  if (!request || !nonEmpty(request.subject) || !nonEmpty(request.baselineVariantId)) {
    throw new Error('optimization requires subject and baseline variant');
  }
  if (!request.objective || !nonEmpty(request.objective.metric) ||
      (request.objective.direction !== 'MAXIMIZE' && request.objective.direction !== 'MINIMIZE')) {
    throw new Error('invalid optimization objective');
  }
  if (!Array.isArray(request.variants) || request.variants.length === 0) throw new Error('optimization requires variants');
  const minRelativeImprovement = request.minRelativeImprovement ?? 0;
  if (typeof minRelativeImprovement !== 'number' || !Number.isFinite(minRelativeImprovement) || minRelativeImprovement < 0) {
    throw new Error('invalid minimum optimization improvement');
  }
  const constraints = request.constraints ?? [];
  if (!Array.isArray(constraints) || constraints.some((constraint) => !constraint || !nonEmpty(constraint.metric) ||
      !OPERATORS.has(constraint.operator) || typeof constraint.threshold !== 'number' || !Number.isFinite(constraint.threshold))) {
    throw new Error('invalid optimization constraints');
  }
  const seen = new Set<string>();
  for (const variant of request.variants) {
    validateVariant(variant);
    validateMetrics(variant.metrics);
    if (seen.has(variant.id)) throw new Error(`duplicate optimization variant: ${variant.id}`);
    seen.add(variant.id);
  }
  const baseline = request.variants.find((variant) => variant.id === request.baselineVariantId);
  if (!baseline) throw new Error('optimization baseline variant is unknown');
  const baselineValue = baseline.metrics[request.objective.metric];
  if (baselineValue === undefined) throw new Error('baseline variant lacks objective metric');
  const rejected: RejectedVariant[] = [];
  const eligible: OptimizationVariant[] = [];
  for (const variant of request.variants) {
    const reasons: string[] = [];
    if (variant.metrics[request.objective.metric] === undefined) reasons.push('missing_objective_metric');
    for (const constraint of constraints) {
      const value = variant.metrics[constraint.metric];
      if (value === undefined) reasons.push(`missing_constraint_metric:${constraint.metric}`);
      else if (!compare(value, constraint.operator, constraint.threshold)) reasons.push(`constraint_failed:${constraint.metric}`);
    }
    if (reasons.length > 0) rejected.push({ variantId: variant.id, reasons });
    else eligible.push(variant);
  }
  if (eligible.length === 0) {
    return {
      proposalId: digestProposal(request, null, null),
      subject: request.subject,
      baselineVariantId: baseline.id,
      status: 'NO_ELIGIBLE_VARIANT',
      eligibleVariantIds: [],
      rejected,
      explanation: ['no variant satisfies all declared constraints'],
      requiresApproval: true,
      approved: false,
      applied: false,
    };
  }
  const direction = request.objective.direction === 'MAXIMIZE' ? 1 : -1;
  const candidates = eligible
    .map((variant) => {
      const value = variant.metrics[request.objective.metric]!;
      const improvement = baselineValue === 0 ? Math.abs(value - baselineValue) : direction * (value - baselineValue) / Math.abs(baselineValue);
      return { variant, value, improvement };
    })
    .filter((entry) => entry.improvement > 0 && entry.improvement >= minRelativeImprovement)
    .sort((left, right) => right.improvement - left.improvement || left.variant.id.localeCompare(right.variant.id));
  const best = candidates[0];
  if (!best) {
    return {
      proposalId: digestProposal(request, null, null),
      subject: request.subject,
      baselineVariantId: baseline.id,
      status: 'NO_SAFE_IMPROVEMENT',
      eligibleVariantIds: eligible.map((variant) => variant.id).sort(),
      rejected,
      explanation: ['no eligible variant improves the objective by the required margin'],
      requiresApproval: true,
      approved: false,
      applied: false,
    };
  }
  return {
    proposalId: digestProposal(request, best.variant.id, best.improvement),
    subject: request.subject,
    baselineVariantId: baseline.id,
    selectedVariantId: best.variant.id,
    improvement: best.improvement,
    status: 'PROPOSED',
    eligibleVariantIds: eligible.map((variant) => variant.id).sort(),
    rejected,
    explanation: [
      `selected variant ${best.variant.id} improves ${request.objective.metric} by ${(best.improvement * 100).toFixed(2)}%`,
      'proposal requires separate owner approval and deliberate application; no state was changed',
    ],
    requiresApproval: true,
    approved: false,
    applied: false,
  };
}

function digestProposal(request: OptimizationRequest, variantId: string | null, improvement: number | null): string {
  return createHash('sha256').update(JSON.stringify({
    subject: request.subject,
    baseline: request.baselineVariantId,
    objective: request.objective,
    constraints: request.constraints ?? [],
    variants: request.variants.map((variant) => [variant.id, variant.metrics]),
    minRelativeImprovement: request.minRelativeImprovement ?? 0,
    variantId,
    improvement,
  })).digest('hex');
}
