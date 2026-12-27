import { compileContext, type ContextAssignment, type ContextSourceDefinition, type CompiledContext, type TokenCounter } from '../context/compiler.ts';
import { validateOrganizationGraph, type OrganizationGraph } from '../organization/registry.ts';
import { parseRuntimeConfig } from './config.ts';
import type { StateRecord, StateWrite } from '../persistence/state-store.ts';
import { detectAdaptiveMovingAverages, type AdaptiveInput, type AdaptiveResult } from '../trading/strategies/adaptive-moving-averages.ts';
import { detectBreakoutContinuation, type BreakoutInput, type BreakoutResult } from '../trading/strategies/breakout-continuation.ts';
import { detectDca, type DcaInput, type DcaResult } from '../trading/strategies/dca.ts';
import { detectElliottWaveProxy, type ElliottWaveInput, type ElliottWaveResult } from '../trading/strategies/elliott-wave-proxy.ts';
import { detectFibonacciRetracement, type FibonacciInput, type FibonacciResult } from '../trading/strategies/fibonacci-retracement.ts';
import { detectGridTrading, type GridInput, type GridResult } from '../trading/strategies/grid-trading.ts';
import { detectPivotPointStrategies, type PivotPointInput, type PivotPointResult } from '../trading/strategies/pivot-point-strategies.ts';
import { detectTrendFollowing, type TrendFollowingInput, type TrendFollowingResult } from '../trading/strategies/trend-following.ts';
import { detectTurtleTrading, type TurtleInput, type TurtleResult } from '../trading/strategies/turtle-trading.ts';
import { detectBidAskImbalance, type BidAskImbalanceInput, type BidAskImbalanceResult } from '../trading/strategies/bid-ask-imbalance.ts';
import { detectOptionsDeltaGamma, type OptionsDeltaGammaInput, type OptionsDeltaGammaResult } from '../trading/strategies/options-delta-gamma.ts';
import { detectLinearRegressionTrend, type LinearRegressionTrendInput, type LinearRegressionTrendResult } from '../trading/strategies/linear-regression-trend.ts';
import { detectKeltnerReversion, type KeltnerReversionInput, type KeltnerReversionResult } from '../trading/strategies/keltner-reversion.ts';
import { detectIvRankPercentile, type IvRankPercentileInput, type IvRankPercentileResult } from '../trading/strategies/iv-rank-percentile.ts';
import { detectBollingerBandReversion, type BollingerBandReversionInput, type BollingerBandReversionResult } from '../trading/strategies/bollinger-band-reversion.ts';
import { detectLongCallsPuts, type LongCallsPutsInput, type LongCallsPutsResult } from '../trading/strategies/long-calls-puts.ts';
import { detectMeanReversionModel, type MeanReversionModelInput, type MeanReversionModelResult } from '../trading/strategies/mean-reversion-model.ts';
import { detectMaDeviationReversion, type MaDeviationReversionInput, type MaDeviationReversionResult } from '../trading/strategies/ma-deviation-reversion.ts';
import { detectOptionsMomentum, type OptionsMomentumInput, type OptionsMomentumResult } from '../trading/strategies/options-momentum.ts';
import { detectQuantPairsTrading, type QuantPairsTradingInput, type QuantPairsTradingResult } from '../trading/strategies/quant-pairs-trading.ts';
import { detectBidAskDepthImbalance, type BidAskDepthImbalanceInput, type BidAskDepthImbalanceResult } from '../trading/strategies/bid-ask-depth-imbalance.ts';
import { detectVwapReversion, type VwapReversionInput, type VwapReversionResult } from '../trading/strategies/vwap-reversion-077.ts';
import { detectZscoreReversion078, type ZscoreReversion078Input, type ZscoreReversion078Result } from '../trading/strategies/zscore-reversion-078.ts';
import { detectOrderFlowDivergence, type OrderFlowDivergenceInput, type OrderFlowDivergenceResult } from '../trading/strategies/order-flow-divergence.ts';
import { detectLargeTradeCluster, type LargeTradeClusterInput, type LargeTradeClusterResult } from '../trading/strategies/orderflow-large-trade-032.ts';

import { getStrategyDefinition, listStrategyDefinitions } from '../trading/strategies/catalog.ts';
import { StrategyPerformanceService, type PersistedStrategyOutcome } from '../trading/strategy-performance.ts';
import type { PosteriorResult } from '../trading/strategy-statistics.ts';
import { selectOpportunities, type OpportunityCandidate, type RankedOpportunity } from '../trading/opportunity-ranking.ts';
import { detectMarketRegime, type MarketRegimeResult, type RegimeBar } from '../trading/market-regime.ts';
import { SurveillanceEngine, type DetectionContract, type StrategyAlert, type SurveillanceEvent } from '../trading/surveillance.ts';
import { CANONICAL_SURVEILLANCE_CONTRACTS } from '../trading/strategies/surveillance-registry.ts';
import { qualifyStrategyAlert, type AlertQualificationInput, type AlertQualificationResult } from '../trading/alert-qualification.ts';
import type { SurveillanceEventJournal } from '../trading/surveillance-journal.ts';

export interface RuntimeStateStore {
  save(record: StateWrite<unknown>, expectedVersion: number | null): Promise<StateRecord<unknown>>;
}

export interface HpccRuntimeOptions {
  organization: OrganizationGraph;
  tenantId?: string;
  contextSources: readonly ContextSourceDefinition[];
  countTokens: TokenCounter;
  stateStore?: RuntimeStateStore;
  strategyPerformance?: StrategyPerformanceService;
  surveillance?: { contracts: readonly DetectionContract[]; maxEvents: number };
  surveillanceJournal?: SurveillanceEventJournal;
}

export interface RuntimeOpportunityInput extends Omit<OpportunityCandidate, 'posterior'> {
  marketRegime?: string;
}
export interface RuntimeOutcomeInput extends Omit<PersistedStrategyOutcome, 'tenantId'> {}

export type ReadinessState = 'READY' | 'DEGRADED' | 'BLOCKED';
export type RuntimeDependencyState = 'READY' | 'DEGRADED' | 'BLOCKED';
export interface RuntimeHealth {
  status: ReadinessState;
  tradingReady: boolean;
  organizationId: string;
  positions: number;
  contextSources: number;
  checks: {
    initialization: RuntimeDependencyState;
    contextCompilation: RuntimeDependencyState;
    resources: RuntimeDependencyState;
    persistence: RuntimeDependencyState;
    marketData: RuntimeDependencyState;
    strategies: RuntimeDependencyState;
    brokerage: RuntimeDependencyState;
  };
  strategyCatalog: {
    total: number; cataloged: number; registeredStrategies: number;
    executableDetectors: number; surveillanceBoundDetectors: number; runtimeIntegratedDetectors: number;
    independentlyValidatedDetectors: number; endToEndValidatedDetectors: number;
    executionCapableStrategies: number; operationallyVerifiedStrategies: number;
    implemented: number; runtimeIntegrated: number; tested: number; validated: number;
    executionCapable: number; operationallyVerified: number; integrated: number;
    policyOnly: number; setupGateOnly: number; incomplete: number; notImplemented: number;
  };
}

export interface HpccRuntime {
  health(): RuntimeHealth;
  ingestSurveillanceEvent(positionId: string, jurisdiction: string, event: SurveillanceEvent): Promise<readonly StrategyAlert[]>;
  recoverSurveillance(positionId: string, jurisdiction: string): Promise<{ replayed: number; alerts: number }>;
  compileAssignment(assignment: ContextAssignment): CompiledContext;
  evaluateStrategy(positionId: string, jurisdiction: string, strategyId: string, input: AdaptiveInput | BreakoutInput | DcaInput | ElliottWaveInput | FibonacciInput | GridInput | PivotPointInput | TrendFollowingInput | TurtleInput | BidAskImbalanceInput | OptionsDeltaGammaInput | LinearRegressionTrendInput | KeltnerReversionInput | IvRankPercentileInput | BollingerBandReversionInput | LongCallsPutsInput | MeanReversionModelInput | MaDeviationReversionInput | OptionsMomentumInput | QuantPairsTradingInput | BidAskDepthImbalanceInput | VwapReversionInput | ZscoreReversion078Input | OrderFlowDivergenceInput | LargeTradeClusterInput): AdaptiveResult | BreakoutResult | DcaResult | ElliottWaveResult | FibonacciResult | GridResult | PivotPointResult | TrendFollowingResult | TurtleResult | BidAskImbalanceResult | OptionsDeltaGammaResult | LinearRegressionTrendResult | KeltnerReversionResult | IvRankPercentileResult | BollingerBandReversionResult | LongCallsPutsResult | MeanReversionModelResult | MaDeviationReversionResult | OptionsMomentumResult | QuantPairsTradingResult | BidAskDepthImbalanceResult | VwapReversionResult | ZscoreReversion078Result | OrderFlowDivergenceResult | LargeTradeClusterResult;
  classifyMarketRegime(positionId: string, jurisdiction: string, bars: readonly RegimeBar[], options?: { shortPeriod?: number; longPeriod?: number }): MarketRegimeResult;
  recordStrategyOutcome(positionId: string, jurisdiction: string, outcome: RuntimeOutcomeInput): Promise<{ recorded: boolean }>;
  strategyPosterior(positionId: string, jurisdiction: string, accountId: string, strategyId: string, marketRegime?: string): Promise<PosteriorResult>;
  rankOpportunities(positionId: string, jurisdiction: string, accountId: string, candidates: readonly RuntimeOpportunityInput[], limits: { maxPositions: number; maxPerInstrument: number }): Promise<{ ranked: RankedOpportunity[]; selected: RankedOpportunity[] }>;
  qualifyAlert(positionId: string, jurisdiction: string, accountId: string, input: Omit<AlertQualificationInput, 'posterior'>): Promise<AlertQualificationResult>;
  compileAndPersistAssignment(assignment: ContextAssignment): Promise<{ context: CompiledContext; record: StateRecord<unknown> }>;
}

/** Stable ordering for keyset replay: timestamp first, then event ID. */
function compareReplayPosition(
  left: Pick<SurveillanceEvent, 'occurredAt' | 'id'> | { occurredAt: number; eventId: string },
  right: Pick<SurveillanceEvent, 'occurredAt' | 'id'> | { occurredAt: number; eventId: string },
): number {
  const leftId = 'id' in left ? left.id : left.eventId;
  const rightId = 'id' in right ? right.id : right.eventId;
  if (left.occurredAt !== right.occurredAt) return left.occurredAt < right.occurredAt ? -1 : 1;
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
}

/** Canonical runtime boundary for validated organization-bound context compilation. */
export function createHpccRuntime(options: HpccRuntimeOptions): HpccRuntime {
  if (!options || typeof options !== 'object') throw new Error('runtime options are required');
  const validation = validateOrganizationGraph(options.organization);
  if (!validation.valid) throw new Error(`invalid organization graph: ${validation.errors.join('; ')}`);
  const tenantId = options.tenantId ?? options.organization.organizationId;
  if (typeof tenantId !== 'string' || tenantId.trim() === '') throw new Error('runtime tenant id is required');
  if (!Array.isArray(options.contextSources) || typeof options.countTokens !== 'function') {
    throw new Error('runtime context sources and token counter are required');
  }
  const positions = new Map(options.organization.positions.map((position) => [position.id, position]));
  const surveillance = new SurveillanceEngine(options.surveillance ?? {
    contracts: CANONICAL_SURVEILLANCE_CONTRACTS,
    maxEvents: 10_000,
  });
  const catalog = listStrategyDefinitions();
  const testedStrategyIds = new Set([
    'adv_adaptive_moving_averages', 'adv_breakout_continuation',
    'adv_fibonacci_retracement', 'adv_pivot_point_strategies', 'adv_trend_following', 'adv_turtle_trading',
    'micro_bid_ask_imbalance', 'opt_delta_and_gamma_analysis', 'quant_linear_regression', 'strat_mr_keltner',
    'opt_iv_rank_percentile', 'strat_mr_bbands', 'opt_long_calls_puts',
    'quant_mean_reversion_model', 'strat_mr_ma_deviation',    'opt_options_momentum', 'quant_pairs_trading', 'orderflow_bid_ask_imbalance', 'strat_mr_vwap', 'strat_mr_zscore', 'orderflow_divergence', 'orderflow_large_trade',
  ]);
  const implemented = catalog.filter((entry) => entry.status === 'INTEGRATED').length;
  const runtimeIntegrated = implemented;
  const strategyCatalog = {
    total: catalog.length,
    cataloged: catalog.length,
    registeredStrategies: catalog.length,
    executableDetectors: implemented,
    surveillanceBoundDetectors: CANONICAL_SURVEILLANCE_CONTRACTS.length,
    runtimeIntegratedDetectors: runtimeIntegrated,
    independentlyValidatedDetectors: 0,
    endToEndValidatedDetectors: 0,
    executionCapableStrategies: 0,
    operationallyVerifiedStrategies: 0,
    implemented,
    runtimeIntegrated,
    tested: catalog.filter((entry) => testedStrategyIds.has(entry.id)).length,
    validated: 0,
    executionCapable: 0,
    operationallyVerified: 0,
    integrated: runtimeIntegrated,
    policyOnly: catalog.filter((entry) => entry.status === 'POLICY_ONLY').length,
    setupGateOnly: catalog.filter((entry) => entry.status === 'SETUP_GATE_ONLY').length,
    incomplete: catalog.filter((entry) => entry.status === 'INCOMPLETE').length,
    notImplemented: catalog.filter((entry) => entry.status === 'NOT_IMPLEMENTED').length,
  };
  return {
    health() {
      const checks: RuntimeHealth['checks'] = {
        initialization: 'READY',
        contextCompilation: options.contextSources.length > 0 ? 'READY' : 'BLOCKED',
        resources: 'BLOCKED',
        persistence: options.stateStore ? 'READY' : 'BLOCKED',
        marketData: 'BLOCKED',
        strategies: strategyCatalog.integrated > 0 ? 'DEGRADED' : 'BLOCKED',
        brokerage: 'BLOCKED',
      };
      const tradingReady = checks.initialization === 'READY'
        && checks.contextCompilation === 'READY'
        && checks.persistence === 'READY'
        && checks.marketData === 'READY'
        && checks.strategies === 'READY'
        && checks.brokerage === 'READY';
      const status: ReadinessState = tradingReady
        ? 'READY'
        : checks.initialization === 'BLOCKED' || checks.contextCompilation === 'BLOCKED'
          ? 'BLOCKED'
          : 'DEGRADED';
      return {
        status,
        tradingReady,
        organizationId: options.organization.organizationId,
        positions: options.organization.positions.length,
        contextSources: options.contextSources.length,
        checks,
        strategyCatalog,
      };
    },
    async ingestSurveillanceEvent(positionId, jurisdiction, event) {
      const position = positions.get(positionId);
      if (!position) throw new Error(`unknown position id: ${positionId}`);
      if (!position.jurisdiction.includes(jurisdiction)) throw new Error(`surveillance jurisdiction is not granted to position ${position.id}`);
      if (!position.capabilities.includes('strategy:evaluate')) throw new Error(`position ${position.id} lacks strategy:evaluate capability`);
      await options.surveillanceJournal?.append(tenantId, event);
      return surveillance.ingest(event);
    },
    async recoverSurveillance(positionId, jurisdiction) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:evaluate')) {
        throw new Error('position lacks authorized surveillance recovery scope');
      }
      if (!options.surveillanceJournal) throw new Error('durable surveillance journal is not configured');
      let replayed = 0;
      let alerts = 0;
      let cursor: import('../trading/surveillance-journal.ts').ReplayCursor | undefined;
      while (true) {
        const page = await options.surveillanceJournal.replayPage(tenantId, cursor, 500);
        if (!Array.isArray(page.events) || page.events.length > 500) {
          throw new Error('surveillance replay page exceeds the requested bound');
        }
        let previousEvent: SurveillanceEvent | undefined;
        for (const event of page.events) {
          if (!event || typeof event.id !== 'string' || event.id.trim().length === 0 || !Number.isSafeInteger(event.occurredAt)) {
            throw new Error('surveillance replay page contains an invalid event');
          }
          if (previousEvent && compareReplayPosition(previousEvent, event) >= 0) {
            throw new Error('surveillance replay page is not strictly ordered');
          }
          if (cursor && compareReplayPosition(cursor, event) >= 0) {
            throw new Error('surveillance replay event does not advance beyond cursor');
          }
          previousEvent = event;
        }
        if (page.nextCursor) {
          if (!Number.isSafeInteger(page.nextCursor.occurredAt) || typeof page.nextCursor.eventId !== 'string' || page.nextCursor.eventId.trim().length === 0) {
            throw new Error('surveillance replay returned an invalid cursor');
          }
          const lastEvent = page.events.at(-1);
          if (!lastEvent || compareReplayPosition(lastEvent, page.nextCursor) !== 0) {
            throw new Error('surveillance replay cursor does not match the last event in its page');
          }
          if (cursor && compareReplayPosition(cursor, page.nextCursor) >= 0) {
            throw new Error('surveillance replay cursor did not advance');
          }
        }
        for (const event of page.events) alerts += surveillance.ingest(event).length;
        replayed += page.events.length;
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return { replayed, alerts };
    },
    compileAssignment(assignment) {
      const position = positions.get(assignment?.positionId);
      if (!position) throw new Error(`unknown position id: ${assignment?.positionId ?? ''}`);
      if (!position.jurisdiction.includes(assignment.jurisdiction)) {
        throw new Error(`assignment jurisdiction is not granted to position ${position.id}`);
      }
      return compileContext(options.contextSources, assignment, options.countTokens);
    },
    evaluateStrategy(positionId, jurisdiction, strategyId, input) {
      const position = positions.get(positionId);
      if (!position) throw new Error(`unknown position id: ${positionId}`);
      if (!position.jurisdiction.includes(jurisdiction)) {
        throw new Error(`strategy evaluation jurisdiction is not granted to position ${position.id}`);
      }
      if (!position.capabilities.includes('strategy:evaluate')) {
        throw new Error(`position ${position.id} lacks strategy:evaluate capability`);
      }
      const definition = getStrategyDefinition(strategyId);
      if (!definition) throw new Error(`unknown strategy: ${strategyId}`);
      if (definition.status === 'NOT_IMPLEMENTED') throw new Error(`strategy is not implemented: ${strategyId}`);
      if (strategyId === 'adv_adaptive_moving_averages') {
        return detectAdaptiveMovingAverages(input as AdaptiveInput);
      }
      if (strategyId === 'adv_breakout_continuation') {
        return detectBreakoutContinuation(input as BreakoutInput);
      }
      if (strategyId === 'adv_dca') return detectDca(input as DcaInput);
      if (strategyId === 'adv_elliott_wave_analysis') return detectElliottWaveProxy(input as ElliottWaveInput);
      if (strategyId === 'adv_fibonacci_retracement') return detectFibonacciRetracement(input as FibonacciInput);
      if (strategyId === 'adv_trend_following') return detectTrendFollowing(input as TrendFollowingInput);
      if (strategyId === 'adv_turtle_trading') return detectTurtleTrading(input as TurtleInput);
      if (strategyId === 'adv_grid_trading') return detectGridTrading(input as GridInput);
      if (strategyId === 'adv_pivot_point_strategies') return detectPivotPointStrategies(input as PivotPointInput);
      if (strategyId === 'micro_bid_ask_imbalance') return detectBidAskImbalance(input as BidAskImbalanceInput);
      if (strategyId === 'opt_delta_and_gamma_analysis') return detectOptionsDeltaGamma(input as OptionsDeltaGammaInput);
      if (strategyId === 'quant_linear_regression') return detectLinearRegressionTrend(input as LinearRegressionTrendInput);
      if (strategyId === 'strat_mr_keltner') return detectKeltnerReversion(input as KeltnerReversionInput);
      if (strategyId === 'opt_iv_rank_percentile') return detectIvRankPercentile(input as IvRankPercentileInput);
      if (strategyId === 'strat_mr_bbands') return detectBollingerBandReversion(input as BollingerBandReversionInput);
      if (strategyId === 'opt_long_calls_puts') return detectLongCallsPuts(input as LongCallsPutsInput);
      if (strategyId === 'quant_mean_reversion_model') return detectMeanReversionModel(input as MeanReversionModelInput);
      if (strategyId === 'strat_mr_ma_deviation') return detectMaDeviationReversion(input as MaDeviationReversionInput);
      if (strategyId === 'opt_options_momentum') return detectOptionsMomentum(input as OptionsMomentumInput);
      if (strategyId === 'quant_pairs_trading') return detectQuantPairsTrading(input as QuantPairsTradingInput);
      if (strategyId === 'orderflow_bid_ask_imbalance') return detectBidAskDepthImbalance(input as BidAskDepthImbalanceInput);
      if (strategyId === 'strat_mr_vwap') return detectVwapReversion(input as VwapReversionInput);
      if (strategyId === 'strat_mr_zscore') return detectZscoreReversion078(input as ZscoreReversion078Input);
      if (strategyId === 'orderflow_divergence') return detectOrderFlowDivergence(input as OrderFlowDivergenceInput);
      if (strategyId === 'orderflow_large_trade') return detectLargeTradeCluster(input as LargeTradeClusterInput);
      throw new Error(`unknown or unimplemented strategy: ${strategyId}`);
    },
    classifyMarketRegime(positionId, jurisdiction, bars, regimeOptions) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction)) throw new Error('market regime jurisdiction is not granted to this position');
      if (!position.capabilities.includes('strategy:evaluate')) throw new Error('position lacks strategy:evaluate capability');
      return detectMarketRegime(bars, regimeOptions);
    },
    async recordStrategyOutcome(positionId, jurisdiction, outcome) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:performance:record')) {
        throw new Error('position lacks required strategy performance recording capability or jurisdiction');
      }
      if (!options.strategyPerformance) throw new Error('strategy performance persistence is not configured');
      return options.strategyPerformance.record({ ...outcome, tenantId });
    },
    async strategyPosterior(positionId, jurisdiction, accountId, strategyId, marketRegime) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:performance:read')) {
        throw new Error('position lacks authorized strategy performance read scope');
      }
      if (!options.strategyPerformance) throw new Error('strategy performance persistence is not configured');
      return options.strategyPerformance.posterior({ tenantId, accountId, strategyId, marketRegime });
    },
    async rankOpportunities(positionId, jurisdiction, accountId, candidates, limits) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:rank')) {
        throw new Error('position lacks authorized strategy ranking scope');
      }
      if (!options.strategyPerformance) throw new Error('strategy performance persistence is not configured');
      const scored: OpportunityCandidate[] = await Promise.all(candidates.map(async (candidate) => {
        const definition = getStrategyDefinition(candidate.strategyId);
        if (!definition || definition.status !== 'INTEGRATED') throw new Error(`strategy is not execution-ready for ranking: ${candidate.strategyId}`);
        const posterior = await options.strategyPerformance!.posterior({ tenantId, accountId, strategyId: candidate.strategyId, marketRegime: candidate.marketRegime });
        if (!posterior.ok) throw new Error(`strategy posterior unavailable: ${posterior.error}`);
        return { ...candidate, posterior: { mean: posterior.posterior.mean, stddev: posterior.posterior.stddev, observations: posterior.observations.n } };
      }));
      return selectOpportunities(scored, limits);
    },
    async qualifyAlert(positionId, jurisdiction, accountId, input) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:rank')) {
        throw new Error('position lacks authorized strategy ranking scope');
      }
      if (!options.strategyPerformance) throw new Error('strategy performance persistence is not configured');
      if (input.alert.strategyId.length === 0 || input.alert.instrument.length === 0) throw new Error('alert identity is invalid');
      const posterior = await options.strategyPerformance.posterior({ tenantId, accountId, strategyId: input.alert.strategyId, marketRegime: input.marketRegime });
      if (!posterior.ok) return { ok: false, reason: `posterior_unavailable:${posterior.error}`, executionAuthorized: false };
      return qualifyStrategyAlert({ ...input, posterior: { mean: posterior.posterior.mean, stddev: posterior.posterior.stddev, observations: posterior.observations.n } });
    },
    async compileAndPersistAssignment(assignment) {
      if (!options.stateStore) throw new Error('durable state store is not configured');
      const context = this.compileAssignment(assignment);
      const record: StateWrite<unknown> = {
        tenantId,
        namespace: 'assignments',
        id: assignment.id,
        payload: {
          assignmentId: assignment.id,
          positionId: assignment.positionId,
          jurisdiction: assignment.jurisdiction,
          context: { included: context.included, excluded: context.excluded, totalTokens: context.totalTokens, compilerVersion: context.compilerVersion },
          preparedAt: new Date().toISOString(),
        },
      };
      const saved = await options.stateStore.save(record, null);
      return { context, record: saved };
    },
  };
}

export function createHpccRuntimeFromConfig(value: unknown, countTokens: TokenCounter, stateStore?: RuntimeStateStore): HpccRuntime {
  const config = parseRuntimeConfig(value);
  return createHpccRuntime({
    tenantId: config.tenantId,
    organization: config.organization,
    contextSources: config.contextSources,
    countTokens,
    stateStore,
  });
}
