import test from 'node:test';
import assert from 'node:assert/strict';
import {
  captureBaselineSnapshot,
  compareToBaseline,
  createBaselineRegistry,
  createDiagnosticCollector,
  createDiagnosticReport,
  createTelemetryRecorder,
  detectMadAnomalies,
  detectZScoreAnomalies,
  evaluateAgainstCriteria,
  filterAnalyticsSamples,
  groupSamplesByLabel,
  proposeOptimization,
  quantile,
  summarizeSamples,
} from '../core/intelligence/index.ts';
import type { AnalyticsSample, TelemetryPoint } from '../core/intelligence/index.ts';

test('telemetry records bounded provider-neutral measurements and flushes without secrets', async () => {
  let now = 100;
  const delivered: TelemetryPoint[] = [];
  const recorder = createTelemetryRecorder({
    clock: () => now++,
    maxPoints: 3,
    sink: { record(point) { delivered.push(point); } },
  });
  recorder.counter('strategy.evaluations', 2);
  recorder.gauge('runtime.queue_depth', 4.5, { unit: 'items' });
  recorder.histogram('context.tokens', 42, { dimensions: { phase: 'compile' }, correlationId: 'corr-1' });
  recorder.counter('strategy.evaluations');
  assert.throws(() => recorder.counter('auth', 1, { dimensions: { token: 'secret-value' } }), /credentials/);
  assert.throws(() => recorder.counter('api_key', 1), /credentials/);
  assert.throws(() => recorder.counter('negative', -1), /non-negative/);
  assert.throws(() => recorder.record({ kind: 'gauge', name: 'bad', value: Number.NaN, dimensions: {} }), /invalid telemetry value/);
  const snapshot = recorder.snapshot();
  assert.equal(snapshot.pointCount, 3);
  assert.equal(snapshot.droppedPoints, 1);
  assert.deepEqual(snapshot.counters, { 'strategy.evaluations': 1 });
  assert.deepEqual(snapshot.gauges, { 'runtime.queue_depth': 4.5 });
  assert.deepEqual(snapshot.histograms['context.tokens'], { count: 1, sum: 42, min: 42, max: 42, mean: 42 });
  assert.equal(snapshot.pendingDelivery, 3);
  assert.equal(await recorder.flush(), 3);
  assert.equal(delivered.length, 3);
  assert.equal(delivered[0]?.dimensions.token, undefined);
  assert.equal(recorder.snapshot().pendingDelivery, 0);
});

test('analytics filters, quantiles, summaries and label groups are deterministic', () => {
  const samples: AnalyticsSample[] = [
    { metric: 'latency', value: 10, timestamp: 100, labels: { venue: 'a' } },
    { metric: 'latency', value: 30, timestamp: 200, labels: { venue: 'a' } },
    { metric: 'latency', value: 20, timestamp: 300, labels: { venue: 'b' } },
    { metric: 'errors', value: 1, timestamp: 250, labels: { venue: 'a' } },
  ];
  const filtered = filterAnalyticsSamples(samples, { from: 150, to: 300, metrics: ['latency'], labels: { venue: 'a' } });
  assert.deepEqual(filtered.map((sample) => sample.timestamp), [200]);
  const summaries = summarizeSamples(samples, { metrics: ['latency'] });
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0]?.count, 3);
  assert.equal(summaries[0]?.mean, 20);
  assert.equal(summaries[0]?.min, 10);
  assert.equal(summaries[0]?.max, 30);
  assert.equal(summaries[0]?.p50, 20);
  assert.equal(summaries[0]?.p95, 29);
  assert.equal(summaries[0]?.latest, 20);
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  const grouped = groupSamplesByLabel(samples, 'venue');
  assert.deepEqual(Object.keys(grouped), ['a', 'b']);
  assert.equal(grouped.a?.find((item) => item.metric === 'errors')?.count, 1);
  assert.throws(() => summarizeSamples([{ metric: 'x', value: Number.POSITIVE_INFINITY, timestamp: 1 }]), /invalid analytics sample/);
  assert.throws(() => filterAnalyticsSamples(samples, { from: 2, to: 1 }), /invalid analytics window/);
  assert.throws(() => quantile([], 0.5), /requires finite values/);
});

test('anomaly scans stay deterministic, bounded, and report insufficient samples or zero dispersion', () => {
  const values = [10, 10, 10, 10, 10, 10, 10, 10, 10, 50];
  const z = detectZScoreAnomalies(values, { threshold: 2, timestamps: values.map((_, index) => index * 10) });
  assert.equal(z.method, 'Z_SCORE');
  assert.equal(z.evaluated, 10);
  assert.equal(z.anomalies.length, 1);
  assert.equal(z.anomalies[0]?.index, 9);
  assert.equal(z.anomalies[0]?.direction, 'HIGH');
  assert.equal(z.anomalies[0]?.timestamp, 90);
  const mad = detectMadAnomalies([1, 2, 3, 4, 5, 6, 7, 8, 9, 100], { threshold: 3 });
  assert.equal(mad.method, 'MODIFIED_Z_SCORE');
  assert.equal(mad.anomalies.length, 1);
  assert.equal(mad.anomalies[0]?.value, 100);
  const insufficient = detectZScoreAnomalies([1, 2], { minSamples: 3 });
  assert.equal(insufficient.anomalies.length, 0);
  assert.equal(insufficient.reason, 'insufficient_samples');
  const zero = detectZScoreAnomalies([5, 5, 5, 5], { minSamples: 4 });
  assert.equal(zero.reason, 'zero_dispersion');
  assert.throws(() => detectZScoreAnomalies([1, 2], { threshold: 0 }), /invalid anomaly threshold/);
  assert.throws(() => detectZScoreAnomalies([1, 2], { timestamps: [1] }), /timestamps must align/);
});

test('baselines capture, version, and compare within explicit tolerances', () => {
  const baseline = captureBaselineSnapshot({
    id: 'ops-baseline', source: 'fixture', capturedAt: 500,
    samples: [
      { metric: 'latency', value: 100, timestamp: 100 },
      { metric: 'latency', value: 120, timestamp: 200 },
      { metric: 'cpu', value: 50, timestamp: 150 },
    ],
    metadata: { environment: 'local' },
  });
  assert.equal(baseline.metrics.find((metric) => metric.metric === 'latency')?.mean, 110);
  const registry = createBaselineRegistry([baseline]);
  assert.equal(registry.get('ops-baseline')?.version, '1');
  assert.throws(() => registry.put(baseline), /duplicate baseline version/);
  registry.put({ ...baseline, version: '2', capturedAt: 900 });
  assert.equal(registry.get('ops-baseline')?.version, '2');
  assert.equal(registry.list('ops-baseline').length, 2);
  const comparison = compareToBaseline(baseline, [
    { metric: 'latency', value: 130, timestamp: 600 },
    { metric: 'cpu', value: 50, timestamp: 650 },
    { metric: 'new_metric', value: 1, timestamp: 660 },
  ], { relativeTolerance: 0.1, observedAt: 700 });
  assert.deepEqual(comparison.exceeded, ['latency']);
  assert.deepEqual(comparison.missingMetrics, []);
  assert.deepEqual(comparison.unexpectedMetrics, ['new_metric']);
  const drift = comparison.drifts.find((item) => item.metric === 'latency');
  assert.equal(drift?.direction, 'INCREASED');
  assert.equal(drift?.withinTolerance, false);
  const missing = compareToBaseline(baseline, [{ metric: 'cpu', value: 50, timestamp: 1 }]);
  assert.deepEqual(missing.missingMetrics, ['latency']);
});

test('criteria evaluation distinguishes PASS, FAIL and INCOMPLETE with provenance', () => {
  const criteria = [
    { id: 'accuracy', metric: 'accuracy', operator: '>=' as const, threshold: 0.8, minSamples: 10 },
    { id: 'cost', metric: 'cost', operator: '<=' as const, threshold: 5, required: false },
  ];
  const pass = evaluateAgainstCriteria({
    subject: 'strategy-032', evaluatedAt: 1000, criteria,
    measurements: [{ metric: 'accuracy', value: 0.9, sampleSize: 20, provenance: 'replay-1' }],
    provenance: ['fixture-a'],
  });
  assert.equal(pass.status, 'PASS');
  assert.equal(pass.passedRequired, 1);
  assert.equal(pass.failedRequired, 0);
  assert.equal(pass.missingRequired, 0);
  assert.equal(pass.score, 0.5);
  assert.deepEqual(pass.provenance, ['fixture-a', 'replay-1']);
  const fail = evaluateAgainstCriteria({
    subject: 'strategy-032', criteria,
    measurements: [{ metric: 'accuracy', value: 0.7, sampleSize: 20 }, { metric: 'cost', value: 2 }],
  });
  assert.equal(fail.status, 'FAIL');
  assert.equal(fail.failedRequired, 1);
  const incomplete = evaluateAgainstCriteria({
    subject: 'strategy-032', criteria,
    measurements: [{ metric: 'accuracy', value: 0.9, sampleSize: 5 }],
  });
  assert.equal(incomplete.status, 'INCOMPLETE');
  assert.equal(incomplete.missingRequired, 1);
  assert.equal(incomplete.criteria[0]?.reason, 'insufficient_samples');
  assert.throws(() => evaluateAgainstCriteria({ subject: '', criteria, measurements: [] }), /subject is required/);
  assert.throws(() => evaluateAgainstCriteria({ subject: 'x', criteria: [criteria[0]!, criteria[0]!], measurements: [] }), /duplicate/);
});

test('diagnostics aggregate severity and reject duplicate checks', () => {
  const report = createDiagnosticReport([
    { id: 'b', category: 'context', status: 'OK', message: 'ok', checkedAt: 1 },
    { id: 'a', category: 'runtime', status: 'DEGRADED', message: 'partial', checkedAt: 1, detail: { count: 1 } },
  ], 50);
  assert.equal(report.status, 'DEGRADED');
  assert.deepEqual(report.counts, { OK: 1, DEGRADED: 1, BLOCKED: 0, UNKNOWN: 0 });
  assert.deepEqual(report.checks.map((check) => check.id), ['b', 'a']);
  const collector = createDiagnosticCollector([{ id: 'a', category: 'runtime', status: 'OK', message: 'ok', checkedAt: 1 }]);
  collector.record({ id: 'blocked', category: 'db', status: 'BLOCKED', message: 'down', checkedAt: 2 });
  assert.equal(collector.report(10).status, 'BLOCKED');
  assert.equal(collector.remove('blocked'), true);
  assert.equal(collector.report(10).status, 'OK');
  assert.throws(() => createDiagnosticReport([
    { id: 'dup', category: 'c', status: 'OK', message: 'a', checkedAt: 1 },
    { id: 'dup', category: 'c', status: 'OK', message: 'b', checkedAt: 1 },
  ]), /duplicate diagnostic/);
});

test('optimization proposes bounded variants and never applies or approves changes', () => {
  const request = {
    subject: 'context-compiler',
    baselineVariantId: 'baseline',
    objective: { metric: 'tokens', direction: 'MINIMIZE' as const },
    constraints: [{ metric: 'accuracy_loss', operator: '<=' as const, threshold: 0.02 }],
    minRelativeImprovement: 0.05,
    variants: [
      { id: 'baseline', metrics: { tokens: 1000, accuracy_loss: 0 } },
      { id: 'candidate-a', metrics: { tokens: 800, accuracy_loss: 0.01 } },
      { id: 'candidate-b', metrics: { tokens: 700, accuracy_loss: 0.2 } },
      { id: 'candidate-c', metrics: { tokens: 950, accuracy_loss: 0.01 } },
    ],
  };
  const proposal = proposeOptimization(request);
  assert.equal(proposal.status, 'PROPOSED');
  assert.equal(proposal.selectedVariantId, 'candidate-a');
  assert.equal(proposal.improvement, 0.2);
  assert.equal(proposal.requiresApproval, true);
  assert.equal(proposal.approved, false);
  assert.equal(proposal.applied, false);
  assert.deepEqual(proposal.rejected, [{ variantId: 'candidate-b', reasons: ['constraint_failed:accuracy_loss'] }]);
  assert.equal(proposal.proposalId, proposeOptimization(request).proposalId);
  const noImprovement = proposeOptimization({
    ...request,
    variants: [request.variants[0]!, { id: 'same', metrics: { tokens: 990, accuracy_loss: 0 } }],
  });
  assert.equal(noImprovement.status, 'NO_SAFE_IMPROVEMENT');
  assert.equal(noImprovement.selectedVariantId, undefined);
  const noEligible = proposeOptimization({
    ...request,
    constraints: [{ metric: 'accuracy_loss', operator: '<=', threshold: -1 }],
    variants: [request.variants[0]!, request.variants[2]!],
  });
  assert.equal(noEligible.status, 'NO_ELIGIBLE_VARIANT');
  assert.throws(() => proposeOptimization({ ...request, baselineVariantId: 'missing' }), /baseline variant is unknown/);
  assert.throws(() => proposeOptimization({ ...request, variants: [request.variants[0]!, request.variants[0]!] }), /duplicate optimization variant/);
});
