export type TelemetryKind = 'counter' | 'gauge' | 'histogram';

export interface TelemetryPoint {
  kind: TelemetryKind;
  name: string;
  value: number;
  timestamp: number;
  unit?: string;
  dimensions: Record<string, string>;
  correlationId?: string;
}

export interface TelemetrySink {
  record(point: TelemetryPoint): Promise<void> | void;
}

export interface TelemetryRecorderOptions {
  clock?: () => number;
  maxPoints?: number;
  maxDimensions?: number;
  sink?: TelemetrySink;
}

export interface HistogramSummary {
  count: number;
  sum: number;
  min: number;
  max: number;
  mean: number;
}

export interface TelemetrySnapshot {
  counters: Record<string, number>;
  gauges: Record<string, number>;
  histograms: Record<string, HistogramSummary>;
  pointCount: number;
  droppedPoints: number;
  pendingDelivery: number;
}

export interface TelemetryRecorder {
  record(input: Omit<TelemetryPoint, 'timestamp'> & { timestamp?: number }): TelemetryPoint;
  counter(name: string, value?: number, options?: TelemetryPointOptions): TelemetryPoint;
  gauge(name: string, value: number, options?: TelemetryPointOptions): TelemetryPoint;
  histogram(name: string, value: number, options?: TelemetryPointOptions): TelemetryPoint;
  snapshot(): TelemetrySnapshot;
  flush(): Promise<number>;
}

export interface TelemetryPointOptions {
  unit?: string;
  dimensions?: Record<string, string>;
  correlationId?: string;
}

const KINDS = new Set<TelemetryKind>(['counter', 'gauge', 'histogram']);
const SENSITIVE_NAME = /(secret|credential|password|authorization|api[_-]?key|private[_-]?key)/i;
const SENSITIVE_DIMENSION = /(secret|credential|token|password|authorization|api[_-]?key|private[_-]?key)/i;
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const nonNegative = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function validatePoint(point: Omit<TelemetryPoint, 'timestamp'>): void {
  if (!point || !KINDS.has(point.kind) || !nonEmpty(point.name)) throw new Error('invalid telemetry point');
  if (SENSITIVE_NAME.test(point.name)) throw new Error('telemetry name must not capture credentials or context content');
  if (typeof point.value !== 'number' || !Number.isFinite(point.value)) throw new Error('invalid telemetry value');
  if (point.unit !== undefined && !nonEmpty(point.unit)) throw new Error('invalid telemetry unit');
  if (point.correlationId !== undefined && !nonEmpty(point.correlationId)) throw new Error('invalid telemetry correlation id');
  if (typeof point.dimensions !== 'object' || point.dimensions === null || Array.isArray(point.dimensions)) {
    throw new Error('invalid telemetry dimensions');
  }
  for (const [key, value] of Object.entries(point.dimensions)) {
    if (!nonEmpty(key) || !nonEmpty(value)) throw new Error('invalid telemetry dimension');
    if (SENSITIVE_DIMENSION.test(key)) throw new Error('telemetry must not capture credentials in dimensions');
  }
}

function copyPoint(point: TelemetryPoint): TelemetryPoint {
  return { ...point, dimensions: { ...point.dimensions } };
}

/**
 * Provider-neutral, bounded operational telemetry. It records measurements and
 * correlation identifiers only; credentials and compiled context must never be
 * passed as names, dimensions or correlation identifiers.
 */
export function createTelemetryRecorder(options: TelemetryRecorderOptions = {}): TelemetryRecorder {
  const clock = options.clock ?? (() => Date.now());
  const maxPoints = options.maxPoints ?? 1_000;
  const maxDimensions = options.maxDimensions ?? 16;
  if (!Number.isSafeInteger(maxPoints) || maxPoints < 1) throw new Error('invalid telemetry point bound');
  if (!Number.isSafeInteger(maxDimensions) || maxDimensions < 0) throw new Error('invalid telemetry dimension bound');
  const points: TelemetryPoint[] = [];
  let droppedPoints = 0;
  let delivered = 0;

  function record(input: Omit<TelemetryPoint, 'timestamp'> & { timestamp?: number }): TelemetryPoint {
    if (!input || typeof input !== 'object') throw new Error('invalid telemetry point');
    const dimensions = input.dimensions ?? {};
    if (Object.keys(dimensions).length > maxDimensions) throw new Error('too many telemetry dimensions');
    validatePoint({ ...input, dimensions });
    const timestamp = input.timestamp ?? clock();
    if (!Number.isFinite(timestamp)) throw new Error('invalid telemetry timestamp');
    if (input.kind === 'counter' && !nonNegative(input.value)) throw new Error('counter telemetry requires a non-negative value');
    const point: TelemetryPoint = {
      kind: input.kind,
      name: input.name,
      value: input.value,
      timestamp,
      ...(input.unit === undefined ? {} : { unit: input.unit }),
      dimensions: { ...dimensions },
      ...(input.correlationId === undefined ? {} : { correlationId: input.correlationId }),
    };
    points.push(point);
    if (points.length > maxPoints) {
      points.shift();
      droppedPoints += 1;
    }
    return copyPoint(point);
  }

  function pointInput(kind: TelemetryKind, name: string, value: number, valueOptions: TelemetryPointOptions): Omit<TelemetryPoint, 'timestamp'> {
    return {
      kind,
      name,
      value,
      dimensions: { ...(valueOptions.dimensions ?? {}) },
      ...(valueOptions.unit === undefined ? {} : { unit: valueOptions.unit }),
      ...(valueOptions.correlationId === undefined ? {} : { correlationId: valueOptions.correlationId }),
    };
  }

  return {
    record,
    counter(name, value = 1, pointOptions = {}) {
      return record(pointInput('counter', name, value, pointOptions));
    },
    gauge(name, value, pointOptions = {}) {
      return record(pointInput('gauge', name, value, pointOptions));
    },
    histogram(name, value, pointOptions = {}) {
      return record(pointInput('histogram', name, value, pointOptions));
    },
    snapshot() {
      const counters: Record<string, number> = {};
      const gauges: Record<string, number> = {};
      const histograms: Record<string, HistogramSummary> = {};
      for (const point of points) {
        if (point.kind === 'counter') counters[point.name] = (counters[point.name] ?? 0) + point.value;
        else if (point.kind === 'gauge') gauges[point.name] = point.value;
        else {
          const current = histograms[point.name];
          if (!current) {
            histograms[point.name] = { count: 1, sum: point.value, min: point.value, max: point.value, mean: point.value };
          } else {
            current.count += 1;
            current.sum += point.value;
            current.min = Math.min(current.min, point.value);
            current.max = Math.max(current.max, point.value);
            current.mean = current.sum / current.count;
          }
        }
      }
      return {
        counters: Object.fromEntries(Object.entries(counters).sort(([a], [b]) => a.localeCompare(b))),
        gauges: Object.fromEntries(Object.entries(gauges).sort(([a], [b]) => a.localeCompare(b))),
        histograms: Object.fromEntries(Object.entries(histograms).sort(([a], [b]) => a.localeCompare(b))),
        pointCount: points.length,
        droppedPoints,
        pendingDelivery: points.length - delivered,
      };
    },
    async flush() {
      if (!options.sink) return 0;
      let sent = 0;
      while (delivered < points.length) {
        const point = points[delivered]!;
        await options.sink.record(copyPoint(point));
        delivered += 1;
        sent += 1;
      }
      return sent;
    },
  };
}
