import { createHash } from 'node:crypto';

export type EvaluationOperator = '>=' | '<=' | '>' | '<' | '==' | '!=';
export type EvaluationStatus = 'PASS' | 'FAIL' | 'INCOMPLETE';

export interface EvaluationCriterion {
  id: string;
  metric: string;
  operator: EvaluationOperator;
  threshold: number;
  required?: boolean;
  weight?: number;
  minSamples?: number;
  description?: string;
}

export interface EvaluationMeasurement {
  metric: string;
  value: number;
  sampleSize?: number;
  unit?: string;
  provenance?: string;
}

export interface CriterionResult {
  criterionId: string;
  metric: string;
  passed: boolean | null;
  actual: number | null;
  expected: string;
  required: boolean;
  weight: number;
  reason?: string;
}

export interface EvaluationReport {
  evaluationId: string;
  subject: string;
  subjectVersion?: string;
  evaluatedAt: number;
  status: EvaluationStatus;
  score: number;
  passedRequired: number;
  failedRequired: number;
  missingRequired: number;
  criteria: CriterionResult[];
  provenance: string[];
}

export interface EvaluationInput {
  subject: string;
  subjectVersion?: string;
  evaluatedAt?: number;
  criteria: readonly EvaluationCriterion[];
  measurements: readonly EvaluationMeasurement[];
  provenance?: readonly string[];
}

const OPERATORS = new Set<EvaluationOperator>(['>=', '<=', '>', '<', '==', '!=']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function compare(actual: number, operator: EvaluationOperator, threshold: number): boolean {
  if (operator === '>=') return actual >= threshold;
  if (operator === '<=') return actual <= threshold;
  if (operator === '>') return actual > threshold;
  if (operator === '<') return actual < threshold;
  if (operator === '==') return actual === threshold;
  return actual !== threshold;
}

export function evaluateAgainstCriteria(input: EvaluationInput): EvaluationReport {
  if (!input || !nonEmpty(input.subject)) throw new Error('evaluation subject is required');
  if (!Array.isArray(input.criteria) || input.criteria.length === 0) throw new Error('evaluation criteria are required');
  if (!Array.isArray(input.measurements)) throw new Error('evaluation measurements must be an array');
  if (input.provenance !== undefined && (!Array.isArray(input.provenance) || input.provenance.some((item) => !nonEmpty(item)))) {
    throw new Error('invalid evaluation provenance');
  }
  const evaluatedAt = input.evaluatedAt ?? Date.now();
  if (!Number.isFinite(evaluatedAt)) throw new Error('invalid evaluation timestamp');
  const measurementByMetric = new Map<string, EvaluationMeasurement>();
  for (const measurement of input.measurements) {
    if (!measurement || !nonEmpty(measurement.metric) || typeof measurement.value !== 'number' || !Number.isFinite(measurement.value)) {
      throw new Error('invalid evaluation measurement');
    }
    if (measurement.sampleSize !== undefined &&
        (!Number.isSafeInteger(measurement.sampleSize) || measurement.sampleSize < 0)) {
      throw new Error('invalid measurement sample size');
    }
    if (measurementByMetric.has(measurement.metric)) throw new Error(`duplicate evaluation metric: ${measurement.metric}`);
    measurementByMetric.set(measurement.metric, measurement);
  }
  const criterionIds = new Set<string>();
  const results: CriterionResult[] = [];
  for (const criterion of input.criteria) {
    if (!criterion || !nonEmpty(criterion.id) || !nonEmpty(criterion.metric) ||
        !OPERATORS.has(criterion.operator) || typeof criterion.threshold !== 'number' || !Number.isFinite(criterion.threshold)) {
      throw new Error('invalid evaluation criterion');
    }
    if (criterionIds.has(criterion.id)) throw new Error(`duplicate evaluation criterion: ${criterion.id}`);
    criterionIds.add(criterion.id);
    if (criterion.weight !== undefined && (typeof criterion.weight !== 'number' || !Number.isFinite(criterion.weight) || criterion.weight <= 0)) {
      throw new Error('invalid evaluation criterion weight');
    }
    if (criterion.minSamples !== undefined && (!Number.isSafeInteger(criterion.minSamples) || criterion.minSamples < 0)) {
      throw new Error('invalid evaluation criterion minimum samples');
    }
    const measurement = measurementByMetric.get(criterion.metric);
    const required = criterion.required ?? true;
    const weight = criterion.weight ?? 1;
    const expected = `${criterion.metric} ${criterion.operator} ${criterion.threshold}`;
    if (!measurement) {
      results.push({ criterionId: criterion.id, metric: criterion.metric, passed: null, actual: null, expected, required, weight, reason: 'missing_measurement' });
      continue;
    }
    if (criterion.minSamples !== undefined && (measurement.sampleSize === undefined || measurement.sampleSize < criterion.minSamples)) {
      results.push({ criterionId: criterion.id, metric: criterion.metric, passed: null, actual: measurement.value, expected, required, weight, reason: 'insufficient_samples' });
      continue;
    }
    results.push({
      criterionId: criterion.id,
      metric: criterion.metric,
      passed: compare(measurement.value, criterion.operator, criterion.threshold),
      actual: measurement.value,
      expected,
      required,
      weight,
    });
  }
  const requiredResults = results.filter((result) => result.required);
  const passedRequired = requiredResults.filter((result) => result.passed === true).length;
  const failedRequired = requiredResults.filter((result) => result.passed === false).length;
  const missingRequired = requiredResults.filter((result) => result.passed === null).length;
  const status: EvaluationStatus = failedRequired > 0 ? 'FAIL' : missingRequired > 0 ? 'INCOMPLETE' : 'PASS';
  const totalWeight = results.reduce((sum, result) => sum + result.weight, 0);
  const passedWeight = results.filter((result) => result.passed === true).reduce((sum, result) => sum + result.weight, 0);
  const score = totalWeight === 0 ? 0 : passedWeight / totalWeight;
  const provenance = [
    ...(input.provenance ?? []),
    ...input.measurements.map((measurement) => measurement.provenance).filter((item): item is string => item !== undefined),
  ];
  const material = JSON.stringify({
    subject: input.subject, subjectVersion: input.subjectVersion ?? null, evaluatedAt, status,
    criteria: results.map((result) => [result.criterionId, result.passed, result.actual]),
  });
  return {
    evaluationId: createHash('sha256').update(material).digest('hex'),
    subject: input.subject,
    ...(input.subjectVersion === undefined ? {} : { subjectVersion: input.subjectVersion }),
    evaluatedAt,
    status,
    score,
    passedRequired,
    failedRequired,
    missingRequired,
    criteria: results,
    provenance: [...new Set(provenance)].sort(),
  };
}
