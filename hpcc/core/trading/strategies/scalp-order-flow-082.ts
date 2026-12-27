export interface OrderFlowScalpingBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface OrderFlowScalpingQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface OrderBookLevel {
  price: number;
  size?: number;
  quantity?: number;
  volume?: number;
}

export interface OrderBookSnapshot {
  bids: readonly OrderBookLevel[];
  asks: readonly OrderBookLevel[];
  timestamp?: number;
}

export interface TimeAndSalesPrint {
  price?: number;
  size?: number;
  quantity?: number;
  volume?: number;
  side?: string;
  aggressor?: string;
  aggressorSide?: string;
  timestamp?: number;
}

export interface OrderFlowScalpingInput {
  instrument: string;
  timeframe: string;
  bars: readonly OrderFlowScalpingBar[];
  quote?: OrderFlowScalpingQuote | null;
  orderBook?: OrderBookSnapshot | null;
  timeAndSales?: readonly TimeAndSalesPrint[] | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_scalp_order_flow';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type OrderFlowScalpingResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_scalp_order_flow';
      strategyVersion: '1.0.0';
      instrument: string;
      timeframe: string;
      direction: 'LONG' | 'SHORT';
      entry: number;
      stop: number;
      target: number;
      strength: number;
      expectedHoldingPeriod?: string;
      evidence: Readonly<Record<string, unknown>>;
    };

const ID = 'strat_scalp_order_flow' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-082.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: OrderFlowScalpingInput,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline {
  const result: Decline = {
    status,
    strategyId: ID,
    strategyVersion: VERSION,
    instrument: typeof input?.instrument === 'string' ? input.instrument : '',
    timeframe: typeof input?.timeframe === 'string' ? input.timeframe : '',
    reason,
  };
  if (missingData) return { ...result, missingData };
  if (evidence) return { ...result, evidence };
  return result;
}

function validateInput(input: OrderFlowScalpingInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly OrderFlowScalpingBar[]): boolean {
  if (!Array.isArray(bars)) return false;
  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index];
    if (!bar || !Number.isFinite(bar.high) || !Number.isFinite(bar.low) || !Number.isFinite(bar.close) ||
        !positive(bar.high) || !positive(bar.low) || !positive(bar.close) || bar.high < bar.low) return false;
    if (bar.open !== undefined && (!Number.isFinite(bar.open) || !positive(bar.open))) return false;
    if (bar.volume !== undefined && (!Number.isFinite(bar.volume) || bar.volume < 0)) return false;
    if (bar.timestamp !== undefined && !Number.isFinite(bar.timestamp)) return false;
    if (index > 0 && bar.timestamp !== undefined && bars[index - 1]?.timestamp !== undefined &&
        bar.timestamp <= bars[index - 1]!.timestamp!) return false;
  }
  return true;
}

function quoteMidIfValid(
  input: OrderFlowScalpingInput,
  now: number,
): { present: boolean; ok: boolean; mid: number | null; result?: Decline } {
  const quote = input.quote;
  if (quote == null) return { present: false, ok: true, mid: null };
  if (typeof quote !== 'object') {
    return { present: true, ok: false, mid: null, result: decline(input, 'INSUFFICIENT_DATA', 'malformed_quote', ['quote']) };
  }
  if (!Number.isFinite(now)) {
    return { present: true, ok: false, mid: null, result: decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']) };
  }
  if (quote.observedAt != null || quote.maxAge != null) {
    if (!Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
        quote.maxAge! < 0 || now < quote.observedAt! || now - quote.observedAt! > quote.maxAge!) {
      return { present: true, ok: false, mid: null, result: decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']) };
    }
  }
  const hasBidAsk = quote.bid != null || quote.ask != null;
  if (hasBidAsk) {
    if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid) {
      return { present: true, ok: false, mid: null, result: decline(input, 'INSUFFICIENT_DATA', 'malformed_quote', ['quote.bid', 'quote.ask']) };
    }
    return { present: true, ok: true, mid: (quote.bid + quote.ask) / 2 };
  }
  if (positive(quote.mid)) return { present: true, ok: true, mid: quote.mid };
  return { present: true, ok: false, mid: null, result: decline(input, 'INSUFFICIENT_DATA', 'malformed_quote', ['quote.mid']) };
}

function simpleAtr(bars: readonly OrderFlowScalpingBar[], period: number): number | null {
  if (bars.length <= period) return null;
  const ranges: number[] = [];
  for (let index = 1; index < bars.length; index += 1) {
    const bar = bars[index]!;
    const prior = bars[index - 1]!.close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - prior), Math.abs(bar.low - prior)));
  }
  const recent = ranges.slice(-period);
  if (recent.length !== period || recent.some((range) => !Number.isFinite(range) || range < 0)) return null;
  return recent.reduce((sum, range) => sum + range, 0) / period;
}

const levelSize = (level: OrderBookLevel): number => level.size ?? level.quantity ?? level.volume ?? 0;
const printSize = (print: TimeAndSalesPrint): number => print.size ?? print.quantity ?? print.volume ?? 0;

function normalizeAggressor(print: TimeAndSalesPrint): 'buy' | 'sell' | null {
  const raw = print.side ?? print.aggressor ?? print.aggressorSide;
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (['buy', 'b', 'bid', 'aggressor_buy', 'aggressive_buy', 'long'].includes(normalized)) return 'buy';
  if (['sell', 's', 'ask', 'aggressor_sell', 'aggressive_sell', 'short'].includes(normalized)) return 'sell';
  return null;
}

interface BookSummary {
  bestBid: number;
  bestAsk: number;
  bidDepth: number;
  askDepth: number;
  bidQueueAtTouch: number;
  askQueueAtTouch: number;
}

function summarizeOrderBook(book: OrderBookSnapshot): BookSummary | string {
  if (!book || typeof book !== 'object' || !Array.isArray(book.bids) || !Array.isArray(book.asks) ||
      book.bids.length === 0 || book.asks.length === 0) return 'malformed_order_book';
  const parseSide = (levels: readonly OrderBookLevel[]): Array<{ price: number; size: number }> | null => {
    const parsed: Array<{ price: number; size: number }> = [];
    for (const level of levels) {
      if (!level || !positive(level.price)) return null;
      const size = levelSize(level);
      if (!Number.isFinite(size) || size < 0) return null;
      parsed.push({ price: level.price, size });
    }
    return parsed;
  };
  const bids = parseSide(book.bids);
  const asks = parseSide(book.asks);
  if (!bids || !asks || bids.length === 0 || asks.length === 0) return 'malformed_order_book';
  const sortedBids = [...bids].sort((a, b) => b.price - a.price);
  const sortedAsks = [...asks].sort((a, b) => a.price - b.price);
  const bestBid = sortedBids[0]!.price;
  const bestAsk = sortedAsks[0]!.price;
  if (!positive(bestBid) || !positive(bestAsk) || bestAsk <= bestBid) return 'malformed_order_book';
  const bidTop = sortedBids.slice(0, 5);
  const askTop = sortedAsks.slice(0, 5);
  const bidDepth = bidTop.reduce((sum, level) => sum + level.size, 0);
  const askDepth = askTop.reduce((sum, level) => sum + level.size, 0);
  if (bidDepth <= 0 || askDepth <= 0) return 'missing_order_book_depth';
  const bidQueueAtTouch = sortedBids.filter((level) => level.price === bestBid).reduce((sum, level) => sum + level.size, 0);
  const askQueueAtTouch = sortedAsks.filter((level) => level.price === bestAsk).reduce((sum, level) => sum + level.size, 0);
  return { bestBid, bestAsk, bidDepth, askDepth, bidQueueAtTouch, askQueueAtTouch };
}

/** STRATEGY-082 executable order-flow scalp: aggressor trade imbalance confirmed by L2 book depth imbalance. */
export function detectOrderFlowScalping(
  input: OrderFlowScalpingInput,
  now = Date.now(),
): OrderFlowScalpingResult {
  validateInput(input);
  if (!Array.isArray(input.bars) || input.bars.length === 0) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_bars', ['bars']);
  }
  if (input.bars.length < 20) {
    return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  }
  if (!validateBars(input.bars)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  }
  const quote = quoteMidIfValid(input, now);
  if (!quote.ok) return quote.result!;

  const missingFeeds: string[] = [];
  if (!input.orderBook || typeof input.orderBook !== 'object') missingFeeds.push('order_book');
  if (!Array.isArray(input.timeAndSales) || input.timeAndSales.length === 0) {
    missingFeeds.push('time_and_sales', 'aggressor_side');
  }
  if (missingFeeds.length > 0) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_order_flow_feed', missingFeeds);
  }
  const book = summarizeOrderBook(input.orderBook!);
  if (typeof book === 'string') {
    return decline(
      input,
      'INSUFFICIENT_DATA',
      book,
      [book === 'missing_order_book_depth' ? 'order_book_depth' : 'order_book'],
    );
  }
  const trades = input.timeAndSales!;
  let buyVolume = 0;
  let sellVolume = 0;
  for (const print of trades) {
    if (!print || typeof print !== 'object') {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_order_flow', ['time_and_sales']);
    }
    const size = printSize(print);
    if (!Number.isFinite(size) || size <= 0) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_order_flow', ['time_and_sales']);
    }
    if (print.price !== undefined && !positive(print.price)) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_order_flow', ['time_and_sales']);
    }
    const aggressor = normalizeAggressor(print);
    if (aggressor === null) {
      return decline(input, 'INSUFFICIENT_DATA', 'missing_order_flow_feed', ['aggressor_side']);
    }
    if (aggressor === 'buy') buyVolume += size;
    else sellVolume += size;
  }
  const totalVolume = buyVolume + sellVolume;
  if (totalVolume <= 0) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_order_flow', ['time_and_sales']);
  }
  const tradeImbalance = (buyVolume - sellVolume) / totalVolume;
  const bidDepth = book.bidDepth;
  const askDepth = book.askDepth;
  const bookImbalance = (bidDepth - askDepth) / (bidDepth + askDepth);
  const composite = 0.6 * tradeImbalance + 0.4 * bookImbalance;
  const atr14 = simpleAtr(input.bars, 14);
  if (atr14 == null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  }
  const entry = quote.mid ?? (book.bestBid + book.bestAsk) / 2;
  let direction: 'LONG' | 'SHORT' | null = null;
  if (tradeImbalance >= 0.15 && bookImbalance >= 0.05) direction = 'LONG';
  if (tradeImbalance <= -0.15 && bookImbalance <= -0.05) direction = 'SHORT';
  const metrics = {
    source: SOURCE,
    buyVolume,
    sellVolume,
    tradeImbalance,
    bookImbalance,
    composite,
    bidDepth,
    askDepth,
    bidQueueAtTouch: book.bidQueueAtTouch,
    askQueueAtTouch: book.askQueueAtTouch,
    bestBid: book.bestBid,
    bestAsk: book.bestAsk,
    atr14,
    method: 'aggressor_trade_imbalance_confirmed_by_l2_depth_imbalance',
    sourceGated: true,
  };
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'no_order_flow_edge', undefined, metrics);
  }
  const stop = direction === 'LONG' ? entry - atr14 * 0.6 : entry + atr14 * 0.6;
  const target = direction === 'LONG' ? entry + atr14 * 1.0 : entry - atr14 * 1.0;
  return {
    status: 'SIGNAL',
    strategyId: ID,
    strategyVersion: VERSION,
    instrument: input.instrument,
    timeframe: input.timeframe,
    direction,
    entry,
    stop,
    target,
    strength: Math.min(0.85, 0.45 + Math.abs(composite) * 0.4),
    expectedHoldingPeriod: '1m-30m',
    evidence: metrics,
  };
}
