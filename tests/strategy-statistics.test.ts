import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PRIOR, estimateStrategyPosterior, posteriorFromCounts } from '../core/trading/strategy-statistics.ts';

const closeTo = (actual: number, expected: number, tolerance = 1e-10): void => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to be within ${tolerance} of ${expected}`);
};

test('beta-binomial posterior updates the documented weak prior with net wins and losses', () => {
  const result = posteriorFromCounts({ wins: 7, losses: 3 });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.prior, DEFAULT_PRIOR);
  assert.deepEqual(result.observations, { wins: 7, losses: 3, n: 10 });
  assert.deepEqual(result.posterior, {
    alpha: 9,
    beta: 5,
    mean: 9 / 14,
    variance: (9 * 5) / ((14 ** 2) * 15),
    stddev: Math.sqrt((9 * 5) / ((14 ** 2) * 15)),
  });
  assert.ok(result.credibleInterval95.lower < result.posterior.mean);
  assert.ok(result.credibleInterval95.upper > result.posterior.mean);
  assert.ok(result.credibleInterval95.lower > 0 && result.credibleInterval95.upper < 1);
  closeTo(result.probabilityGreaterThan50, 0.8665771484374998, 1e-12);
});

test('beta-binomial posterior is prior-centered with no observations and rejects invalid counts', () => {
  const empty = posteriorFromCounts({ wins: 0, losses: 0 });
  assert.equal(empty.ok, true);
  if (empty.ok) closeTo(empty.posterior.mean, 0.5);
  assert.equal(posteriorFromCounts({ wins: -1, losses: 0 }).ok, false);
  assert.equal(posteriorFromCounts({ wins: 1.5, losses: 0 }).ok, false);
  assert.equal(posteriorFromCounts({ wins: 0, losses: 0, prior: { alpha: 0, beta: 1 } }).ok, false);
});

test('strategy posterior filters evidence by strategy, regime, and permitted observation kind', () => {
  const outcomes = [
    { strategyId: 'A', marketRegime: 'UP', observationKind: 'paper', outcomeBinaryNet: true },
    { strategyId: 'A', marketRegime: 'UP', observationKind: 'replay', outcomeBinaryNet: false },
    { strategyId: 'A', marketRegime: 'DOWN', observationKind: 'paper', outcomeBinaryNet: true },
    { strategyId: 'B', marketRegime: 'UP', observationKind: 'paper', outcomeBinaryNet: true },
    { strategyId: 'A', marketRegime: 'UP', observationKind: 'synthetic', outcomeBinaryNet: true },
    { strategyId: 'A', marketRegime: 'UP', observationKind: 'paper', outcomeBinaryNet: null },
  ] as const;
  const posterior = estimateStrategyPosterior(outcomes, { strategyId: 'A', regime: 'UP' });
  assert.equal(posterior.ok, true);
  if (!posterior.ok) return;
  assert.deepEqual(posterior.observations, { wins: 1, losses: 1, n: 2 });
  assert.equal(posterior.strategyId, 'A');
  assert.equal(posterior.marketRegime, 'UP');
});
