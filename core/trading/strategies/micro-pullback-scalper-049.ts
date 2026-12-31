export interface MicroPullbackBar { high?: number; h?: number; low?: number; l?: number; close?: number; c?: number; volume?: number; v?: number }
export interface MicroPullbackInput { bars: readonly MicroPullbackBar[]; instrument: string; timeframe: string; quoteQuality: { ask?: number; bid?: number } }
type Evidence = { last: number; prev: number; prev2: number; e9: number; atr14: number; rvol: number | null };
export type MicroPullbackResult =
  | { status: 'NO_SIGNAL'; strategyId: 'scalp_micro_pullback'; reason: 'missing_features' | 'no_micro_pullback'; instrument: string; timeframe: string }
  | { status: 'SIGNAL'; strategyId: 'scalp_micro_pullback'; strategyVersion: '1.0.0'; instrument: string; timeframe: string; signal_direction: 'LONG' | 'SHORT'; signal_strength: 0.55; entry_condition: string; proposed_entry: number; stop_or_invalidation: number; target: number; expected_holding_period: '5-30m'; required_capital: number; expected_quantity: 1; expected_gross_return: number; supporting_evidence: readonly [Evidence] };
const numberOrNull = (v: unknown): number | null => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const decline = (i: MicroPullbackInput, reason: 'missing_features' | 'no_micro_pullback'): MicroPullbackResult => ({ status: 'NO_SIGNAL', strategyId: 'scalp_micro_pullback', reason, instrument: i.instrument, timeframe: i.timeframe });
function ema9(values: readonly number[]): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null), k = 2 / 10; let prev: number | null = null;
  for (let i = 0; i < values.length; i++) { if (prev === null) { if (i === 8) { prev = values.slice(0, 9).reduce((a,b)=>a+b,0)/9; out[i] = prev; } } else { prev = values[i] * k + prev * (1-k); out[i] = prev; } }
  return out;
}
/** Source-defined STRATEGY-049 micro-pullback continuation detector. Output is not execution authorization. */
export function detectMicroPullbackScalper(input: MicroPullbackInput): MicroPullbackResult {
  const bars = input.bars, closes = bars.map(b => numberOrNull(b.c ?? b.close));
  const validCloses = closes.filter((v): v is number => v !== null);
  const last = validCloses.at(-1), prev = validCloses.at(-2), prev2 = validCloses.at(-3), averages = ema9(validCloses), e9v = averages.at(-1), prevE9 = averages.at(-2);
  const ranges: number[] = [];
  for (let i=0;i<bars.length;i++) { const h=numberOrNull(bars[i].h??bars[i].high), l=numberOrNull(bars[i].l??bars[i].low), pc=i?numberOrNull(bars[i-1].c??bars[i-1].close):null; if(h===null||l===null) { ranges.push(NaN); continue; } ranges.push(pc===null?h-l:Math.max(h-l,Math.abs(h-pc),Math.abs(l-pc))); }
  const tail=ranges.slice(-14), atr14=tail.length===14&&tail.every(Number.isFinite)?tail.reduce((a,b)=>a+b,0)/14:null;
  const volumes=bars.map(b=>numberOrNull(b.v??b.volume)??0), at=bars.length-1, prior=volumes.slice(at-20,at), avg=prior.length===20?prior.reduce((a,b)=>a+b,0)/20:0, rvol=avg>0?volumes.at(-1)!/avg:null;
  if (bars.length<30 || last===undefined || prev===undefined || prev2===undefined || e9v==null || atr14==null) return decline(input,'missing_features');
  const series=validCloses, recent=series.slice(-6);
  const trendUp=last>=e9v&&(prevE9==null||e9v>=prevE9), trendDown=last<=e9v&&(prevE9==null||e9v<=prevE9);
  const pullbackUp=recent.length>=6&&Math.min(recent[2],recent[3])<=recent[1]&&last>=recent[4]&&last>=prev;
  const pullbackDown=recent.length>=6&&Math.max(recent[2],recent[3])>=recent[1]&&last<=recent[4]&&last<=prev;
  const long=trendUp&&pullbackUp, short=trendDown&&pullbackDown;
  if(!long&&!short) return decline(input,'no_micro_pullback');
  const direction=long?'LONG':'SHORT', quote=numberOrNull(direction==='LONG'?input.quoteQuality.ask:input.quoteQuality.bid), entry=quote??last;
  const stop=direction==='LONG'?e9v-atr14*.4:e9v+atr14*.4, target=direction==='LONG'?entry+atr14*.7:entry-atr14*.7;
  return {status:'SIGNAL',strategyId:'scalp_micro_pullback',strategyVersion:'1.0.0',instrument:input.instrument,timeframe:input.timeframe,signal_direction:direction,signal_strength:.55,entry_condition:`${direction} micro pullback continuation near EMA9`,proposed_entry:entry,stop_or_invalidation:stop,target,expected_holding_period:'5-30m',required_capital:entry,expected_quantity:1,expected_gross_return:Math.abs(target-entry),supporting_evidence:[{last,prev,prev2,e9:e9v,atr14,rvol}]};
}
