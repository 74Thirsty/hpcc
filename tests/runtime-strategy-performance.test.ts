import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../adapters/stratagem/strategy-domain.ts';

import { StrategyPerformanceService, type PersistedStrategyOutcome, type StrategyOutcomeRepository } from '../core/trading/strategy-performance.ts';
import { STRATEGY_001_SURVEILLANCE_CONTRACT } from '../core/trading/strategies/adaptive-moving-averages-contract.ts';
import { InMemoryPositionRepository } from '../core/trading/position-lifecycle.ts';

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
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN, organization, contextSources: [], countTokens: (text) => text.length, strategyPerformance: new StrategyPerformanceService(outcomes) });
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
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN, organization: { ...organization, positions: [{ ...organization.positions[0], capabilities: ['strategy:rank'] }] }, contextSources: [], countTokens: () => 0, strategyPerformance: new StrategyPerformanceService(new Outcomes()) });
  await assert.rejects(() => runtime.recordStrategyOutcome('perf-agent', 'trading', { accountId: 'acct', outcomeId: 'out-1', strategyId: 'adv_pivot_point_strategies', marketRegime: 'trend', observationKind: 'paper', outcomeBinaryNet: true }), /capability/i);
});

test('canonical runtime feeds a real strategy surveillance alert through posterior and verified-cost qualification without execution authority', async () => {
  const outcomes = new Outcomes();
  const performance = new StrategyPerformanceService(outcomes);
  const authorizedOrganization = {
    ...organization,
    positions: [{
      ...organization.positions[0],
      capabilities: ['strategy:performance:record', 'strategy:performance:read', 'strategy:rank', 'strategy:evaluate'],
    }],
  };
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: authorizedOrganization, contextSources: [], countTokens: () => 0, strategyPerformance: performance,
    surveillance: { contracts: [STRATEGY_001_SURVEILLANCE_CONTRACT], maxEvents: 10 },
  });
  const bars = Array.from({ length: 60 }, (_, index) => {
    const close = 100 + index;
    return { timestamp: index * 60_000, high: close + 1, low: close - 1, close, volume: 100 };
  });
  const now = Date.now();
  const alerts = await runtime.ingestSurveillanceEvent('perf-agent', 'trading', {
    id: 'qualify-event', kind: 'CANDLE', instrument: 'TEST', occurredAt: now, receivedAt: now,
    payload: { timeframe: '1d', bars, quote: { bid: 158.9, ask: 159.1, observedAt: now, maxAge: 60_000 } },
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].strategyId, 'adv_adaptive_moving_averages');
  assert.equal(alerts[0].executionAuthorized, false);
  await runtime.recordStrategyOutcome('perf-agent', 'trading', {
    accountId: 'acct', outcomeId: 'prior-win', strategyId: alerts[0].strategyId,
    marketRegime: 'trend', observationKind: 'paper', outcomeBinaryNet: true,
  });
  const qualified = await runtime.qualifyAlert('perf-agent', 'trading', 'acct', {
    alert: alerts[0], direction: 'LONG', entry: 159, stop: 155, target: 172, quantity: 1, requiredCapital: 159,
    marketRegime: 'trend', cost: { assetClass: 'equity', spread: 0.02, slippageBps: 2, feePerShare: 0.005, feeScheduleVerified: true },
    missingDataCount: 0, quoteIssueCount: 0,
  });
  assert.equal(qualified.ok, true);
  if (!qualified.ok) return;
  assert.equal(qualified.executionAuthorized, false);
  assert.equal(qualified.candidate.strategyId, 'adv_adaptive_moving_averages');
  assert.equal(qualified.candidate.qualified, true);
  assert.ok((qualified.candidate.expectedValue ?? 0) > 0);
});

test('canonical runtime registers simulated fills and applies quotes to record net strategy outcomes with authorization', async () => {
  const outcomes = new Outcomes();
  const performance = new StrategyPerformanceService(outcomes);
  const positions = new InMemoryPositionRepository();
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization, contextSources: [], countTokens: () => 0, strategyPerformance: performance, positionRepository: positions,
  });
  const opened = await runtime.registerPositionFromFill('perf-agent', 'trading', {
    accountId: 'acct', assignmentId: 'fill-task', marketRegime: 'trend', observationKind: 'paper', openedAt: 1_000,
    cost: { assetClass: 'equity', spread: 0.02, slippageBps: 2, feePerShare: 0.005, feeScheduleVerified: true },
    position: {
      id: 'position:runtime-fill', accountId: 'acct', instrument: 'TEST', strategyId: 'scalp_vwap_reclaim',
      direction: 'LONG', quantity: 2, entry: 100, stop: 95, target: 110, status: 'OPEN',
    },
  });
  assert.equal(opened.status, 'OPEN');
  const updates = await runtime.applyPositionQuote('perf-agent', 'trading', { accountId: 'acct', instrument: 'TEST', price: 110, now: 2_000 });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].action, 'CLOSED');
  assert.equal(updates[0].outcomeRecorded, true);
  const posterior = await runtime.strategyPosterior('perf-agent', 'trading', 'acct', 'scalp_vwap_reclaim', 'trend');
  assert.equal(posterior.ok, true);
  if (posterior.ok) assert.equal(posterior.observations.n, 1);

  const denied = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: { organizationId: 'org', positions: [{ ...organization.positions[0], capabilities: ['strategy:performance:read'] }] },
    contextSources: [], countTokens: () => 0, strategyPerformance: performance, positionRepository: positions,
  });
  await assert.rejects(() => denied.applyPositionQuote('perf-agent', 'trading', { accountId: 'acct', instrument: 'TEST', price: 111 }), /capability|scope/i);
});
