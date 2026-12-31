import { estimateExecutionCosts, type ExecutionCostInput } from './cost-model.ts';
import type { PosteriorResult } from './strategy-statistics.ts';
import type { StrategyPerformanceService } from './strategy-performance.ts';

export interface ReplayBar {
  timestamp: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ReplayQuote {
  bid: number;
  ask: number;
  observedAt: number;
  maxAge: number;
}

export interface ReplayDetection {
  status: 'SIGNAL' | 'NO_SIGNAL';
  strategyId: string;
  strategyVersion?: string;
  instrument?: string;
  timeframe?: string;
  direction?: 'LONG' | 'SHORT';
  entry?: number;
  stop?: number;
  target?: number;
  quantity?: number;
  qualified?: boolean;
  reason?: string;
}

export interface ReplayEvaluationInput {
  readonly bars: readonly ReplayBar[];
  readonly quote: ReplayQuote;
  readonly index: number;
  readonly instrument: string;
  readonly timeframe: string;
}

export type ReplayEvaluator = (input: ReplayEvaluationInput) => ReplayDetection;

export type ReplayExitReason = 'stop' | 'target' | 'next_bar_close_proxy';

export interface ReplayTrade {
  outcomeId: string;
  strategyId: string;
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  signalTimestamp: number;
  entryTimestamp: number;
  exitTimestamp: number;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  grossPnl: number;
  totalCost: number;
  netPnl: number;
  outcomeBinaryNet: boolean;
  exitReason: ReplayExitReason;
  barIndex: number;
  observationKind: 'replay';
}

export type ReplayCostInput = Omit<ExecutionCostInput, 'entry' | 'stop' | 'quantity'>;

export interface ReplayOptions {
  strategyId: string;
  instrument: string;
  timeframe: string;
  bars: readonly ReplayBar[];
  evaluator: ReplayEvaluator;
  cost: ReplayCostInput;
  requiredBars?: number;
  step?: number;
  maxBars?: number;
  quoteAt?: (bars: readonly ReplayBar[], index: number) => ReplayQuote;
  performance?: StrategyPerformanceService;
  tenantId?: string;
  accountId?: string;
  marketRegime?: string;
}

export interface ReplayResult {
  schema: 'hpcc.strategy_replay_result';
  strategyId: string;
  instrument: string;
  timeframe: string;
  observationKind: 'replay';
  bars: number;
  requiredBars: number;
  evaluatedSteps: number;
  skipped: { noSignal: number; unqualified: number };
  trades: ReplayTrade[];
  wins: number;
  losses: number;
  totalCost: number;
  netPnl: number;
  recordedOutcomes: number;
  posterior?: PosteriorResult;
}

export interface WalkForwardOptions extends ReplayOptions {
  trainBars: number;
  testBars: number;
  stepBars?: number;
}

export interface WalkForwardSegmentSummary {
  trades: ReplayTrade[];
  wins: number;
  losses: number;
  totalCost: number;
  netPnl: number;
}

export interface WalkForwardWindow {
  window: number;
  trainRange: { start: number; end: number };
  testRange: { start: number; end: number };
  train: WalkForwardSegmentSummary;
  test: WalkForwardSegmentSummary;
}

export type WalkForwardResult =
  | {
    ok: false;
    error: 'insufficient_bars';
    bars: number;
    required: number;
  }
  | {
    ok: true;
    schema: 'hpcc.walk_forward_result';
    strategyId: string;
    instrument: string;
    timeframe: string;
    trainBars: number;
    testBars: number;
    stepBars: number;
    windows: WalkForwardWindow[];
    aggregate: {
      windows: number;
      trades: number;
      wins: number;
      losses: number;
      totalCost: number;
      netPnl: number;
      winRate: number | null;
    };
    label: 'HISTORICAL_REPLAY_WALK_FORWARD';
    leakageControls: {
      barSlicePrefixOnly: true;
      trainAndTestSeparated: true;
      testOutcomesOnlyInAggregate: true;
      verifiedCostsRequired: true;
    };
  };

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finitePositive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const safePositiveInt = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

function validateBars(bars: readonly ReplayBar[]): void {
  if (!Array.isArray(bars) || bars.length === 0) throw new Error('replay bars are required');
  let priorTimestamp = -Infinity;
  for (const bar of bars) {
    if (!bar || !Number.isFinite(bar.timestamp) || !finitePositive(bar.high) || !finitePositive(bar.low)
        || !finitePositive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low) {
      throw new Error('replay bars contain malformed market data');
    }
    if (bar.timestamp <= priorTimestamp) throw new Error('replay bars must have strictly increasing timestamps');
    priorTimestamp = bar.timestamp;
  }
}

function validateVerifiedCosts(cost: ReplayCostInput): void {
  if (!cost || typeof cost !== 'object') throw new Error('replay cost inputs are required');
  const estimate = estimateExecutionCosts({ ...cost, entry: 100, stop: 99, quantity: 1 });
  if (!estimate.ok) throw new Error(`replay cost inputs are invalid: ${estimate.reason}`);
  if (!estimate.feeRateVerified) {
    throw new Error('verified fee schedule is required for replay and walk-forward validation');
  }
}

function validateStrategyContext(options: ReplayOptions): void {
  if (!nonEmpty(options.strategyId) || !nonEmpty(options.instrument) || !nonEmpty(options.timeframe)) {
    throw new Error('strategy, instrument and timeframe are required for replay');
  }
  if (!options.evaluator || typeof options.evaluator !== 'function') throw new Error('replay evaluator is required');
  validateVerifiedCosts(options.cost);
  const requiredBars = options.requiredBars ?? 30;
  if (!safePositiveInt(requiredBars)) throw new Error('requiredBars must be a positive integer');
  const step = options.step ?? 1;
  if (!safePositiveInt(step)) throw new Error('replay step must be a positive integer');
  if (options.maxBars !== undefined && !safePositiveInt(options.maxBars)) throw new Error('maxBars must be a positive integer');
  if (options.performance) {
    if (!nonEmpty(options.tenantId) || !nonEmpty(options.accountId) || !nonEmpty(options.marketRegime)) {
      throw new Error('tenantId, accountId and marketRegime are required when recording replay outcomes');
    }
  }
}

function deriveQuote(bar: ReplayBar): ReplayQuote {
  return { bid: bar.close - 0.01, ask: bar.close + 0.01, observedAt: bar.timestamp, maxAge: 0 };
}

function summarizeTrades(trades: readonly ReplayTrade[]): WalkForwardSegmentSummary {
  return {
    trades: [...trades],
    wins: trades.filter((trade) => trade.outcomeBinaryNet).length,
    losses: trades.filter((trade) => !trade.outcomeBinaryNet).length,
    totalCost: trades.reduce((sum, trade) => sum + trade.totalCost, 0),
    netPnl: trades.reduce((sum, trade) => sum + trade.netPnl, 0),
  };
}

async function replayInternal(
  options: ReplayOptions,
  persistence: { record: boolean },
): Promise<ReplayResult> {
  validateStrategyContext(options);
  validateBars(options.bars);
  const requiredBars = options.requiredBars ?? 30;
  const step = options.step ?? 1;
  if (options.bars.length <= requiredBars) {
    throw new Error(`insufficient bars for replay: need more than ${requiredBars}`);
  }
  const endExclusive = Math.min(options.bars.length - 1, options.maxBars ?? options.bars.length - 1);
  const trades: ReplayTrade[] = [];
  let evaluatedSteps = 0;
  let noSignal = 0;
  let unqualified = 0;
  let recordedOutcomes = 0;

  for (let index = requiredBars; index < endExclusive; index += step) {
    const current = options.bars[index];
    if (!current) continue;
    // Only the historical prefix up to the evaluated bar is exposed to the detector.
    const visible = Object.freeze(options.bars.slice(0, index + 1).map((bar) => Object.freeze({ ...bar })));
    const quote = options.quoteAt ? options.quoteAt(visible, index) : deriveQuote(current);
    if (!quote || !finitePositive(quote.bid) || !finitePositive(quote.ask) || quote.ask < quote.bid
        || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) || quote.maxAge < 0) {
      throw new Error('replay quote is invalid');
    }
    evaluatedSteps += 1;
    const signal = options.evaluator({ bars: visible, quote, index, instrument: options.instrument, timeframe: options.timeframe });
    if (!signal || signal.status === 'NO_SIGNAL') {
      noSignal += 1;
      continue;
    }
    if (signal.strategyId !== options.strategyId) throw new Error('replay detector returned a mismatched strategy id');
    if (signal.qualified !== true) {
      unqualified += 1;
      continue;
    }
    const direction = signal.direction;
    if (direction !== 'LONG' && direction !== 'SHORT') throw new Error('invalid replay signal: direction is required');
    const entry = signal.entry;
    const stop = signal.stop;
    const target = signal.target;
    const quantity = signal.quantity ?? 1;
    if (!finitePositive(entry) || !finitePositive(stop) || !finitePositive(target) || !finitePositive(quantity)) {
      throw new Error('invalid replay signal: entry, stop, target and quantity must be positive finite numbers');
    }
    if ((direction === 'LONG' && !(stop < entry && entry < target))
        || (direction === 'SHORT' && !(target < entry && entry < stop))) {
      throw new Error('invalid replay signal: stop and target must bracket entry');
    }
    const cost = estimateExecutionCosts({ ...options.cost, entry, stop, quantity });
    if (!cost.ok) throw new Error(`replay execution cost calculation failed: ${cost.reason}`);
    if (!cost.feeRateVerified) throw new Error('verified fee schedule is required for replay validation');
    const next = options.bars[index + 1];
    let exitPrice = next.close;
    let exitReason: ReplayExitReason = 'next_bar_close_proxy';
    // Conservative same-bar ambiguity handling: protective stop wins before target.
    if (direction === 'LONG') {
      if (next.low <= stop) {
        exitPrice = stop;
        exitReason = 'stop';
      } else if (next.high >= target) {
        exitPrice = target;
        exitReason = 'target';
      }
    } else if (next.high >= stop) {
      exitPrice = stop;
      exitReason = 'stop';
    } else if (next.low <= target) {
      exitPrice = target;
      exitReason = 'target';
    }
    const grossPnl = (direction === 'LONG' ? exitPrice - entry : entry - exitPrice) * quantity;
    const netPnl = grossPnl - cost.totalCost;
    const outcomeBinaryNet = netPnl > 0;
    const outcomeId = `replay:${options.strategyId}:${options.instrument}:${current.timestamp}:${direction}`;
    const trade: ReplayTrade = {
      outcomeId,
      strategyId: options.strategyId,
      instrument: options.instrument,
      timeframe: options.timeframe,
      direction,
      signalTimestamp: current.timestamp,
      entryTimestamp: current.timestamp,
      exitTimestamp: next.timestamp,
      entryPrice: entry,
      exitPrice,
      quantity,
      grossPnl,
      totalCost: cost.totalCost,
      netPnl,
      outcomeBinaryNet,
      exitReason,
      barIndex: index,
      observationKind: 'replay',
    };
    trades.push(trade);
    if (persistence.record && options.performance) {
      const recorded = await options.performance.record({
        tenantId: options.tenantId!,
        accountId: options.accountId!,
        outcomeId,
        strategyId: options.strategyId,
        marketRegime: options.marketRegime!,
        observationKind: 'replay',
        outcomeBinaryNet,
      });
      if (recorded.recorded) recordedOutcomes += 1;
    }
  }

  const summary = summarizeTrades(trades);
  const result: ReplayResult = {
    schema: 'hpcc.strategy_replay_result',
    strategyId: options.strategyId,
    instrument: options.instrument,
    timeframe: options.timeframe,
    observationKind: 'replay',
    bars: options.bars.length,
    requiredBars,
    evaluatedSteps,
    skipped: { noSignal, unqualified },
    trades,
    wins: summary.wins,
    losses: summary.losses,
    totalCost: summary.totalCost,
    netPnl: summary.netPnl,
    recordedOutcomes,
  };
  if (persistence.record && options.performance) {
    result.posterior = await options.performance.posterior({
      tenantId: options.tenantId!,
      accountId: options.accountId!,
      strategyId: options.strategyId,
      marketRegime: options.marketRegime!,
    });
  }
  return result;
}

/** Deterministic source-style replay with verified costs, conservative exits and prefix-only detector visibility. */
export async function runReplay(options: ReplayOptions): Promise<ReplayResult> {
  return replayInternal(options, { record: true });
}

/** Windowed train/test replay. Only test-segment results are aggregated or persisted. */
export async function runWalkForward(options: WalkForwardOptions): Promise<WalkForwardResult> {
  if (!options || !Array.isArray(options.bars)) throw new Error('walk-forward bars are required');
  const trainBars = options.trainBars;
  const testBars = options.testBars;
  const stepBars = options.stepBars ?? testBars;
  if (!safePositiveInt(trainBars) || !safePositiveInt(testBars) || !safePositiveInt(stepBars)) {
    throw new Error('trainBars, testBars and stepBars must be positive integers');
  }
  const required = trainBars + testBars;
  if (options.bars.length < required) {
    return { ok: false, error: 'insufficient_bars', bars: options.bars.length, required };
  }
  const requiredBars = options.requiredBars ?? 30;
  if (!safePositiveInt(requiredBars)) throw new Error('requiredBars must be a positive integer');
  if (requiredBars > trainBars) throw new Error('requiredBars cannot exceed trainBars');
  validateStrategyContext(options);
  validateBars(options.bars);
  const windows: WalkForwardWindow[] = [];
  for (let start = 0; start + required <= options.bars.length; start += stepBars) {
    const trainSlice = options.bars.slice(start, start + trainBars);
    const testStart = start + trainBars;
    const warmupStart = testStart - requiredBars;
    const testSlice = options.bars.slice(warmupStart, testStart + testBars);
    const train = await replayInternal({ ...options, bars: trainSlice, performance: undefined, maxBars: trainSlice.length }, { record: false });
    const test = await replayInternal({ ...options, bars: testSlice, requiredBars, maxBars: testSlice.length }, { record: true });
    windows.push({
      window: windows.length + 1,
      trainRange: { start, end: start + trainBars },
      testRange: { start: testStart, end: testStart + testBars },
      train: summarizeTrades(train.trades),
      test: summarizeTrades(test.trades),
    });
  }
  const testTrades = windows.flatMap((window) => window.test.trades);
  const testSummary = summarizeTrades(testTrades);
  return {
    ok: true,
    schema: 'hpcc.walk_forward_result',
    strategyId: options.strategyId,
    instrument: options.instrument,
    timeframe: options.timeframe,
    trainBars,
    testBars,
    stepBars,
    windows,
    aggregate: {
      windows: windows.length,
      trades: testSummary.trades.length,
      wins: testSummary.wins,
      losses: testSummary.losses,
      totalCost: testSummary.totalCost,
      netPnl: testSummary.netPnl,
      winRate: testSummary.trades.length ? testSummary.wins / testSummary.trades.length : null,
    },
    label: 'HISTORICAL_REPLAY_WALK_FORWARD',
    leakageControls: {
      barSlicePrefixOnly: true,
      trainAndTestSeparated: true,
      testOutcomesOnlyInAggregate: true,
      verifiedCostsRequired: true,
    },
  };
}
