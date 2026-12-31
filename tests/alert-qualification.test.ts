import test from 'node:test';
import assert from 'node:assert/strict';
import { qualifyStrategyAlert } from '../core/trading/alert-qualification.ts';
import type { StrategyAlert } from '../core/trading/surveillance.ts';

const alert: StrategyAlert = {
  alertId: 's1:TEST:e1', strategyId: 's1', strategyVersion: '1', instrument: 'TEST', eventId: 'e1', detectedAt: 1,
  state: 'TRIGGERED', reason: 'fixture', evidence: {}, executionAuthorized: false,
};
const base = {
  alert, direction: 'LONG' as const, entry: 100, stop: 95, target: 110, quantity: 2, requiredCapital: 200,
  marketRegime: 'trend', posterior: { mean: 0.65, stddev: 0.1, observations: 20 },
  cost: { assetClass: 'equity', spread: 0.1, slippageBps: 2, feePerShare: 0.005, feeScheduleVerified: true },
  missingDataCount: 0, quoteIssueCount: 0,
};

test('qualifies an alert using posterior, round-trip costs and net EV, without execution authority', () => {
  const result = qualifyStrategyAlert(base);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.ok(result.candidate.expectedValue > 0);
  assert.equal(result.candidate.posterior.mean, 0.65);
  assert.equal(result.feeVerified, true);
  assert.equal(result.executionAuthorized, false);
  assert.equal(result.ranked.reason, 'qualified');
});

test('fails closed on unverified fee schedule and non-signal alert state', () => {
  const unverified = qualifyStrategyAlert({ ...base, cost: { ...base.cost, feeScheduleVerified: false } });
  assert.deepEqual(unverified, { ok: false, reason: 'fee_schedule_unverified', executionAuthorized: false });
  const dormant = qualifyStrategyAlert({ ...base, alert: { ...alert, state: 'MONITORING' } });
  assert.deepEqual(dormant, { ok: false, reason: 'alert_not_eligible', executionAuthorized: false });
});
