import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { StrategyPerformanceService, type PersistedStrategyOutcome, type StrategyOutcomeRepository } from '../core/trading/strategy-performance.ts';

class Outcomes implements StrategyOutcomeRepository {
  readonly rows: PersistedStrategyOutcome[] = [];
  async record(row: PersistedStrategyOutcome): Promise<boolean> { if (this.rows.some((r) => r.tenantId === row.tenantId && r.accountId === row.accountId && r.outcomeId === row.outcomeId)) return false; this.rows.push(row); return true; }
  async list(input: { tenantId: string; accountId: string; strategyId: string; marketRegime?: string }) {
    return this.rows.filter((row) => row.tenantId === input.tenantId && row.accountId === input.accountId && row.strategyId === input.strategyId && (!input.marketRegime || row.marketRegime === input.marketRegime));
  }
}

const organization = { organizationId: 'org', positions: [
  { id: 'perf-agent', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'], capabilities: ['strategy:performance:record', 'strategy:performance:read', 'strategy:rank'] },
] };

test('canonical runtime scopes strategy outcomes and derives ranking posterior from persistence', async () => {
  const outcomes = new Outcomes();
  const runtime = createHpccRuntime({ organization, contextSources: [], countTokens: (text) => text.length, strategyPerformance: new StrategyPerformanceService(outcomes) });
  const result = await runtime.recordStrategyOutcome('perf-agent', 'trading', { accountId: 'acct', outcomeId: 'out-1', strategyId: 'adv_pivot_point_strategies', marketRegime: 'trend', observationKind: 'paper', outcomeBinaryNet: true });
  assert.equal(result.recorded, true);
  const ranked = await runtime.rankOpportunities('perf-agent', 'trading', 'acct', [{ strategyId: 'adv_pivot_point_strategies', instrument: 'AAA', direction: 'LONG', qualified: true, expectedValue: 4, requiredCapital: 100, costToRiskRatio: 0.1, missingDataCount: 0, quoteIssueCount: 0, marketRegime: 'trend' }], { maxPositions: 1, maxPerInstrument: 1 });
  assert.equal(ranked.selected.length, 1);
  assert.equal(ranked.selected[0].posterior.observations, 1);
  assert.equal(ranked.selected[0].posterior.mean, 0.6);
  const alert = { alertId: 'id', strategyId: 'adv_pivot_point_strategies', strategyVersion: '1', instrument: 'AAA', eventId: 'e', detectedAt: 1, state: 'TRIGGERED' as const, reason: 'fixture', evidence: {}, executionAuthorized: false as const };
  const qualified = await runtime.qualifyAlert('perf-agent', 'trading', 'acct', {
    alert, direction: 'LONG', entry: 100, stop: 95, target: 110, quantity: 1, requiredCapital: 100,
    marketRegime: 'trend', cost: { assetClass: 'equity', spread: 0.01, feePerShare: 0, feeScheduleVerified: true },
    missingDataCount: 0, quoteIssueCount: 0,
  });
  assert.equal(qualified.ok, true);
  if (qualified.ok) assert.equal(qualified.executionAuthorized, false);
});

test('canonical runtime denies strategy-performance writes without capability', async () => {
  const runtime = createHpccRuntime({ organization: { ...organization, positions: [{ ...organization.positions[0], capabilities: ['strategy:rank'] }] }, contextSources: [], countTokens: () => 0, strategyPerformance: new StrategyPerformanceService(new Outcomes()) });
  await assert.rejects(() => runtime.recordStrategyOutcome('perf-agent', 'trading', { accountId: 'acct', outcomeId: 'out-1', strategyId: 'adv_pivot_point_strategies', marketRegime: 'trend', observationKind: 'paper', outcomeBinaryNet: true }), /capability/i);
});
