export interface MeanReversionBar { high?: number; h?: number; low?: number; l?: number; close?: number; c?: number; volume?: number; v?: number }
export interface MeanReversionInput { bars: readonly MeanReversionBar[]; instrument: string; timeframe: string; quoteQuality: { ask?: number; bid?: number } }
type Evidence = { last: number; rsi14: number; bb: { mid: number; upper: number; lower: number }; vw: number; atr14: number };
export type MeanReversionResult =
  | { status: 'NO_SIGNAL'; strategyId: 'scalp_mean_reversion'; reason: 'missing_features' | 'no_mean_reversion_extreme' | 'target_not_favorable'; instrument: string; timeframe: string }
  | { status: 'SIGNAL'; strategyId: 'scalp_mean_reversion'; strategyVersion: '1.0.0'; instrument: string; timeframe: string; signal_direction: 'LONG' | 'SHORT'; signal_strength: 0.5; entry_condition: string; proposed_entry: number; stop_or_invalidation: number; target: number; expected_holding_period: '10-60m'; required_capital: number; expected_quantity: 1; expected_gross_return: number; supporting_evidence: readonly [Evidence] };
const num = (v: unknown): number | null => { if (v === undefined || v === null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const noSignal = (i: MeanReversionInput, reason: 'missing_features' | 'no_mean_reversion_extreme' | 'target_not_favorable'): MeanReversionResult => ({ status: 'NO_SIGNAL', strategyId: 'scalp_mean_reversion', reason, instrument: i.instrument, timeframe: i.timeframe });
function rsi(values: number[], period: number): number | null {
  if (values.length < period + 1) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) { const d = values[i] - values[i - 1]; if (d >= 0) gain += d; else loss -= d; }
  let ag = gain / period, al = loss / period;
  for (let i = period + 1; i < values.length; i++) { const d = values[i] - values[i - 1]; ag = (ag * (period - 1) + Math.max(d, 0)) / period; al = (al * (period - 1) + Math.max(-d, 0)) / period; }
  return al === 0 ? 100 : 100 - 100 / (1 + ag / al);
}
/** Source-ported detector only; emitted levels do not authorize execution. */
export function detectShortHorizonMeanReversion(input: MeanReversionInput): MeanReversionResult {
  const bars = input.bars;
  const closes = bars.map(b => num(b.c ?? b.close)).filter((x): x is number => x !== null);
  const last = closes.at(-1), currentRsi = rsi(closes, 14);
  let bb: { mid: number; upper: number; lower: number } | null = null;
  if (closes.length >= 20) { const window = closes.slice(-20), mid = window.reduce((a,b)=>a+b,0)/20, sd = Math.sqrt(window.reduce((a,v)=>a+(v-mid)**2,0)/20); bb = { mid, upper: mid+2*sd, lower: mid-2*sd }; }
  const trs: number[] = [];
  for (let i=1;i<bars.length;i++) { const h=num(bars[i].h ?? bars[i].high), l=num(bars[i].l ?? bars[i].low), pc=num(bars[i-1].c ?? bars[i-1].close); if(h===null||l===null||pc===null) continue; trs.push(Math.max(h-l,Math.abs(h-pc),Math.abs(l-pc))); }
  const recent = trs.slice(-14), atr14 = recent.length === 14 ? recent.reduce((a,b)=>a+b,0)/14 : null;
  let pv=0, volume=0;
  for (const b of bars) { const h=num(b.h ?? b.high),l=num(b.l ?? b.low),c=num(b.c ?? b.close); if(h===null||l===null||c===null) continue; const v=num(b.v ?? b.volume) ?? 0; pv += (h+l+c)/3*v; volume += v; }
  const vw = volume > 0 ? pv/volume : (bars.length ? (()=>{const b=bars.at(-1)!;return ((num(b.h??b.high)??NaN)+(num(b.l??b.low)??NaN)+(num(b.c??b.close)??NaN))/3;})() : null);
  if ([last,currentRsi,bb,atr14,vw].some(v=>v===null || (typeof v==='number'&&!Number.isFinite(v)))) return noSignal(input,'missing_features');
  const long = last! <= bb!.lower && currentRsi! <= 35, short = last! >= bb!.upper && currentRsi! >= 65;
  if (!long && !short) return noSignal(input,'no_mean_reversion_extreme');
  const dir = long ? 'LONG' : 'SHORT', entry = num(dir==='LONG'?input.quoteQuality.ask:input.quoteQuality.bid) ?? last!;
  const stop = dir==='LONG'?entry-atr14!*.6:entry+atr14!*.6, target = dir==='LONG'?Math.min(bb!.mid,vw!):Math.max(bb!.mid,vw!);
  if ((dir==='LONG'&&target<=entry)||(dir==='SHORT'&&target>=entry)) return noSignal(input,'target_not_favorable');
  return { status:'SIGNAL', strategyId:'scalp_mean_reversion', strategyVersion:'1.0.0', instrument:input.instrument,timeframe:input.timeframe,signal_direction:dir,signal_strength:.5,entry_condition:`${dir} mean reversion from Bollinger/RSI extreme`,proposed_entry:entry,stop_or_invalidation:stop,target,expected_holding_period:'10-60m',required_capital:entry,expected_quantity:1,expected_gross_return:Math.abs(target-entry),supporting_evidence:[{last:last!,rsi14:currentRsi!,bb:bb!,vw:vw!,atr14:atr14!}] };
}
