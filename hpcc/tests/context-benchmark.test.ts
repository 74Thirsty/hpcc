import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmarkContextOptimization } from '../core/context/optimization.ts';
import { runFrozenContextBenchmark, FROZEN_CONTEXT_BENCHMARK_FIXTURES } from '../benchmarks/runner.ts';
import { summarizeContextBenchmark } from '../benchmarks/metrics.ts';

const tokens = (text: string) => text.trim() ? text.trim().split(/\s+/).length : 0;

test('frozen representative task benchmark achieves at least 70% context-token overhead reduction without capability loss', () => {
  const report = runFrozenContextBenchmark(tokens, 1_800_000_000_000);
  assert.equal(report.benchmarkVersion, 'hpcc-context-benchmark-v1');
  assert.equal(report.fixtureCount, FROZEN_CONTEXT_BENCHMARK_FIXTURES.length);
  assert.equal(report.capabilityPreserved, true);
  assert.ok(report.conventionalTokens > 0);
  assert.ok(report.progressiveTokens > 0);
  assert.ok(report.reduction >= 0.7, `expected >=70% reduction, got ${(report.reduction * 100).toFixed(2)}%`);
  assert.ok(report.minReduction >= 0.7);
  for (const task of report.tasks) {
    assert.equal(task.mandatoryRetained, true);
    assert.equal(task.requiredContextRetained, true);
    assert.equal(task.capabilityPreserved, true);
    assert.ok(task.conventionalTokens > task.progressiveTokens);
  }
  assert.match(summarizeContextBenchmark(report), /% reduction; capabilityPreserved=true/);
});

test('benchmark reports actual token counts and adjusts to tokenizer and fixture set', () => {
  const doubleTokens = (text: string) => tokens(text) * 2;
  const one = benchmarkContextOptimization([FROZEN_CONTEXT_BENCHMARK_FIXTURES[0]], tokens, { measuredAt: 10 });
  const two = benchmarkContextOptimization([FROZEN_CONTEXT_BENCHMARK_FIXTURES[0]], doubleTokens, { measuredAt: 10 });
  assert.equal(two.conventionalTokens, one.conventionalTokens * 2);
  assert.equal(two.progressiveTokens, one.progressiveTokens * 2);
  assert.equal(two.reduction, one.reduction);
  assert.equal(one.fixtureCount, 1);
  assert.equal(one.tasks.length, 1);
});

test('benchmark rejects empty fixtures rather than reporting an unmeasured optimization', () => {
  assert.throws(() => benchmarkContextOptimization([], tokens), /at least one fixture/);
});
