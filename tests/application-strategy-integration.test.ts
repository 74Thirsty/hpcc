import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../adapters/stratagem/strategy-domain.ts';

import type { BreakoutInput } from '../core/trading/strategies/breakout-continuation.ts';
import type { AdaptiveInput } from '../core/trading/strategies/adaptive-moving-averages.ts';
import type { DcaInput } from '../core/trading/strategies/dca.ts';
import type { ElliottWaveInput } from '../core/trading/strategies/elliott-wave-proxy.ts';
import type { FibonacciInput } from '../core/trading/strategies/fibonacci-retracement.ts';
import type { GridInput } from '../core/trading/strategies/grid-trading.ts';
import type { TrendFollowingInput } from '../core/trading/strategies/trend-following.ts';
import type { TurtleInput } from '../core/trading/strategies/turtle-trading.ts';
import type { BidAskImbalanceInput } from '../core/trading/strategies/bid-ask-imbalance.ts';
import type { OptionsDeltaGammaInput } from '../core/trading/strategies/options-delta-gamma.ts';
import type { LinearRegressionTrendInput } from '../core/trading/strategies/linear-regression-trend.ts';
import type { KeltnerReversionInput } from '../core/trading/strategies/keltner-reversion.ts';
import type { IvRankPercentileInput } from '../core/trading/strategies/iv-rank-percentile.ts';
import type { BollingerBandReversionInput } from '../core/trading/strategies/bollinger-band-reversion.ts';
import type { LongCallsPutsInput } from '../core/trading/strategies/long-calls-puts.ts';
import type { MeanReversionModelInput } from '../core/trading/strategies/mean-reversion-model.ts';
import type { MaDeviationReversionInput } from '../core/trading/strategies/ma-deviation-reversion.ts';
import type { OptionsMomentumInput } from '../core/trading/strategies/options-momentum.ts';
import type { QuantPairsTradingInput } from '../core/trading/strategies/quant-pairs-trading.ts';
import type { BidAskDepthImbalanceInput } from '../core/trading/strategies/bid-ask-depth-imbalance.ts';
import type { ZscoreReversion078Input } from '../core/trading/strategies/zscore-reversion-078.ts';
import type { OrderFlowDivergenceInput } from '../core/trading/strategies/order-flow-divergence.ts';
import type { LargeTradeClusterInput } from '../core/trading/strategies/orderflow-large-trade-032.ts';

const organization = {
  organizationId: 'stratagem',
  positions: [{ id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'] }],
};
const sources = [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'No authority bypass.', positionIds: [], jurisdictions: [] }];
const adaptiveInput: AdaptiveInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length: 60 }, (_, i) => ({ timestamp: i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 100 })),
  quote: { bid: 159, ask: 159.2, observedAt: Date.now(), maxAge: 60_000 },
};
const breakoutInput: BreakoutInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: [...Array(55).fill(100), 101.2, 101.3, 101.2, 101.3, 101.5].map((close, i) => ({ timestamp: i, high: close + 1, low: close - 1, close, volume: 100 })),
  quote: { bid: 101.4, ask: 101.6, observedAt: Date.now(), maxAge: 60_000 },
};
const dcaInput: DcaInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length: 10 }, (_, i) => ({ timestamp: i, high: 101, low: 99, close: 100, volume: 10 })),
  quote: { bid: 99.9, ask: 100.1, observedAt: Date.now(), maxAge: 60_000 },
  plan: { scheduleIntervalMs: 86_400_000, amountPerEntry: 1_000, maxEntries: 4, startAt: Date.now() - 1_000 },
};
const elliottWaveInput: ElliottWaveInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: (() => {
    const waypoints: Array<[number, number]> = [
      [0, 102], [5, 104], [10, 100], [20, 110], [30, 105], [45, 125],
      [58, 116], [72, 130], [88, 120], [100, 125], [112, 115], [119, 118],
    ];
    const closes = new Array<number>(120).fill(0);
    for (let segment = 0; segment < waypoints.length - 1; segment += 1) {
      const [startIndex, startPrice] = waypoints[segment];
      const [endIndex, endPrice] = waypoints[segment + 1];
      for (let index = startIndex; index < endIndex; index += 1) {
        closes[index] = startPrice + ((endPrice - startPrice) * (index - startIndex)) / (endIndex - startIndex);
      }
    }
    closes[119] = waypoints.at(-1)![1];
    return closes.map((close, i) => ({ timestamp: i, high: close + 1, low: close - 1, close, volume: 100 }));
  })(),
  quote: { bid: 117.9, ask: 118.1, observedAt: Date.now(), maxAge: 60_000 },
};
const fibonacciInput: FibonacciInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: [...Array(20).fill(100), 91, ...Array(18).fill(100), 109, ...Array.from({ length: 10 }, (_, i) => 100 + i * 0.25), ...Array(10).fill(102.4)]
    .map((close, i) => ({ timestamp: i, high: close + 1, low: close - 1, close, volume: 100 })),
  quote: { bid: 102.3, ask: 102.5, observedAt: Date.now(), maxAge: 60_000 },
};
const gridInput: GridInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length: 30 }, (_, i) => ({ timestamp: i, high: 100.1, low: 99.9, close: 100, volume: 100 })),
  quote: { bid: 99.9, ask: 100.1, observedAt: Date.now(), maxAge: 60_000 },
  config: { lowerPrice: 95, upperPrice: 105, levels: 11, orderQuantity: 1 },
};
const trendInput: TrendFollowingInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length: 120 }, (_, i) => ({ timestamp: i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 100 })),
  quote: { bid: 218.9, ask: 219.1, observedAt: Date.now(), maxAge: 60_000 },
};
const turtleInput: TurtleInput = {
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length: 60 }, (_, i) => {
    const close = i === 59 ? 160 : 100 + (i % 5);
    return { timestamp: i, high: close + 1, low: close - 1, close, volume: 100 };
  }),
  quote: { bid: 159.9, ask: 160.1, observedAt: Date.now(), maxAge: 60_000 },
};
const imbalanceInput: BidAskImbalanceInput = {
  instrument: 'TEST', timeframe: '1m',
  bars: Array.from({ length: 20 }, (_, i) => ({ timestamp: i, high: 101, low: 99, close: 100, volume: 10 })),
  quote: { bid: 99.9, ask: 100.1, observedAt: Date.now(), maxAge: 60_000, bidSize: 180, askSize: 20 },
};
function runtime() {
  return createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN, organization, contextSources: sources, countTokens: (text) => text.length });
}

test('canonical runtime dispatches STRATEGY-044 by exact ID within authorized position scope', () => {
  const bars = Array.from({ length: 60 }, (_, i) => {
    const close = 100 + i;
    return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 100 };
  });
  const pairCloses = bars.map((bar, i) => bar.close + (i === 59 ? 10 : 0));
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'quant_pairs_trading', {
    instrument: 'TEST', timeframe: '1d', bars, pairCloses,
    quote: { bid: 158.9, ask: 159.1, observedAt: Date.now(), maxAge: 60_000 },
  } as QuantPairsTradingInput);
  if (result.status !== 'SIGNAL') throw new Error(`expected pairs signal, received ${result.status}`);
  assert.equal(result.strategyId, 'quant_pairs_trading');
  assert.equal(result.direction, 'LONG');
});

test('runtime dispatches STRATEGY-012 only with source-required L2 size fields', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'micro_bid_ask_imbalance', imbalanceInput);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'micro_bid_ask_imbalance');
});

test('canonical runtime dispatches STRATEGY-021 by exact ID within authorized position scope', () => {
  const input: OptionsDeltaGammaInput = {
    instrument: 'TEST', timeframe: '1d',
    bars: Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 101 + i, low: 99 + i, close: 100 + i, volume: 100 })),
    option: { delta: 0.7, gamma: 0.02 }, quoteQuality: { mid: 120 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'opt_delta_and_gamma_analysis', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'opt_delta_and_gamma_analysis');
});

test('canonical runtime dispatches STRATEGY-041 by exact ID within authorized position scope', () => {
  const input: LinearRegressionTrendInput = {
    instrument: 'TEST', timeframe: '1d',
    bars: Array.from({ length: 60 }, (_, i) => { const close = i < 59 ? 100 + i : 88; return { timestamp: i + 1, high: close + 2, low: close - 2, close, volume: 100 }; }),
    quote: { bid: 89.9, ask: 90.1, observedAt: Date.now(), maxAge: 60_000 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'quant_linear_regression', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'quant_linear_regression');
});

test('canonical runtime dispatches STRATEGY-072 by exact ID within authorized position scope', () => {
  const input: KeltnerReversionInput = {
    instrument: 'TEST', timeframe: '1d',
    bars: Array.from({ length: 50 }, (_, i) => { const close = i === 49 ? 200 : 100; return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 10 }; }),
    quote: { bid: 200, ask: 202, observedAt: Date.now(), maxAge: 60_000 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'strat_mr_keltner', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'strat_mr_keltner');
});


test('canonical runtime dispatches STRATEGY-010 by exact ID within authorized position scope', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_turtle_trading', turtleInput);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_turtle_trading');
});

test('canonical runtime dispatches STRATEGY-009 by exact ID under position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_trend_following', trendInput);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_trend_following');
});

test('canonical runtime dispatches STRATEGY-023 by exact ID within authorized position scope', () => {
  const input: IvRankPercentileInput = {
    instrument: 'TEST', timeframe: '1d',
    bars: Array.from({ length: 60 }, (_, i) => ({ timestamp: i, open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 1 })),
    ivSeries: [0.1, 0.2, 0.3], currentIv: 0.1,
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'opt_iv_rank_percentile', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'opt_iv_rank_percentile');
});

test('canonical runtime dispatches STRATEGY-070 by exact ID within authorized position scope', () => {
  const input: BollingerBandReversionInput = {
    instrument: 'TEST', timeframe: '1d',
    bars: Array.from({ length: 50 }, (_, i) => { const close = i === 49 ? 90 : 100 + Math.sin(i * 1.7); return { timestamp: i, high: 102, low: 88, close, volume: 1 }; }),
    quote: { bid: 89.9, ask: 90.1, observedAt: Date.now(), maxAge: 60_000 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'strat_mr_bbands', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'strat_mr_bbands');
});

test('canonical runtime dispatches STRATEGY-024 by exact ID within authorized position scope', () => {
  const input: LongCallsPutsInput = {
    instrument: 'TEST', timeframe: '1d',
    bars: Array.from({ length: 60 }, (_, i) => ({ timestamp: i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 100 })),
    option: { ask: 12.4 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'opt_long_calls_puts', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'opt_long_calls_puts');
});

test('canonical runtime dispatches STRATEGY-042 by exact ID within authorized position scope', () => {
  const input: MeanReversionModelInput = {
    instrument: 'TEST', timeframe: '1d',
    bars: Array.from({ length: 60 }, (_, i) => { const close = i === 59 ? 70 : 100; return { timestamp: i, high: close + 2, low: close - 2, close, volume: 100 }; }),
    quote: { bid: 69.9, ask: 70.1, observedAt: Date.now(), maxAge: 60_000 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'quant_mean_reversion_model', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'quant_mean_reversion_model');
});

test('canonical runtime dispatches STRATEGY-073 by exact ID within authorized position scope', () => {
  const input: MaDeviationReversionInput = {
    instrument: 'TEST', timeframe: '1d',
    bars: Array.from({ length: 30 }, (_, i) => { const close = i === 29 ? 90 : 100; return { timestamp: i, high: close + 2, low: close - 2, close, volume: 100 }; }),
    quote: { bid: 89.9, ask: 90.1, observedAt: Date.now(), maxAge: 60_000 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'strat_mr_ma_deviation', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'strat_mr_ma_deviation');
});

test('canonical runtime dispatches STRATEGY-025 by exact ID within authorized position scope', () => {
  const input: OptionsMomentumInput = {
    instrument: 'TEST', timeframe: '1d',
    bars: Array.from({ length: 30 }, (_, i) => ({ timestamp: i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 100 })),
    option: { symbol: 'TEST-C' },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'opt_options_momentum', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'opt_options_momentum');
});

 test('canonical runtime exposes strategy catalog coverage without counting placeholders as implemented', () => {
  const coverage = runtime().health().strategyCatalog;
  assert.equal(coverage.total, 101);
  assert.equal(coverage.integrated, 101);
  assert.equal(coverage.executableDetectors, 101);
  assert.equal(coverage.surveillanceBoundDetectors, 101);
  assert.equal(coverage.runtimeIntegratedDetectors, 101);
  assert.equal(coverage.policyOnly, 0);
  assert.equal(coverage.setupGateOnly, 0);
  assert.equal(coverage.incomplete, 0);
  assert.equal(coverage.notImplemented, 0);
});

test('canonical runtime dispatches strategy 001 only through the position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_adaptive_moving_averages', adaptiveInput);
  assert.equal(result.status, 'SIGNAL');
});

test('canonical runtime dispatches strategy 002 only through the position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_breakout_continuation', breakoutInput);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_breakout_continuation');
});

test('canonical runtime dispatches strategy 004 only through the position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_elliott_wave_analysis', elliottWaveInput);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_elliott_wave_analysis');
});
test('canonical runtime dispatches strategy 005 through the position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_fibonacci_retracement', fibonacciInput);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_fibonacci_retracement');
});

test('canonical runtime dispatches strategy 006 grid execution through position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_grid_trading', gridInput);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_grid_trading');
  if (result.status === 'SIGNAL') {
    assert.equal(result.action, 'BUY');
    assert.equal(result.reason, 'grid_buy_order_ready');
  }
});

test('canonical runtime dispatches strategy 003 DCA execution through position jurisdiction', () => {
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'adv_dca', dcaInput);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'adv_dca');
  if (result.status === 'SIGNAL') {
    assert.equal(result.action, 'BUY');
    assert.equal(result.reason, 'dca_scheduled_entry');
  }
});

test('canonical runtime denies strategy dispatch outside the position jurisdiction', () => {
  assert.throws(() => runtime().evaluateStrategy('strategy-engineer', 'trading:live', 'adv_adaptive_moving_averages', adaptiveInput), /jurisdiction/i);
});

test('canonical runtime denies an unknown strategy id rather than applying a generic detector', () => {
  assert.throws(() => runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'not-registered', adaptiveInput), /unknown strategy/i);
});

test('canonical runtime dispatches STRATEGY-077 by exact ID within authorized position scope', () => {
  const bars = Array.from({ length: 30 }, (_, i) => {
    const close = i === 29 ? 98 : 100;
    return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 100 };
  });
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'strat_mr_vwap', {
    instrument: 'TEST', timeframe: '5m', bars,
    quote: { bid: 97.9, ask: 98.1, observedAt: Date.now(), maxAge: 60_000 },
  } as never);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'strat_mr_vwap');
});

test('canonical runtime dispatches STRATEGY-030 by exact ID within authorized position scope', () => {
  const input: BidAskDepthImbalanceInput = {
    instrument: 'TEST', timeframe: '1m',
    bars: Array.from({ length: 20 }, (_, i) => ({ timestamp: i, high: 101, low: 99, close: 100, volume: 100 })),
    orderBook: { bids: [{ size: 130 }], asks: [{ size: 100 }] },
    quote: { bid: 99, ask: 101, mid: 100 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'orderflow_bid_ask_imbalance', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'orderflow_bid_ask_imbalance');
});

test('canonical runtime dispatches STRATEGY-078 by exact ID within authorized position scope', () => {
  const bars = Array.from({ length: 60 }, (_, i) => {
    const close = i === 59 ? 70 : 100;
    return { timestamp: i + 1, high: close + 2, low: close - 2, close, volume: 100 };
  });
  const input: ZscoreReversion078Input = {
    instrument: 'TEST', timeframe: '1d', bars,
    quote: { bid: 69.9, ask: 70.1, observedAt: Date.now(), maxAge: 60_000 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'strat_mr_zscore', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'strat_mr_zscore');
});

test('canonical runtime dispatches STRATEGY-031 by exact ID within authorized position scope', () => {
  const input: OrderFlowDivergenceInput = {
    instrument: 'TEST', timeframe: '15m',
    bars: Array.from({ length: 20 }, (_, i) => {
      const close = i === 19 ? 90 : 100 + i * 0.1;
      return { timestamp: i + 1, high: close + 2, low: close - 2, close, volume: 100 };
    }),
    deltaSeries: Array.from({ length: 20 }, (_, i) => i === 19 ? 10 : 0),
    quote: { bid: 89.9, ask: 90.1 },
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'orderflow_divergence', input);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL' && 'direction' in result) assert.equal(result.direction, 'LONG');
});

test('canonical runtime dispatches STRATEGY-032 by exact ID within authorized position scope', () => {
  const input: LargeTradeClusterInput = {
    instrument: 'TEST', timeframe: '5m',
    bars: Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 100 })),
    quote: { last: 100, bid: 99.9, ask: 100.1 },
    largeTrades: [{ side: 'buy', size: 20 }, { side: 'sell', size: 5 }],
  };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'orderflow_large_trade', input);
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'orderflow_large_trade');
});
