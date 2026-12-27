import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGridLevels, createGridState, detectGridTrading, processGridQuote, validateGridConfig,
  type GridConfig, type GridInput,
} from '../core/trading/strategies/grid-trading.ts';

const config: GridConfig = {
  lowerPrice: 90, upperPrice: 110, levels: 5, orderQuantity: 2,
  takeProfitPct: 0.05, stopLossPct: 0.1,
};

function input(closes: number[], overrides: Partial<GridInput> = {}): GridInput {
  return {
    instrument: 'TEST', timeframe: '1d',
    bars: closes.map((close, index) => ({ timestamp: index, high: close + 0.1, low: close - 0.1, close, volume: 100 })),
    quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: 5_000, maxAge: 10_000 },
    ...overrides,
  };
}

test('STRATEGY-006 requires an explicit grid configuration for execution', () => {
  const result = detectGridTrading(input(Array(30).fill(100)), 5_000);
  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.strategyId, 'adv_grid_trading');
  if (result.status === 'NO_SIGNAL') {
    assert.equal(result.reason, 'grid_configuration_required');
    assert.deepEqual(result.evidence?.required, ['grid_config']);
    assert.equal(result.evidence?.bandwidth, 0);
  }
});

test('STRATEGY-006 builds evenly spaced levels and emits the nearest open grid buy order', () => {
  assert.deepEqual(buildGridLevels(config), [90, 95, 100, 105, 110]);
  assert.deepEqual(validateGridConfig(config), []);
  const result = detectGridTrading(input(Array(30).fill(100), { config }), 5_000);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'adv_grid_trading');
  assert.equal(result.action, 'BUY');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.reason, 'grid_buy_order_ready');
  assert.equal(result.entry, 95);
  assert.equal(result.stop, 90);
  assert.equal(result.target, 100);
  assert.equal(result.quantity, 2);
  assert.equal(result.evidence.state?.orders.filter((order) => order.status === 'OPEN').length, 2);
});

test('STRATEGY-006 grid manager fills buys, creates paired sells and realizes profit', () => {
  const now = 5_000;
  let state = createGridState(config, 100, now);
  assert.equal(state.orders.filter((order) => order.status === 'OPEN').length, 2);
  const buy = processGridQuote(state, config, { bid: 94.9, ask: 95, observedAt: now, maxAge: 10_000 }, now);
  assert.equal(buy.fills.length, 1);
  assert.equal(buy.fills[0].side, 'BUY');
  assert.equal(buy.fills[0].price, 95);
  state = buy.state;
  assert.equal(state.positionQuantity, 2);
  assert.equal(state.averageEntry, 95);
  const sellOrder = state.orders.find((order) => order.side === 'SELL' && order.status === 'OPEN');
  assert.ok(sellOrder);
  assert.equal(sellOrder.price, 100);
  const sell = processGridQuote(state, config, { bid: 100, ask: 100.1, observedAt: now + 1, maxAge: 10_000 }, now + 1);
  assert.equal(sell.fills.length, 1);
  assert.equal(sell.fills[0].side, 'SELL');
  state = sell.state;
  assert.equal(state.positionQuantity, 0);
  assert.equal(state.averageEntry, null);
  assert.equal(state.realizedPnl, 10);
});

test('STRATEGY-006 range breach cancels open orders and emits a position exit', () => {
  const now = 5_000;
  const bought = processGridQuote(
    createGridState(config, 100, now), config,
    { bid: 94.9, ask: 95, observedAt: now, maxAge: 10_000 }, now,
  ).state;
  const breached = processGridQuote(bought, config, { bid: 120.9, ask: 121.1, observedAt: now + 1, maxAge: 10_000 }, now + 1);
  assert.equal(breached.breach, true);
  assert.equal(breached.exitQuantity, 2);
  assert.ok(breached.state.orders.every((order) => order.status !== 'OPEN'));
  const result = detectGridTrading(input(Array(30).fill(100), {
    config, state: bought,
    quote: { bid: 120.9, ask: 121.1, observedAt: 5_001, maxAge: 10_000 },
  }), 5_006);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.action, 'SELL');
    assert.equal(result.direction, 'FLAT');
    assert.equal(result.reason, 'grid_range_breach');
    assert.equal(result.quantity, 2);
  }
});

test('STRATEGY-006 rejects trending markets and invalid configuration', () => {
  const trending = detectGridTrading(input(Array.from({ length: 30 }, (_, i) => 100 + i * 0.5), { config }), 5_000);
  assert.equal(trending.status, 'NO_SIGNAL');
  if (trending.status === 'NO_SIGNAL') assert.equal(trending.reason, 'too_trending_for_grid');
  const invalid = detectGridTrading(input(Array(30).fill(100), {
    config: { ...config, upperPrice: 80 },
  }), 5_000);
  assert.equal(invalid.status, 'NO_SIGNAL');
  if (invalid.status === 'NO_SIGNAL') {
    assert.equal(invalid.reason, 'invalid_grid_config');
    assert.ok(invalid.evidence?.errors?.includes('upperPriceMustExceedLowerPrice'));
  }
});

test('STRATEGY-006 reports insufficient or inapplicable input explicitly', () => {
  assert.equal(detectGridTrading(input(Array(29).fill(100)), 5_000).status, 'INSUFFICIENT_DATA');
  assert.equal(detectGridTrading({ ...input(Array(30).fill(100)), timeframe: '1w' }, 5_000).status, 'INAPPLICABLE');
});
