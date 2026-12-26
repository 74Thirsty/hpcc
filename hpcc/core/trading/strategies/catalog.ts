export type StrategyImplementationStatus = 'INTEGRATED' | 'POLICY_ONLY' | 'NOT_IMPLEMENTED';
export type AssetApplicabilityStatus = 'UNVERIFIED' | 'NOT_ASSESSED';

export interface StrategyDefinition {
  id: string;
  name: string;
  sourceDocument: string;
  sourceImplementationPath: string;
  sourceClaim: string;
  status: StrategyImplementationStatus;
  assetApplicability: AssetApplicabilityStatus;
}

export const STRATEGY_CATALOG: readonly StrategyDefinition[] = [
  {
    "id": "adv_adaptive_moving_averages",
    "name": "Adaptive Moving Averages",
    "sourceDocument": "agent/strategies/STRATEGY-001.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "INTEGRATED",
    "assetApplicability": "UNVERIFIED"
  },
  {
    "id": "adv_breakout_continuation",
    "name": "Breakout Continuation",
    "sourceDocument": "agent/strategies/STRATEGY-002.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "INTEGRATED",
    "assetApplicability": "UNVERIFIED"
  },
  {
    "id": "adv_dca",
    "name": "DCA",
    "sourceDocument": "agent/strategies/STRATEGY-003.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "POLICY_ONLY",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "adv_elliott_wave_analysis",
    "name": "Elliott Wave Analysis",
    "sourceDocument": "agent/strategies/STRATEGY-004.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "adv_fibonacci_retracement",
    "name": "Fibonacci Retracement Strategy",
    "sourceDocument": "agent/strategies/STRATEGY-005.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "adv_grid_trading",
    "name": "Grid Trading",
    "sourceDocument": "agent/strategies/STRATEGY-006.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "adv_market_profile",
    "name": "Market Profile",
    "sourceDocument": "agent/strategies/STRATEGY-007.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "adv_pivot_point_strategies",
    "name": "Pivot Point Strategies",
    "sourceDocument": "agent/strategies/STRATEGY-008.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "adv_trend_following",
    "name": "Trend Following (Composite)",
    "sourceDocument": "agent/strategies/STRATEGY-009.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "adv_turtle_trading",
    "name": "Turtle Trading",
    "sourceDocument": "agent/strategies/STRATEGY-010.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "adv_volume_profile",
    "name": "Volume Profile",
    "sourceDocument": "agent/strategies/STRATEGY-011.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "micro_bid_ask_imbalance",
    "name": "Bid/Ask Imbalance",
    "sourceDocument": "agent/strategies/STRATEGY-012.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "micro_cumulative_volume_delta",
    "name": "Cumulative Volume Delta",
    "sourceDocument": "agent/strategies/STRATEGY-013.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "micro_execution_cost_estimation",
    "name": "Execution Cost Estimation",
    "sourceDocument": "agent/strategies/STRATEGY-014.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "micro_liquidity_detection",
    "name": "Liquidity Detection",
    "sourceDocument": "agent/strategies/STRATEGY-015.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "micro_order_book_imbalance",
    "name": "Order Book Imbalance",
    "sourceDocument": "agent/strategies/STRATEGY-016.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "micro_order_book_pressure",
    "name": "Order Book Pressure",
    "sourceDocument": "agent/strategies/STRATEGY-017.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "micro_spread_dynamics",
    "name": "Spread Dynamics",
    "sourceDocument": "agent/strategies/STRATEGY-018.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "micro_trade_flow_imbalance",
    "name": "Trade Flow Imbalance",
    "sourceDocument": "agent/strategies/STRATEGY-019.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "micro_volume_delta",
    "name": "Volume Delta",
    "sourceDocument": "agent/strategies/STRATEGY-020.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "opt_delta_and_gamma_analysis",
    "name": "Delta and Gamma Analysis",
    "sourceDocument": "agent/strategies/STRATEGY-021.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "opt_implied_volatility_analysis",
    "name": "Implied Volatility Analysis",
    "sourceDocument": "agent/strategies/STRATEGY-022.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "opt_iv_rank_percentile",
    "name": "IV Rank and Percentile Analysis",
    "sourceDocument": "agent/strategies/STRATEGY-023.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "opt_long_calls_puts",
    "name": "Long Calls and Puts Directional",
    "sourceDocument": "agent/strategies/STRATEGY-024.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "opt_options_momentum",
    "name": "Options Momentum",
    "sourceDocument": "agent/strategies/STRATEGY-025.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "opt_theta_decay",
    "name": "Theta Decay",
    "sourceDocument": "agent/strategies/STRATEGY-026.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "opt_vega_exposure",
    "name": "Vega Exposure",
    "sourceDocument": "agent/strategies/STRATEGY-027.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "opt_volatility_skew_and_term_structure",
    "name": "Volatility Skew and Term Structure",
    "sourceDocument": "agent/strategies/STRATEGY-028.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "opt_volume_oi_put_call",
    "name": "Options Volume/OI/Put-Call Analysis",
    "sourceDocument": "agent/strategies/STRATEGY-029.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "orderflow_bid_ask_imbalance",
    "name": "Bid/Ask Depth Imbalance",
    "sourceDocument": "agent/strategies/STRATEGY-030.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/order_flow.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "orderflow_divergence",
    "name": "Order Flow Divergence",
    "sourceDocument": "agent/strategies/STRATEGY-031.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/order_flow.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "orderflow_large_trade",
    "name": "Large Trade / Volume Cluster Detection",
    "sourceDocument": "agent/strategies/STRATEGY-032.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/order_flow.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "orderflow_liquidity_absorption",
    "name": "Liquidity Absorption",
    "sourceDocument": "agent/strategies/STRATEGY-033.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/order_flow.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "orderflow_liquidity_sweep",
    "name": "Liquidity Sweep Detection (Order Flow)",
    "sourceDocument": "agent/strategies/STRATEGY-034.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/order_flow.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "orderflow_volume_delta",
    "name": "Volume Delta Imbalance",
    "sourceDocument": "agent/strategies/STRATEGY-035.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/order_flow.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_autoregressive_model",
    "name": "Autoregressive Model",
    "sourceDocument": "agent/strategies/STRATEGY-036.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_cointegration",
    "name": "Cointegration Quant Model",
    "sourceDocument": "agent/strategies/STRATEGY-037.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_cross_sectional_relative_strength",
    "name": "Cross-Sectional Relative Strength",
    "sourceDocument": "agent/strategies/STRATEGY-038.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_garch_volatility_model",
    "name": "GARCH Volatility Model",
    "sourceDocument": "agent/strategies/STRATEGY-039.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_kalman_filter",
    "name": "Kalman Filter",
    "sourceDocument": "agent/strategies/STRATEGY-040.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_linear_regression",
    "name": "Linear Regression Trend",
    "sourceDocument": "agent/strategies/STRATEGY-041.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_mean_reversion_model",
    "name": "Mean Reversion Model",
    "sourceDocument": "agent/strategies/STRATEGY-042.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_momentum_ranking",
    "name": "Cross-Sectional Momentum Ranking Signal",
    "sourceDocument": "agent/strategies/STRATEGY-043.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_pairs_trading",
    "name": "Pairs Trading Quant Model",
    "sourceDocument": "agent/strategies/STRATEGY-044.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_statistical_arbitrage",
    "name": "Statistical Arbitrage",
    "sourceDocument": "agent/strategies/STRATEGY-045.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "quant_zscore_stationarity",
    "name": "Mean Reversion Stationarity Proxy",
    "sourceDocument": "agent/strategies/STRATEGY-046.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "scalp_failed_breakout",
    "name": "Failed Breakout Reversal Scalper",
    "sourceDocument": "agent/strategies/STRATEGY-047.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/scalping.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "scalp_mean_reversion",
    "name": "Short-Horizon Mean Reversion Scalper",
    "sourceDocument": "agent/strategies/STRATEGY-048.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/scalping.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "scalp_micro_pullback",
    "name": "Micro-Pullback Scalper",
    "sourceDocument": "agent/strategies/STRATEGY-049.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/scalping.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "scalp_momentum_continuation",
    "name": "Momentum Continuation Scalper",
    "sourceDocument": "agent/strategies/STRATEGY-050.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/scalping.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "scalp_orb_breakout",
    "name": "Opening Range Breakout Scalper",
    "sourceDocument": "agent/strategies/STRATEGY-051.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/scalping.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "scalp_vwap_reclaim",
    "name": "VWAP Reclaim/Rejection Scalper",
    "sourceDocument": "agent/strategies/STRATEGY-052.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/scalping.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "sniper_failed_breakout_reversal",
    "name": "Failed Breakout Reversal (Sniper)",
    "sourceDocument": "agent/strategies/STRATEGY-053.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/sniper.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "sniper_liquidity_sweep_reclaim",
    "name": "Liquidity Sweep and Reclaim",
    "sourceDocument": "agent/strategies/STRATEGY-054.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/sniper.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "sniper_multitimeframe_confluence",
    "name": "Multi-Timeframe Confluence Sniper",
    "sourceDocument": "agent/strategies/STRATEGY-055.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/sniper.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "sniper_support_resistance_rejection",
    "name": "Support/Resistance Rejection",
    "sourceDocument": "agent/strategies/STRATEGY-056.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/sniper.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "sniper_volatility_compression_breakout",
    "name": "Volatility Compression Breakout",
    "sourceDocument": "agent/strategies/STRATEGY-057.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/sniper.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_breakout_donchian",
    "name": "Donchian Breakout",
    "sourceDocument": "agent/strategies/STRATEGY-058.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_breakout_high_low",
    "name": "High/Low Breakout",
    "sourceDocument": "agent/strategies/STRATEGY-059.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_breakout_liquidity_sweep",
    "name": "Liquidity Sweep Detection",
    "sourceDocument": "agent/strategies/STRATEGY-060.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_breakout_momentum_accel",
    "name": "Momentum Acceleration Breakout",
    "sourceDocument": "agent/strategies/STRATEGY-061.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_breakout_range_compression",
    "name": "Range Compression Breakout",
    "sourceDocument": "agent/strategies/STRATEGY-062.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_breakout_sr",
    "name": "Support/Resistance Breakout",
    "sourceDocument": "agent/strategies/STRATEGY-063.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_breakout_stop_run",
    "name": "Stop Run Detection",
    "sourceDocument": "agent/strategies/STRATEGY-064.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_breakout_vol_expansion",
    "name": "Volatility Expansion Breakout",
    "sourceDocument": "agent/strategies/STRATEGY-065.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_breakout_volume_confirmed",
    "name": "Volume-Confirmed Breakout",
    "sourceDocument": "agent/strategies/STRATEGY-066.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mom_macd_cross",
    "name": "MACD Crossover Momentum",
    "sourceDocument": "agent/strategies/STRATEGY-067.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mom_roc",
    "name": "Rate of Change Momentum",
    "sourceDocument": "agent/strategies/STRATEGY-068.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mom_rsi_trend",
    "name": "RSI Trend Momentum",
    "sourceDocument": "agent/strategies/STRATEGY-069.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mr_bbands",
    "name": "Bollinger Band Reversion",
    "sourceDocument": "agent/strategies/STRATEGY-070.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mr_cointegration",
    "name": "Cointegration-Based Trading",
    "sourceDocument": "agent/strategies/STRATEGY-071.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mr_keltner",
    "name": "Keltner Channel Reversion",
    "sourceDocument": "agent/strategies/STRATEGY-072.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mr_ma_deviation",
    "name": "Moving Average Deviation Reversion",
    "sourceDocument": "agent/strategies/STRATEGY-073.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mr_pairs",
    "name": "Pairs Trading",
    "sourceDocument": "agent/strategies/STRATEGY-074.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mr_rsi_div",
    "name": "RSI Divergence Mean Reversion",
    "sourceDocument": "agent/strategies/STRATEGY-075.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mr_stat_spread",
    "name": "Statistical Spread Reversion",
    "sourceDocument": "agent/strategies/STRATEGY-076.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mr_vwap",
    "name": "VWAP Reversion",
    "sourceDocument": "agent/strategies/STRATEGY-077.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_mr_zscore",
    "name": "Z-score Reversion",
    "sourceDocument": "agent/strategies/STRATEGY-078.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_scalp_bbands",
    "name": "Bollinger Band Scalping",
    "sourceDocument": "agent/strategies/STRATEGY-079.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_scalp_ema_cross",
    "name": "EMA Crossover Scalping",
    "sourceDocument": "agent/strategies/STRATEGY-080.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_scalp_momentum",
    "name": "Momentum Scalping",
    "sourceDocument": "agent/strategies/STRATEGY-081.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_scalp_order_flow",
    "name": "Order Flow Scalping",
    "sourceDocument": "agent/strategies/STRATEGY-082.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_scalp_rsi",
    "name": "RSI Scalping",
    "sourceDocument": "agent/strategies/STRATEGY-083.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_scalp_spread_capture",
    "name": "Spread Capture",
    "sourceDocument": "agent/strategies/STRATEGY-084.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_scalp_sr",
    "name": "Support/Resistance Scalping",
    "sourceDocument": "agent/strategies/STRATEGY-085.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_scalp_volume_spike",
    "name": "Volume Spike Scalping",
    "sourceDocument": "agent/strategies/STRATEGY-086.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/scalping_breakout_mr.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_trend_adx_dmi",
    "name": "ADX/DMI Trend Strength",
    "sourceDocument": "agent/strategies/STRATEGY-087.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_trend_donchian",
    "name": "Donchian Channel Breakout Trend",
    "sourceDocument": "agent/strategies/STRATEGY-088.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_trend_ichimoku_cloud",
    "name": "Ichimoku Cloud Trend",
    "sourceDocument": "agent/strategies/STRATEGY-089.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_trend_psar",
    "name": "Parabolic SAR Reversal/Trend",
    "sourceDocument": "agent/strategies/STRATEGY-090.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_trend_supertrend",
    "name": "Supertrend Trend Following",
    "sourceDocument": "agent/strategies/STRATEGY-091.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_vol_bb_squeeze",
    "name": "Bollinger Band Squeeze Strategy",
    "sourceDocument": "agent/strategies/STRATEGY-092.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_vol_breakout",
    "name": "Volatility Breakout (ATR)",
    "sourceDocument": "agent/strategies/STRATEGY-093.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_vol_contraction",
    "name": "Volatility Contraction",
    "sourceDocument": "agent/strategies/STRATEGY-094.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/remaining_strategies.mjs",
    "sourceClaim": "IMPLEMENTED_DATA_GATED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "strat_vol_regime",
    "name": "Volatility Regime Detection",
    "sourceDocument": "agent/strategies/STRATEGY-095.md",
    "sourceImplementationPath": "agent/scripts/strategy/engines/missing_101_strategies.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "swing_breakout_retest",
    "name": "Breakout and Retest Swing",
    "sourceDocument": "agent/strategies/STRATEGY-096.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/swing.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "swing_mean_reversion",
    "name": "Mean Reversion Swing",
    "sourceDocument": "agent/strategies/STRATEGY-097.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/swing.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "swing_multitimeframe_momentum",
    "name": "Multi-Timeframe Momentum Swing",
    "sourceDocument": "agent/strategies/STRATEGY-098.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/swing.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "swing_relative_strength_rotation",
    "name": "Relative Strength Rotation Swing",
    "sourceDocument": "agent/strategies/STRATEGY-099.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/swing.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "swing_trend_continuation",
    "name": "Trend Continuation Swing",
    "sourceDocument": "agent/strategies/STRATEGY-100.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/swing.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  },
  {
    "id": "swing_volatility_contraction_expansion",
    "name": "Volatility Contraction and Expansion Swing",
    "sourceDocument": "agent/strategies/STRATEGY-101.md",
    "sourceImplementationPath": "agent/scripts/strategy/algorithms/swing.mjs",
    "sourceClaim": "IMPLEMENTED",
    "status": "NOT_IMPLEMENTED",
    "assetApplicability": "NOT_ASSESSED"
  }
];

const byId = new Map(STRATEGY_CATALOG.map((definition) => [definition.id, definition]));

export function listStrategyDefinitions(): StrategyDefinition[] {
  return STRATEGY_CATALOG.map((definition) => ({ ...definition }));
}

export function getStrategyDefinition(id: string): StrategyDefinition | null {
  const definition = byId.get(id);
  return definition ? { ...definition } : null;
}
