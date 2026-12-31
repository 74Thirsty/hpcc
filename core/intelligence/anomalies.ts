export type AnomalyDirection = 'HIGH' | 'LOW';

export interface AnomalyObservation {
  index: number;
  value: number;
  timestamp?: number;
  score: number;
  direction: AnomalyDirection;
}

export interface AnomalyResult {
  method: 'Z_SCORE' | 'MODIFIED_Z_SCORE';
  evaluated: number;
  mean: number;
  dispersion: number;
  threshold: number;
  anomalies: AnomalyObservation[];
  reason?: string;
}

export interface AnomalyOptions {
  threshold?: number;
  minSamples?: number;
  timestamps?: readonly number[];
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finiteArray = (values: unknown): values is number[] =>
  Array.isArray(values) && values.every((value) => typeof value === 'number' && Number.isFinite(value));

function validateOptions(values: readonly number[], options: AnomalyOptions): { threshold: number; minSamples: number; timestamps?: readonly number[] } {
  if (!finiteArray(values)) throw new Error('anomaly values must be finite');
  const threshold = options.threshold ?? 3;
  const minSamples = options.minSamples ?? 8;
  if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold <= 0) {
    throw new Error('invalid anomaly threshold');
  }
  if (!Number.isSafeInteger(minSamples) || minSamples < 1) throw new Error('invalid anomaly minimum samples');
  if (options.timestamps !== undefined &&
      (!finiteArray(options.timestamps) || options.timestamps.length !== values.length)) {
    throw new Error('anomaly timestamps must align with values');
  }
  return { threshold, minSamples, ...(options.timestamps ? { timestamps: options.timestamps } : {}) };
}

function arithmeticStats(values: readonly number[]): { mean: number; stdDev: number } {
  if (values.length === 0) return { mean: 0, stdDev: 0 };
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return { mean, stdDev: Math.sqrt(variance) };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!;
}

function collectAnomalies(
  values: readonly number[],
  center: number,
  dispersion: number,
  threshold: number,
  timestamps?: readonly number[],
  scale = 1,
): AnomalyObservation[] {
  if (dispersion === 0) return [];
  const anomalies: AnomalyObservation[] = [];
  values.forEach((value, index) => {
    const score = Math.abs(value - center) / (dispersion * scale);
    if (score >= threshold) {
      anomalies.push({
        index,
        value,
        ...(timestamps ? { timestamp: timestamps[index]! } : {}),
        score,
        direction: value >= center ? 'HIGH' : 'LOW',
      });
    }
  });
  return anomalies;
}

/** Deterministic population z-score anomaly scan. Observations only, never action. */
export function detectZScoreAnomalies(values: readonly number[], options: AnomalyOptions = {}): AnomalyResult {
  const resolved = validateOptions(values, options);
  if (values.length < resolved.minSamples) {
    return {
      method: 'Z_SCORE', evaluated: values.length, mean: 0, dispersion: 0, threshold: resolved.threshold,
      anomalies: [], reason: 'insufficient_samples',
    };
  }
  const stats = arithmeticStats(values);
  const anomalies = collectAnomalies(values, stats.mean, stats.stdDev, resolved.threshold, resolved.timestamps);
  return {
    method: 'Z_SCORE', evaluated: values.length, mean: stats.mean, dispersion: stats.stdDev,
    threshold: resolved.threshold, anomalies,
    ...(stats.stdDev === 0 ? { reason: 'zero_dispersion' } : {}),
  };
}

/** Robust MAD-based modified z-score scan (0.6745 * (x - median) / MAD). */
export function detectMadAnomalies(values: readonly number[], options: AnomalyOptions = {}): AnomalyResult {
  const resolved = validateOptions(values, options);
  if (values.length < resolved.minSamples) {
    return {
      method: 'MODIFIED_Z_SCORE', evaluated: values.length, mean: 0, dispersion: 0, threshold: resolved.threshold,
      anomalies: [], reason: 'insufficient_samples',
    };
  }
  const center = median(values);
  const mad = median(values.map((value) => Math.abs(value - center)));
  const anomalies = collectAnomalies(values, center, mad, resolved.threshold, resolved.timestamps, 1 / 0.6745);
  return {
    method: 'MODIFIED_Z_SCORE', evaluated: values.length, mean: center, dispersion: mad,
    threshold: resolved.threshold, anomalies,
    ...(mad === 0 ? { reason: 'zero_dispersion' } : {}),
  };
}
