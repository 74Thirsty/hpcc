import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface ElliottWaveInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  quote: Quote;
}

type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
type Swing = { index: number; price: number; type: 'H' | 'L' };
export type ElliottWaveResult =
  | { status: DeclineStatus; strategyId: 'adv_elliott_wave_analysis'; reason: string; instrument: string; timeframe: string }
  | {
      status: 'SIGNAL'; strategyId: 'adv_elliott_wave_analysis'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.35;
      qualified: boolean; expectedHoldingPeriod: '5-30d'; assetApplicability: 'UNVERIFIED'; evidence: {
        source: 'stratagem:agent/strategies/STRATEGY-004.md'; heuristic: true; swings: Swing[]; close: number; atr14: number;
      };
    };

const ID = 'adv_elliott_wave_analysis' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: ElliottWaveInput, status: DeclineStatus, reason: string): ElliottWaveResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});

function averageTrueRange(bars: readonly MarketBar[]): number | null {
  const ranges: number[] = [];
  for (let index = 1; index < bars.length; index += 1) {
    const bar = bars[index];
    const priorClose = bars[index - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - priorClose), Math.abs(bar.low - priorClose)));
  }
  const recent = ranges.slice(-14);
  return recent.length === 14 ? recent.reduce((sum, value) => sum + value, 0) / 14 : null;
}

/** Source-defined five-swing proxy only; never claims a validated Elliott Wave count. */
export function detectElliottWaveProxy(input: ElliottWaveInput, now = Date.now()): ElliottWaveResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid Elliott Wave proxy input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 120) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) ||
      input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  }
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid ||
      input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }

  const closes = input.bars.map((bar) => bar.close);
  const swings: Swing[] = [];
  for (let index = 2; index < closes.length - 2; index += 1) {
    const value = closes[index];
    if (value > closes[index - 1] && value > closes[index - 2] && value > closes[index + 1] && value > closes[index + 2]) {
      swings.push({ index, price: value, type: 'H' });
    }
    if (value < closes[index - 1] && value < closes[index - 2] && value < closes[index + 1] && value < closes[index + 2]) {
      swings.push({ index, price: value, type: 'L' });
    }
  }
  if (swings.length < 5) return decline(input, 'INSUFFICIENT_DATA', 'validated_elliott_wave_labeler');
  const close = closes.at(-1)!;
  const direction = close > closes.at(-20)! ? 'LONG' : 'SHORT';
  const entry = (input.quote.bid + input.quote.ask) / 2 || close;
  const atr = averageTrueRange(input.bars);
  if (atr === null || !positive(atr)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const stop = direction === 'LONG' ? entry - atr * 1.5 : entry + atr * 1.5;
  const target = direction === 'LONG' ? entry + atr * 2.5 : entry - atr * 2.5;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, strength: 0.35,
    qualified: Math.abs(target - entry) > 0, expectedHoldingPeriod: '5-30d', assetApplicability: 'UNVERIFIED',
    evidence: {
      source: 'stratagem:agent/strategies/STRATEGY-004.md', heuristic: true,
      swings: swings.slice(-6), close, atr14: atr,
    },
  };
}
