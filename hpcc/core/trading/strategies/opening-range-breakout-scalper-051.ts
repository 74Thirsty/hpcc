export interface OpeningRangeBar { timestamp: number | string; high: number; low: number; close: number; volume: number }
export interface OpeningRangeInput { instrument: string; timeframe: string; bars: readonly OpeningRangeBar[]; openingRangeMinutes?: number; quote: { bid?: number; ask?: number; spread?: number } }
export type OpeningRangeResult =
  | { status: 'NO_SIGNAL'; strategyId: 'scalp_orb_breakout'; reason: string; instrument: string; timeframe: string }
  | { status: 'SIGNAL'; strategyId: 'scalp_orb_breakout'; strategyVersion: '1.0.0'; instrument: string; timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; quantity: 1; strength: number; qualified: boolean; evidence: { source: string; openingRange: { high: number; low: number; minutes: number; bars: number }; last: number; relativeVolume: number | null; atr14: number } };
const no = (i: OpeningRangeInput, reason: string): OpeningRangeResult => ({ status: 'NO_SIGNAL', strategyId: 'scalp_orb_breakout', reason, instrument: i.instrument, timeframe: i.timeframe });
const num = (n: unknown): number | null => typeof n === 'number' && Number.isFinite(n) ? n : null;
/** Source-grounded signal detector only; no execution authority. */
export function detectOpeningRangeBreakoutScalper(input: OpeningRangeInput): OpeningRangeResult {
  const minutes = input.openingRangeMinutes || 15;
  const first = Date.parse(String(input.bars[0]?.timestamp ?? ''));
  if (!input.bars.length || !Number.isFinite(first)) return no(input, 'missing_opening_range');
  const opening = input.bars.filter(b => { const t = Date.parse(String(b.timestamp)); return Number.isFinite(t) && t <= first + minutes * 60000; });
  const highs = opening.map(b => num(b.high)).filter((v): v is number => v !== null);
  const lows = opening.map(b => num(b.low)).filter((v): v is number => v !== null);
  if (!highs.length || !lows.length) return no(input, 'missing_opening_range');
  const or = { high: Math.max(...highs), low: Math.min(...lows), minutes, bars: opening.length };
  const last = num(input.bars.at(-1)?.close);
  const ranges: number[] = [];
  for (let x=1; x<input.bars.length; x++) { const h=num(input.bars[x].high), l=num(input.bars[x].low), pc=num(input.bars[x-1].close); if(h!==null&&l!==null&&pc!==null) ranges.push(Math.max(h-l,Math.abs(h-pc),Math.abs(l-pc))); }
  if (last === null || ranges.length < 14) return no(input, 'missing_features');
  const atr14 = ranges.slice(-14).reduce((a,b)=>a+b,0)/14;
  const prior = input.bars.slice(-21,-1).map(b=>num(b.volume)).filter((v):v is number=>v!==null);
  const avg = prior.length ? prior.reduce((a,b)=>a+b,0)/prior.length : 0;
  const rv = num(input.bars.at(-1)?.volume) !== null && avg > 0 ? input.bars.at(-1)!.volume / avg : null;
  const long=last>or.high, short=last<or.low;
  if (!long&&!short) return no(input,'inside_opening_range');
  const direction=long?'LONG':'SHORT';
  const q=direction==='LONG'?input.quote.ask:input.quote.bid;
  const entry=num(q) ?? last;
  const range=Math.max(or.high-or.low,atr14*0.5);
  const stop=direction==='LONG'?or.high-range*0.35:or.low+range*0.35;
  const target=direction==='LONG'?entry+range*0.8:entry-range*0.8;
  const gross=Math.abs(target-entry);
  return { status:'SIGNAL',strategyId:'scalp_orb_breakout',strategyVersion:'1.0.0',instrument:input.instrument,timeframe:input.timeframe,direction,entry,stop,target,quantity:1,strength:Math.min(1,0.5+(rv?Math.min(rv,3)/6:0)),qualified:gross>(num(input.quote.spread)??0),evidence:{source:'stratagem:agent/strategies/STRATEGY-051.md',openingRange:or,last,relativeVolume:rv,atr14} };
}
