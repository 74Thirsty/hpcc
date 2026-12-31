import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface DcaEntry {
  timestamp: number;
  price: number;
  quantity: number;
}

export interface DcaPlan {
  /** Fixed interval between scheduled purchases in milliseconds. */
  scheduleIntervalMs: number;
  /** Quote-currency amount allocated to each purchase. */
  amountPerEntry: number;
  /** Maximum number of purchases allowed in one position. */
  maxEntries: number;
  /** Optional first scheduled purchase time; defaults to the quote observation time. */
  startAt?: number;
  /** Optional take-profit fraction of the weighted average entry (0.05 = 5%). */
  takeProfitPct?: number;
  /** Optional stop-loss fraction of the weighted average entry (0.05 = 5%). */
  stopLossPct?: number;
}

export interface DcaPosition {
  entries: readonly DcaEntry[];
}

export interface DcaInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  quote: Quote;
  plan?: DcaPlan;
  position?: DcaPosition;
}

export interface DcaPositionSummary {
  entries: number;
  totalQuantity: number;
  averageEntry: number | null;
  invested: number;
  marketValue: number;
  unrealizedPnlPct: number | null;
  nextEntryAt: number | null;
}

type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
type DcaEvidence = {
  source: 'stratagem:agent/strategies/STRATEGY-003.md';
  atr14: number | null;
  quoteAgeMs: number;
  entries?: readonly DcaEntry[];
  averageEntry?: number | null;
  totalQuantity?: number;
  invested?: number;
  nextEntryAt?: number | null;
  plan?: DcaPlan;
  levels?: number[];
};

export type DcaResult =
  | {
      status: DeclineStatus;
      strategyId: 'adv_dca';
      reason: string;
      instrument: string;
      timeframe: string;
      missingRequirements?: string[];
      evidence?: DcaEvidence;
    }
  | {
      status: 'SIGNAL';
      strategyId: 'adv_dca';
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
      notional: number;
      strength: number;
      qualified: boolean;
      expectedHoldingPeriod: '1-30d';
      assetApplicability: 'UNVERIFIED';
      evidence: DcaEvidence;
    };

const ID = 'adv_dca' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-003.md' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;

export function validateDcaPlan(plan: DcaPlan | undefined): string[] {
  const errors: string[] = [];
  if (!plan) return ['dca_schedule_policy'];
  if (!positive(plan.scheduleIntervalMs)) errors.push('scheduleIntervalMs');
  if (!positive(plan.amountPerEntry)) errors.push('amountPerEntry');
  if (!Number.isInteger(plan.maxEntries) || plan.maxEntries < 1) errors.push('maxEntries');
  if (plan.startAt !== undefined && !Number.isFinite(plan.startAt)) errors.push('startAt');
  if (plan.takeProfitPct !== undefined && (!Number.isFinite(plan.takeProfitPct) || plan.takeProfitPct <= 0 || plan.takeProfitPct >= 1)) {
    errors.push('takeProfitPct');
  }
  if (plan.stopLossPct !== undefined && (!Number.isFinite(plan.stopLossPct) || plan.stopLossPct <= 0 || plan.stopLossPct >= 1)) {
    errors.push('stopLossPct');
  }
  return errors;
}

function validateEntries(entries: readonly DcaEntry[] | undefined): string | null {
  if (entries === undefined) return null;
  if (!Array.isArray(entries)) return 'invalid_entries';
  for (const entry of entries) {
    if (!entry || !Number.isFinite(entry.timestamp) || !positive(entry.price) || !positive(entry.quantity)) {
      return 'invalid_entry';
    }
  }
  return null;
}

/** Pure position manager: appends an executed DCA purchase and returns the new position. */
export function applyDcaFill(position: DcaPosition | undefined, fill: DcaEntry): DcaPosition {
  if (!fill || !Number.isFinite(fill.timestamp) || !positive(fill.price) || !positive(fill.quantity)) {
    throw new Error('invalid DCA fill');
  }
  const existing = validateEntries(position?.entries ?? []) === null ? (position?.entries ?? []) : [];
  return { entries: [...existing.map((entry) => ({ ...entry })), { ...fill }] };
}

/** Pure position summary used by execution and detection. */
export function summarizeDcaPosition(
  position: DcaPosition | undefined,
  plan: DcaPlan | undefined,
  markPrice: number,
  now: number,
): DcaPositionSummary {
  const entries = position?.entries ?? [];
  const totalQuantity = entries.reduce((sum, entry) => sum + entry.quantity, 0);
  const invested = entries.reduce((sum, entry) => sum + entry.price * entry.quantity, 0);
  const averageEntry = totalQuantity > 0 ? invested / totalQuantity : null;
  const marketValue = totalQuantity * markPrice;
  const unrealizedPnlPct = averageEntry !== null && averageEntry > 0 ? (markPrice - averageEntry) / averageEntry : null;
  let nextEntryAt: number | null = null;
  if (plan) {
    const last = entries.at(-1);
    nextEntryAt = last ? last.timestamp + plan.scheduleIntervalMs : (plan.startAt ?? now);
  }
  return { entries: entries.length, totalQuantity, averageEntry, invested, marketValue, unrealizedPnlPct, nextEntryAt };
}

/** Realized result when closing a DCA position at the market price. */
export function closeDcaPosition(position: DcaPosition, exitPrice: number): { quantity: number; realizedPnl: number } {
  if (!positive(exitPrice)) throw new Error('invalid DCA exit price');
  const quantity = position.entries.reduce((sum, entry) => sum + entry.quantity, 0);
  const cost = position.entries.reduce((sum, entry) => sum + entry.price * entry.quantity, 0);
  return { quantity, realizedPnl: quantity * exitPrice - cost };
}

const decline = (
  input: DcaInput,
  status: DeclineStatus,
  reason: string,
  extra: { missingRequirements?: string[]; evidence?: DcaEvidence } = {},
): DcaResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe, ...extra,
});

/**
 * STRATEGY-003 complete DCA detection and position-management mechanism.
 * DCA is a schedule/execution policy, not a directional alpha signal: entries occur on the
 * configured schedule, while take-profit/stop-loss rules manage an open position.
 */
export function detectDca(input: DcaInput, now = Date.now()): DcaResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid DCA input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 10) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  const quote = input.quote;
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
      quote.maxAge < 0 || now < quote.observedAt || now - quote.observedAt > quote.maxAge ||
      !positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid ||
      input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_or_stale_market_data');
  }
  const entryError = validateEntries(input.position?.entries);
  if (entryError) return decline(input, 'INSUFFICIENT_DATA', entryError);
  const plan = input.plan;
  const planErrors = validateDcaPlan(plan);
  if (!plan || planErrors.length > 0) {
    return decline(input, 'NO_SIGNAL', 'dca_schedule_policy_required', {
      missingRequirements: planErrors.length > 0 ? planErrors : ['dca_schedule_policy'],
      evidence: { source: SOURCE, atr14: averageTrueRange(input.bars, 14), quoteAgeMs: now - quote.observedAt },
    });
  }
  const atr = averageTrueRange(input.bars, 14);
  const mid = (quote.bid + quote.ask) / 2;
  const position: DcaPosition = { entries: (input.position?.entries ?? []).map((entry) => ({ ...entry })) };
  const summary = summarizeDcaPosition(position, plan, mid, now);
  const baseEvidence: DcaEvidence = {
    source: SOURCE, atr14: atr, quoteAgeMs: now - quote.observedAt,
    entries: position.entries, averageEntry: summary.averageEntry,
    totalQuantity: summary.totalQuantity, invested: summary.invested,
    nextEntryAt: summary.nextEntryAt, plan,
  };

  if (summary.averageEntry !== null && summary.totalQuantity > 0) {
    const average = summary.averageEntry;
    if (plan.takeProfitPct !== undefined && mid >= average * (1 + plan.takeProfitPct)) {
      return {
        status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
        timeframe: input.timeframe, direction: 'FLAT', action: 'SELL', reason: 'dca_take_profit',
        entry: mid, stop: average * (1 + plan.takeProfitPct), target: average,
        quantity: summary.totalQuantity, notional: summary.totalQuantity * mid,
        strength: 0.6, qualified: summary.totalQuantity > 0, expectedHoldingPeriod: '1-30d',
        assetApplicability: 'UNVERIFIED', evidence: baseEvidence,
      };
    }
    if (plan.stopLossPct !== undefined && mid <= average * (1 - plan.stopLossPct)) {
      return {
        status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
        timeframe: input.timeframe, direction: 'FLAT', action: 'SELL', reason: 'dca_stop_loss',
        entry: mid, stop: average * (1 - plan.stopLossPct), target: mid,
        quantity: summary.totalQuantity, notional: summary.totalQuantity * mid,
        strength: 0.6, qualified: summary.totalQuantity > 0, expectedHoldingPeriod: '1-30d',
        assetApplicability: 'UNVERIFIED', evidence: baseEvidence,
      };
    }
  }

  if (position.entries.length >= plan.maxEntries) {
    return decline(input, 'NO_SIGNAL', 'dca_max_entries_reached', { evidence: baseEvidence });
  }
  const nextEntryAt = summary.nextEntryAt;
  if (nextEntryAt !== null && now < nextEntryAt) {
    return decline(input, 'NO_SIGNAL', 'dca_schedule_wait', { evidence: baseEvidence });
  }
  const quantity = plan.amountPerEntry / mid;
  const projectedQuantity = summary.totalQuantity + quantity;
  const projectedAverage = (summary.invested + plan.amountPerEntry) / projectedQuantity;
  const stop = plan.stopLossPct !== undefined
    ? projectedAverage * (1 - plan.stopLossPct)
    : (atr !== null && positive(atr) ? mid - atr * 1.5 : mid * 0.95);
  const target = plan.takeProfitPct !== undefined
    ? projectedAverage * (1 + plan.takeProfitPct)
    : (atr !== null && positive(atr) ? mid + atr * 2.5 : mid * 1.1);
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction: 'LONG', action: 'BUY', reason: 'dca_scheduled_entry',
    entry: mid, stop, target, quantity, notional: plan.amountPerEntry,
    strength: 0.5, qualified: quantity > 0 && Number.isFinite(quantity),
    expectedHoldingPeriod: '1-30d', assetApplicability: 'UNVERIFIED', evidence: baseEvidence,
  };
}
