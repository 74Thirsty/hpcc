export interface MomentumContinuationBar { high?: number; h?: number; low?: number; l?: number; close?: number; c?: number; volume?: number; v?: number }
export interface MomentumContinuationInput { bars: readonly MomentumContinuationBar[]; instrument: string; timeframe: string; quoteQuality: { ask?: number; bid?: number } }
type Evidence = { e9: number; e20: number; rvol: number | null; atr14: number; last: number };
export type MomentumContinuationResult =
  | { status: 'NO_SIGNAL'; strategyId: 'scalp_momentum_continuation'; reason: 'missing_features' | 'no_momentum_alignment'; instrument: string; timeframe: string }
  | { status: 'SIGNAL'; strategyId: 'scalp_momentum_continuation'; strategyVersion: '1.0.0'; instrument: string; timeframe: string; signal_direction: 'LONG' | 'SHORT'; signal_strength: 0.6; entry_condition: string; proposed_entry: number; stop_or_invalidation: number; target: number; expected_holding_period: '5-45m'; required_capital: number; expected_quantity: 1; expected_gross_return: number; supporting_evidence: readonly [Evidence] };
const num = (v: unknown): number | null => { if (v === undefined || v === null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const closeOf = (b: MomentumContinuationBar) => num(b.c ?? b.close);
function ema(values: readonly (number | null)[], period: number): number | null {
  if (values.length < period || values.slice(0, period).some(v => v === null)) return null;
  const seed = values.slice(0, period) as number[];
  let value = seed.reduce((a, v) => a + v, 0) / period;
  const k = 2 / (period + 1);
  for (const current of values.slice(period)) if (current !== null) value = current * k + value * (1 - k);
  return value;
}
function atr(bars: readonly MomentumContinuationBar[], period: number): number | null {
  const ranges: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    const high = num(bars[i].h ?? bars[i].high), low = num(bars[i].l ?? bars[i].low), previous = i ? closeOf(bars[i - 1]) : null;
    if (high === null || low === null) { ranges.push(NaN); continue; }
    ranges.push(previous === null ? high - low : Math.max(high - low, Math.abs(high - previous), Math.abs(low - previous)));
  }
  if (ranges.length < period || ranges.slice(0, period).some(v => !Number.isFinite(v))) return null;
  let value = ranges.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (const range of ranges.slice(period)) if (Number.isFinite(range)) value = (value * (period - 1) + range) / period;
  return value;
}
/** Source-ported detector. A signal is a proposal, not execution authorization. */
export function detectMomentumContinuationScalper(input: MomentumContinuationInput): MomentumContinuationResult {
  const closes = input.bars.map(closeOf), last = closes.at(-1) ?? null;
  const e9 = ema(closes, 9), e20 = ema(closes, 20), atr14 = atr(input.bars, 14);
  const volumes = input.bars.map(b => num(b.v ?? b.volume) ?? 0);
  let rvol: number | null = null;
  if (volumes.length >= 21) { const prior = volumes.slice(-21, -1), average = prior.reduce((a, b) => a + b, 0) / 20; if (average > 0) rvol = volumes.at(-1)! / average; }
  const noSignal = (reason: 'missing_features' | 'no_momentum_alignment'): MomentumContinuationResult => ({ status: 'NO_SIGNAL', strategyId: 'scalp_momentum_continuation', reason, instrument: input.instrument, timeframe: input.timeframe });
  if (last === null || e9 === null || e20 === null || atr14 === null) return noSignal('missing_features');
  const long = last > e9 && e9 > e20 && (rvol === null || rvol >= 1.3);
  const short = last < e9 && e9 < e20 && (rvol === null || rvol >= 1.3);
  if (!long && !short) return noSignal('no_momentum_alignment');
  const direction = long ? 'LONG' : 'SHORT';
  const entry = num(direction === 'LONG' ? input.quoteQuality.ask : input.quoteQuality.bid) ?? last;
  const stop = direction === 'LONG' ? e20 - atr14 * 0.3 : e20 + atr14 * 0.3;
  const target = direction === 'LONG' ? entry + atr14 * 0.9 : entry - atr14 * 0.9;
  return { status: 'SIGNAL', strategyId: 'scalp_momentum_continuation', strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, signal_direction: direction, signal_strength: 0.6, entry_condition: `${direction} EMA9/EMA20 momentum continuation`, proposed_entry: entry, stop_or_invalidation: stop, target, expected_holding_period: '5-45m', required_capital: entry, expected_quantity: 1, expected_gross_return: Math.abs(target - entry), supporting_evidence: [{ e9, e20, rvol, atr14, last }] };
}
