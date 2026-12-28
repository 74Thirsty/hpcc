import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVwapReclaim } from '../core/trading/strategies/vwap-reclaim.ts';
import { runReplay, runWalkForward, type ReplayBar, type ReplayEvaluator } from '../core/trading/replay.ts';
import { StrategyPerformanceService, type PersistedStrategyOutcome, type StrategyOutcomeRepository } from '../core/trading/strategy-performance.ts';

const bars = (count: number, mutate?: (bar: ReplayBar, index: number) => ReplayBar): ReplayBar[] =>
  Array.from({ length: count }, (_, index) => mutate?.({
    timestamp: index + 1, high: 100.2, low: 99.8, close: 100, volume: 100,
  }, index) ?? { timestamp: index + 1, high: 100.2, low: 99.8, close: 100, volume: 100 });

const verifiedCost = { assetClass: 'equity', spread: 0.02, slippageBps: 0, feePerShare: 0.005, feeScheduleVerified: true };

class Outcomes implements StrategyOutcomeRepository {
  readonly rows: PersistedStrategyOutcome[] = [];
  async record(outcome: PersistedStrategyOutcome): Promise<boolean> {
    if (this.rows.some((row) => row.tenantId === outcome.tenantId && row.accountId === outcome.accountId && row.outcomeId === outcome.outcomeId)) return false;
    this.rows.push(outcome);
    return true;
  }
  async list(input: { tenantId: string; accountId: string; strategyId: string; marketRegime?: string }) {
    return this.rows.filter((row) => row.tenantId === input.tenantId && row.accountId === input.accountId
      && row.strategyId === input.strategyId && (!input.marketRegime || row.marketRegime === input.marketRegime));
  }
}

test('replay integrates the real VWAP detector with a verified-cost target exit and records a replay outcome', async () => {
  const series = bars(32, (bar, index) => {
    if (index === 30) return { timestamp: 31, high: 101.2, low: 100.8, close: 101, volume: 300 };
    if (index === 31) return { timestamp: 32, high: 102, low: 101, close: 101.5, volume: 100 };
    return bar;
  });
  const outcomes = new Outcomes();
  const performance = new StrategyPerformanceService(outcomes);
  const result = await runReplay({
    strategyId: 'scalp_vwap_reclaim',
    instrument: 'TEST',
    timeframe: '5m',
    bars: series,
    requiredBars: 30,
    cost: verifiedCost,
    performance,
    tenantId: 'tenant-a',
    accountId: 'account-a',
    marketRegime: 'trend',
    evaluator: ({ bars: visible, quote, instrument, timeframe }) => detectVwapReclaim({ instrument, timeframe, bars: visible, quote }),
  });
  assert.equal(result.schema, 'hpcc.strategy_replay_result');
  assert.equal(result.evaluatedSteps, 1);
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].direction, 'LONG');
  assert.equal(result.trades[0].exitReason, 'target');
  assert.ok(result.trades[0].totalCost > 0);
  assert.ok(result.trades[0].netPnl > 0);
  assert.equal(result.wins, 1);
  assert.equal(result.losses, 0);
  assert.equal(result.recordedOutcomes, 1);
  assert.equal(outcomes.rows.length, 1);
  assert.equal(outcomes.rows[0].outcomeId, result.trades[0].outcomeId);
  assert.equal(outcomes.rows[0].observationKind, 'replay');
  assert.equal(outcomes.rows[0].outcomeBinaryNet, true);
  assert.equal(result.posterior?.ok, true);

  const repeated = await runReplay({
    strategyId: 'scalp_vwap_reclaim',
    instrument: 'TEST',
    timeframe: '5m',
    bars: series,
    requiredBars: 30,
    cost: verifiedCost,
    performance,
    tenantId: 'tenant-a',
    accountId: 'account-a',
    marketRegime: 'trend',
    evaluator: ({ bars: visible, quote, instrument, timeframe }) => detectVwapReclaim({ instrument, timeframe, bars: visible, quote }),
  });
  assert.deepEqual(repeated.trades, result.trades);
  assert.equal(repeated.recordedOutcomes, 0);
  assert.equal(outcomes.rows.length, 1);
});

test('replay applies conservative same-bar stop priority and only exposes bars up to the evaluated index', async () => {
  const series = bars(32, (bar, index) => {
    if (index === 30) return { timestamp: 31, high: 101, low: 100, close: 100.5, volume: 100 };
    if (index === 31) return { timestamp: 32, high: 110, low: 90, close: 105, volume: 100 };
    return bar;
  });
  const seenMaxTimestamps: number[] = [];
  const evaluator: ReplayEvaluator = ({ bars: visible, index }) => {
    seenMaxTimestamps.push(visible[visible.length - 1].timestamp);
    assert.equal(visible.length, index + 1);
    assert.equal(visible[index].timestamp, index + 1);
    return index === 30
      ? { status: 'SIGNAL', strategyId: 'fixture_strategy', direction: 'LONG', entry: 100, stop: 99, target: 101, qualified: true }
      : { status: 'NO_SIGNAL', strategyId: 'fixture_strategy' };
  };
  const result = await runReplay({
    strategyId: 'fixture_strategy', instrument: 'TEST', timeframe: '5m', bars: series,
    requiredBars: 30, cost: verifiedCost, evaluator,
  });
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].exitReason, 'stop');
  assert.equal(result.trades[0].exitPrice, 99);
  assert.equal(result.trades[0].netPnl, -1 - result.trades[0].totalCost);
  assert.ok(seenMaxTimestamps.every((timestamp, index) => timestamp === index + 31));
});

test('replay fails closed without a verified fee schedule or valid input and records nothing', async () => {
  const series = bars(32);
  const evaluator: ReplayEvaluator = () => ({ status: 'SIGNAL', strategyId: 'fixture', direction: 'LONG', entry: 100, stop: 99, target: 101, qualified: true });
  await assert.rejects(() => runReplay({
    strategyId: 'fixture', instrument: 'TEST', timeframe: '5m', bars: series,
    requiredBars: 30, cost: { ...verifiedCost, feeScheduleVerified: false }, evaluator,
  }), /verified fee/i);
  await assert.rejects(() => runReplay({
    strategyId: 'fixture', instrument: 'TEST', timeframe: '5m', bars: series.slice(0, 5),
    requiredBars: 30, cost: verifiedCost, evaluator,
  }), /bars|insufficient/i);
  await assert.rejects(() => runReplay({
    strategyId: 'fixture', instrument: 'TEST', timeframe: '5m', bars: series,
    requiredBars: 30, cost: verifiedCost,
    evaluator: () => ({ status: 'SIGNAL', strategyId: 'fixture', direction: 'LONG', entry: 100, stop: 101, target: 99, qualified: true }),
  }), /stop|signal/i);
  await assert.rejects(() => runReplay({
    strategyId: 'fixture', instrument: 'TEST', timeframe: '5m', bars: series,
    requiredBars: 30, cost: verifiedCost, performance: new StrategyPerformanceService(new Outcomes()), evaluator,
  }), /tenant|account|regime/i);
});

test('walk-forward separates train and test windows, aggregates test outcomes only and prevents future leakage', async () => {
  const series = bars(80, (bar, index) => {
    if (index === 34 || index === 54) return { timestamp: index + 1, high: 100.5, low: 99.5, close: 100, volume: 100 };
    if (index === 35 || index === 55) return { timestamp: index + 1, high: 102, low: 99, close: 101, volume: 100 };
    return bar;
  });
  const evaluator: ReplayEvaluator = ({ bars: visible, index, instrument, timeframe }) => {
    const last = visible[visible.length - 1];
    assert.equal(visible.length, index + 1);
    assert.equal(last.timestamp, visible[index].timestamp);
    if (last.timestamp === 35 || last.timestamp === 55) {
      return {
        status: 'SIGNAL', strategyId: 'scalp_vwap_reclaim', instrument, timeframe,
        direction: 'LONG', entry: 100, stop: 95, target: 101, qualified: true,
      };
    }
    return { status: 'NO_SIGNAL', strategyId: 'scalp_vwap_reclaim', instrument, timeframe };
  };
  const outcomes = new Outcomes();
  const performance = new StrategyPerformanceService(outcomes);
  const result = await runWalkForward({
    strategyId: 'scalp_vwap_reclaim', instrument: 'TEST', timeframe: '5m', bars: series,
    requiredBars: 10, trainBars: 30, testBars: 20, stepBars: 20,
    cost: verifiedCost, evaluator, performance, tenantId: 'tenant-a', accountId: 'account-a', marketRegime: 'trend',
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.schema, 'hpcc.walk_forward_result');
  assert.equal(result.windows.length, 2);
  assert.equal(result.windows[0].train.trades.length, 0);
  assert.equal(result.windows[0].test.trades.length, 1);
  assert.equal(result.windows[0].test.trades[0].entryTimestamp, 35);
  assert.equal(result.windows[1].train.trades.length, 1);
  assert.equal(result.windows[1].train.trades[0].entryTimestamp, 35);
  assert.equal(result.windows[1].test.trades.length, 1);
  assert.equal(result.windows[1].test.trades[0].entryTimestamp, 55);
  assert.equal(result.aggregate.trades, 2);
  assert.equal(result.aggregate.wins, 2);
  assert.equal(result.aggregate.netPnl, result.windows[0].test.trades[0].netPnl + result.windows[1].test.trades[0].netPnl);
  assert.equal(outcomes.rows.length, 2);
  assert.ok(outcomes.rows.every((row) => row.observationKind === 'replay'));
});

test('walk-forward rejects insufficient bars and invalid window sizes', async () => {
  const evaluator: ReplayEvaluator = ({ instrument, timeframe }) => ({ status: 'NO_SIGNAL', strategyId: 'fixture', instrument, timeframe });
  const base = { strategyId: 'fixture', instrument: 'TEST', timeframe: '5m', cost: verifiedCost, evaluator };
  const insufficient = await runWalkForward({ ...base, bars: bars(40), trainBars: 30, testBars: 20 });
  assert.equal(insufficient.ok, false);
  if (!insufficient.ok) assert.equal(insufficient.error, 'insufficient_bars');
  await assert.rejects(() => runWalkForward({ ...base, bars: bars(80), trainBars: 0, testBars: 20 }), /window|train/i);
});
