export interface BetaPrior { alpha: number; beta: number; name?: string }
export interface StrategyOutcome {
  strategyId: string;
  marketRegime?: string | null;
  observationKind: 'live' | 'paper' | 'replay' | 'synthetic' | string;
  outcomeBinaryNet: boolean | null;
}
export interface PosteriorOptions {
  strategyId?: string | null;
  regime?: string | null;
  prior?: BetaPrior;
  observationKinds?: readonly string[];
}
export type PosteriorResult =
  | {
      ok: true;
      prior: { alpha: number; beta: number; name: string };
      observations: { wins: number; losses: number; n: number };
      posterior: { alpha: number; beta: number; mean: number; variance: number; stddev: number };
      credibleInterval95: { lower: number; upper: number; level: 0.95; method: 'exact_beta_quantile' };
      probabilityGreaterThan50: number;
      probabilityGreaterThan55: number;
      updatedAt: string;
      strategyId?: string | null;
      marketRegime?: string | null;
    }
  | { ok: false; error: string; strategyId?: string | null; marketRegime?: string | null };

export const DEFAULT_PRIOR: Readonly<BetaPrior> = Object.freeze({ alpha: 2, beta: 2, name: 'weakly_informative_symmetric' });

function validPositive(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) && value > 0; }

function logGamma(value: number): number {
  const coefficients = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (value < 0.5) return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * value)) - logGamma(1 - value);
  const adjusted = value - 1;
  let sum = 0.99999999999980993;
  for (let index = 0; index < coefficients.length; index += 1) sum += coefficients[index] / (adjusted + index + 1);
  const t = adjusted + coefficients.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (adjusted + 0.5) * Math.log(t) - t + Math.log(sum);
}

function betaContinuedFraction(a: number, b: number, x: number): number {
  const maxIterations = 200;
  const epsilon = 3e-14;
  const minValue = 1e-30;
  const sum = a + b;
  let c = 1;
  let d = 1 - sum * x / (a + 1);
  if (Math.abs(d) < minValue) d = minValue;
  d = 1 / d;
  let fraction = d;
  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    const twice = 2 * iteration;
    let coefficient = iteration * (b - iteration) * x / ((a - 1 + twice) * (a + twice));
    d = 1 + coefficient * d;
    if (Math.abs(d) < minValue) d = minValue;
    c = 1 + coefficient / c;
    if (Math.abs(c) < minValue) c = minValue;
    d = 1 / d;
    fraction *= d * c;
    coefficient = -(a + iteration) * (sum + iteration) * x / ((a + twice) * (a + 1 + twice));
    d = 1 + coefficient * d;
    if (Math.abs(d) < minValue) d = minValue;
    c = 1 + coefficient / c;
    if (Math.abs(c) < minValue) c = minValue;
    d = 1 / d;
    const delta = d * c;
    fraction *= delta;
    if (Math.abs(delta - 1) < epsilon) break;
  }
  return fraction;
}

export function betaCdf(x: number, alpha: number, beta: number): number {
  if (!validPositive(alpha) || !validPositive(beta) || !Number.isFinite(x)) throw new Error('beta distribution parameters are invalid');
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(alpha + beta) - logGamma(alpha) - logGamma(beta) + alpha * Math.log(x) + beta * Math.log1p(-x));
  if (x < (alpha + 1) / (alpha + beta + 2)) return front * betaContinuedFraction(alpha, beta, x) / alpha;
  return 1 - front * betaContinuedFraction(beta, alpha, 1 - x) / beta;
}

export function betaQuantile(probability: number, alpha: number, beta: number): number {
  if (!validPositive(alpha) || !validPositive(beta) || !Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new Error('beta quantile parameters are invalid');
  }
  if (probability === 0) return 0;
  if (probability === 1) return 1;
  let lower = 0;
  let upper = 1;
  for (let iteration = 0; iteration < 120; iteration += 1) {
    const midpoint = (lower + upper) / 2;
    if (betaCdf(midpoint, alpha, beta) < probability) lower = midpoint;
    else upper = midpoint;
  }
  return (lower + upper) / 2;
}

export function posteriorFromCounts(input: { wins?: number; losses?: number; prior?: BetaPrior } = {}): PosteriorResult {
  const prior = input.prior ?? DEFAULT_PRIOR;
  if (!validPositive(prior?.alpha) || !validPositive(prior?.beta)) return { ok: false, error: 'alpha_and_beta_must_be_positive' };
  const wins = input.wins ?? 0;
  const losses = input.losses ?? 0;
  if (!Number.isSafeInteger(wins) || wins < 0 || !Number.isSafeInteger(losses) || losses < 0) {
    return { ok: false, error: 'wins_losses_must_be_non_negative_integers' };
  }
  const alpha = prior.alpha + wins;
  const beta = prior.beta + losses;
  const total = alpha + beta;
  const mean = alpha / total;
  const variance = alpha * beta / (total ** 2 * (total + 1));
  return {
    ok: true,
    prior: { alpha: prior.alpha, beta: prior.beta, name: prior.name || 'custom' },
    observations: { wins, losses, n: wins + losses },
    posterior: { alpha, beta, mean, variance, stddev: Math.sqrt(variance) },
    credibleInterval95: {
      lower: betaQuantile(0.025, alpha, beta),
      upper: betaQuantile(0.975, alpha, beta),
      level: 0.95,
      method: 'exact_beta_quantile',
    },
    probabilityGreaterThan50: 1 - betaCdf(0.5, alpha, beta),
    probabilityGreaterThan55: 1 - betaCdf(0.55, alpha, beta),
    updatedAt: new Date().toISOString(),
  };
}

export function estimateStrategyPosterior(outcomes: readonly StrategyOutcome[] = [], options: PosteriorOptions = {}): PosteriorResult {
  const observationKinds = options.observationKinds ?? ['live', 'paper', 'replay'];
  const rows = outcomes.filter((outcome) =>
    (!options.strategyId || outcome.strategyId === options.strategyId) &&
    (!options.regime || outcome.marketRegime === options.regime) &&
    observationKinds.includes(outcome.observationKind) &&
    (outcome.outcomeBinaryNet === true || outcome.outcomeBinaryNet === false));
  const wins = rows.filter((row) => row.outcomeBinaryNet === true).length;
  const losses = rows.length - wins;
  const result = posteriorFromCounts({ wins, losses, prior: options.prior });
  return { ...result, strategyId: options.strategyId ?? null, marketRegime: options.regime ?? null };
}
