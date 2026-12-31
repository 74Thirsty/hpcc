import { summarizeSamples, type AnalyticsSample, type MetricSummary } from './analytics.ts';

export interface BaselineSnapshot {
  id: string;
  version: string;
  capturedAt: number;
  window: { from: number; to: number };
  source: string;
  metrics: MetricSummary[];
  metadata: Record<string, string | number | boolean>;
}

export interface BaselineDrift {
  metric: string;
  baselineMean: number;
  observedMean: number;
  absoluteDelta: number;
  relativeDelta: number | null;
  tolerance: number;
  withinTolerance: boolean;
  direction: 'INCREASED' | 'DECREASED' | 'UNCHANGED';
}

export interface BaselineComparison {
  baselineId: string;
  baselineVersion: string;
  observedAt: number;
  relativeTolerance: number;
  drifts: BaselineDrift[];
  exceeded: string[];
  missingMetrics: string[];
  unexpectedMetrics: string[];
}

export interface BaselineCaptureInput {
  id: string;
  version?: string;
  source: string;
  capturedAt?: number;
  samples: readonly AnalyticsSample[];
  window?: { from: number; to: number };
  metadata?: Record<string, string | number | boolean>;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const metadataValid = (value: unknown): value is Record<string, string | number | boolean> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) &&
  Object.entries(value).every(([key, item]) => nonEmpty(key) &&
    (typeof item === 'string' || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item))));

export function captureBaselineSnapshot(input: BaselineCaptureInput): BaselineSnapshot {
  if (!input || !nonEmpty(input.id) || !nonEmpty(input.source)) throw new Error('baseline requires id and source');
  if (!Array.isArray(input.samples) || input.samples.length === 0) throw new Error('baseline requires samples');
  const capturedAt = input.capturedAt ?? Date.now();
  if (!Number.isFinite(capturedAt)) throw new Error('invalid baseline timestamp');
  const metrics = summarizeSamples(input.samples);
  if (metrics.length === 0) throw new Error('baseline requires at least one metric');
  const first = Math.min(...input.samples.map((sample) => sample.timestamp));
  const last = Math.max(...input.samples.map((sample) => sample.timestamp));
  const window = input.window ?? { from: first, to: last };
  if (!Number.isFinite(window.from) || !Number.isFinite(window.to) || window.from > window.to) {
    throw new Error('invalid baseline window');
  }
  if (input.metadata !== undefined && !metadataValid(input.metadata)) throw new Error('invalid baseline metadata');
  return {
    id: input.id,
    version: input.version ?? '1',
    capturedAt,
    window: { ...window },
    source: input.source,
    metrics: metrics.map((metric) => ({ ...metric })),
    metadata: { ...(input.metadata ?? {}) },
  };
}

export function createBaselineRegistry(initial: readonly BaselineSnapshot[] = []) {
  if (!Array.isArray(initial)) throw new Error('baseline snapshots must be an array');
  const snapshots = new Map<string, BaselineSnapshot[]>();
  function insert(snapshot: BaselineSnapshot): void {
    if (!snapshot || !nonEmpty(snapshot.id) || !nonEmpty(snapshot.version) || !Array.isArray(snapshot.metrics)) {
      throw new Error('invalid baseline snapshot');
    }
    const versions = snapshots.get(snapshot.id) ?? [];
    if (versions.some((item) => item.version === snapshot.version)) {
      throw new Error(`duplicate baseline version: ${snapshot.id}@${snapshot.version}`);
    }
    versions.push(structuredClone(snapshot));
    snapshots.set(snapshot.id, versions);
  }
  for (const snapshot of initial) insert(snapshot);
  return {
    put(snapshot: BaselineSnapshot): void { insert(snapshot); },
    get(id: string, version?: string): BaselineSnapshot | null {
      if (!nonEmpty(id)) throw new Error('baseline id is required');
      const versions = snapshots.get(id);
      if (!versions || versions.length === 0) return null;
      const found = version === undefined ? versions.at(-1)! : versions.find((item) => item.version === version);
      return found ? structuredClone(found) : null;
    },
    list(id?: string): BaselineSnapshot[] {
      if (id !== undefined) {
        if (!nonEmpty(id)) throw new Error('baseline id is required');
        return (snapshots.get(id) ?? []).map((item) => structuredClone(item));
      }
      return [...snapshots.keys()].sort().flatMap((key) => (snapshots.get(key) ?? []).map((item) => structuredClone(item)));
    },
  };
}

export function compareToBaseline(
  baseline: BaselineSnapshot,
  samples: readonly AnalyticsSample[],
  options: { relativeTolerance?: number; observedAt?: number } = {},
): BaselineComparison {
  if (!baseline || !nonEmpty(baseline.id) || !Array.isArray(baseline.metrics)) throw new Error('invalid baseline');
  if (!Array.isArray(samples) || samples.length === 0) throw new Error('baseline comparison requires samples');
  const relativeTolerance = options.relativeTolerance ?? 0.1;
  if (typeof relativeTolerance !== 'number' || !Number.isFinite(relativeTolerance) || relativeTolerance < 0) {
    throw new Error('invalid baseline tolerance');
  }
  const observedAt = options.observedAt ?? Date.now();
  if (!Number.isFinite(observedAt)) throw new Error('invalid baseline observation timestamp');
  const observed = new Map(summarizeSamples(samples).map((metric) => [metric.metric, metric]));
  const baselineMetrics = new Map(baseline.metrics.map((metric) => [metric.metric, metric]));
  const drifts: BaselineDrift[] = [];
  const missingMetrics: string[] = [];
  const exceeded: string[] = [];
  for (const [metric, reference] of [...baselineMetrics.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const current = observed.get(metric);
    if (!current) {
      missingMetrics.push(metric);
      continue;
    }
    const absoluteDelta = current.mean - reference.mean;
    const relativeDelta = reference.mean === 0 ? null : absoluteDelta / Math.abs(reference.mean);
    const withinTolerance = Math.abs(absoluteDelta) <= relativeTolerance * Math.abs(reference.mean);
    if (!withinTolerance) exceeded.push(metric);
    drifts.push({
      metric,
      baselineMean: reference.mean,
      observedMean: current.mean,
      absoluteDelta,
      relativeDelta,
      tolerance: relativeTolerance,
      withinTolerance,
      direction: absoluteDelta > 0 ? 'INCREASED' : absoluteDelta < 0 ? 'DECREASED' : 'UNCHANGED',
    });
  }
  const unexpectedMetrics = [...observed.keys()].filter((metric) => !baselineMetrics.has(metric)).sort();
  return {
    baselineId: baseline.id,
    baselineVersion: baseline.version,
    observedAt,
    relativeTolerance,
    drifts,
    exceeded,
    missingMetrics,
    unexpectedMetrics,
  };
}
