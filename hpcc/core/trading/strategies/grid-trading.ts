import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface GridConfig {
  /** Lower price boundary of the grid range. */
  lowerPrice: number;
  /** Upper price boundary of the grid range. */
  upperPrice: number;
  /** Number of evenly spaced grid price levels, including both boundaries (2..200). */
  levels: number;
  /** Base-asset quantity for each grid order. */
  orderQuantity: number;
  /** Optional per-lot take-profit fraction; defaults to the next grid level. */
  takeProfitPct?: number;
  /** Optional position stop-loss fraction from the weighted average entry. */
  stopLossPct?: number;
  /** Optional fractional buffer beyond the range that confirms a breakout; default 0. */
  breakoutBufferPct?: number;
}

export interface GridOrder {
  id: string;
  levelIndex: number;
  side: 'BUY' | 'SELL';
  price: number;
  quantity: number;
  status: 'OPEN' | 'FILLED' | 'CANCELLED';
  createdAt?: number;
  filledAt?: number;
  sourceLotId?: string;
}

export interface GridLot {
  id: string;
  quantity: number;
  entryPrice: number;
}

export interface GridState {
  orders: GridOrder[];
  lots: GridLot[];
  positionQuantity: number;
  averageEntry: number | null;
  realizedPnl: number;
  breached: boolean;
}

export interface GridFill {
  orderId: string;
  side: 'BUY' | 'SELL';
  price: number;
  quantity: number;
  timestamp: number;
}

export interface GridInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  quote: Quote;
  config?: GridConfig;
  state?: GridState;
}

type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
type GridEvidence = {
  source: 'stratagem:agent/strategies/STRATEGY-006.md';
  bandwidth: number | null;
  levels?: number[];
  orders?: GridOrder[];
  fills?: GridFill[];
  position?: {
    quantity: number;
    averageEntry: number | null;
    realizedPnl: number;
    openBuyOrders: number;
    openSellOrders: number;
  };
  state?: GridState;
  required?: string[];
  errors?: string[];
  note?: string;
};

export type GridResult =
  | {
      status: DeclineStatus;
      strategyId: 'adv_grid_trading';
      reason: string;
      instrument: string;
      timeframe: string;
      evidence?: GridEvidence;
    }
  | {
      status: 'SIGNAL';
      strategyId: 'adv_grid_trading';
      strategyVersion: '1.0.0';
      instrument: string;
      timeframe: string;
      direction: 'LONG' | 'FLAT';
      action: 'BUY' | 'SELL';
      reason: string;
      entry: number;
      stop: number;
      target: number;
      quantity: number;
      strength: number;
      qualified: boolean;
      expectedHoldingPeriod: '1-30d';
      assetApplicability: 'UNVERIFIED';
      evidence: GridEvidence;
    };

const ID = 'adv_grid_trading' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-006.md' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;

export function validateGridConfig(config: GridConfig | undefined): string[] {
  const errors: string[] = [];
  if (!config) return ['grid_config'];
  if (!positive(config.lowerPrice)) errors.push('lowerPrice');
  if (!positive(config.upperPrice)) errors.push('upperPrice');
  if (positive(config.lowerPrice) && positive(config.upperPrice) && config.upperPrice <= config.lowerPrice) {
    errors.push('upperPriceMustExceedLowerPrice');
  }
  if (!Number.isInteger(config.levels) || config.levels < 2 || config.levels > 200) errors.push('levels');
  if (!positive(config.orderQuantity)) errors.push('orderQuantity');
  if (config.takeProfitPct !== undefined && (!Number.isFinite(config.takeProfitPct) || config.takeProfitPct <= 0)) {
    errors.push('takeProfitPct');
  }
  if (config.stopLossPct !== undefined && (!Number.isFinite(config.stopLossPct) || config.stopLossPct <= 0 || config.stopLossPct >= 1)) {
    errors.push('stopLossPct');
  }
  if (config.breakoutBufferPct !== undefined && (!Number.isFinite(config.breakoutBufferPct) || config.breakoutBufferPct < 0 || config.breakoutBufferPct >= 1)) {
    errors.push('breakoutBufferPct');
  }
  return errors;
}

/** Build evenly spaced grid price levels, including both boundaries. */
export function buildGridLevels(config: GridConfig): number[] {
  const errors = validateGridConfig(config);
  if (errors.length > 0) throw new Error(`invalid grid config: ${errors.join(', ')}`);
  const step = (config.upperPrice - config.lowerPrice) / (config.levels - 1);
  return Array.from({ length: config.levels }, (_, index) =>
    Number((index === config.levels - 1 ? config.upperPrice : config.lowerPrice + step * index).toFixed(10)));
}

function cloneState(state: GridState): GridState {
  return {
    orders: state.orders.map((order) => ({ ...order })),
    lots: state.lots.map((lot) => ({ ...lot })),
    positionQuantity: state.positionQuantity,
    averageEntry: state.averageEntry,
    realizedPnl: state.realizedPnl,
    breached: state.breached,
  };
}

function recomputePosition(state: GridState): void {
  const quantity = state.lots.reduce((sum, lot) => sum + lot.quantity, 0);
  const cost = state.lots.reduce((sum, lot) => sum + lot.entryPrice * lot.quantity, 0);
  state.positionQuantity = Number(quantity.toFixed(12));
  state.averageEntry = quantity > 0 ? cost / quantity : null;
}

/** Create a long-only grid state with buy orders at every level below the reference price. */
export function createGridState(config: GridConfig, referencePrice: number, createdAt?: number): GridState {
  const errors = validateGridConfig(config);
  if (errors.length > 0) throw new Error(`invalid grid config: ${errors.join(', ')}`);
  if (!positive(referencePrice)) throw new Error('invalid grid reference price');
  const levels = buildGridLevels(config);
  const orders: GridOrder[] = [];
  levels.forEach((price, levelIndex) => {
    if (price < referencePrice) {
      orders.push({
        id: `grid-buy-${levelIndex}`, levelIndex, side: 'BUY', price, quantity: config.orderQuantity,
        status: 'OPEN', ...(createdAt !== undefined ? { createdAt } : {}),
      });
    }
  });
  return {
    orders, lots: [], positionQuantity: 0, averageEntry: null, realizedPnl: 0, breached: false,
  };
}

function fillOrder(state: GridState, order: GridOrder, config: GridConfig, fillPrice: number, timestamp: number): GridFill {
  order.status = 'FILLED';
  order.filledAt = timestamp;
  if (order.side === 'BUY') {
    state.lots.push({ id: order.id, quantity: order.quantity, entryPrice: fillPrice });
    recomputePosition(state);
    const levels = buildGridLevels(config);
    const nextLevel = levels[order.levelIndex + 1];
    const takeProfitPrice = nextLevel !== undefined
      ? nextLevel
      : fillPrice * (1 + (config.takeProfitPct ?? 0.01));
    state.orders.push({
      id: `grid-sell-${order.levelIndex}`, levelIndex: order.levelIndex, side: 'SELL',
      price: takeProfitPrice, quantity: order.quantity, status: 'OPEN',
      createdAt: timestamp, sourceLotId: order.id,
    });
  } else {
    const lotIndex = order.sourceLotId
      ? state.lots.findIndex((lot) => lot.id === order.sourceLotId)
      : state.lots.findIndex((lot) => lot.quantity >= order.quantity);
    if (lotIndex >= 0) {
      const lot = state.lots[lotIndex];
      const quantity = Math.min(order.quantity, lot.quantity);
      state.realizedPnl += (fillPrice - lot.entryPrice) * quantity;
      lot.quantity -= quantity;
      if (lot.quantity <= 1e-12) state.lots.splice(lotIndex, 1);
      recomputePosition(state);
    }
  }
  return { orderId: order.id, side: order.side, price: fillPrice, quantity: order.quantity, timestamp };
}

/**
 * Advance grid order and position management with one market quote.
 * Buy orders fill when the ask reaches their price; sell orders fill when the bid reaches their price.
 * A range breach cancels all open orders and reports the position quantity to exit.
 */
export function processGridQuote(
  inputState: GridState,
  config: GridConfig,
  quote: Quote,
  now: number,
): { state: GridState; fills: GridFill[]; breach: boolean; exitQuantity: number } {
  const errors = validateGridConfig(config);
  if (errors.length > 0) throw new Error(`invalid grid config: ${errors.join(', ')}`);
  if (!quote || !positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid) {
    throw new Error('invalid grid quote');
  }
  const state = cloneState(inputState);
  const buffer = config.breakoutBufferPct ?? 0;
  const lowerBreach = config.lowerPrice * (1 - buffer);
  const upperBreach = config.upperPrice * (1 + buffer);
  const mid = (quote.bid + quote.ask) / 2;
  const fills: GridFill[] = [];
  if (state.breached || mid < lowerBreach || mid > upperBreach) {
    state.breached = true;
    for (const order of state.orders) {
      if (order.status === 'OPEN') order.status = 'CANCELLED';
    }
    return { state, fills, breach: true, exitQuantity: state.positionQuantity };
  }
  const openBefore = state.orders.filter((order) => order.status === 'OPEN');
  for (const order of openBefore) {
    if (order.side === 'BUY' && quote.ask <= order.price) {
      fills.push(fillOrder(state, order, config, order.price, now));
    } else if (order.side === 'SELL' && quote.bid >= order.price) {
      fills.push(fillOrder(state, order, config, order.price, now));
    }
  }
  return { state, fills, breach: false, exitQuantity: 0 };
}

function bollingerBandwidth(closes: readonly number[], period = 20, multiplier = 2): number | null {
  if (closes.length < period) return null;
  const values = closes.slice(-period);
  const mean = values.reduce((sum, value) => sum + value, 0) / period;
  if (mean === 0) return null;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
  const deviation = Math.sqrt(variance);
  return ((mean + multiplier * deviation) - (mean - multiplier * deviation)) / Math.abs(mean);
}

const decline = (
  input: GridInput,
  status: DeclineStatus,
  reason: string,
  evidence?: GridEvidence,
): GridResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
  ...(evidence ? { evidence } : {}),
});

function summarizeGridState(state: GridState): NonNullable<GridEvidence['position']> {
  return {
    quantity: state.positionQuantity,
    averageEntry: state.averageEntry,
    realizedPnl: state.realizedPnl,
    openBuyOrders: state.orders.filter((order) => order.status === 'OPEN' && order.side === 'BUY').length,
    openSellOrders: state.orders.filter((order) => order.status === 'OPEN' && order.side === 'SELL').length,
  };
}

/**
 * STRATEGY-006 complete grid trading detector with grid order and position management.
 * The ranging-market gate is preserved; execution requires an explicit grid configuration.
 */
export function detectGridTrading(input: GridInput, now = Date.now()): GridResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid grid trading input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 30) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) ||
      input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  }
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid ||
      input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }
  const bandwidth = bollingerBandwidth(input.bars.map((bar) => bar.close));
  if (bandwidth === null) return decline(input, 'NO_SIGNAL', 'missing_bollinger');
  if (bandwidth > 0.08) {
    return decline(input, 'NO_SIGNAL', 'too_trending_for_grid', { source: SOURCE, bandwidth, required: [] });
  }
  const config = input.config;
  const configErrors = validateGridConfig(config);
  if (!config || configErrors.length > 0) {
    return decline(input, 'NO_SIGNAL', config ? 'invalid_grid_config' : 'grid_configuration_required', {
      source: SOURCE, bandwidth, required: ['grid_config'],
      ...(configErrors.length > 0 ? { errors: configErrors } : {}),
      note: 'Ranging setup is valid but grid execution requires an explicit grid configuration.',
    });
  }

  const levels = buildGridLevels(config);
  const mid = (input.quote.bid + input.quote.ask) / 2;
  const initial = input.state ? cloneState(input.state) : createGridState(config, mid, now);
  const processed = processGridQuote(initial, config, input.quote, now);
  const state = processed.state;
  const evidenceBase: GridEvidence = {
    source: SOURCE, bandwidth, levels, orders: state.orders, fills: processed.fills,
    position: summarizeGridState(state), state,
  };

  const stopPrice = config.stopLossPct !== undefined && state.averageEntry !== null
    ? state.averageEntry * (1 - config.stopLossPct)
    : null;
  const stopTriggered = stopPrice !== null && mid <= stopPrice;

  if (processed.breach || stopTriggered) {
    const reason = processed.breach ? 'grid_range_breach' : 'grid_stop_loss';
    if (state.positionQuantity > 0) {
      const cancelledState: GridState = {
        ...state,
        breached: true,
        orders: state.orders.map((order) => order.status === 'OPEN' ? { ...order, status: 'CANCELLED' } : { ...order }),
      };
      return {
        status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
        timeframe: input.timeframe, direction: 'FLAT', action: 'SELL', reason,
        entry: mid, stop: processed.breach ? (mid > config.upperPrice ? config.upperPrice : config.lowerPrice) : stopPrice!,
        target: mid, quantity: state.positionQuantity, strength: 0.65,
        qualified: state.positionQuantity > 0, expectedHoldingPeriod: '1-30d',
        assetApplicability: 'UNVERIFIED', evidence: { ...evidenceBase, state: cancelledState },
      };
    }
    return decline(input, 'NO_SIGNAL', reason, evidenceBase);
  }

  if (processed.fills.length > 0) {
    const fill = processed.fills.at(-1)!;
    const isBuy = fill.side === 'BUY';
    return {
      status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
      timeframe: input.timeframe, direction: isBuy ? 'LONG' : 'FLAT', action: fill.side,
      reason: isBuy ? 'grid_buy_filled' : 'grid_sell_filled',
      entry: fill.price,
      stop: config.lowerPrice,
      target: isBuy ? Math.min(config.upperPrice, fill.price * (1 + (config.takeProfitPct ?? 0.01))) : fill.price,
      quantity: fill.quantity, strength: 0.55, qualified: fill.quantity > 0,
      expectedHoldingPeriod: '1-30d', assetApplicability: 'UNVERIFIED', evidence: evidenceBase,
    };
  }

  const openBuy = state.orders
    .filter((order) => order.status === 'OPEN' && order.side === 'BUY' && order.price <= mid)
    .sort((left, right) => right.price - left.price)[0];
  if (openBuy) {
    const step = config.levels > 1 ? (config.upperPrice - config.lowerPrice) / (config.levels - 1) : 0;
    const target = Math.min(config.upperPrice, openBuy.price + step || openBuy.price * (1 + (config.takeProfitPct ?? 0.01)));
    return {
      status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
      timeframe: input.timeframe, direction: 'LONG', action: 'BUY', reason: 'grid_buy_order_ready',
      entry: openBuy.price, stop: config.lowerPrice, target, quantity: openBuy.quantity,
      strength: 0.5, qualified: openBuy.quantity > 0, expectedHoldingPeriod: '1-30d',
      assetApplicability: 'UNVERIFIED', evidence: evidenceBase,
    };
  }
  const openSell = state.orders
    .filter((order) => order.status === 'OPEN' && order.side === 'SELL' && order.price >= mid)
    .sort((left, right) => left.price - right.price)[0];
  if (openSell) {
    return {
      status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
      timeframe: input.timeframe, direction: 'FLAT', action: 'SELL', reason: 'grid_sell_order_ready',
      entry: openSell.price, stop: config.lowerPrice, target: openSell.price, quantity: openSell.quantity,
      strength: 0.5, qualified: openSell.quantity > 0, expectedHoldingPeriod: '1-30d',
      assetApplicability: 'UNVERIFIED', evidence: evidenceBase,
    };
  }
  return decline(input, 'NO_SIGNAL', 'no_grid_order_available', evidenceBase);
}
