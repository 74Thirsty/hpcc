export interface SkewTermBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface SkewTermQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface OptionChainQuote {
  strike: number;
  expiryDays?: number | null;
  dte?: number | null;
  iv?: number | null;
  impliedVolatility?: number | null;
  type?: string | null;
  optionType?: string | null;
}

export interface SkewTermOption {
  skew?: number | null;
  iv_skew?: number | null;
  term_structure_slope?: number | null;
  termStructureSlope?: number | null;
}

export interface VolatilitySkewAndTermStructureInput {
  instrument: string;
  timeframe: string;
  bars: readonly SkewTermBar[];
  quote?: SkewTermQuote | null;
  option?: SkewTermOption | null;
  optionChain?: readonly OptionChainQuote[] | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'opt_volatility_skew_and_term_structure';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type VolatilitySkewAndTermStructureResult = Decline;

const ID = 'opt_volatility_skew_and_term_structure' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-028.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

type ChainMetrics = { skew: number | null; termStructureSlope: number | null; usableQuotes: number; expiries: number };

function deriveFromChain(chain: readonly OptionChainQuote[], spot: number | null): ChainMetrics {
  const quotes = chain
    .map((quote) => {
      const iv = quote.iv ?? quote.impliedVolatility;
      const expiryDays = quote.expiryDays ?? quote.dte;
      if (!finite(quote.strike) || quote.strike <= 0 || !finite(iv) || iv < 0 || !finite(expiryDays) || expiryDays <= 0) return null;
      const typeRaw = (quote.type ?? quote.optionType ?? '').toLowerCase();
      return {
        strike: quote.strike,
        iv,
        expiryDays,
        type: typeRaw.includes('put') ? 'put' as const : typeRaw.includes('call') ? 'call' as const : null,
      };
    })
    .filter((quote): quote is NonNullable<typeof quote> => quote !== null);

  if (quotes.length === 0) return { skew: null, termStructureSlope: null, usableQuotes: 0, expiries: 0 };

  const expiryValues = [...new Set(quotes.map((quote) => quote.expiryDays))].sort((a, b) => a - b);
  const nearestExpiry = expiryValues[0];
  const nearest = quotes.filter((quote) => quote.expiryDays === nearestExpiry);
  const farExpiry = expiryValues[expiryValues.length - 1];

  let skew: number | null = null;
  if (spot !== null && spot > 0) {
    const putIvs = nearest
      .filter((quote) => quote.type === 'put' || (quote.type === null && quote.strike < spot))
      .map((quote) => quote.iv);
    const callIvs = nearest
      .filter((quote) => quote.type === 'call' || (quote.type === null && quote.strike > spot))
      .map((quote) => quote.iv);
    const meanPut = mean(putIvs);
    const meanCall = mean(callIvs);
    if (meanPut !== null && meanCall !== null) skew = meanPut - meanCall;
  }
  if (skew === null && nearest.length >= 2) {
    const sorted = [...nearest].sort((a, b) => a.strike - b.strike);
    const midpoint = Math.floor(sorted.length / 2);
    const lower = mean(sorted.slice(0, midpoint).map((quote) => quote.iv));
    const upper = mean(sorted.slice(midpoint).map((quote) => quote.iv));
    if (lower !== null && upper !== null) skew = lower - upper;
  }

  let termStructureSlope: number | null = null;
  if (expiryValues.length >= 2) {
    const nearIvs = nearest.map((quote) => quote.iv);
    const farIvs = quotes.filter((quote) => quote.expiryDays === farExpiry).map((quote) => quote.iv);
    const nearMean = mean(nearIvs);
    const farMean = mean(farIvs);
    if (nearMean !== null && farMean !== null) termStructureSlope = farMean - nearMean;
  }

  return { skew, termStructureSlope, usableQuotes: quotes.length, expiries: expiryValues.length };
}

/** Source-grounded STRATEGY-028 skew/term-structure diagnostic; non-directional. */
export function detectVolatilitySkewAndTermStructure(input: VolatilitySkewAndTermStructureInput): VolatilitySkewAndTermStructureResult {
  const base = {
    strategyId: ID,
    strategyVersion: '1.0.0' as const,
    instrument: input.instrument,
    timeframe: input.timeframe,
  };
  if (!Array.isArray(input.bars) || input.bars.length < 20) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'insufficient_bars',
      missingData: ['bars'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, requiredBars: 20, receivedBars: Array.isArray(input.bars) ? input.bars.length : 0 },
    };
  }

  const explicitSkew = input.option?.skew ?? input.option?.iv_skew;
  const explicitTerm = input.option?.term_structure_slope ?? input.option?.termStructureSlope;
  let skew = finite(explicitSkew) ? explicitSkew : null;
  let termStructureSlope = finite(explicitTerm) ? explicitTerm : null;

  const lastClose = input.bars.at(-1)?.close;
  const spotRaw = input.quote?.mid ?? input.quote?.last ?? lastClose;
  const spot = finite(spotRaw) && spotRaw > 0 ? spotRaw : null;

  let chainUsed = false;
  let chainQuotes = 0;
  let chainExpiries = 0;
  if ((skew === null || termStructureSlope === null) && Array.isArray(input.optionChain) && input.optionChain.length > 0) {
    const derived = deriveFromChain(input.optionChain, spot);
    chainUsed = derived.usableQuotes > 0;
    chainQuotes = derived.usableQuotes;
    chainExpiries = derived.expiries;
    if (skew === null) skew = derived.skew;
    if (termStructureSlope === null) termStructureSlope = derived.termStructureSlope;
  }

  if (skew === null && termStructureSlope === null) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_skew_or_term_structure',
      missingData: ['iv_skew', 'term_structure'],
      evidence: {
        source: SOURCE,
        implementationSource: IMPLEMENTATION_SOURCE,
        option: input.option ?? null,
        optionChainQuotes: chainQuotes,
      },
    };
  }

  const skewRegime = skew === null ? null : Math.abs(skew) < 0.005 ? 'flat' : skew > 0 ? 'put_skew' : 'call_skew';
  const termRegime = termStructureSlope === null ? null : Math.abs(termStructureSlope) < 0.005 ? 'flat' : termStructureSlope > 0 ? 'contango' : 'backwardation';

  return {
    ...base,
    status: 'NO_SIGNAL',
    reason: 'skew_term_structure_non_directional',
    evidence: {
      source: SOURCE,
      implementationSource: IMPLEMENTATION_SOURCE,
      skew,
      termStructureSlope,
      skewRegime,
      termRegime,
      spot,
      chainUsed,
      chainQuotes,
      chainExpiries,
      note: 'Skew/term structure observed; requires strategy-specific options structure selection.',
    },
  };
}
