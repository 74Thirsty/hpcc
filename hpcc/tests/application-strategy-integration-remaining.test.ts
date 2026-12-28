import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../adapters/stratagem/strategy-domain.ts';

import { getStrategyDefinition } from '../core/trading/strategies/catalog.ts';

const REMAINING_STRATEGY_IDS = [
  'adv_market_profile', 'adv_volume_profile', 'micro_cumulative_volume_delta',
  'micro_execution_cost_estimation', 'micro_liquidity_detection', 'micro_order_book_imbalance',
  'micro_order_book_pressure', 'micro_spread_dynamics', 'micro_trade_flow_imbalance',
  'micro_volume_delta', 'opt_implied_volatility_analysis', 'opt_theta_decay',
  'opt_vega_exposure', 'opt_volatility_skew_and_term_structure', 'opt_volume_oi_put_call',
  'quant_autoregressive_model', 'quant_cointegration', 'quant_cross_sectional_relative_strength',
  'quant_garch_volatility_model', 'quant_kalman_filter', 'quant_momentum_ranking',
  'quant_statistical_arbitrage', 'quant_zscore_stationarity', 'scalp_vwap_reclaim',
  'sniper_failed_breakout_reversal', 'sniper_liquidity_sweep_reclaim',
  'sniper_multitimeframe_confluence', 'sniper_support_resistance_rejection',
  'sniper_volatility_compression_breakout', 'strat_breakout_donchian',
  'strat_breakout_high_low', 'strat_breakout_liquidity_sweep',
  'strat_breakout_momentum_accel', 'strat_breakout_range_compression', 'strat_breakout_sr',
  'strat_breakout_stop_run', 'strat_breakout_vol_expansion', 'strat_breakout_volume_confirmed',
  'strat_mom_macd_cross', 'strat_mom_roc', 'strat_mom_rsi_trend', 'strat_mr_cointegration',
  'strat_mr_pairs', 'strat_mr_rsi_div', 'strat_mr_stat_spread', 'strat_scalp_order_flow',
  'strat_scalp_spread_capture', 'strat_scalp_sr', 'strat_scalp_volume_spike',
  'strat_trend_adx_dmi', 'strat_trend_donchian', 'strat_trend_ichimoku_cloud',
  'strat_trend_psar', 'strat_trend_supertrend', 'strat_vol_bb_squeeze',
  'strat_vol_breakout', 'strat_vol_contraction', 'strat_vol_regime',
  'swing_breakout_retest', 'swing_mean_reversion', 'swing_multitimeframe_momentum',
  'swing_relative_strength_rotation', 'swing_trend_continuation',
  'swing_volatility_contraction_expansion',
];

function runtime() {
  return createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
}

test('all 64 remaining strategy IDs are cataloged as integrated and reachable through exact runtime dispatch', () => {
  assert.equal(REMAINING_STRATEGY_IDS.length, 64);
  const service = runtime();
  for (const strategyId of REMAINING_STRATEGY_IDS) {
    assert.equal(getStrategyDefinition(strategyId)?.status, 'INTEGRATED', strategyId);
    try {
      const result = service.evaluateStrategy('strategy-engineer', 'trading:research', strategyId, {} as never);
      assert.equal(typeof result, 'object');
      assert.equal(result.strategyId, strategyId);
    } catch (error) {
      assert.ok(error instanceof Error);
      assert.doesNotMatch(error.message, /unknown or unimplemented strategy|strategy is not implemented|unknown strategy/);
    }
  }
});

test('newly integrated strategy dispatch still enforces position jurisdiction and capability boundaries', () => {
  const service = runtime();
  assert.throws(
    () => service.evaluateStrategy('strategy-engineer', 'trading:live', 'adv_market_profile', {} as never),
    /jurisdiction/i,
  );
  const unprivileged = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'analyst', departmentId: 'research', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:read'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  assert.throws(
    () => unprivileged.evaluateStrategy('analyst', 'trading:research', 'adv_market_profile', {} as never),
    /lacks strategy:evaluate capability/,
  );
});
