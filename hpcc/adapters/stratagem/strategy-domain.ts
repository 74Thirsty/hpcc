import type { DetectionContract } from '../../core/trading/surveillance.ts';
import type { DomainStrategyDefinition, StrategyDomainPort } from '../../core/application/domain.ts';
import { ASSE_RUNTIME_SERVICES } from '../asse/runtime-services.ts';
import { detectAdaptiveMovingAverages, type AdaptiveInput, type AdaptiveResult } from '../../core/trading/strategies/adaptive-moving-averages.ts';
import { detectBreakoutContinuation, type BreakoutInput, type BreakoutResult } from '../../core/trading/strategies/breakout-continuation.ts';
import { detectDca, type DcaInput, type DcaResult } from '../../core/trading/strategies/dca.ts';
import { detectElliottWaveProxy, type ElliottWaveInput, type ElliottWaveResult } from '../../core/trading/strategies/elliott-wave-proxy.ts';
import { detectFibonacciRetracement, type FibonacciInput, type FibonacciResult } from '../../core/trading/strategies/fibonacci-retracement.ts';
import { detectGridTrading, type GridInput, type GridResult } from '../../core/trading/strategies/grid-trading.ts';
import { detectPivotPointStrategies, type PivotPointInput, type PivotPointResult } from '../../core/trading/strategies/pivot-point-strategies.ts';
import { detectTrendFollowing, type TrendFollowingInput, type TrendFollowingResult } from '../../core/trading/strategies/trend-following.ts';
import { detectTurtleTrading, type TurtleInput, type TurtleResult } from '../../core/trading/strategies/turtle-trading.ts';
import { detectBidAskImbalance, type BidAskImbalanceInput, type BidAskImbalanceResult } from '../../core/trading/strategies/bid-ask-imbalance.ts';
import { detectOptionsDeltaGamma, type OptionsDeltaGammaInput, type OptionsDeltaGammaResult } from '../../core/trading/strategies/options-delta-gamma.ts';
import { detectLinearRegressionTrend, type LinearRegressionTrendInput, type LinearRegressionTrendResult } from '../../core/trading/strategies/linear-regression-trend.ts';
import { detectKeltnerReversion, type KeltnerReversionInput, type KeltnerReversionResult } from '../../core/trading/strategies/keltner-reversion.ts';
import { detectIvRankPercentile, type IvRankPercentileInput, type IvRankPercentileResult } from '../../core/trading/strategies/iv-rank-percentile.ts';
import { detectBollingerBandReversion, type BollingerBandReversionInput, type BollingerBandReversionResult } from '../../core/trading/strategies/bollinger-band-reversion.ts';
import { detectLongCallsPuts, type LongCallsPutsInput, type LongCallsPutsResult } from '../../core/trading/strategies/long-calls-puts.ts';
import { detectMeanReversionModel, type MeanReversionModelInput, type MeanReversionModelResult } from '../../core/trading/strategies/mean-reversion-model.ts';
import { detectMaDeviationReversion, type MaDeviationReversionInput, type MaDeviationReversionResult } from '../../core/trading/strategies/ma-deviation-reversion.ts';
import { detectOptionsMomentum, type OptionsMomentumInput, type OptionsMomentumResult } from '../../core/trading/strategies/options-momentum.ts';
import { detectQuantPairsTrading, type QuantPairsTradingInput, type QuantPairsTradingResult } from '../../core/trading/strategies/quant-pairs-trading.ts';
import { detectBidAskDepthImbalance, type BidAskDepthImbalanceInput, type BidAskDepthImbalanceResult } from '../../core/trading/strategies/bid-ask-depth-imbalance.ts';
import { detectVwapReversion, type VwapReversionInput, type VwapReversionResult } from '../../core/trading/strategies/vwap-reversion-077.ts';
import { detectZscoreReversion078, type ZscoreReversion078Input, type ZscoreReversion078Result } from '../../core/trading/strategies/zscore-reversion-078.ts';
import { detectOrderFlowDivergence, type OrderFlowDivergenceInput, type OrderFlowDivergenceResult } from '../../core/trading/strategies/order-flow-divergence.ts';
import { detectLargeTradeCluster, type LargeTradeClusterInput, type LargeTradeClusterResult } from '../../core/trading/strategies/orderflow-large-trade-032.ts';
import { detectLiquidityAbsorption, type LiquidityAbsorptionInput, type LiquidityAbsorptionResult } from '../../core/trading/strategies/orderflow-liquidity-absorption-033.ts';
import { detectLiquiditySweep, type LiquiditySweepInput, type LiquiditySweepResult } from '../../core/trading/strategies/orderflow-liquidity-sweep-034.ts';
import { detectVolumeDelta, type VolumeDeltaInput, type VolumeDeltaResult } from '../../core/trading/strategies/orderflow-volume-delta-035.ts';
import { detectFailedBreakoutScalper, type FailedBreakoutInput, type FailedBreakoutResult } from '../../core/trading/strategies/failed-breakout-scalper-047.ts';
import { detectShortHorizonMeanReversion, type MeanReversionInput as ScalpMeanReversionInput, type MeanReversionResult as ScalpMeanReversionResult } from '../../core/trading/strategies/short-horizon-mean-reversion-scalper-048.ts';
import { detectMicroPullbackScalper, type MicroPullbackInput, type MicroPullbackResult } from '../../core/trading/strategies/micro-pullback-scalper-049.ts';
import { detectMomentumContinuationScalper, type MomentumContinuationInput, type MomentumContinuationResult } from '../../core/trading/strategies/momentum-continuation-scalper-050.ts';
import { detectOpeningRangeBreakoutScalper, type OpeningRangeInput, type OpeningRangeResult } from '../../core/trading/strategies/opening-range-breakout-scalper-051.ts';
import { detectBollingerBandScalping, type BollingerBandScalpingInput, type BollingerBandScalpingResult } from '../../core/trading/strategies/bollinger-band-scalping-079.ts';
import { detectEmaCrossoverScalping, type EmaCrossoverScalpingInput, type EmaCrossoverScalpingResult } from '../../core/trading/strategies/ema-crossover-scalping-080.ts';
import { detectMomentumScalping, type MomentumScalpingInput, type MomentumScalpingResult } from '../../core/trading/strategies/momentum-scalping-081.ts';
import { detectRsiScalping, type RsiScalpingInput, type RsiScalpingResult } from '../../core/trading/strategies/rsi-scalping-083.ts';
import { detectMarketProfile, type MarketProfileInput, type MarketProfileResult } from '../../core/trading/strategies/adv-market-profile.ts';
import { detectVolumeProfile, type VolumeProfileInput, type VolumeProfileResult } from '../../core/trading/strategies/adv-volume-profile.ts';
import { detectCumulativeVolumeDelta, type CumulativeVolumeDeltaInput, type CumulativeVolumeDeltaResult } from '../../core/trading/strategies/micro-cumulative-volume-delta.ts';
import { estimateExecutionCost, type ExecutionCostInput, type ExecutionCostResult } from '../../core/trading/strategies/execution-cost-estimation.ts';
import { detectLiquidityDetection, type LiquidityDetectionInput, type LiquidityDetectionResult } from '../../core/trading/strategies/micro-liquidity-detection.ts';
import { detectOrderBookImbalance, type OrderBookImbalanceInput, type OrderBookImbalanceResult } from '../../core/trading/strategies/micro-order-book-imbalance.ts';
import { detectOrderBookPressure, type OrderBookPressureInput, type OrderBookPressureResult } from '../../core/trading/strategies/micro-order-book-pressure.ts';
import { detectSpreadDynamics, type SpreadDynamicsInput, type SpreadDynamicsResult } from '../../core/trading/strategies/micro-spread-dynamics.ts';
import { detectTradeFlowImbalance, type TradeFlowImbalanceInput, type TradeFlowImbalanceResult } from '../../core/trading/strategies/micro-trade-flow-imbalance.ts';
import { detectVolumeDelta as detectMicroVolumeDelta, type VolumeDeltaInput as MicroVolumeDeltaInput, type VolumeDeltaResult as MicroVolumeDeltaResult } from '../../core/trading/strategies/micro-volume-delta.ts';
import { detectImpliedVolatilityAnalysis, type ImpliedVolatilityAnalysisInput, type ImpliedVolatilityAnalysisResult } from '../../core/trading/strategies/opt-implied-volatility-analysis.ts';
import { detectThetaDecay, type ThetaDecayInput, type ThetaDecayResult } from '../../core/trading/strategies/opt-theta-decay.ts';
import { detectVegaExposure, type VegaExposureInput, type VegaExposureResult } from '../../core/trading/strategies/opt-vega-exposure.ts';
import { detectVolatilitySkewAndTermStructure, type VolatilitySkewAndTermStructureInput, type VolatilitySkewAndTermStructureResult } from '../../core/trading/strategies/opt-volatility-skew-and-term-structure.ts';
import { detectPutCallRatio, type PutCallRatioInput, type PutCallRatioResult } from '../../core/trading/strategies/put-call-ratio.ts';
import { detectAutoregressiveModel, type AutoregressiveModelInput, type AutoregressiveModelResult } from '../../core/trading/strategies/quant-autoregressive-model.ts';
import { detectQuantCointegration, type QuantCointegrationInput, type QuantCointegrationResult } from '../../core/trading/strategies/quant-cointegration.ts';
import { detectQuantCrossSectionalRelativeStrength, type QuantCrossSectionalRelativeStrengthInput, type QuantCrossSectionalRelativeStrengthResult } from '../../core/trading/strategies/quant-cross-sectional-relative-strength.ts';
import { detectQuantGarchVolatilityModel, type QuantGarchVolatilityModelInput, type QuantGarchVolatilityModelResult } from '../../core/trading/strategies/quant-garch-volatility-model.ts';
import { detectQuantKalmanFilter, type QuantKalmanFilterInput, type QuantKalmanFilterResult } from '../../core/trading/strategies/quant-kalman-filter.ts';
import { detectMomentumRanking, type MomentumRankingInput, type MomentumRankingResult } from '../../core/trading/strategies/momentum-ranking.ts';
import { detectStatisticalArbitrage, type StatisticalArbitrageInput, type StatisticalArbitrageResult } from '../../core/trading/strategies/statistical-arbitrage.ts';
import { detectZscoreStationarity, type ZscoreStationarityInput, type ZscoreStationarityResult } from '../../core/trading/strategies/zscore-stationarity.ts';
import { detectVwapReclaim, type VwapReclaimInput, type VwapSignal } from '../../core/trading/strategies/vwap-reclaim.ts';
import { detectSniperFailedBreakoutReversal, type SniperFailedBreakoutReversalInput, type SniperFailedBreakoutReversalResult } from '../../core/trading/strategies/sniper-failed-breakout-reversal.ts';
import { detectSniperLiquiditySweepReclaim, type SniperLiquiditySweepReclaimInput, type SniperLiquiditySweepReclaimResult } from '../../core/trading/strategies/sniper-liquidity-sweep-reclaim.ts';
import { detectSniperMultiTimeframeConfluence, type SniperMultiTimeframeConfluenceInput, type SniperMultiTimeframeConfluenceResult } from '../../core/trading/strategies/sniper-multitimeframe-confluence.ts';
import { detectSniperSupportResistanceRejection, type SniperSupportResistanceRejectionInput, type SniperSupportResistanceRejectionResult } from '../../core/trading/strategies/sniper-support-resistance-rejection.ts';
import { detectSniperVolatilityCompressionBreakout, type SniperVolatilityCompressionBreakoutInput, type SniperVolatilityCompressionBreakoutResult } from '../../core/trading/strategies/sniper-volatility-compression-breakout.ts';
import { detectStratBreakoutDonchian, type StratBreakoutDonchianInput, type StratBreakoutDonchianResult } from '../../core/trading/strategies/strat-breakout-donchian.ts';
import { detectStratBreakoutHighLow, type StratBreakoutHighLowInput, type StratBreakoutHighLowResult } from '../../core/trading/strategies/strat-breakout-high-low.ts';
import { detectStratBreakoutLiquiditySweep, type StratBreakoutLiquiditySweepInput, type StratBreakoutLiquiditySweepResult } from '../../core/trading/strategies/strat-breakout-liquidity-sweep.ts';
import { detectBreakoutMomentumAccel, type BreakoutMomentumAccelInput, type BreakoutMomentumAccelResult } from '../../core/trading/strategies/breakout-momentum-accel-061.ts';
import { detectBreakoutRangeCompression, type BreakoutRangeCompressionInput, type BreakoutRangeCompressionResult } from '../../core/trading/strategies/breakout-range-compression-062.ts';
import { detectBreakoutSr, type BreakoutSrInput, type BreakoutSrResult } from '../../core/trading/strategies/breakout-sr-063.ts';
import { detectBreakoutStopRun, type BreakoutStopRunInput, type BreakoutStopRunResult } from '../../core/trading/strategies/breakout-stop-run-064.ts';
import { detectBreakoutVolExpansion, type BreakoutVolExpansionInput, type BreakoutVolExpansionResult } from '../../core/trading/strategies/breakout-vol-expansion-065.ts';
import { detectBreakoutVolumeConfirmed, type BreakoutVolumeConfirmedInput, type BreakoutVolumeConfirmedResult } from '../../core/trading/strategies/breakout-volume-confirmed-066.ts';
import { detectMomMacdCross, type MomMacdCrossInput, type MomMacdCrossResult } from '../../core/trading/strategies/mom-macd-cross-067.ts';
import { detectMomRoc, type MomRocInput, type MomRocResult } from '../../core/trading/strategies/mom-roc-068.ts';
import { detectMomRsiTrend, type MomRsiTrendInput, type MomRsiTrendResult } from '../../core/trading/strategies/mom-rsi-trend-069.ts';
import { detectMrCointegration, type MrCointegrationInput, type MrCointegrationResult } from '../../core/trading/strategies/mr-cointegration-071.ts';
import { detectPairsMeanReversion, type PairsMeanReversionInput, type PairsMeanReversionResult } from '../../core/trading/strategies/pairs-trading.ts';
import { detectRsiDivergenceMeanReversion, type RsiDivergenceMeanReversionInput, type RsiDivergenceMeanReversionResult } from '../../core/trading/strategies/rsi-divergence-mean-reversion.ts';
import { detectStatisticalSpreadReversion, type StatisticalSpreadReversionInput, type StatisticalSpreadReversionResult } from '../../core/trading/strategies/statistical-spread-reversion.ts';
import { detectOrderFlowScalping, type OrderFlowScalpingInput, type OrderFlowScalpingResult } from '../../core/trading/strategies/scalp-order-flow-082.ts';
import { detectScalpSpreadCapture, type ScalpSpreadCaptureInput, type ScalpSpreadCaptureResult } from '../../core/trading/strategies/scalp-spread-capture-084.ts';
import { detectScalpSr, type ScalpSrInput, type ScalpSrResult } from '../../core/trading/strategies/scalp-sr-085.ts';
import { detectScalpVolumeSpike, type ScalpVolumeSpikeInput, type ScalpVolumeSpikeResult } from '../../core/trading/strategies/strat-scalp-volume-spike.ts';
import { detectTrendAdxDmi, type TrendAdxDmiInput, type TrendAdxDmiResult } from '../../core/trading/strategies/strat-trend-adx-dmi.ts';
import { detectTrendDonchian, type TrendDonchianInput, type TrendDonchianResult } from '../../core/trading/strategies/strat-trend-donchian.ts';
import { detectTrendIchimokuCloud, type TrendIchimokuCloudInput, type TrendIchimokuCloudResult } from '../../core/trading/strategies/strat-trend-ichimoku-cloud.ts';
import { detectTrendPsar, type TrendPsarInput, type TrendPsarResult } from '../../core/trading/strategies/strat-trend-psar.ts';
import { detectTrendSupertrend, type TrendSupertrendInput, type TrendSupertrendResult } from '../../core/trading/strategies/strat-trend-supertrend.ts';
import { detectVolBbSqueeze, type VolBbSqueezeInput, type VolBbSqueezeResult } from '../../core/trading/strategies/strat-vol-bb-squeeze.ts';
import { detectVolBreakout, type VolBreakoutInput, type VolBreakoutResult } from '../../core/trading/strategies/strat-vol-breakout.ts';
import { detectVolContraction, type VolContractionInput, type VolContractionResult } from '../../core/trading/strategies/strat-vol-contraction.ts';
import { detectVolRegime, type VolRegimeInput, type VolRegimeResult } from '../../core/trading/strategies/strat-vol-regime.ts';
import { detectSwingBreakoutRetest, type SwingBreakoutRetestInput, type SwingBreakoutRetestResult } from '../../core/trading/strategies/swing-breakout-retest.ts';
import { detectSwingMeanReversion, type SwingMeanReversionInput, type SwingMeanReversionResult } from '../../core/trading/strategies/swing-mean-reversion.ts';
import { detectSwingMultitimeframeMomentum, type SwingMultitimeframeMomentumInput, type SwingMultitimeframeMomentumResult } from '../../core/trading/strategies/swing-multitimeframe-momentum.ts';
import { detectSwingRelativeStrengthRotation, type SwingRelativeStrengthRotationInput, type SwingRelativeStrengthRotationResult } from '../../core/trading/strategies/swing-relative-strength-rotation.ts';
import { detectSwingTrendContinuation, type SwingTrendContinuationInput, type SwingTrendContinuationResult } from '../../core/trading/strategies/swing-trend-continuation.ts';
import { detectSwingVolatilityContractionExpansion, type SwingVolatilityContractionExpansionInput, type SwingVolatilityContractionExpansionResult } from '../../core/trading/strategies/swing-volatility-contraction-expansion.ts';

import { getStrategyDefinition, listStrategyDefinitions } from '../../core/trading/strategies/catalog.ts';
import { CANONICAL_SURVEILLANCE_CONTRACTS } from '../../core/trading/strategies/surveillance-registry.ts';

/** Strategy IDs covered by focused local detector tests (local evidence only). */
export const STRATAGEM_TESTED_STRATEGY_IDS: readonly string[] = Object.freeze([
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

/**
 * Stratagem Trader is a tenant/reference implementation. This domain pack is
 * the only module that binds the canonical runtime to individual strategy
 * detectors; the runtime itself stays domain-neutral.
 */
function evaluateStrategyDetector(strategyId: string, input: unknown): unknown {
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
}

export function createStratagemStrategyDomain(): StrategyDomainPort {
  return {
    domainId: 'stratagem-trader',
    runtimeServices: ASSE_RUNTIME_SERVICES,
    surveillanceContracts: CANONICAL_SURVEILLANCE_CONTRACTS,
    listDefinitions: () => listStrategyDefinitions() as unknown as readonly DomainStrategyDefinition[],
    getDefinition: (strategyId) => getStrategyDefinition(strategyId) as unknown as DomainStrategyDefinition | null,
    evaluate: evaluateStrategyDetector,
    testedStrategyIds: () => STRATAGEM_TESTED_STRATEGY_IDS,
  };
}

/** Default Stratagem Trader domain pack for local/non-production composition. */
export const STRATAGEM_STRATEGY_DOMAIN: StrategyDomainPort = createStratagemStrategyDomain();
