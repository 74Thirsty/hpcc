export interface ScalpSpreadCaptureBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface ScalpSpreadCaptureQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface SpreadCaptureBookLevel {
  price: number;
  size?: number;
  quantity?: number;
  volume?: number;
}

export interface SpreadCaptureOrderBook {
  bids: readonly SpreadCaptureBookLevel[];
  asks: readonly SpreadCaptureBookLevel[];
  timestamp?: number;
}

export interface SpreadCaptureMakerFillModel {
  fillProbability: number;
  queueAheadSize?: number;
  adverseSelectionBps?: number;
  latencyBps?: number;
}

export interface ScalpSpreadCaptureInput {
  instrument: string;
  timeframe: string;
  bars: readonly ScalpSpreadCaptureBar[];
  quote?: ScalpSpreadCaptureQuote | null;
  orderBook?: SpreadCaptureOrderBook | null;
  makerFillModel?: SpreadCaptureMakerFillModel | null;
  feeBps?: number | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_scalp_spread_capture';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type ScalpSpreadCaptureResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_scalp_spread_capture';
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

const ID = 'strat_scalp_spread_capture' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-084.md';
const MAX_SPREAD_PCT = 0.001;
const MIN_FILL_PROBABILITY = 0.25;
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: ScalpSpreadCaptureInput,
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

function validateInput(input: ScalpSpreadCaptureInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly ScalpSpreadCaptureBar[]): boolean {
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

const levelSize = (level: SpreadCaptureBookLevel): number => level.size ?? level.quantity ?? level.volume ?? 0;

interface SpreadBookSummary {
  bestBid: number;
  bestAsk: number;
  bookSpread: number;
  bidQueueAtTouch: number;
  askQueueAtTouch: number;
  bidDepthTop5: number;
  askDepthTop5: number;
}

function summarizeBook(book: SpreadCaptureOrderBook): SpreadBookSummary | null {
  if (!book || typeof book !== 'object' || !Array.isArray(book.bids) || !Array.isArray(book.asks) ||
      book.bids.length === 0 || book.asks.length === 0) return null;
  const parseSide = (levels: readonly SpreadCaptureBookLevel[]): Array<{ price: number; size: number }> | null => {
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
  if (!bids || !asks || bids.length === 0 || asks.length === 0) return null;
  const sortedBids = [...bids].sort((a, b) => b.price - a.price);
  const sortedAsks = [...asks].sort((a, b) => a.price - b.price);
  const bestBid = sortedBids[0]!.price;
  const bestAsk = sortedAsks[0]!.price;
  if (!positive(bestBid) || !positive(bestAsk) || bestAsk <= bestBid) return null;
  const bidQueueAtTouch = sortedBids.filter((level) => level.price === bestBid).reduce((sum, level) => sum + level.size, 0);
  const askQueueAtTouch = sortedAsks.filter((level) => level.price === bestAsk).reduce((sum, level) => sum + level.size, 0);
  const bidDepthTop5 = sortedBids.slice(0, 5).reduce((sum, level) => sum + level.size, 0);
  const askDepthTop5 = sortedAsks.slice(0, 5).reduce((sum, level) => sum + level.size, 0);
  return {
    bestBid, bestAsk, bookSpread: bestAsk - bestBid,
    bidQueueAtTouch, askQueueAtTouch, bidDepthTop5, askDepthTop5,
  };
}

/** STRATEGY-084 spread-capture feasibility evaluator. */
export function detectScalpSpreadCapture(
  input: ScalpSpreadCaptureInput,
  now = Date.now(),
): ScalpSpreadCaptureResult {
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
  const quote = input.quote;
  if (!quote || typeof quote !== 'object') {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_quote_spread', ['bid', 'ask', 'spread']);
  }
  if (!Number.isFinite(now)) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']);
  }
  if (quote.observedAt != null || quote.maxAge != null) {
    if (!Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
        quote.maxAge! < 0 || now < quote.observedAt! || now - quote.observedAt! > quote.maxAge!) {
      return decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']);
    }
  }
  if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_quote_spread', ['bid', 'ask', 'spread']);
  }
  const derivedSpread = quote.ask - quote.bid;
  const spread = quote.spread != null ? quote.spread : derivedSpread;
  if (!Number.isFinite(spread) || spread < 0) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_quote_spread', ['spread']);
  }
  const mid = (quote.bid + quote.ask) / 2;
  if (!positive(mid)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_quote_spread', ['bid', 'ask']);
  }
  const spreadPct = spread / mid;
  const spreadBps = spreadPct * 10000;
  const maxSpreadBps = MAX_SPREAD_PCT * 10000;

  const missingCapability: string[] = [];
  let book: SpreadBookSummary | null = null;
  if (input.orderBook == null) {
    missingCapability.push('order_book_queue_position');
  } else {
    book = summarizeBook(input.orderBook);
    if (!book) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_order_book', ['order_book']);
    }
  }
  const fillModel = input.makerFillModel;
  if (!fillModel || typeof fillModel !== 'object') {
    missingCapability.push('maker_fill_model');
  } else {
    if (!Number.isFinite(fillModel.fillProbability) || fillModel.fillProbability < 0 || fillModel.fillProbability > 1 ||
        (fillModel.queueAheadSize !== undefined && (!Number.isFinite(fillModel.queueAheadSize) || fillModel.queueAheadSize < 0)) ||
        (fillModel.adverseSelectionBps !== undefined && (!Number.isFinite(fillModel.adverseSelectionBps) || fillModel.adverseSelectionBps < 0)) ||
        (fillModel.latencyBps !== undefined && (!Number.isFinite(fillModel.latencyBps) || fillModel.latencyBps < 0))) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_making_model', ['maker_fill_model']);
    }
  }
  if (input.feeBps == null || !Number.isFinite(input.feeBps) || input.feeBps < 0) {
    missingCapability.push('fee_cost_model');
  }
  const bookSpreadBps = book ? (book.bookSpread / mid) * 10000 : null;
  const grossSpreadBps = bookSpreadBps != null ? Math.min(spreadBps, bookSpreadBps) : spreadBps;
  const feeBps = input.feeBps != null && Number.isFinite(input.feeBps) && input.feeBps >= 0 ? input.feeBps : null;
  const adverseSelectionBps = fillModel?.adverseSelectionBps ?? 0;
  const latencyBps = fillModel?.latencyBps ?? 0;
  const estimatedCostBps = feeBps != null ? 2 * feeBps + adverseSelectionBps + latencyBps : null;
  const netSpreadBps = estimatedCostBps != null ? grossSpreadBps - estimatedCostBps : null;
  const fillProbability = fillModel && Number.isFinite(fillModel.fillProbability) ? fillModel.fillProbability : null;
  const queueAheadSize = fillModel?.queueAheadSize ?? null;
  const minTouchQueue = book ? Math.min(book.bidQueueAtTouch, book.askQueueAtTouch) : null;
  const queueRatio = queueAheadSize != null && minTouchQueue != null && minTouchQueue > 0
    ? queueAheadSize / minTouchQueue
    : null;
  const baseEvidence: Record<string, unknown> = {
    source: SOURCE,
    bid: quote.bid,
    ask: quote.ask,
    mid,
    spread,
    spreadPct,
    spreadBps,
    maxSpreadPct: MAX_SPREAD_PCT,
    maxSpreadBps,
    bookSpreadBps,
    grossSpreadBps,
    feeBps,
    estimatedCostBps,
    netSpreadBps,
    fillProbability,
    queueAheadSize,
    queueRatio,
    bestBid: book?.bestBid ?? null,
    bestAsk: book?.bestAsk ?? null,
    bidQueueAtTouch: book?.bidQueueAtTouch ?? null,
    askQueueAtTouch: book?.askQueueAtTouch ?? null,
    bidDepthTop5: book?.bidDepthTop5 ?? null,
    askDepthTop5: book?.askDepthTop5 ?? null,
    executableEdge: false,
    note: 'Spread-capture is market-making-like and non-directional; no directional signal is fabricated.',
  };
  if (spreadPct > MAX_SPREAD_PCT) {
    return decline(input, 'NO_SIGNAL', 'spread_too_wide_for_capture', undefined, baseEvidence);
  }
  if (missingCapability.length > 0) {
    return decline(input, 'NO_SIGNAL', 'missing_market_making_capability', missingCapability, baseEvidence);
  }
  if (netSpreadBps == null || netSpreadBps <= 0) {
    return decline(input, 'NO_SIGNAL', 'negative_spread_capture_edge', undefined, baseEvidence);
  }
  if (fillProbability == null || fillProbability < MIN_FILL_PROBABILITY) {
    return decline(input, 'NO_SIGNAL', 'insufficient_maker_fill_probability', undefined, baseEvidence);
  }
  if (queueRatio != null && queueRatio > 10) {
    return decline(input, 'NO_SIGNAL', 'queue_position_unfavorable', undefined, baseEvidence);
  }
  const executableEvidence: Record<string, unknown> = {
    ...baseEvidence,
    executableEdge: true,
    probabilityWeightedNetBps: netSpreadBps * fillProbability,
    note: 'Feasible symmetric spread-capture metrics; requires two-sided market-making execution capability and is not a directional signal.',
  };
  return decline(input, 'NO_SIGNAL', 'spread_capture_non_directional', undefined, executableEvidence);
}
