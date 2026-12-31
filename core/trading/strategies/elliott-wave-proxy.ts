import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface ElliottWaveInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  quote: Quote;
}

export type ElliottSwing = { index: number; price: number; type: 'H' | 'L' };
export type WaveLabel = '1' | '2' | '3' | '4' | '5' | 'A' | 'B' | 'C';

export interface ElliottWave {
  label: WaveLabel;
  startIndex: number;
  endIndex: number;
  startPrice: number;
  endPrice: number;
  length: number;
  direction: 'UP' | 'DOWN';
}

export interface ElliottValidationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface ElliottPattern {
  kind: 'IMPULSE' | 'CORRECTIVE';
  direction: 'LONG' | 'SHORT';
  waves: ElliottWave[];
  startIndex: number;
  endIndex: number;
  startPrice: number;
  endPrice: number;
  validation: {
    valid: boolean;
    checks: ElliottValidationCheck[];
    fibonacciConformance: number;
    score: number;
  };
}

type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type ElliottWaveResult =
  | {
      status: DeclineStatus;
      strategyId: 'adv_elliott_wave_analysis';
      reason: string;
      instrument: string;
      timeframe: string;
      evidence?: {
        source: 'stratagem:agent/strategies/STRATEGY-004.md';
        swings?: ElliottSwing[];
        patterns?: Array<{ kind: ElliottPattern['kind']; direction: ElliottPattern['direction']; score: number }>;
      };
    }
  | {
      status: 'SIGNAL';
      strategyId: 'adv_elliott_wave_analysis';
      strategyVersion: '1.0.0';
      instrument: string;
      timeframe: string;
      direction: 'LONG' | 'SHORT';
      entry: number;
      stop: number;
      target: number;
      strength: number;
      qualified: boolean;
      expectedHoldingPeriod: '5-30d';
      assetApplicability: 'UNVERIFIED';
      evidence: {
        source: 'stratagem:agent/strategies/STRATEGY-004.md';
        heuristic: false;
        method: 'zigzag_swing_rule_based_v1';
        close: number;
        atr14: number;
        swings: ElliottSwing[];
        pattern: ElliottPattern;
        fibonacciConformance: number;
      };
    };

const ID = 'adv_elliott_wave_analysis' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-004.md' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (
  input: ElliottWaveInput,
  status: DeclineStatus,
  reason: string,
  evidence?: Extract<ElliottWaveResult, { status: DeclineStatus }>['evidence'],
): ElliottWaveResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
  ...(evidence ? { evidence } : {}),
});

/** Identify alternating local extrema from close prices with a two-bar swing window. */
export function identifyElliottSwings(closes: readonly number[], pivotLookback = 2): ElliottSwing[] {
  const raw: ElliottSwing[] = [];
  for (let index = pivotLookback; index < closes.length - pivotLookback; index += 1) {
    const value = closes[index];
    let isHigh = true;
    let isLow = true;
    for (let offset = 1; offset <= pivotLookback; offset += 1) {
      if (!(value > closes[index - offset] && value > closes[index + offset])) isHigh = false;
      if (!(value < closes[index - offset] && value < closes[index + offset])) isLow = false;
    }
    if (isHigh) raw.push({ index, price: value, type: 'H' });
    if (isLow) raw.push({ index, price: value, type: 'L' });
  }
  const swings: ElliottSwing[] = [];
  for (const swing of raw) {
    const previous = swings.at(-1);
    if (!previous) {
      swings.push({ ...swing });
      continue;
    }
    if (previous.type === swing.type) {
      const moreExtreme = swing.type === 'H' ? swing.price > previous.price : swing.price < previous.price;
      if (moreExtreme) swings[swings.length - 1] = { ...swing };
      continue;
    }
    if (swing.index > previous.index) swings.push({ ...swing });
  }
  return swings;
}

function segment(
  label: WaveLabel,
  from: ElliottSwing,
  to: ElliottSwing,
): ElliottWave {
  const delta = to.price - from.price;
  return {
    label, startIndex: from.index, endIndex: to.index,
    startPrice: from.price, endPrice: to.price, length: Math.abs(delta),
    direction: delta >= 0 ? 'UP' : 'DOWN',
  };
}

function check(name: string, passed: boolean, detail: string): ElliottValidationCheck {
  return { name, passed, detail };
}

function buildImpulse(window: readonly ElliottSwing[]): ElliottPattern | null {
  if (window.length !== 6) return null;
  const prices = window.map((swing) => swing.price);
  const up = window[0].type === 'L' && window[1].type === 'H' && window[2].type === 'L' &&
    window[3].type === 'H' && window[4].type === 'L' && window[5].type === 'H';
  const down = window[0].type === 'H' && window[1].type === 'L' && window[2].type === 'H' &&
    window[3].type === 'L' && window[4].type === 'H' && window[5].type === 'L';
  if (!up && !down) return null;
  const [p0, p1, p2, p3, p4, p5] = prices;
  const direction: 'UP' | 'DOWN' = up ? 'UP' : 'DOWN';
  const sign = up ? 1 : -1;
  const deltas = [p1 - p0, p2 - p1, p3 - p2, p4 - p3, p5 - p4];
  const lengths = deltas.map((delta) => Math.abs(delta));
  const [l1, l2, l3, l4, l5] = lengths;
  const directionsMatch = deltas.every((delta, index) => Math.sign(delta) === (index % 2 === 0 ? sign : -sign));
  const structural: ElliottValidationCheck[] = [
    check('wave_directions_alternate', directionsMatch, 'Waves 1,3,5 follow the impulse direction and waves 2,4 retrace.'),
    check('wave2_no_break_of_wave1_origin', up ? p2 > p0 : p2 < p0, 'Wave 2 must not retrace beyond the start of wave 1.'),
    check('wave2_retracement_bounded', l1 > 0 && l2 > 0 && l2 < l1, 'Wave 2 retracement must be greater than zero and less than wave 1.'),
    check('wave3_not_shortest', !(l3 < l1 && l3 < l5), 'Wave 3 cannot be the shortest of waves 1, 3 and 5.'),
    check('wave4_no_overlap_with_wave1', up ? p4 > p1 : p4 < p1, 'Wave 4 must not enter the price territory of wave 1.'),
    check('wave4_retracement_bounded', l3 > 0 && l4 > 0 && l4 < l3, 'Wave 4 retracement must be positive and smaller than wave 3.'),
    check('positive_wave_lengths', lengths.every((length) => length > 0), 'Every wave segment must have positive length.'),
  ];
  const fib2 = l1 > 0 ? l2 / l1 : 0;
  const fib3 = l1 > 0 ? l3 / l1 : 0;
  const fib4 = l3 > 0 ? l4 / l3 : 0;
  const fib5 = l1 > 0 ? l5 / l1 : 0;
  const fibChecks: ElliottValidationCheck[] = [
    check('fib_wave2_0.382_0.786', fib2 >= 0.382 && fib2 <= 0.786, `Wave 2 retracement ratio ${fib2.toFixed(3)}.`),
    check('fib_wave3_1.0_1.618', fib3 >= 1 && fib3 <= 1.618, `Wave 3 extension ratio ${fib3.toFixed(3)}.`),
    check('fib_wave4_0.236_0.5', fib4 >= 0.236 && fib4 <= 0.5, `Wave 4 retracement ratio ${fib4.toFixed(3)}.`),
    check('fib_wave5_0.618_1.618', fib5 >= 0.618 && fib5 <= 1.618, `Wave 5 extension ratio ${fib5.toFixed(3)}.`),
  ];
  const fibonacciConformance = fibChecks.filter((item) => item.passed).length / fibChecks.length;
  const valid = structural.every((item) => item.passed);
  if (!valid) return null;
  const waves: ElliottWave[] = [
    segment('1', window[0], window[1]),
    segment('2', window[1], window[2]),
    segment('3', window[2], window[3]),
    segment('4', window[3], window[4]),
    segment('5', window[4], window[5]),
  ];
  return {
    kind: 'IMPULSE', direction: up ? 'LONG' : 'SHORT', waves,
    startIndex: window[0].index, endIndex: window[5].index,
    startPrice: p0, endPrice: p5,
    validation: {
      valid, checks: [...structural, ...fibChecks], fibonacciConformance,
      score: Number((0.5 + 0.5 * fibonacciConformance).toFixed(4)),
    },
  };
}

function buildCorrective(window: readonly ElliottSwing[]): ElliottPattern | null {
  if (window.length !== 4) return null;
  const [p0, p1, p2, p3] = window.map((swing) => swing.price);
  const a = p1 - p0;
  const b = p2 - p1;
  const c = p3 - p2;
  if (a === 0 || b === 0 || c === 0) return null;
  const sameDirection = Math.sign(a) === Math.sign(c) && Math.sign(a) !== Math.sign(b);
  const aLength = Math.abs(a);
  const bLength = Math.abs(b);
  const cLength = Math.abs(c);
  const bBounded = bLength < aLength && (a > 0 ? p2 > p0 : p2 < p0);
  const checks: ElliottValidationCheck[] = [
    check('abc_alternation', sameDirection, 'Wave A and C share direction while wave B retraces.'),
    check('wave_b_retracement_bounded', bBounded, 'Wave B must retrace less than 100% of wave A.'),
    check('wave_c_extends_from_b', cLength > 0, 'Wave C must move away from the end of wave B.'),
  ];
  const valid = checks.every((item) => item.passed);
  if (!valid) return null;
  const waves: ElliottWave[] = [
    segment('A', window[0], window[1]),
    segment('B', window[1], window[2]),
    segment('C', window[2], window[3]),
  ];
  return {
    kind: 'CORRECTIVE', direction: a > 0 ? 'LONG' : 'SHORT', waves,
    startIndex: window[0].index, endIndex: window[3].index,
    startPrice: p0, endPrice: p3,
    validation: { valid, checks, fibonacciConformance: 0, score: 0.5 },
  };
}

/** Classify all valid impulse (1-5) and corrective (A-B-C) wave windows in the swing list. */
export function classifyElliottWaves(swings: readonly ElliottSwing[]): ElliottPattern[] {
  const patterns: ElliottPattern[] = [];
  for (let index = 0; index <= swings.length - 4; index += 1) {
    const corrective = buildCorrective(swings.slice(index, index + 4));
    if (corrective) patterns.push(corrective);
    if (index <= swings.length - 6) {
      const impulse = buildImpulse(swings.slice(index, index + 6));
      if (impulse) patterns.push(impulse);
    }
  }
  return patterns.sort((left, right) => left.endIndex - right.endIndex || left.startIndex - right.startIndex);
}

/**
 * Complete STRATEGY-004 Elliott Wave detection: swing identification, impulse/corrective
 * classification, structural and Fibonacci validation, then directional signal extraction.
 */
export function detectElliottWaveAnalysis(input: ElliottWaveInput, now = Date.now()): ElliottWaveResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid Elliott Wave input');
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
  const swings = identifyElliottSwings(closes, 2);
  if (swings.length < 5) {
    return decline(input, 'INSUFFICIENT_DATA', 'insufficient_swings', { source: SOURCE, swings });
  }
  const patterns = classifyElliottWaves(swings);
  const summary = patterns.map((pattern) => ({
    kind: pattern.kind, direction: pattern.direction, score: pattern.validation.score,
  }));
  const impulses = patterns.filter((pattern) => pattern.kind === 'IMPULSE');
  if (impulses.length === 0) {
    return decline(
      input,
      'NO_SIGNAL',
      patterns.length > 0 ? 'no_valid_impulse_pattern' : 'no_valid_elliott_pattern',
      { source: SOURCE, swings: swings.slice(-8), patterns: summary },
    );
  }
  const pattern = impulses.at(-1)!;
  const close = closes.at(-1)!;
  const entry = (input.quote.bid + input.quote.ask) / 2 || close;
  const atr = averageTrueRange(input.bars, 14);
  if (atr === null || !positive(atr)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const direction = pattern.direction;
  const stop = direction === 'LONG' ? entry - atr * 1.5 : entry + atr * 1.5;
  const target = direction === 'LONG' ? entry + atr * 2.5 : entry - atr * 2.5;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target,
    strength: Number((0.35 + 0.35 * pattern.validation.fibonacciConformance).toFixed(4)),
    qualified: pattern.validation.valid && Math.abs(target - entry) > 0,
    expectedHoldingPeriod: '5-30d', assetApplicability: 'UNVERIFIED',
    evidence: {
      source: SOURCE, heuristic: false, method: 'zigzag_swing_rule_based_v1',
      close, atr14: atr, swings: swings.slice(-8), pattern,
      fibonacciConformance: pattern.validation.fibonacciConformance,
    },
  };
}

/** Backwards-compatible export name; now backed by the complete classifier above. */
export const detectElliottWaveProxy = detectElliottWaveAnalysis;
