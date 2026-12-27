export interface AnalyticsSample {
  metric: string;
  value: number;
  timestamp: number;
  labels?: Record<string, string>;
}

export interface AnalyticsFilter {
  from?: number;
  to?: number;
  metrics?: readonly string[];
  labels?: Record<string, string>;
}

export interface MetricSummary {
  metric: string;
  count: number;
  sum: number;
  mean: number;
  min: number;
  max: number;
  p50: number;
  p95: number;
  latest: number;
  firstAt: number;
  lastAt: number;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export function validateAnalyticsSample(sample: unknown): asserts sample is AnalyticsSample {
  if (typeof sample !== 'object' || sample === null || Array.isArray(sample)) throw new Error('invalid analytics sample');
  const item = sample as Partial<AnalyticsSample>;
  if (!nonEmpty(item.metric) || typeof item.value !== 'number' || !Number.isFinite(item.value) ||
      typeof item.timestamp !== 'number' || !Number.isFinite(item.timestamp)) {
    throw new Error('invalid analytics sample');
  }
  if (item.labels !== undefined) {
    if (typeof item.labels !== 'object' || item.labels === null || Array.isArray(item.labels) ||
        Object.entries(item.labels).some(([key, value]) => !nonEmpty(key) || !nonEmpty(value))) {
      throw new Error('invalid analytics sample labels');
    }
  }
}

export function quantile(values: readonly number[], probability: number): number {
  if (!Array.isArray(values) || values.length === 0 || values.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error('quantile requires finite values');
  }
  if (typeof probability !== 'number' || !Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new Error('invalid quantile probability');
  }
  const sorted = [...values].sort((left, right) => left - right);
  const index = (sorted.length - 1) * probability;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;
  return sorted[lower]! * (1 - weight) + sorted[upper]! * weight;
}

export function filterAnalyticsSamples(
  samples: readonly AnalyticsSample[],
  filter: AnalyticsFilter = {},
): AnalyticsSample[] {
  if (!Array.isArray(samples)) throw new Error('analytics samples must be an array');
  if (filter.from !== undefined && !Number.isFinite(filter.from)) throw new Error('invalid analytics window start');
  if (filter.to !== undefined && !Number.isFinite(filter.to)) throw new Error('invalid analytics window end');
  if (filter.from !== undefined && filter.to !== undefined && filter.from > filter.to) throw new Error('invalid analytics window');
  if (filter.metrics !== undefined && (!Array.isArray(filter.metrics) || filter.metrics.some((metric) => !nonEmpty(metric)))) {
    throw new Error('invalid analytics metric filter');
  }
  if (filter.labels !== undefined &&
      (typeof filter.labels !== 'object' || filter.labels === null || Array.isArray(filter.labels) ||
       Object.entries(filter.labels).some(([key, value]) => !nonEmpty(key) || !nonEmpty(value)))) {
    throw new Error('invalid analytics label filter');
  }
  const metrics = filter.metrics ? new Set(filter.metrics) : null;
  return samples
    .filter((sample) => {
      validateAnalyticsSample(sample);
      if (filter.from !== undefined && sample.timestamp < filter.from) return false;
      if (filter.to !== undefined && sample.timestamp > filter.to) return false;
      if (metrics && !metrics.has(sample.metric)) return false;
      if (filter.labels) {
        for (const [key, expected] of Object.entries(filter.labels)) {
          if (sample.labels?.[key] !== expected) return false;
        }
      }
      return true;
    })
    .map((sample) => ({ ...sample, ...(sample.labels ? { labels: { ...sample.labels } } : {}) }))
    .sort((left, right) => left.timestamp - right.timestamp || left.metric.localeCompare(right.metric));
}

export function summarizeSamples(samples: readonly AnalyticsSample[], filter: AnalyticsFilter = {}): MetricSummary[] {
  const selected = filterAnalyticsSamples(samples, filter);
  const byMetric = new Map<string, AnalyticsSample[]>();
  for (const sample of selected) {
    const list = byMetric.get(sample.metric) ?? [];
    list.push(sample);
    byMetric.set(sample.metric, list);
  }
  return [...byMetric.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([metric, entries]) => {
      const values = entries.map((entry) => entry.value);
      const sum = values.reduce((total, value) => total + value, 0);
      return {
        metric,
        count: values.length,
        sum,
        mean: sum / values.length,
        min: Math.min(...values),
        max: Math.max(...values),
        p50: quantile(values, 0.5),
        p95: quantile(values, 0.95),
        latest: entries.at(-1)!.value,
        firstAt: entries[0]!.timestamp,
        lastAt: entries.at(-1)!.timestamp,
      };
    });
}

export function groupSamplesByLabel(
  samples: readonly AnalyticsSample[],
  labelKey: string,
  filter: AnalyticsFilter = {},
): Record<string, MetricSummary[]> {
  if (!nonEmpty(labelKey)) throw new Error('analytics label key is required');
  const grouped = new Map<string, AnalyticsSample[]>();
  for (const sample of filterAnalyticsSamples(samples, filter)) {
    const value = sample.labels?.[labelKey];
    if (value === undefined) continue;
    const list = grouped.get(value) ?? [];
    list.push(sample);
    grouped.set(value, list);
  }
  return Object.fromEntries(
    [...grouped.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entries]) => [key, summarizeSamples(entries)]),
  );
}
