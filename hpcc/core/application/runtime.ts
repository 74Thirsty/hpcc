import type { ContextAssignment, ContextSourceDefinition, CompiledContext, TokenCounter } from '../context/compiler.ts';
import { ContextEngine, type ContextEngineDiagnostics, type ProgressiveCompiledContext } from '../context/progressive-loader.ts';
import { verifyManifest } from '../context/manifest.ts';
import type { RichContextSource } from '../context/validation.ts';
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
import { detectLiquidityAbsorption, type LiquidityAbsorptionInput, type LiquidityAbsorptionResult } from '../trading/strategies/orderflow-liquidity-absorption-033.ts';
import { detectLiquiditySweep, type LiquiditySweepInput, type LiquiditySweepResult } from '../trading/strategies/orderflow-liquidity-sweep-034.ts';
import { detectVolumeDelta, type VolumeDeltaInput, type VolumeDeltaResult } from '../trading/strategies/orderflow-volume-delta-035.ts';
import { detectFailedBreakoutScalper, type FailedBreakoutInput, type FailedBreakoutResult } from '../trading/strategies/failed-breakout-scalper-047.ts';
import { detectShortHorizonMeanReversion, type MeanReversionInput as ScalpMeanReversionInput, type MeanReversionResult as ScalpMeanReversionResult } from '../trading/strategies/short-horizon-mean-reversion-scalper-048.ts';
import { detectMicroPullbackScalper, type MicroPullbackInput, type MicroPullbackResult } from '../trading/strategies/micro-pullback-scalper-049.ts';
import { detectMomentumContinuationScalper, type MomentumContinuationInput, type MomentumContinuationResult } from '../trading/strategies/momentum-continuation-scalper-050.ts';
import { detectOpeningRangeBreakoutScalper, type OpeningRangeInput, type OpeningRangeResult } from '../trading/strategies/opening-range-breakout-scalper-051.ts';
import { detectBollingerBandScalping, type BollingerBandScalpingInput, type BollingerBandScalpingResult } from '../trading/strategies/bollinger-band-scalping-079.ts';
import { detectEmaCrossoverScalping, type EmaCrossoverScalpingInput, type EmaCrossoverScalpingResult } from '../trading/strategies/ema-crossover-scalping-080.ts';
import { detectMomentumScalping, type MomentumScalpingInput, type MomentumScalpingResult } from '../trading/strategies/momentum-scalping-081.ts';
import { detectRsiScalping, type RsiScalpingInput, type RsiScalpingResult } from '../trading/strategies/rsi-scalping-083.ts';
import { detectMarketProfile, type MarketProfileInput, type MarketProfileResult } from '../trading/strategies/adv-market-profile.ts';
import { detectVolumeProfile, type VolumeProfileInput, type VolumeProfileResult } from '../trading/strategies/adv-volume-profile.ts';
import { detectCumulativeVolumeDelta, type CumulativeVolumeDeltaInput, type CumulativeVolumeDeltaResult } from '../trading/strategies/micro-cumulative-volume-delta.ts';
import { estimateExecutionCost, type ExecutionCostInput, type ExecutionCostResult } from '../trading/strategies/execution-cost-estimation.ts';
import { detectLiquidityDetection, type LiquidityDetectionInput, type LiquidityDetectionResult } from '../trading/strategies/micro-liquidity-detection.ts';
import { detectOrderBookImbalance, type OrderBookImbalanceInput, type OrderBookImbalanceResult } from '../trading/strategies/micro-order-book-imbalance.ts';
import { detectOrderBookPressure, type OrderBookPressureInput, type OrderBookPressureResult } from '../trading/strategies/micro-order-book-pressure.ts';
import { detectSpreadDynamics, type SpreadDynamicsInput, type SpreadDynamicsResult } from '../trading/strategies/micro-spread-dynamics.ts';
import { detectTradeFlowImbalance, type TradeFlowImbalanceInput, type TradeFlowImbalanceResult } from '../trading/strategies/micro-trade-flow-imbalance.ts';
import { detectVolumeDelta as detectMicroVolumeDelta, type VolumeDeltaInput as MicroVolumeDeltaInput, type VolumeDeltaResult as MicroVolumeDeltaResult } from '../trading/strategies/micro-volume-delta.ts';
import { detectImpliedVolatilityAnalysis, type ImpliedVolatilityAnalysisInput, type ImpliedVolatilityAnalysisResult } from '../trading/strategies/opt-implied-volatility-analysis.ts';
import { detectThetaDecay, type ThetaDecayInput, type ThetaDecayResult } from '../trading/strategies/opt-theta-decay.ts';
import { detectVegaExposure, type VegaExposureInput, type VegaExposureResult } from '../trading/strategies/opt-vega-exposure.ts';
import { detectVolatilitySkewAndTermStructure, type VolatilitySkewAndTermStructureInput, type VolatilitySkewAndTermStructureResult } from '../trading/strategies/opt-volatility-skew-and-term-structure.ts';
import { detectPutCallRatio, type PutCallRatioInput, type PutCallRatioResult } from '../trading/strategies/put-call-ratio.ts';
import { detectAutoregressiveModel, type AutoregressiveModelInput, type AutoregressiveModelResult } from '../trading/strategies/quant-autoregressive-model.ts';
import { detectQuantCointegration, type QuantCointegrationInput, type QuantCointegrationResult } from '../trading/strategies/quant-cointegration.ts';
import { detectQuantCrossSectionalRelativeStrength, type QuantCrossSectionalRelativeStrengthInput, type QuantCrossSectionalRelativeStrengthResult } from '../trading/strategies/quant-cross-sectional-relative-strength.ts';
import { detectQuantGarchVolatilityModel, type QuantGarchVolatilityModelInput, type QuantGarchVolatilityModelResult } from '../trading/strategies/quant-garch-volatility-model.ts';
import { detectQuantKalmanFilter, type QuantKalmanFilterInput, type QuantKalmanFilterResult } from '../trading/strategies/quant-kalman-filter.ts';
import { detectMomentumRanking, type MomentumRankingInput, type MomentumRankingResult } from '../trading/strategies/momentum-ranking.ts';
import { detectStatisticalArbitrage, type StatisticalArbitrageInput, type StatisticalArbitrageResult } from '../trading/strategies/statistical-arbitrage.ts';
import { detectZscoreStationarity, type ZscoreStationarityInput, type ZscoreStationarityResult } from '../trading/strategies/zscore-stationarity.ts';
import { detectVwapReclaim, type VwapReclaimInput, type VwapSignal } from '../trading/strategies/vwap-reclaim.ts';
import { detectSniperFailedBreakoutReversal, type SniperFailedBreakoutReversalInput, type SniperFailedBreakoutReversalResult } from '../trading/strategies/sniper-failed-breakout-reversal.ts';
import { detectSniperLiquiditySweepReclaim, type SniperLiquiditySweepReclaimInput, type SniperLiquiditySweepReclaimResult } from '../trading/strategies/sniper-liquidity-sweep-reclaim.ts';
import { detectSniperMultiTimeframeConfluence, type SniperMultiTimeframeConfluenceInput, type SniperMultiTimeframeConfluenceResult } from '../trading/strategies/sniper-multitimeframe-confluence.ts';
import { detectSniperSupportResistanceRejection, type SniperSupportResistanceRejectionInput, type SniperSupportResistanceRejectionResult } from '../trading/strategies/sniper-support-resistance-rejection.ts';
import { detectSniperVolatilityCompressionBreakout, type SniperVolatilityCompressionBreakoutInput, type SniperVolatilityCompressionBreakoutResult } from '../trading/strategies/sniper-volatility-compression-breakout.ts';
import { detectStratBreakoutDonchian, type StratBreakoutDonchianInput, type StratBreakoutDonchianResult } from '../trading/strategies/strat-breakout-donchian.ts';
import { detectStratBreakoutHighLow, type StratBreakoutHighLowInput, type StratBreakoutHighLowResult } from '../trading/strategies/strat-breakout-high-low.ts';
import { detectStratBreakoutLiquiditySweep, type StratBreakoutLiquiditySweepInput, type StratBreakoutLiquiditySweepResult } from '../trading/strategies/strat-breakout-liquidity-sweep.ts';
import { detectBreakoutMomentumAccel, type BreakoutMomentumAccelInput, type BreakoutMomentumAccelResult } from '../trading/strategies/breakout-momentum-accel-061.ts';
import { detectBreakoutRangeCompression, type BreakoutRangeCompressionInput, type BreakoutRangeCompressionResult } from '../trading/strategies/breakout-range-compression-062.ts';
import { detectBreakoutSr, type BreakoutSrInput, type BreakoutSrResult } from '../trading/strategies/breakout-sr-063.ts';
import { detectBreakoutStopRun, type BreakoutStopRunInput, type BreakoutStopRunResult } from '../trading/strategies/breakout-stop-run-064.ts';
import { detectBreakoutVolExpansion, type BreakoutVolExpansionInput, type BreakoutVolExpansionResult } from '../trading/strategies/breakout-vol-expansion-065.ts';
import { detectBreakoutVolumeConfirmed, type BreakoutVolumeConfirmedInput, type BreakoutVolumeConfirmedResult } from '../trading/strategies/breakout-volume-confirmed-066.ts';
import { detectMomMacdCross, type MomMacdCrossInput, type MomMacdCrossResult } from '../trading/strategies/mom-macd-cross-067.ts';
import { detectMomRoc, type MomRocInput, type MomRocResult } from '../trading/strategies/mom-roc-068.ts';
import { detectMomRsiTrend, type MomRsiTrendInput, type MomRsiTrendResult } from '../trading/strategies/mom-rsi-trend-069.ts';
import { detectMrCointegration, type MrCointegrationInput, type MrCointegrationResult } from '../trading/strategies/mr-cointegration-071.ts';
import { detectPairsMeanReversion, type PairsMeanReversionInput, type PairsMeanReversionResult } from '../trading/strategies/pairs-trading.ts';
import { detectRsiDivergenceMeanReversion, type RsiDivergenceMeanReversionInput, type RsiDivergenceMeanReversionResult } from '../trading/strategies/rsi-divergence-mean-reversion.ts';
import { detectStatisticalSpreadReversion, type StatisticalSpreadReversionInput, type StatisticalSpreadReversionResult } from '../trading/strategies/statistical-spread-reversion.ts';
import { detectOrderFlowScalping, type OrderFlowScalpingInput, type OrderFlowScalpingResult } from '../trading/strategies/scalp-order-flow-082.ts';
import { detectScalpSpreadCapture, type ScalpSpreadCaptureInput, type ScalpSpreadCaptureResult } from '../trading/strategies/scalp-spread-capture-084.ts';
import { detectScalpSr, type ScalpSrInput, type ScalpSrResult } from '../trading/strategies/scalp-sr-085.ts';
import { detectScalpVolumeSpike, type ScalpVolumeSpikeInput, type ScalpVolumeSpikeResult } from '../trading/strategies/strat-scalp-volume-spike.ts';
import { detectTrendAdxDmi, type TrendAdxDmiInput, type TrendAdxDmiResult } from '../trading/strategies/strat-trend-adx-dmi.ts';
import { detectTrendDonchian, type TrendDonchianInput, type TrendDonchianResult } from '../trading/strategies/strat-trend-donchian.ts';
import { detectTrendIchimokuCloud, type TrendIchimokuCloudInput, type TrendIchimokuCloudResult } from '../trading/strategies/strat-trend-ichimoku-cloud.ts';
import { detectTrendPsar, type TrendPsarInput, type TrendPsarResult } from '../trading/strategies/strat-trend-psar.ts';
import { detectTrendSupertrend, type TrendSupertrendInput, type TrendSupertrendResult } from '../trading/strategies/strat-trend-supertrend.ts';
import { detectVolBbSqueeze, type VolBbSqueezeInput, type VolBbSqueezeResult } from '../trading/strategies/strat-vol-bb-squeeze.ts';
import { detectVolBreakout, type VolBreakoutInput, type VolBreakoutResult } from '../trading/strategies/strat-vol-breakout.ts';
import { detectVolContraction, type VolContractionInput, type VolContractionResult } from '../trading/strategies/strat-vol-contraction.ts';
import { detectVolRegime, type VolRegimeInput, type VolRegimeResult } from '../trading/strategies/strat-vol-regime.ts';
import { detectSwingBreakoutRetest, type SwingBreakoutRetestInput, type SwingBreakoutRetestResult } from '../trading/strategies/swing-breakout-retest.ts';
import { detectSwingMeanReversion, type SwingMeanReversionInput, type SwingMeanReversionResult } from '../trading/strategies/swing-mean-reversion.ts';
import { detectSwingMultitimeframeMomentum, type SwingMultitimeframeMomentumInput, type SwingMultitimeframeMomentumResult } from '../trading/strategies/swing-multitimeframe-momentum.ts';
import { detectSwingRelativeStrengthRotation, type SwingRelativeStrengthRotationInput, type SwingRelativeStrengthRotationResult } from '../trading/strategies/swing-relative-strength-rotation.ts';
import { detectSwingTrendContinuation, type SwingTrendContinuationInput, type SwingTrendContinuationResult } from '../trading/strategies/swing-trend-continuation.ts';
import { detectSwingVolatilityContractionExpansion, type SwingVolatilityContractionExpansionInput, type SwingVolatilityContractionExpansionResult } from '../trading/strategies/swing-volatility-contraction-expansion.ts';

import { getStrategyDefinition, listStrategyDefinitions } from '../trading/strategies/catalog.ts';
import { StrategyPerformanceService, type PersistedStrategyOutcome } from '../trading/strategy-performance.ts';
import type { PosteriorResult } from '../trading/strategy-statistics.ts';
import { selectOpportunities, type OpportunityCandidate, type RankedOpportunity } from '../trading/opportunity-ranking.ts';
import { detectMarketRegime, type MarketRegimeResult, type RegimeBar } from '../trading/market-regime.ts';
import { SurveillanceEngine, type DetectionContract, type StrategyAlert, type SurveillanceEvent } from '../trading/surveillance.ts';
import { CANONICAL_SURVEILLANCE_CONTRACTS } from '../trading/strategies/surveillance-registry.ts';
import { qualifyStrategyAlert, type AlertQualificationInput, type AlertQualificationResult } from '../trading/alert-qualification.ts';
import type { SurveillanceEventJournal } from '../trading/surveillance-journal.ts';
import { createCanonicalWorkflowSystem, type WorkflowRegistry } from '../execution/pipelines.ts';
import type { SopDefinition, SopRegistry } from '../execution/sop.ts';
import { validateSopWorkflowLinks } from '../execution/sop.ts';
import { WorkflowScheduler } from '../execution/scheduler.ts';
import { WorkflowExecutor, type StepHandler } from '../execution/executor.ts';
import {
  InMemoryWorkflowRunRepository,
  type WorkflowAuditEvent,
  type WorkflowRun,
  type WorkflowRunRepository,
  type WorkflowStatus,
} from '../execution/state.ts';
import { authorizeCapability, resolveEffectiveAuthority, type GovernanceAuditEvent } from '../governance/authorization.ts';
import type { ApprovalLedger } from '../governance/approvals.ts';
import type { PolicyRegistry } from '../governance/policies.ts';
import type { RestrictionRegistry } from '../governance/restrictions.ts';
import type { DelegationRegistry } from '../execution/delegation.ts';
import {
  CapabilityDispatcher,
  type CapabilityDispatchResult,
  type CapabilityHandler,
  type DispatchRequest,
} from '../execution/dispatcher.ts';
import {
  WorkflowRecoveryCoordinator,
  type WorkflowRecoveryReport,
} from '../execution/recovery.ts';
import {
  createAssetRegistry,
  type AssetDefinition,
  type AssetRegistry,
} from '../resources/assets.ts';
import {
  createBrokerIndex,
  type BrokerDefinition,
  type BrokerFilter,
  type BrokerIndex,
} from '../resources/brokers.ts';
import {
  createMcpRegistry,
  type McpRegistry,
  type McpServerDefinition,
  type McpToolDefinition,
} from '../resources/mcp.ts';
import type { ResourceRegistry } from '../resources/registry.ts';
import {
  OwnerCommandService,
  createOwnerCommandHandlers,
  type OwnerCommandExecutionRef,
  type OwnerCommandPorts,
  type OwnerCommandReport,
  type OwnerCommandRequest,
} from './owner-commands.ts';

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
  workflowRepository?: WorkflowRunRepository;
  workflowRegistry?: WorkflowRegistry;
  sopRegistry?: SopRegistry;
  workflowHandlers?: Readonly<Record<string, StepHandler>>;
  workflowScheduler?: WorkflowScheduler;
  workflowAudit?: (event: WorkflowAuditEvent | GovernanceAuditEvent) => void;
  ownerCommandPorts?: OwnerCommandPorts;
  assets?: AssetRegistry | readonly AssetDefinition[];
  brokers?: BrokerIndex | readonly BrokerDefinition[];
  mcp?: McpRegistry | { servers: readonly McpServerDefinition[]; tools: readonly McpToolDefinition[] };
  resources?: ResourceRegistry;
  policies?: PolicyRegistry;
  restrictions?: RestrictionRegistry;
  approvals?: ApprovalLedger;
  delegations?: DelegationRegistry;
  capabilityHandlers?: Readonly<Record<string, CapabilityHandler>>;
  recovery?: { staleAfterMs?: number; maxRecover?: number };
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

export type OwnerInterventionKind = 'PAUSE' | 'RESUME' | 'CANCEL' | 'RECOVER';

export interface OwnerInterventionRequest {
  positionId: string;
  jurisdiction: string;
  intervention: OwnerInterventionKind;
  runId?: string;
  reason?: string;
  now?: number;
  recovery?: { staleAfterMs?: number; maxRecover?: number; now?: number };
}

export interface OwnerInterventionResult {
  allowed: boolean;
  intervention: OwnerInterventionKind;
  decisionId: string;
  reasons: string[];
  completedAt: number;
  run?: WorkflowRun;
  recovery?: WorkflowRecoveryReport;
}

export type RuntimeStrategyInput =
  | AdaptiveInput
  | BreakoutInput
  | DcaInput
  | ElliottWaveInput
  | FibonacciInput
  | GridInput
  | PivotPointInput
  | TrendFollowingInput
  | TurtleInput
  | BidAskImbalanceInput
  | OptionsDeltaGammaInput
  | LinearRegressionTrendInput
  | KeltnerReversionInput
  | IvRankPercentileInput
  | BollingerBandReversionInput
  | LongCallsPutsInput
  | MeanReversionModelInput
  | MaDeviationReversionInput
  | OptionsMomentumInput
  | QuantPairsTradingInput
  | BidAskDepthImbalanceInput
  | VwapReversionInput
  | ZscoreReversion078Input
  | OrderFlowDivergenceInput
  | LargeTradeClusterInput
  | LiquidityAbsorptionInput
  | LiquiditySweepInput
  | VolumeDeltaInput
  | FailedBreakoutInput
  | ScalpMeanReversionInput
  | MicroPullbackInput
  | MomentumContinuationInput
  | OpeningRangeInput
  | BollingerBandScalpingInput
  | EmaCrossoverScalpingInput
  | MomentumScalpingInput
  | RsiScalpingInput
  | MarketProfileInput
  | VolumeProfileInput
  | CumulativeVolumeDeltaInput
  | ExecutionCostInput
  | LiquidityDetectionInput
  | OrderBookImbalanceInput
  | OrderBookPressureInput
  | SpreadDynamicsInput
  | TradeFlowImbalanceInput
  | MicroVolumeDeltaInput
  | ImpliedVolatilityAnalysisInput
  | ThetaDecayInput
  | VegaExposureInput
  | VolatilitySkewAndTermStructureInput
  | PutCallRatioInput
  | AutoregressiveModelInput
  | QuantCointegrationInput
  | QuantCrossSectionalRelativeStrengthInput
  | QuantGarchVolatilityModelInput
  | QuantKalmanFilterInput
  | MomentumRankingInput
  | StatisticalArbitrageInput
  | ZscoreStationarityInput
  | VwapReclaimInput
  | SniperFailedBreakoutReversalInput
  | SniperLiquiditySweepReclaimInput
  | SniperMultiTimeframeConfluenceInput
  | SniperSupportResistanceRejectionInput
  | SniperVolatilityCompressionBreakoutInput
  | StratBreakoutDonchianInput
  | StratBreakoutHighLowInput
  | StratBreakoutLiquiditySweepInput
  | BreakoutMomentumAccelInput
  | BreakoutRangeCompressionInput
  | BreakoutSrInput
  | BreakoutStopRunInput
  | BreakoutVolExpansionInput
  | BreakoutVolumeConfirmedInput
  | MomMacdCrossInput
  | MomRocInput
  | MomRsiTrendInput
  | MrCointegrationInput
  | PairsMeanReversionInput
  | RsiDivergenceMeanReversionInput
  | StatisticalSpreadReversionInput
  | OrderFlowScalpingInput
  | ScalpSpreadCaptureInput
  | ScalpSrInput
  | ScalpVolumeSpikeInput
  | TrendAdxDmiInput
  | TrendDonchianInput
  | TrendIchimokuCloudInput
  | TrendPsarInput
  | TrendSupertrendInput
  | VolBbSqueezeInput
  | VolBreakoutInput
  | VolContractionInput
  | VolRegimeInput
  | SwingBreakoutRetestInput
  | SwingMeanReversionInput
  | SwingMultitimeframeMomentumInput
  | SwingRelativeStrengthRotationInput
  | SwingTrendContinuationInput
  | SwingVolatilityContractionExpansionInput;
export type RuntimeStrategyResult =
  | AdaptiveResult
  | BreakoutResult
  | DcaResult
  | ElliottWaveResult
  | FibonacciResult
  | GridResult
  | PivotPointResult
  | TrendFollowingResult
  | TurtleResult
  | BidAskImbalanceResult
  | OptionsDeltaGammaResult
  | LinearRegressionTrendResult
  | KeltnerReversionResult
  | IvRankPercentileResult
  | BollingerBandReversionResult
  | LongCallsPutsResult
  | MeanReversionModelResult
  | MaDeviationReversionResult
  | OptionsMomentumResult
  | QuantPairsTradingResult
  | BidAskDepthImbalanceResult
  | VwapReversionResult
  | ZscoreReversion078Result
  | OrderFlowDivergenceResult
  | LargeTradeClusterResult
  | LiquidityAbsorptionResult
  | LiquiditySweepResult
  | VolumeDeltaResult
  | FailedBreakoutResult
  | ScalpMeanReversionResult
  | MicroPullbackResult
  | MomentumContinuationResult
  | OpeningRangeResult
  | BollingerBandScalpingResult
  | EmaCrossoverScalpingResult
  | MomentumScalpingResult
  | RsiScalpingResult
  | MarketProfileResult
  | VolumeProfileResult
  | CumulativeVolumeDeltaResult
  | ExecutionCostResult
  | LiquidityDetectionResult
  | OrderBookImbalanceResult
  | OrderBookPressureResult
  | SpreadDynamicsResult
  | TradeFlowImbalanceResult
  | MicroVolumeDeltaResult
  | ImpliedVolatilityAnalysisResult
  | ThetaDecayResult
  | VegaExposureResult
  | VolatilitySkewAndTermStructureResult
  | PutCallRatioResult
  | AutoregressiveModelResult
  | QuantCointegrationResult
  | QuantCrossSectionalRelativeStrengthResult
  | QuantGarchVolatilityModelResult
  | QuantKalmanFilterResult
  | MomentumRankingResult
  | StatisticalArbitrageResult
  | ZscoreStationarityResult
  | VwapSignal
  | SniperFailedBreakoutReversalResult
  | SniperLiquiditySweepReclaimResult
  | SniperMultiTimeframeConfluenceResult
  | SniperSupportResistanceRejectionResult
  | SniperVolatilityCompressionBreakoutResult
  | StratBreakoutDonchianResult
  | StratBreakoutHighLowResult
  | StratBreakoutLiquiditySweepResult
  | BreakoutMomentumAccelResult
  | BreakoutRangeCompressionResult
  | BreakoutSrResult
  | BreakoutStopRunResult
  | BreakoutVolExpansionResult
  | BreakoutVolumeConfirmedResult
  | MomMacdCrossResult
  | MomRocResult
  | MomRsiTrendResult
  | MrCointegrationResult
  | PairsMeanReversionResult
  | RsiDivergenceMeanReversionResult
  | StatisticalSpreadReversionResult
  | OrderFlowScalpingResult
  | ScalpSpreadCaptureResult
  | ScalpSrResult
  | ScalpVolumeSpikeResult
  | TrendAdxDmiResult
  | TrendDonchianResult
  | TrendIchimokuCloudResult
  | TrendPsarResult
  | TrendSupertrendResult
  | VolBbSqueezeResult
  | VolBreakoutResult
  | VolContractionResult
  | VolRegimeResult
  | SwingBreakoutRetestResult
  | SwingMeanReversionResult
  | SwingMultitimeframeMomentumResult
  | SwingRelativeStrengthRotationResult
  | SwingTrendContinuationResult
  | SwingVolatilityContractionExpansionResult;

export interface HpccRuntime {
  health(): RuntimeHealth;
  ingestSurveillanceEvent(positionId: string, jurisdiction: string, event: SurveillanceEvent): Promise<readonly StrategyAlert[]>;
  recoverSurveillance(positionId: string, jurisdiction: string): Promise<{ replayed: number; alerts: number }>;
  compileAssignment(assignment: ContextAssignment): ProgressiveCompiledContext;
  compileProgressiveAssignment(assignment: ContextAssignment): ProgressiveCompiledContext;
  contextDiagnostics(): ContextEngineDiagnostics;
  listContextSources(): RichContextSource[];
  upsertContextSource(source: RichContextSource): void;
  invalidateContextSource(id: string, reason?: string): void;
  refreshContextSource(id: string, updated?: RichContextSource): RichContextSource;
  transferContext(compiled: ProgressiveCompiledContext, destination: { positionId: string; jurisdiction: string }): ProgressiveCompiledContext;
  evaluateStrategy(positionId: string, jurisdiction: string, strategyId: string, input: RuntimeStrategyInput): RuntimeStrategyResult;
  classifyMarketRegime(positionId: string, jurisdiction: string, bars: readonly RegimeBar[], options?: { shortPeriod?: number; longPeriod?: number }): MarketRegimeResult;
  recordStrategyOutcome(positionId: string, jurisdiction: string, outcome: RuntimeOutcomeInput): Promise<{ recorded: boolean }>;
  strategyPosterior(positionId: string, jurisdiction: string, accountId: string, strategyId: string, marketRegime?: string): Promise<PosteriorResult>;
  rankOpportunities(positionId: string, jurisdiction: string, accountId: string, candidates: readonly RuntimeOpportunityInput[], limits: { maxPositions: number; maxPerInstrument: number }): Promise<{ ranked: RankedOpportunity[]; selected: RankedOpportunity[] }>;
  qualifyAlert(positionId: string, jurisdiction: string, accountId: string, input: Omit<AlertQualificationInput, 'posterior'>): Promise<AlertQualificationResult>;
  compileAndPersistAssignment(assignment: ContextAssignment): Promise<{ context: ProgressiveCompiledContext; record: StateRecord<unknown> }>;
  listSops(): SopDefinition[];
  resolveSop(idOrAction: string): SopDefinition | null;
  executeWorkflow(input: {
    workflowId: string; positionId: string; jurisdiction: string; input: Record<string, unknown>;
    context?: Record<string, unknown>; idempotencyKey?: string; runId?: string; approvals?: Parameters<WorkflowExecutor['start']>[0]['approvals'];
  }): Promise<WorkflowRun>;
  resumeWorkflow(runId: string): Promise<WorkflowRun>;
  pauseWorkflow(runId: string, reason: string): Promise<WorkflowRun>;
  cancelWorkflow(runId: string, reason?: string): Promise<WorkflowRun>;
  workflowRun(runId: string): Promise<WorkflowRun | null>;
  listWorkflowRuns(filter?: { status?: WorkflowStatus }): Promise<WorkflowRun[]>;
  processOwnerCommand(request: OwnerCommandRequest): Promise<OwnerCommandReport>;
  ownerIntervene(request: OwnerInterventionRequest): Promise<OwnerInterventionResult>;
  executionDiagnostics(): {
    workflowPersistence: 'DURABLE' | 'IN_MEMORY';
    sopCount: number;
    workflowCount: number;
    scheduler: ReturnType<WorkflowScheduler['snapshot']>;
    ownerCommandsConfigured: boolean;
    auditEvents: number;
    dispatchAuditEvents: number;
    resourceRegistries: number;
  };
  resourceDiagnostics(): {
    assets: number | null;
    brokers: number | null;
    executableBrokers: number | null;
    mcpServers: number | null;
    mcpTools: number | null;
    genericResources: boolean;
  };
  listAssets(filter?: { assetClass?: AssetDefinition['assetClass']; venue?: string; brokerId?: string }): AssetDefinition[];
  getAsset(id: string): AssetDefinition | null;
  listBrokers(filter?: BrokerFilter): BrokerDefinition[];
  getBroker(id: string): BrokerDefinition | null;
  listMcpServers(): McpServerDefinition[];
  listMcpTools(serverId?: string): McpToolDefinition[];
  discoverMcpTools(positionId: string, jurisdiction: string, capabilities: readonly string[]): McpToolDefinition[];
  dispatchCapability(request: DispatchRequest): Promise<CapabilityDispatchResult>;
  recoverWorkflows(options?: { now?: number }): Promise<WorkflowRecoveryReport>;
  effectiveAuthority(positionId: string): ReturnType<typeof import('../governance/authorization.ts').resolveEffectiveAuthority>;
  delegationDecision(input: { tenantId: string; fromPositionId: string; toPositionId: string; capability: string; jurisdiction: string; now?: number }): { allowed: boolean; reasons: string[]; grantId?: string };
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

function resolveRuntimeAuthority(organization: OrganizationGraph, positionId: string) {
  return resolveEffectiveAuthority(organization, positionId);
}

function normalizeAssets(value: HpccRuntimeOptions['assets']): AssetRegistry | null {
  if (value === undefined) return null;
  return Array.isArray(value) ? createAssetRegistry(value) : value as AssetRegistry;
}

function normalizeBrokers(value: HpccRuntimeOptions['brokers']): BrokerIndex | null {
  if (value === undefined) return null;
  return Array.isArray(value) ? createBrokerIndex(value) : value as BrokerIndex;
}

function normalizeMcp(value: HpccRuntimeOptions['mcp']): McpRegistry | null {
  if (value === undefined) return null;
  if (typeof (value as McpRegistry).discover === 'function') return value as McpRegistry;
  const input = value as { servers: readonly McpServerDefinition[]; tools: readonly McpToolDefinition[] };
  return createMcpRegistry(input.servers, input.tools);
}

function wrapOwnerPortsWithResources(
  ports: OwnerCommandPorts,
  assets: AssetRegistry | null,
  brokers: BrokerIndex | null,
): OwnerCommandPorts {
  if (!assets && !brokers) return ports;
  return {
    ...ports,
    async validateInstrument(input) {
      const base = await ports.validateInstrument(input);
      if (!base.allowed) return base;
      if (brokers && brokers.list({ executableOnly: true }).length === 0) {
        return { allowed: false, reason: 'no_verified_broker_available' };
      }
      if (!assets) return { allowed: true };
      const asset = assets.list().find((candidate) =>
        candidate.id === input.instrument || Object.values(candidate.identifiers).includes(input.instrument));
      if (!asset) return { allowed: false, reason: 'asset_not_registered' };
      if (brokers) {
        const compatible = brokers.list({ assetClass: asset.assetClass, executableOnly: true })
          .some((broker) => asset.brokerIds.length === 0 || asset.brokerIds.includes(broker.id));
        if (!compatible) return { allowed: false, reason: 'no_verified_broker_for_asset' };
      }
      return { allowed: true };
    },
  };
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
  const contextEngine = new ContextEngine({
    sources: options.contextSources,
    countTokens: options.countTokens,
    organization: options.organization,
  });
  const assetRegistry = normalizeAssets(options.assets);
  const brokerIndex = normalizeBrokers(options.brokers);
  const mcpRegistry = normalizeMcp(options.mcp);
  const resourceRegistry = options.resources ?? null;
  const configuredResourceRegistries = [assetRegistry, brokerIndex, mcpRegistry, resourceRegistry]
    .filter((registry) => registry !== null).length;
  const ownerCommandPorts = options.ownerCommandPorts
    ? wrapOwnerPortsWithResources(options.ownerCommandPorts, assetRegistry, brokerIndex)
    : undefined;
  const surveillance = new SurveillanceEngine(options.surveillance ?? {
    contracts: CANONICAL_SURVEILLANCE_CONTRACTS,
    maxEvents: 10_000,
  });
  const catalog = listStrategyDefinitions();
  const testedStrategyIds = new Set([
    'adv_adaptive_moving_averages',
    'adv_breakout_continuation',
    'adv_dca',
    'adv_elliott_wave_analysis',
    'adv_grid_trading',
    'adv_fibonacci_retracement',
    'adv_pivot_point_strategies',
    'adv_trend_following',
    'adv_turtle_trading',
    'micro_bid_ask_imbalance',
    'opt_delta_and_gamma_analysis',
    'quant_linear_regression',
    'strat_mr_keltner',
    'opt_iv_rank_percentile',
    'strat_mr_bbands',
    'opt_long_calls_puts',
    'quant_mean_reversion_model',
    'strat_mr_ma_deviation',
    'opt_options_momentum',
    'quant_pairs_trading',
    'orderflow_bid_ask_imbalance',
    'strat_mr_vwap',
    'strat_mr_zscore',
    'orderflow_divergence',
    'orderflow_large_trade',
    'orderflow_liquidity_absorption',
    'orderflow_liquidity_sweep',
    'orderflow_volume_delta',
    'scalp_failed_breakout',
    'scalp_mean_reversion',
    'scalp_micro_pullback',
    'scalp_momentum_continuation',
    'scalp_orb_breakout',
    'strat_scalp_bbands',
    'strat_scalp_ema_cross',
    'strat_scalp_momentum',
    'strat_scalp_rsi',
    'adv_market_profile',
    'adv_volume_profile',
    'micro_cumulative_volume_delta',
    'micro_execution_cost_estimation',
    'micro_liquidity_detection',
    'micro_order_book_imbalance',
    'micro_order_book_pressure',
    'micro_spread_dynamics',
    'micro_trade_flow_imbalance',
    'micro_volume_delta',
    'opt_implied_volatility_analysis',
    'opt_theta_decay',
    'opt_vega_exposure',
    'opt_volatility_skew_and_term_structure',
    'opt_volume_oi_put_call',
    'quant_autoregressive_model',
    'quant_cointegration',
    'quant_cross_sectional_relative_strength',
    'quant_garch_volatility_model',
    'quant_kalman_filter',
    'quant_momentum_ranking',
    'quant_statistical_arbitrage',
    'quant_zscore_stationarity',
    'scalp_vwap_reclaim',
    'sniper_failed_breakout_reversal',
    'sniper_liquidity_sweep_reclaim',
    'sniper_multitimeframe_confluence',
    'sniper_support_resistance_rejection',
    'sniper_volatility_compression_breakout',
    'strat_breakout_donchian',
    'strat_breakout_high_low',
    'strat_breakout_liquidity_sweep',
    'strat_breakout_momentum_accel',
    'strat_breakout_range_compression',
    'strat_breakout_sr',
    'strat_breakout_stop_run',
    'strat_breakout_vol_expansion',
    'strat_breakout_volume_confirmed',
    'strat_mom_macd_cross',
    'strat_mom_roc',
    'strat_mom_rsi_trend',
    'strat_mr_cointegration',
    'strat_mr_pairs',
    'strat_mr_rsi_div',
    'strat_mr_stat_spread',
    'strat_scalp_order_flow',
    'strat_scalp_spread_capture',
    'strat_scalp_sr',
    'strat_scalp_volume_spike',
    'strat_trend_adx_dmi',
    'strat_trend_donchian',
    'strat_trend_ichimoku_cloud',
    'strat_trend_psar',
    'strat_trend_supertrend',
    'strat_vol_bb_squeeze',
    'strat_vol_breakout',
    'strat_vol_contraction',
    'strat_vol_regime',
    'swing_breakout_retest',
    'swing_mean_reversion',
    'swing_multitimeframe_momentum',
    'swing_relative_strength_rotation',
    'swing_trend_continuation',
    'swing_volatility_contraction_expansion'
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
  const canonicalWorkflowSystem = createCanonicalWorkflowSystem();
  const sops = options.sopRegistry ?? canonicalWorkflowSystem.sops;
  const workflows = options.workflowRegistry ?? canonicalWorkflowSystem.workflows;
  validateSopWorkflowLinks(sops, workflows.list());
  const workflowRepository = options.workflowRepository ?? new InMemoryWorkflowRunRepository();
  const scheduler = options.workflowScheduler ?? new WorkflowScheduler();
  const executionReference: OwnerCommandExecutionRef = {};
  const handlers: Record<string, StepHandler> = { ...(options.workflowHandlers ?? {}) };
  if (ownerCommandPorts) {
    Object.assign(handlers, createOwnerCommandHandlers(ownerCommandPorts, executionReference, tenantId, sops));
  }
  let auditEvents = 0;
  const audit = (event: WorkflowAuditEvent | GovernanceAuditEvent): void => {
    auditEvents += 1;
    options.workflowAudit?.(event);
  };
  const workflowExecutor = new WorkflowExecutor({
    organization: options.organization,
    repository: workflowRepository,
    workflows,
    handlers,
    scheduler,
    sops,
    audit,
  });
  executionReference.executor = workflowExecutor;
  executionReference.scheduler = scheduler;
  const ownerCommandService = ownerCommandPorts
    ? new OwnerCommandService({
      organization: options.organization,
      tenantId,
      executor: workflowExecutor,
      workflows,
      sops,
      ports: ownerCommandPorts,
    })
    : null;
  const capabilityDispatcher = new CapabilityDispatcher({
    organization: options.organization,
    sops,
    handlers: options.capabilityHandlers ?? {},
    ...(options.policies === undefined ? {} : { policies: options.policies }),
    ...(options.restrictions === undefined ? {} : { restrictions: options.restrictions }),
    ...(options.approvals === undefined ? {} : { approvals: options.approvals }),
    ...(assetRegistry === null ? {} : { assets: assetRegistry }),
    ...(brokerIndex === null ? {} : { brokers: brokerIndex }),
    ...(mcpRegistry === null ? {} : { mcp: mcpRegistry }),
    ...(resourceRegistry === null ? {} : { resources: resourceRegistry }),
    requirePolicy: options.policies !== undefined,
  });
  const recoveryCoordinator = new WorkflowRecoveryCoordinator({
    executor: workflowExecutor,
    repository: workflowRepository,
    sops,
    ...(options.recovery?.staleAfterMs === undefined ? {} : { staleAfterMs: options.recovery.staleAfterMs }),
    ...(options.recovery?.maxRecover === undefined ? {} : { maxRecover: options.recovery.maxRecover }),
  });
  return {
    health() {
      const checks: RuntimeHealth['checks'] = {
        initialization: 'READY',
        contextCompilation: contextEngine.listSources().length > 0 ? 'READY' : 'BLOCKED',
        resources: configuredResourceRegistries > 0 ? 'READY' : 'BLOCKED',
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
      return contextEngine.compile(assignment);
    },
    compileProgressiveAssignment(assignment) {
      return contextEngine.compile(assignment);
    },
    contextDiagnostics() {
      return contextEngine.diagnostics();
    },
    listContextSources() {
      return contextEngine.listSources();
    },
    upsertContextSource(source) {
      contextEngine.upsertSource(source);
    },
    invalidateContextSource(id, reason) {
      contextEngine.invalidateSource(id, reason);
    },
    refreshContextSource(id, updated) {
      return contextEngine.refreshSource(id, updated);
    },
    transferContext(compiled, destination) {
      return contextEngine.transfer(compiled, destination);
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
      if (strategyId === 'orderflow_liquidity_absorption') return detectLiquidityAbsorption(input as LiquidityAbsorptionInput);
      if (strategyId === 'orderflow_liquidity_sweep') return detectLiquiditySweep(input as LiquiditySweepInput);
      if (strategyId === 'orderflow_volume_delta') return detectVolumeDelta(input as VolumeDeltaInput);
      if (strategyId === 'scalp_failed_breakout') return detectFailedBreakoutScalper(input as FailedBreakoutInput);
      if (strategyId === 'scalp_mean_reversion') return detectShortHorizonMeanReversion(input as ScalpMeanReversionInput);
      if (strategyId === 'scalp_micro_pullback') return detectMicroPullbackScalper(input as MicroPullbackInput);
      if (strategyId === 'scalp_momentum_continuation') return detectMomentumContinuationScalper(input as MomentumContinuationInput);
      if (strategyId === 'scalp_orb_breakout') return detectOpeningRangeBreakoutScalper(input as OpeningRangeInput);
      if (strategyId === 'strat_scalp_bbands') return detectBollingerBandScalping(input as BollingerBandScalpingInput);
      if (strategyId === 'strat_scalp_ema_cross') return detectEmaCrossoverScalping(input as EmaCrossoverScalpingInput);
      if (strategyId === 'strat_scalp_momentum') return detectMomentumScalping(input as MomentumScalpingInput);
      if (strategyId === 'strat_scalp_rsi') return detectRsiScalping(input as RsiScalpingInput);
      if (strategyId === 'adv_market_profile') return detectMarketProfile(input as MarketProfileInput);
      if (strategyId === 'adv_volume_profile') return detectVolumeProfile(input as VolumeProfileInput);
      if (strategyId === 'micro_cumulative_volume_delta') return detectCumulativeVolumeDelta(input as CumulativeVolumeDeltaInput);
      if (strategyId === 'micro_execution_cost_estimation') return estimateExecutionCost(input as ExecutionCostInput);
      if (strategyId === 'micro_liquidity_detection') return detectLiquidityDetection(input as LiquidityDetectionInput);
      if (strategyId === 'micro_order_book_imbalance') return detectOrderBookImbalance(input as OrderBookImbalanceInput);
      if (strategyId === 'micro_order_book_pressure') return detectOrderBookPressure(input as OrderBookPressureInput);
      if (strategyId === 'micro_spread_dynamics') return detectSpreadDynamics(input as SpreadDynamicsInput);
      if (strategyId === 'micro_trade_flow_imbalance') return detectTradeFlowImbalance(input as TradeFlowImbalanceInput);
      if (strategyId === 'micro_volume_delta') return detectMicroVolumeDelta(input as MicroVolumeDeltaInput);
      if (strategyId === 'opt_implied_volatility_analysis') return detectImpliedVolatilityAnalysis(input as ImpliedVolatilityAnalysisInput);
      if (strategyId === 'opt_theta_decay') return detectThetaDecay(input as ThetaDecayInput);
      if (strategyId === 'opt_vega_exposure') return detectVegaExposure(input as VegaExposureInput);
      if (strategyId === 'opt_volatility_skew_and_term_structure') return detectVolatilitySkewAndTermStructure(input as VolatilitySkewAndTermStructureInput);
      if (strategyId === 'opt_volume_oi_put_call') return detectPutCallRatio(input as PutCallRatioInput);
      if (strategyId === 'quant_autoregressive_model') return detectAutoregressiveModel(input as AutoregressiveModelInput);
      if (strategyId === 'quant_cointegration') return detectQuantCointegration(input as QuantCointegrationInput);
      if (strategyId === 'quant_cross_sectional_relative_strength') return detectQuantCrossSectionalRelativeStrength(input as QuantCrossSectionalRelativeStrengthInput);
      if (strategyId === 'quant_garch_volatility_model') return detectQuantGarchVolatilityModel(input as QuantGarchVolatilityModelInput);
      if (strategyId === 'quant_kalman_filter') return detectQuantKalmanFilter(input as QuantKalmanFilterInput);
      if (strategyId === 'quant_momentum_ranking') return detectMomentumRanking(input as MomentumRankingInput);
      if (strategyId === 'quant_statistical_arbitrage') return detectStatisticalArbitrage(input as StatisticalArbitrageInput);
      if (strategyId === 'quant_zscore_stationarity') return detectZscoreStationarity(input as ZscoreStationarityInput);
      if (strategyId === 'scalp_vwap_reclaim') return detectVwapReclaim(input as VwapReclaimInput);
      if (strategyId === 'sniper_failed_breakout_reversal') return detectSniperFailedBreakoutReversal(input as SniperFailedBreakoutReversalInput);
      if (strategyId === 'sniper_liquidity_sweep_reclaim') return detectSniperLiquiditySweepReclaim(input as SniperLiquiditySweepReclaimInput);
      if (strategyId === 'sniper_multitimeframe_confluence') return detectSniperMultiTimeframeConfluence(input as SniperMultiTimeframeConfluenceInput);
      if (strategyId === 'sniper_support_resistance_rejection') return detectSniperSupportResistanceRejection(input as SniperSupportResistanceRejectionInput);
      if (strategyId === 'sniper_volatility_compression_breakout') return detectSniperVolatilityCompressionBreakout(input as SniperVolatilityCompressionBreakoutInput);
      if (strategyId === 'strat_breakout_donchian') return detectStratBreakoutDonchian(input as StratBreakoutDonchianInput);
      if (strategyId === 'strat_breakout_high_low') return detectStratBreakoutHighLow(input as StratBreakoutHighLowInput);
      if (strategyId === 'strat_breakout_liquidity_sweep') return detectStratBreakoutLiquiditySweep(input as StratBreakoutLiquiditySweepInput);
      if (strategyId === 'strat_breakout_momentum_accel') return detectBreakoutMomentumAccel(input as BreakoutMomentumAccelInput);
      if (strategyId === 'strat_breakout_range_compression') return detectBreakoutRangeCompression(input as BreakoutRangeCompressionInput);
      if (strategyId === 'strat_breakout_sr') return detectBreakoutSr(input as BreakoutSrInput);
      if (strategyId === 'strat_breakout_stop_run') return detectBreakoutStopRun(input as BreakoutStopRunInput);
      if (strategyId === 'strat_breakout_vol_expansion') return detectBreakoutVolExpansion(input as BreakoutVolExpansionInput);
      if (strategyId === 'strat_breakout_volume_confirmed') return detectBreakoutVolumeConfirmed(input as BreakoutVolumeConfirmedInput);
      if (strategyId === 'strat_mom_macd_cross') return detectMomMacdCross(input as MomMacdCrossInput);
      if (strategyId === 'strat_mom_roc') return detectMomRoc(input as MomRocInput);
      if (strategyId === 'strat_mom_rsi_trend') return detectMomRsiTrend(input as MomRsiTrendInput);
      if (strategyId === 'strat_mr_cointegration') return detectMrCointegration(input as MrCointegrationInput);
      if (strategyId === 'strat_mr_pairs') return detectPairsMeanReversion(input as PairsMeanReversionInput);
      if (strategyId === 'strat_mr_rsi_div') return detectRsiDivergenceMeanReversion(input as RsiDivergenceMeanReversionInput);
      if (strategyId === 'strat_mr_stat_spread') return detectStatisticalSpreadReversion(input as StatisticalSpreadReversionInput);
      if (strategyId === 'strat_scalp_order_flow') return detectOrderFlowScalping(input as OrderFlowScalpingInput);
      if (strategyId === 'strat_scalp_spread_capture') return detectScalpSpreadCapture(input as ScalpSpreadCaptureInput);
      if (strategyId === 'strat_scalp_sr') return detectScalpSr(input as ScalpSrInput);
      if (strategyId === 'strat_scalp_volume_spike') return detectScalpVolumeSpike(input as ScalpVolumeSpikeInput);
      if (strategyId === 'strat_trend_adx_dmi') return detectTrendAdxDmi(input as TrendAdxDmiInput);
      if (strategyId === 'strat_trend_donchian') return detectTrendDonchian(input as TrendDonchianInput);
      if (strategyId === 'strat_trend_ichimoku_cloud') return detectTrendIchimokuCloud(input as TrendIchimokuCloudInput);
      if (strategyId === 'strat_trend_psar') return detectTrendPsar(input as TrendPsarInput);
      if (strategyId === 'strat_trend_supertrend') return detectTrendSupertrend(input as TrendSupertrendInput);
      if (strategyId === 'strat_vol_bb_squeeze') return detectVolBbSqueeze(input as VolBbSqueezeInput);
      if (strategyId === 'strat_vol_breakout') return detectVolBreakout(input as VolBreakoutInput);
      if (strategyId === 'strat_vol_contraction') return detectVolContraction(input as VolContractionInput);
      if (strategyId === 'strat_vol_regime') return detectVolRegime(input as VolRegimeInput);
      if (strategyId === 'swing_breakout_retest') return detectSwingBreakoutRetest(input as SwingBreakoutRetestInput);
      if (strategyId === 'swing_mean_reversion') return detectSwingMeanReversion(input as SwingMeanReversionInput);
      if (strategyId === 'swing_multitimeframe_momentum') return detectSwingMultitimeframeMomentum(input as SwingMultitimeframeMomentumInput);
      if (strategyId === 'swing_relative_strength_rotation') return detectSwingRelativeStrengthRotation(input as SwingRelativeStrengthRotationInput);
      if (strategyId === 'swing_trend_continuation') return detectSwingTrendContinuation(input as SwingTrendContinuationInput);
      if (strategyId === 'swing_volatility_contraction_expansion') return detectSwingVolatilityContractionExpansion(input as SwingVolatilityContractionExpansionInput);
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
          context: {
            included: context.included,
            excluded: context.excluded,
            totalTokens: context.totalTokens,
            compilerVersion: context.compilerVersion,
            manifestVersion: context.manifestVersion,
            manifest: context.manifest,
            accounting: context.accounting,
            manifestVerified: verifyManifest(context.manifest),
          },
          preparedAt: new Date().toISOString(),
        },
      };
      const saved = await options.stateStore.save(record, null);
      return { context, record: saved };
    },
    listSops() {
      return sops.list();
    },
    resolveSop(idOrAction) {
      return sops.resolve(idOrAction);
    },
    async executeWorkflow(input) {
      return workflowExecutor.start({
        workflowId: input.workflowId,
        tenantId,
        positionId: input.positionId,
        jurisdiction: input.jurisdiction,
        input: input.input,
        ...(input.context === undefined ? {} : { context: input.context }),
        ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
        ...(input.runId === undefined ? {} : { runId: input.runId }),
        ...(input.approvals === undefined ? {} : { approvals: input.approvals }),
      });
    },
    async resumeWorkflow(runId) {
      return workflowExecutor.resume(tenantId, runId);
    },
    async pauseWorkflow(runId, reason) {
      return workflowExecutor.pause(tenantId, runId, reason);
    },
    async cancelWorkflow(runId, reason) {
      return workflowExecutor.cancel(tenantId, runId, reason);
    },
    async workflowRun(runId) {
      return workflowExecutor.getRun(tenantId, runId);
    },
    async listWorkflowRuns(filter) {
      return workflowExecutor.listRuns(tenantId, filter);
    },
    async processOwnerCommand(request) {
      if (!ownerCommandService) throw new Error('owner command processing is not configured');
      return ownerCommandService.process(request);
    },
    async ownerIntervene(request) {
      if (!request || typeof request !== 'object') throw new Error('owner intervention request is required');
      if (typeof request.positionId !== 'string' || request.positionId.trim() === '' ||
          typeof request.jurisdiction !== 'string' || request.jurisdiction.trim() === '' ||
          !['PAUSE', 'RESUME', 'CANCEL', 'RECOVER'].includes(request.intervention)) {
        throw new Error('owner intervention requires position, jurisdiction and supported intervention');
      }
      const completedAt = request.now ?? Date.now();
      if (!Number.isFinite(completedAt)) throw new Error('owner intervention clock is invalid');
      const authorization = authorizeCapability(options.organization, {
        tenantId,
        positionId: request.positionId,
        jurisdiction: request.jurisdiction,
        capability: 'owner:command',
        approvalRequired: false,
        now: completedAt,
      });
      audit({
        kind: 'authorization',
        decisionId: authorization.decisionId,
        tenantId,
        positionId: request.positionId,
        jurisdiction: request.jurisdiction,
        capability: 'owner:command',
        allowed: authorization.allowed,
        reasons: authorization.reasons,
        occurredAt: completedAt,
      });
      if (!authorization.allowed) {
        return {
          allowed: false,
          intervention: request.intervention,
          decisionId: authorization.decisionId,
          reasons: authorization.reasons,
          completedAt,
        };
      }
      if (request.intervention === 'RECOVER') {
        const recovery = await recoveryCoordinator.recover(tenantId, {
          ...(request.recovery ?? {}),
          now: request.recovery?.now ?? completedAt,
        });
        return {
          allowed: true,
          intervention: request.intervention,
          decisionId: authorization.decisionId,
          reasons: [],
          completedAt,
          recovery,
        };
      }
      if (typeof request.runId !== 'string' || request.runId.trim() === '') {
        throw new Error(`owner ${request.intervention.toLowerCase()} requires a workflow run id`);
      }
      const reason = typeof request.reason === 'string' && request.reason.trim()
        ? request.reason.trim()
        : `owner_intervention:${request.intervention.toLowerCase()}`;
      const run = request.intervention === 'PAUSE'
        ? await workflowExecutor.pause(tenantId, request.runId, reason)
        : request.intervention === 'RESUME'
          ? await workflowExecutor.resume(tenantId, request.runId)
          : await workflowExecutor.cancel(tenantId, request.runId, reason);
      return {
        allowed: true,
        intervention: request.intervention,
        decisionId: authorization.decisionId,
        reasons: [],
        completedAt,
        run,
      };
    },
    executionDiagnostics() {
      return {
        workflowPersistence: options.workflowRepository ? 'DURABLE' : 'IN_MEMORY',
        sopCount: sops.list().length,
        workflowCount: workflows.list().length,
        scheduler: scheduler.snapshot(),
        ownerCommandsConfigured: ownerCommandService !== null,
        auditEvents,
        dispatchAuditEvents: capabilityDispatcher.listAudit().length,
        resourceRegistries: configuredResourceRegistries,
      };
    },
    resourceDiagnostics() {
      return {
        assets: assetRegistry ? assetRegistry.list().length : null,
        brokers: brokerIndex ? brokerIndex.list().length : null,
        executableBrokers: brokerIndex ? brokerIndex.list({ executableOnly: true }).length : null,
        mcpServers: mcpRegistry ? mcpRegistry.listServers().length : null,
        mcpTools: mcpRegistry ? mcpRegistry.listTools().length : null,
        genericResources: resourceRegistry !== null,
      };
    },
    listAssets(filter) {
      return assetRegistry ? assetRegistry.list(filter) : [];
    },
    getAsset(id) {
      return assetRegistry ? assetRegistry.get(id) : null;
    },
    listBrokers(filter) {
      return brokerIndex ? brokerIndex.list(filter) : [];
    },
    getBroker(id) {
      return brokerIndex ? brokerIndex.get(id) : null;
    },
    listMcpServers() {
      return mcpRegistry ? mcpRegistry.listServers() : [];
    },
    listMcpTools(serverId) {
      return mcpRegistry ? mcpRegistry.listTools(serverId) : [];
    },
    discoverMcpTools(positionId, jurisdiction, capabilities) {
      if (!mcpRegistry) throw new Error('mcp registry is not configured');
      const position = positions.get(positionId);
      if (!position) throw new Error(`unknown position id: ${positionId}`);
      if (!position.jurisdiction.includes(jurisdiction)) {
        throw new Error(`mcp discovery jurisdiction is not granted to position ${position.id}`);
      }
      if (!Array.isArray(capabilities) || capabilities.some((item) => typeof item !== 'string' || item.trim() === '')) {
        throw new Error('mcp discovery requires capability names');
      }
      const authority = resolveRuntimeAuthority(options.organization, positionId);
      if (capabilities.some((capability) => !authority.capabilities.includes(capability))) {
        throw new Error(`position ${position.id} lacks requested mcp discovery capability`);
      }
      return mcpRegistry.discover({ positionId, capabilities });
    },
    async dispatchCapability(request) {
      return capabilityDispatcher.dispatch(request);
    },
    async recoverWorkflows(recoveryOptions = {}) {
      return recoveryCoordinator.recover(tenantId, recoveryOptions);
    },
    effectiveAuthority(positionId) {
      return resolveRuntimeAuthority(options.organization, positionId);
    },
    delegationDecision(input) {
      if (!options.delegations) throw new Error('delegation registry is not configured');
      if (input.tenantId !== tenantId) throw new Error('delegation tenant mismatch');
      return options.delegations.check({ ...input, tenantId });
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
