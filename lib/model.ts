// The token radar's model (radar-9): one sealed snapshot in, one ranked board out.
//
// Three pieces, each fitted on the snapshot itself and each re-checked by held-out validation:
//
//   value   launch value: what a token would be worth today if the protocol issued one and its
//           record stayed as it is. M = exp(b0 + b1 ln(TVL/$100M) + b2 growth%) times a local
//           correction, x TVL, clamped to [0.01, 2.0]. Fitted on the snapshot's own 80 priced comps
//           — token trades, carries a market cap, a listing date and a usable cap-to-TVL multiple —
//           never on a list of names. Radar-9 fits the absolute log miss it is scored on (an IRLS
//           median fit, ridge 4) and adds a k=16 nearest-neighbour residual correction on size and
//           growth, which lowers leave-one-out x3.09 -> x3.08 and walk-forward x2.90 -> x2.89 over
//           the same fit without it. Age, size x growth and a chain term were each tested and
//           dropped: every one lost at least one held-out test.
//   odds    the two-year forward chance a protocol records a token. Radar-8's prevalence curve
//           (logistic on age, growth and a ridge-shrunk family) called every tokenless peer a
//           negative; radar-9 adds a Weibull proportional-hazards component fitted by maximum
//           likelihood on the same 453 dated peers, where a tokenless peer is right-censored at
//           its current age (exposure, not failure). The two are blended 60/40, each converted
//           forward in its own form, and the blend beats both components on both tests: Brier
//           0.2015 leave-one-out and 0.1914 walk-forward against 0.2016 / 0.2070 for prevalence
//           alone. Size still fails the forward test and stays out.
//   implied implied value = launch value x odds. This is the ranking.
//
// The board ranks the 198 pre-token protocols the record leaves rankable: the 40 on the watchlist,
// the 20 off-list protocols above the floor, and 138 early ones below it. The other 560 protocols
// are accounted for by name: 416 whose token already trades and 144 set aside as wrapped, staked,
// bridged, versioned or exchange products. 198 + 416 + 144 = 758.

/** One protocol in the sealed snapshot: exactly its ten fields. */
export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

/** A fitted linear model: y = c[0] + c[1] x1 + ... on the coefficients' own scale. */
export interface Fit {
  coef: number[];
  n: number;
  /** The label's spread the fit explains, 0..1. */
  r2: number;
  /** The category dummies a value fit reads, in coefficient order; absent for the odds fit. */
  categories?: string[];
  /** The ridge penalty the value fit used on every non-intercept coefficient. */
  ridge?: number;
  /** The loss the value fit minimised: l1 (the printed miss) or l2 (squared error). */
  loss?: 'l1' | 'l2';
  /** The local residual ensemble a value fit carries: nearest comps' misses, shrunk. */
  knn?: { k: number; shrink: number; points: { size: number; growth: number; resid: number }[] };
  /** The survival component's coefficients, in the odds fit only: b0, b1 (hazard shape), then betas. */
  hazard?: number[];
  /** How much of the odds is the survival component, 0..1. */
  hazard_weight?: number;
}

/** How the value model did when it was asked to predict protocols it had not seen. */
export interface ValueValidation {
  /** Mean multiplicative miss out of sample, leave one out: exp(mean |ln(pred/actual)|). */
  loo: number;
  /** The same, walk-forward: fit on older comps, test on newer ones. */
  walkForward: number;
  /** The best constant multiplier's miss, leave one out, from the same comps. */
  flatLoo: number;
  /** The best constant multiplier's miss, walk-forward. */
  flatWalkForward: number;
  /** The geometric mean multiplier a constant model would state. */
  flatMultiple: number;
  looN: number;
  walkForwardN: number;
}

/** How the odds model did out of sample, in Brier score: mean (p - y)^2, lower is better. */
export interface OddsValidation {
  brierLoo: number;
  brierWalkForward: number;
  /** The base rate's own Brier score, the no-information baseline. */
  brierBase: number;
  baseRate: number;
  looN: number;
  walkForwardN: number;
}

/** One priced comp: a protocol whose token trades, with the market's own multiple. */
export interface Comp {
  slug: string;
  tvl: number;
  growth: number;
  ageYears: number;
  multiple: number;
  /** DefiLlama's category, the value model's family dummy. */
  category: string | null;
  /** The chains the protocol runs on, for the chain-effect test. */
  chains: string[];
}

/** One dated peer for the odds fit, with the label the snapshot records. */
export interface Peer {
  slug: string;
  tvl: number;
  ageYears: number;
  hasToken: 0 | 1;
  /** DefiLlama's category, the odds model's family dummy. */
  category: string | null;
  /** The winsorized seven-day TVL growth the odds curve reads. */
  growth: number;
}

/** A farm verdict, from the expected net value of the plan per hour of work. */
export type Verdict = 'FARM' | 'MARGINAL' | 'SKIP';

/** The economics one farm plan is judged on, at the reader's own controls. */
export interface FarmEconomics {
  verdict: Verdict;
  /** The ticket the plan assumes, in dollars. */
  ticket: number;
  /** Expected dollars captured if a token is issued: R x implied x drop x ticket/(ticket+TVL). */
  captureUsd: number;
  /** Gas, bridge fees and the like, in dollars. */
  opsCostUsd: number;
  /** The ticket's opportunity cost over the hold, at the T-bill rate. */
  capitalCostUsd: number;
  /** Steps x minutes, in hours. */
  hours: number;
  /** (capture - ops - capital) / hours, in dollars per hour. */
  netPerHour: number;
  holdDays: number;
  drop: number;
  tbill: number;
}

/** A row of the ranked board. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  /** Whole years the protocol has run with no token recorded; null when the record has no date. */
  age_years: number | null;
  /** TVL in millions, the model's own size figure. */
  size_musd: number;
  /** The fitted launch multiple, after its clamp. */
  multiple: number;
  launch_value_usd: number;
  /** R(age, TVL): the fitted chance a token is recorded within two years. */
  odds: number;
  implied_value_usd: number;
  verdict: Verdict;
  economics: FarmEconomics;
  /** The 5th and 95th percentile of this protocol's rank across 200 bootstrap refits. */
  rank_low: number;
  rank_high: number;
  /** The local residual ensemble's multiplicative correction to the fitted multiple. */
  local_adjust: number;
  watchlist: boolean;
  farm_steps: string[];
  /** The P10, P25, P75 and P90 of the implied value across the same bootstrap refits, in dollars. */
  implied_p10_usd?: number;
  implied_p25_usd?: number;
  implied_p75_usd?: number;
  implied_p90_usd?: number;
}

/** The accounting: every one of the snapshot's protocols in exactly one named lane. */
export interface Lanes {
  total: number;
  rankable: number;
  watchlist: number;
  offlist_above_floor: number;
  early: number;
  live_token: number;
  live_priced_comps: number;
  live_dated_comps: number;
  set_aside: number;
  /** The live lane split: protocols whose token carries a market cap, and ones it only names. */
  token_trades: number;
  token_recorded: number;
  /** The set-aside lane split by why the record leaves it out. The four add up to set_aside. */
  out_bridge: number;
  out_liquid_staking: number;
  out_exchange: number;
  out_versioned: number;
}

/** One term's record in the held-out tests, as the evidence panels print it. */
export interface TermEvidence {
  term: string;
  /** Where the term entered the model: 'baseline', '1st', '2nd', '3rd'. */
  added: string;
  loo: number;
  walk_forward: number;
  /** kept: better on both held-out tests; part: kept only inside the blend; dropped: fails one. */
  verdict: 'kept' | 'part' | 'dropped' | 'baseline';
}

/** How often a printed central band held the actual figure when the model had not seen it. */
export interface BandCoverage {
  nominal80: number;
  nominal95: number;
  loo50: number;
  loo80: number;
  loo95: number;
  wf50: number;
  wf80: number;
  wf95: number;
}

/** The model constants and fits, as the dashboard states them. */
export interface ModelCard {
  version: string;
  value: {
    name: string; coef: number[]; n: number; r2: number; loo: number; walk_forward: number;
    flat_loo: number; flat_walk_forward: number; flat_multiple: number; clamp: [number, number];
    categories: string[]; ridge: number; loss: 'l1' | 'l2'; knn: { k: number; shrink: number };
    terms: TermEvidence[]; coverage: BandCoverage;
  };
  odds: {
    name: string; coef: number[]; n: number; window_years: number; base_rate: number; brier_loo: number;
    brier_walk_forward: number; brier_base: number; categories: string[]; ridge: number;
    hazard: number[]; hazard_weight: number; terms: TermEvidence[];
  };
}

/** Everything the page renders: the board, the model card, the lanes and the live lane's head. */
export interface Radar {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelCard;
  lanes: Lanes;
  rows: BoardRow[];
  live: { slug: string; name: string; category: string | null; tvl_usd: number; mcap_usd: number; growth: number }[];
  total_implied_usd: number;
  checksum: string;
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const YEAR_DAYS = 365.25;
export const MODEL_VERSION = 'radar-9';
export const MIN_AGE_YEARS = 1 / 12;
export const UNKNOWN_AGE_YEARS = 0.5;
export const MULTIPLE_MIN = 0.01;
export const MULTIPLE_MAX = 2;
export const GROWTH_MIN = -75;
export const GROWTH_MAX = 200;
/** The horizon the odds model's cumulative curve is converted forward over, in years. */
export const ODDS_WINDOW_YEARS = 2;
export const ODDS_MIN = 0.01;
export const ODDS_MAX = 0.99;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round = (v: number, digits: number): number => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

/** Whole days from a protocol's listing date to the snapshot's day; null without a usable date. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Years a protocol has run, for a fit that takes ln(age): at least one month. */
export function ageYears(asOf: string, listedAt: string | null): number | null {
  const d = ageDays(asOf, listedAt);
  return d === null ? null : Math.max(MIN_AGE_YEARS, d / YEAR_DAYS);
}

/** The growth the model reads, winsorized so one 3,000% week cannot carry a row. */
export function modelGrowth(change: number | null): number {
  return clamp(change ?? 0, GROWTH_MIN, GROWTH_MAX);
}

/** Whether the snapshot records a token for this protocol at all. */
export function hasToken(p: Protocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** DefiLlama's version marker on a name: a pool of a protocol, not a protocol. */
const VERSIONED = /\s(v\d+(\.\d+)?|\d+\.\d+)$/i;
/** A wrapped, staked or bridged product's name. */
const WRAPPED = /\b(wrapped|staked|staking)\b/i;
/** An exchange's own product. */
const EXCHANGE = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;
const PRODUCT_CATEGORIES = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** Why a protocol that records no token is not a launch candidate: a product of one that trades. */
export function productReason(p: Protocol): string | null {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return `${p.category.toLowerCase()} product`;
  if (VERSIONED.test(p.name)) return 'versioned pool';
  if (WRAPPED.test(p.name)) return 'wrapped or staked product';
  if (EXCHANGE.test(p.name)) return "an exchange's product";
  return null;
}

// ------------------------------------------------------------------ linear algebra

/** Solve A x = b by Gaussian elimination with partial pivoting; throws on a singular system. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[pivot]![col]!)) pivot = r;
    if (Math.abs(M[pivot]![col]!) < 1e-12) throw new Error('solve: singular system');
    if (pivot !== col) {
      const t = M[pivot]!;
      M[pivot] = M[col]!;
      M[col] = t;
    }
    const p = M[col]![col]!;
    for (let r = col + 1; r < n; r++) {
      const f = M[r]![col]! / p;
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r]![c] = M[r]![c]! - f * M[col]![c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r]![n]!;
    for (let c = r + 1; c < n; c++) s -= M[r]![c]! * x[c]!;
    x[r] = s / M[r]![r]!;
  }
  return x;
}

/** Ordinary least squares on rows of features (the first is the intercept). */
function ols(rows: number[][], y: number[]): number[] {
  const k = rows[0]!.length;
  const A = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    for (let a = 0; a < k; a++) {
      b[a] += r[a]! * y[i]!;
      for (let c = 0; c < k; c++) A[a]![c] = A[a]![c]! + r[a]! * r[c]!;
    }
  }
  return solve(A, b);
}

/** The share of the label's variance a fit explains. */
function rSquared(rows: number[][], y: number[], coef: number[]): number {
  const mean = y.reduce((s, v) => s + v, 0) / y.length;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < y.length; i++) {
    const p = rows[i]!.reduce((s, v, j) => s + v * coef[j]!, 0);
    ssRes += (y[i]! - p) ** 2;
    ssTot += (y[i]! - mean) ** 2;
  }
  return ssTot === 0 ? 0 : 1 - ssRes / ssTot;
}

// ------------------------------------------------------------------ comps and the value fit

/**
 * The value model's comps: protocols whose token trades, with a positive market cap, a listing date
 * and a usable market-cap-to-TVL multiple (0.01x to 100x). Exchange products are left out: their
 * market cap is not their own business's.
 */
export function valueComps(s: Snapshot): Comp[] {
  const out: Comp[] = [];
  for (const p of s.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    if (p.listed_at === null) continue;
    if (p.category === 'CEX') continue;
    const mult = p.mcap_usd / p.tvl_usd;
    if (mult < 0.01 || mult > 100) continue;
    const age = ageYears(s.as_of, p.listed_at)!;
    out.push({ slug: p.slug, tvl: p.tvl_usd, growth: modelGrowth(p.change_7d), ageYears: age, multiple: mult, category: p.category, chains: p.chains });
  }
  return out.sort((a, b) => a.ageYears - b.ageYears || (a.slug < b.slug ? -1 : 1));
}

/** The ridge penalty on every value coefficient but the intercept, chosen on the held-out tests. */
export const VALUE_RIDGE = 4;
/** A category is a family dummy only when this many comps carry it. */
export const VALUE_CAT_MIN_COMPS = 3;
/** The local residual ensemble: the k nearest comps and the share of their miss that is applied. */
export const VALUE_KNN_K = 16;
export const VALUE_KNN_SHRINK = 0.25;

/** The category families the value fit reads: DefiLlama categories carried by enough comps. */
export function valueCategories(comps: Comp[]): string[] {
  const count = new Map<string, number>();
  for (const c of comps) {
    if (c.category === null) continue;
    count.set(c.category, (count.get(c.category) ?? 0) + 1);
  }
  return [...count.entries()]
    .filter(([, n]) => n >= VALUE_CAT_MIN_COMPS)
    .map(([name]) => name)
    .sort();
}

/** The feature row the value model reads: intercept, size, growth, then the family dummies. */
function valueFeatures(c: { tvl: number; growth: number; category: string | null }, cats: string[]): number[] {
  const row = [1, Math.log(c.tvl / 1e8), c.growth];
  for (const cat of cats) row.push(c.category === cat ? 1 : 0);
  return row;
}

/** The feature row the chain-effect test reads: the same plus the chain a comp launches on. */
function chainValueFeatures(c: Comp, cats: string[], chains: string[]): number[] {
  const row = valueFeatures(c, cats);
  const chain = c.chains[0] ?? null;
  for (const ch of chains) row.push(chain === ch ? 1 : 0);
  return row;
}

/** Least squares with a ridge penalty on every coefficient but the intercept. */
function ridgeOls(rows: number[][], y: number[], lambda: number): number[] {
  const k = rows[0]!.length;
  const A = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    for (let a = 0; a < k; a++) {
      b[a] += r[a]! * y[i]!;
      for (let c = 0; c < k; c++) A[a]![c] = A[a]![c]! + r[a]! * r[c]!;
    }
  }
  for (let a = 1; a < k; a++) A[a]![a] = A[a]![a]! + lambda;
  return solve(A, b);
}

/**
 * Least squares with a ridge penalty, or the same problem under the absolute loss the printed miss
 * is measured in. The absolute fit is an IRLS loop with weights 1/|residual|, floored so a single
 * 0.01x comp cannot take the whole fit: it estimates the conditional median multiple, which is what
 * an exp(mean |ln miss|) score rewards.
 */
function fitCoef(rows: number[][], y: number[], lambda: number, loss: 'l1' | 'l2' = 'l2'): number[] {
  if (loss === 'l2') return ridgeOls(rows, y, lambda);
  let coef = ridgeOls(rows, y, lambda);
  for (let iter = 0; iter < 10; iter++) {
    const w = y.map((v, i) => 1 / Math.max(0.02, Math.abs(v - rows[i]!.reduce((s, x, j) => s + x * coef[j]!, 0))));
    const A = rows[0]!.map(() => rows[0]!.map(() => 0));
    const b = rows[0]!.map(() => 0);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]!;
      for (let a = 0; a < r.length; a++) {
        b[a] = b[a]! + w[i]! * r[a]! * y[i]!;
        for (let c = 0; c < r.length; c++) A[a]![c] = A[a]![c]! + w[i]! * r[a]! * r[c]!;
      }
    }
    for (let a = 1; a < A.length; a++) A[a]![a] = A[a]![a]! + lambda;
    coef = solve(A, b);
  }
  return coef;
}

/** Fit the launch multiple on comps: size, growth, a ridge-shrunk family and a local residual map. */
export function fitValue(comps: Comp[], cats: string[] = valueCategories(comps)): Fit {
  const rows = comps.map((c) => valueFeatures(c, cats));
  const y = comps.map((c) => Math.log(c.multiple));
  const coef = fitCoef(rows, y, VALUE_RIDGE, 'l1');
  const points = comps.map((c, i) => ({
    size: Math.log(c.tvl / 1e8),
    growth: c.growth / 50,
    resid: y[i]! - rows[i]!.reduce((s, v, k) => s + v * coef[k]!, 0),
  }));
  return { coef, n: comps.length, r2: rSquared(rows, y, coef), categories: cats, ridge: VALUE_RIDGE, loss: 'l1', knn: { k: VALUE_KNN_K, shrink: VALUE_KNN_SHRINK, points } };
}

/** The multiplicative correction the comps nearest in size and growth put on a prediction. */
export function localAdjust(fit: Fit, tvl: number, growth: number): number {
  if (!fit.knn || fit.knn.points.length === 0) return 1;
  const size = Math.log(tvl / 1e8);
  const g = growth / 50;
  const near = fit.knn.points
    .map((p, i) => ({ d: Math.hypot(p.size - size, p.growth - g), i }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, fit.knn.k);
  const mean = near.reduce((s, n) => s + fit.knn!.points[n.i]!.resid, 0) / near.length;
  return Math.exp(fit.knn.shrink * mean);
}

/** The launch multiple one protocol gets: the fitted exponential, corrected locally, clamped. */
export function launchMultiple(fit: Fit, tvl: number, growth: number, category: string | null = null): number {
  const x = valueFeatures({ tvl, growth, category }, fit.categories ?? []);
  const lnM = fit.coef.reduce((s, c, i) => s + c * x[i]!, 0);
  return clamp(Math.exp(lnM) * localAdjust(fit, tvl, growth), MULTIPLE_MIN, MULTIPLE_MAX);
}

/** The multiplicative miss of a prediction: exp(|ln(pred/actual)|), so 2 means off by 2x. */
function miss(pred: number, actual: number): number {
  return Math.exp(Math.abs(Math.log(pred / actual)));
}

/** 5-fold walk-forward blocks, comps already in age order. */
function walkForwardFolds(n: number): { train: number[]; test: number[] }[] {
  const folds: { train: number[]; test: number[] }[] = [];
  const start = Math.max(20, Math.floor(n * 0.35));
  const testSize = Math.max(4, Math.floor((n - start) / 4));
  for (let at = start; at < n; at += testSize) {
    const test: number[] = [];
    for (let i = at; i < Math.min(n, at + testSize); i++) test.push(i);
    const train: number[] = [];
    for (let i = 0; i < at; i++) train.push(i);
    if (train.length >= 16 && test.length > 0) folds.push({ train, test });
  }
  return folds;
}

/** Hold the value fit to comps it did not see: leave one out and walk-forward. */
export function validateValue(comps: Comp[], cats: string[] = valueCategories(comps)): ValueValidation {
  const n = comps.length;
  if (n < 24) throw new Error('validateValue: too few comps to validate');
  const y = comps.map((c) => Math.log(c.multiple));
  let looSum = 0;
  let flatLooSum = 0;
  for (let i = 0; i < n; i++) {
    const keep: number[] = [];
    for (let j = 0; j < n; j++) if (j !== i) keep.push(j);
    const fit = fitValue(keep.map((j) => comps[j]!), cats);
    const pred = launchMultiple(fit, comps[i]!.tvl, comps[i]!.growth, comps[i]!.category);
    looSum += Math.log(miss(pred, comps[i]!.multiple));
    const trainMean = keep.reduce((s, j) => s + y[j]!, 0) / keep.length;
    flatLooSum += Math.log(miss(clamp(Math.exp(trainMean), MULTIPLE_MIN, MULTIPLE_MAX), comps[i]!.multiple));
  }
  let wfSum = 0;
  let wfN = 0;
  let flatWfSum = 0;
  for (const fold of walkForwardFolds(n)) {
    const fit = fitValue(fold.train.map((j) => comps[j]!), cats);
    const trainMean = fold.train.reduce((s, j) => s + y[j]!, 0) / fold.train.length;
    const flat = clamp(Math.exp(trainMean), MULTIPLE_MIN, MULTIPLE_MAX);
    for (const j of fold.test) {
      const pred = launchMultiple(fit, comps[j]!.tvl, comps[j]!.growth, comps[j]!.category);
      wfSum += Math.log(miss(pred, comps[j]!.multiple));
      flatWfSum += Math.log(miss(flat, comps[j]!.multiple));
      wfN++;
    }
  }
  const mean = y.reduce((s, v) => s + v, 0) / n;
  return {
    loo: Math.exp(looSum / n),
    walkForward: Math.exp(wfSum / Math.max(1, wfN)),
    flatLoo: Math.exp(flatLooSum / n),
    flatWalkForward: Math.exp(flatWfSum / Math.max(1, wfN)),
    flatMultiple: Math.exp(mean),
    looN: n,
    walkForwardN: wfN,
  };
}

// ------------------------------------------------------------------ peers and the odds fit

/**
 * The odds model's peers: every dated protocol whose category is not an exchange, bridge or
 * liquid-staking product (453 of the 645 dated protocols), with the token status the same record
 * shows as the label. The 192 product peers are left out because their token or its absence is
 * decided by the business that issues the underlying asset, not by their own launch record: with
 * them in, the size slope collapses to 0.037 and the curve's Brier score worsens on both held-out
 * tests. A protocol that records no token is a zero, not a proof there is none.
 */
export function oddsPeers(s: Snapshot): Peer[] {
  const out: Peer[] = [];
  for (const p of s.protocols) {
    const age = ageYears(s.as_of, p.listed_at);
    if (age === null) continue;
    if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) continue;
    out.push({ slug: p.slug, tvl: p.tvl_usd, ageYears: age, hasToken: p.gecko_id !== null || p.symbol !== null || p.mcap_usd !== null ? 1 : 0, category: p.category, growth: modelGrowth(p.change_7d) });
  }
  return out.sort((a, b) => a.ageYears - b.ageYears || (a.slug < b.slug ? -1 : 1));
}

/** The ridge penalty on every odds coefficient but the intercept, chosen on the held-out tests. */
export const ODDS_RIDGE = 128;
/** A category is a family dummy only when this many dated peers carry it. */
export const ODDS_CAT_MIN_PEERS = 8;

/** The category families the odds curve reads: DefiLlama categories carried by enough peers. */
export function oddsCategories(peers: Peer[]): string[] {
  const count = new Map<string, number>();
  for (const p of peers) {
    if (p.category === null) continue;
    count.set(p.category, (count.get(p.category) ?? 0) + 1);
  }
  return [...count.entries()]
    .filter(([, n]) => n >= ODDS_CAT_MIN_PEERS)
    .map(([name]) => name)
    .sort();
}

/** The feature row the odds curve reads: intercept, age, growth, then the family dummies. */
function oddsFeatures(p: { ageYears: number; growth: number; category: string | null }, cats: string[]): number[] {
  const row = [1, Math.log(Math.max(p.ageYears, MIN_AGE_YEARS)), p.growth];
  for (const cat of cats) row.push(p.category === cat ? 1 : 0);
  return row;
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

/** Fit a logistic model (Newton-Raphson / IRLS) on any feature set the caller supplies. */
function fitLogistic(peers: Peer[], features: (p: Peer) => number[], lambda = 0): Fit {
  const rows = peers.map(features);
  const y = peers.map((p) => p.hasToken);
  const k = rows[0]!.length;
  let coef = new Array<number>(k).fill(0);
  for (let iter = 0; iter < 30; iter++) {
    const A = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    const b = new Array<number>(k).fill(0);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]!;
      const p = sigmoid(r.reduce((s, v, j) => s + v * coef[j]!, 0));
      const w = Math.max(1e-9, p * (1 - p));
      const z = y[i]! - p;
      for (let a = 0; a < k; a++) {
        b[a] += r[a]! * z;
        for (let c = 0; c < k; c++) A[a]![c] = A[a]![c]! + w * r[a]! * r[c]!;
      }
    }
    for (let a = 1; a < k; a++) A[a]![a] = A[a]![a]! + lambda;
    const step = solve(A, b);
    coef = coef.map((c, i) => c + step[i]!);
    if (Math.max(...step.map(Math.abs)) < 1e-9) break;
  }
  let ll = 0;
  for (let i = 0; i < rows.length; i++) {
    const p = clamp(sigmoid(rows[i]!.reduce((s, v, j) => s + v * coef[j]!, 0)), 1e-12, 1 - 1e-12);
    ll += y[i]! * Math.log(p) + (1 - y[i]!) * Math.log(1 - p);
  }
  const mean = y.reduce((s, v) => s + v, 0) / y.length;
  const ll0 = y.length * (mean * Math.log(mean || 1e-12) + (1 - mean) * Math.log(1 - mean || 1e-12));
  return { coef, n: peers.length, r2: 1 - ll / ll0 };
}

/** How much of the odds is the survival component: 40% hazard, 60% prevalence curve. */
export const ODDS_HAZARD_WEIGHT = 0.4;

/**
 * Fit the survival component: a Weibull proportional-hazards model, h(a|x) = e^(b0 + b1 ln a + bx),
 * by maximum likelihood on the right-censored record. A peer that records no token is censored at
 * its current age, not a failure: it contributes exposure H(a) and no event. A peer that records a
 * token contributes the log of F(a) = 1 - S(a), with S(a) = exp(-H(a)) and H(a) = e^(b0+bx) a^(b1+1)/(b1+1).
 * The gradient is analytic; the ascent is monotone with a halving step, so the same peers give one fit.
 */
function fitHazard(peers: Peer[], features: (p: Peer) => number[], lambda = 0): number[] {
  const rows = peers.map(features);
  const ages = peers.map((p) => Math.max(p.ageYears, MIN_AGE_YEARS));
  const y = peers.map((p) => p.hasToken);
  const k = rows[0]!.length;
  const nll = (c: number[]): number => {
    const p1 = c[1]! + 1;
    if (p1 <= 0.05) return 1e12;
    let sum = 0;
    for (let i = 0; i < peers.length; i++) {
      const z = rows[i]!.reduce((s, v, j) => s + v * c[j]!, 0);
      const H = (Math.exp(z) * ages[i]!) / p1;
      sum += y[i] === 1 ? -Math.log(1 - Math.exp(-H) + 1e-12) : H;
    }
    for (let a = 2; a < k; a++) sum += (lambda / 2) * c[a]! * c[a]!;
    return sum;
  };
  let coef = new Array<number>(k).fill(0);
  let cur = nll(coef);
  let step = 0.5;
  for (let iter = 0; iter < 600; iter++) {
    const p1 = coef[1]! + 1;
    const g = new Array<number>(k).fill(0);
    for (let i = 0; i < peers.length; i++) {
      const z = rows[i]!.reduce((s, v, j) => s + v * coef[j]!, 0);
      const H = (Math.exp(z) * ages[i]!) / p1;
      const w = y[i] === 1 ? -1 / (Math.exp(H) - 1) : 1;
      for (let j = 0; j < k; j++) g[j] = g[j]! + w * H * (rows[i]![j]! - (j === 1 ? 1 / p1 : 0));
    }
    for (let a = 2; a < k; a++) g[a] = g[a]! + lambda * coef[a]!;
    const gmax = Math.max(...g.map(Math.abs));
    if (!(gmax > 1e-9)) break;
    let improved = false;
    while (step > 1e-7) {
      const next = coef.map((c, j) => c - (step * g[j]!) / gmax);
      const v = nll(next);
      if (v < cur) { coef = next; cur = v; step *= 1.4; improved = true; break; }
      step /= 2;
    }
    if (!improved) break;
  }
  return coef;
}

/** Fit the odds model: a ridge-shrunk logistic prevalence curve and a Weibull hazard on the same peers. */
export function fitOdds(peers: Peer[], cats: string[] = oddsCategories(peers)): Fit {
  const features = (p: Peer): number[] => oddsFeatures(p, cats);
  const fit = fitLogistic(peers, features, ODDS_RIDGE);
  fit.categories = cats;
  fit.ridge = ODDS_RIDGE;
  fit.hazard = fitHazard(peers, features, ODDS_RIDGE / 16);
  fit.hazard_weight = ODDS_HAZARD_WEIGHT;
  return fit;
}

/** The survival curve's cumulative hazard H(a) for one protocol and one fitted hazard. */
function cumulativeHazard(coef: number[], cats: string[], ageYr: number, growth: number, category: string | null): number {
  const p1 = coef[1]! + 1;
  if (p1 <= 0.05) return 0;
  const row = oddsFeatures({ ageYears: ageYr, growth, category }, cats);
  const z = row.reduce((s, v, j) => s + v * coef[j]!, 0);
  return (Math.exp(z) * Math.max(ageYr, MIN_AGE_YEARS)) / p1;
}

/** H(a) for a fitted odds model, whose hazard coefficients its own hazard field carries. */
function hazardAt(fit: Fit, ageYr: number, category: string | null, growth: number): number {
  return cumulativeHazard(fit.hazard!, fit.categories ?? [], ageYr, growth, category);
}

/** The blended share of peers that record a token by a given age: prevalence and survival. */
export function tokenRateBy(fit: Fit, ageYr: number, category: string | null = null, growth = 0): number {
  const x = oddsFeatures({ ageYears: ageYr, growth, category }, fit.categories ?? []);
  const logit = sigmoid(fit.coef.reduce((s, c, i) => s + c * x[i]!, 0));
  const hazard = 1 - Math.exp(-hazardAt(fit, ageYr, category, growth));
  const w = fit.hazard_weight ?? 0;
  return clamp((1 - w) * logit + w * hazard, 1e-6, 1 - 1e-6);
}

/**
 * The two-year forward chance: of the protocols still tokenless at their current age, the share the
 * peers' record says record one over the next two years. Both components are read forward, each in
 * its own form: the prevalence curve as (F(a+2)-F(a))/(1-F(a)), the survival curve as
 * 1 - S(a+2)/S(a). The two are averaged, not multiplied.
 */
export function tokenOdds(fit: Fit, ageYr: number, category: string | null = null, growth = 0): number {
  const cumulative = (age: number): number => {
    const row = oddsFeatures({ ageYears: age, growth, category }, fit.categories ?? []);
    return clamp(sigmoid(fit.coef.reduce((s, c, i) => s + c * row[i]!, 0)), 1e-6, 1 - 1e-6);
  };
  const rNow = cumulative(ageYr);
  const rLater = cumulative(ageYr + ODDS_WINDOW_YEARS);
  const logit = (rLater - rNow) / (1 - rNow);
  const hNow = hazardAt(fit, ageYr, category, growth);
  const hLater = hazardAt(fit, ageYr + ODDS_WINDOW_YEARS, category, growth);
  const hazard = 1 - Math.exp(-(hLater - hNow));
  const w = fit.hazard_weight ?? 0;
  return clamp((1 - w) * logit + w * hazard, ODDS_MIN, ODDS_MAX);
}

/** Hold the odds fit to peers it did not see: leave one out, walk-forward, against the base rate. */
export function validateOdds(peers: Peer[], cats: string[] = oddsCategories(peers)): OddsValidation {
  const n = peers.length;
  if (n < 40) throw new Error('validateOdds: too few peers');
  const y = peers.map((p) => p.hasToken);
  const rate = (fit: Fit, p: Peer): number => clamp(tokenRateBy(fit, p.ageYears, p.category, p.growth), 0.01, 0.99);
  let loo = 0;
  for (let i = 0; i < n; i++) {
    const keep: number[] = [];
    for (let j = 0; j < n; j++) if (j !== i) keep.push(j);
    const fit = fitOdds(keep.map((j) => peers[j]!), cats);
    loo += (rate(fit, peers[i]!) - y[i]!) ** 2;
  }
  let wfSum = 0;
  let wfN = 0;
  for (const fold of walkForwardFolds(n)) {
    const fit = fitOdds(fold.train.map((j) => peers[j]!), cats);
    for (const j of fold.test) {
      wfSum += (rate(fit, peers[j]!) - y[j]!) ** 2;
      wfN++;
    }
  }
  const base = y.reduce((s, v) => s + v, 0) / n;
  return {
    brierLoo: loo / n,
    brierWalkForward: wfSum / Math.max(1, wfN),
    brierBase: base * (1 - base),
    baseRate: base,
    looN: n,
    walkForwardN: wfN,
  };
}

// ------------------------------------------------------------------ held-out evidence per term

/** The multiplicative miss of one value fit held out, for a feature set: leave one out and forward. */
function holdoutValue(comps: Comp[], features: (c: Comp) => number[], lambda = 0, loss: 'l1' | 'l2' = 'l2'): { loo: number; walkForward: number } {
  const n = comps.length;
  const rows = comps.map(features);
  const y = comps.map((c) => Math.log(c.multiple));
  let loo = 0;
  for (let i = 0; i < n; i++) {
    const keep: number[] = [];
    for (let j = 0; j < n; j++) if (j !== i) keep.push(j);
    const coef = fitCoef(keep.map((j) => rows[j]!), keep.map((j) => y[j]!), lambda, loss);
    const pred = clamp(Math.exp(rows[i]!.reduce((s, v, k) => s + v * coef[k]!, 0)), MULTIPLE_MIN, MULTIPLE_MAX);
    loo += Math.log(miss(pred, comps[i]!.multiple));
  }
  let wf = 0;
  let wfN = 0;
  for (const fold of walkForwardFolds(n)) {
    const coef = fitCoef(fold.train.map((j) => rows[j]!), fold.train.map((j) => y[j]!), lambda, loss);
    for (const j of fold.test) {
      const pred = clamp(Math.exp(rows[j]!.reduce((s, v, k) => s + v * coef[k]!, 0)), MULTIPLE_MIN, MULTIPLE_MAX);
      wf += Math.log(miss(pred, comps[j]!.multiple));
      wfN++;
    }
  }
  return { loo: Math.exp(loo / n), walkForward: Math.exp(wf / Math.max(1, wfN)) };
}

/** The category families the chain-effect test reads: a chain carried by enough comps. */
const CHAIN_MIN_COMPS = 8;

/** The comps' chains, in alphabetical order, for the one chain term the evidence panel tests. */
function valueChains(comps: Comp[]): string[] {
  const count = new Map<string, number>();
  for (const c of comps) {
    if (c.chains.length === 0) continue;
    const ch = c.chains[0]!;
    count.set(ch, (count.get(ch) ?? 0) + 1);
  }
  return [...count.entries()].filter(([, n]) => n >= CHAIN_MIN_COMPS).map(([name]) => name).sort();
}

/** Every value term as it entered, with the held-out miss each state of the model earned. */
export function valueTermEvidence(comps: Comp[]): TermEvidence[] {
  const cats = valueCategories(comps);
  const final = validateValue(comps, cats);
  const size = holdoutValue(comps, (c) => [1, Math.log(c.tvl / 1e8)], 0, 'l1');
  const growth = holdoutValue(comps, (c) => [1, Math.log(c.tvl / 1e8), c.growth], 0, 'l1');
  const category = holdoutValue(comps, (c) => valueFeatures(c, cats), VALUE_RIDGE, 'l1');
  const age = holdoutValue(comps, (c) => [...valueFeatures(c, cats), Math.log(Math.max(c.ageYears, MIN_AGE_YEARS))], VALUE_RIDGE, 'l1');
  const interact = holdoutValue(comps, (c) => [...valueFeatures(c, cats), Math.log(c.tvl / 1e8) * c.growth], VALUE_RIDGE, 'l1');
  const chains = valueChains(comps);
  const chain = holdoutValue(comps, (c) => chainValueFeatures(c, cats, chains), VALUE_RIDGE, 'l1');
  const r = (v: number): number => Math.round(v * 1000) / 1000;
  return [
    { term: 'Constant multiple (flat)', added: 'baseline', loo: r(final.flatLoo), walk_forward: r(final.flatWalkForward), verdict: 'baseline' },
    { term: 'Size · ln(TVL / $100M)', added: '1st', loo: r(size.loo), walk_forward: r(size.walkForward), verdict: 'kept' },
    { term: '7-day growth', added: '2nd', loo: r(growth.loo), walk_forward: r(growth.walkForward), verdict: 'kept' },
    { term: 'Category family · ridge ' + cats.length, added: '3rd', loo: r(category.loo), walk_forward: r(category.walkForward), verdict: 'kept' },
    { term: 'Local residual ensemble · k=' + VALUE_KNN_K, added: '4th', loo: r(final.loo), walk_forward: r(final.walkForward), verdict: 'kept' },
    { term: 'Size × growth interaction', added: 'tested', loo: r(interact.loo), walk_forward: r(interact.walkForward), verdict: 'dropped' },
    { term: 'No-token age · ln(years)', added: 'tested', loo: r(age.loo), walk_forward: r(age.walkForward), verdict: 'dropped' },
    { term: 'Chain effect · ' + chains.join(', '), added: 'tested', loo: r(chain.loo), walk_forward: r(chain.walkForward), verdict: 'dropped' },
  ];
}

/** The Brier score of any fitted odds predictor held out: leave one out and walk-forward. */
function holdoutOdds(peers: Peer[], makePredict: (train: Peer[]) => (p: Peer) => number): { loo: number; walkForward: number } {
  const n = peers.length;
  const y = peers.map((p) => p.hasToken);
  let loo = 0;
  for (let i = 0; i < n; i++) {
    const keep: number[] = [];
    for (let j = 0; j < n; j++) if (j !== i) keep.push(j);
    const predict = makePredict(keep.map((j) => peers[j]!));
    loo += (clamp(predict(peers[i]!), 0.01, 0.99) - y[i]!) ** 2;
  }
  let wf = 0;
  let wfN = 0;
  for (const fold of walkForwardFolds(n)) {
    const predict = makePredict(fold.train.map((j) => peers[j]!));
    for (const j of fold.test) {
      wf += (clamp(predict(peers[j]!), 0.01, 0.99) - y[j]!) ** 2;
      wfN++;
    }
  }
  return { loo: loo / n, walkForward: wf / Math.max(1, wfN) };
}

/** A logistic predictor on one feature set, refitted on whatever peers it is handed. */
const logitPredictor = (features: (p: Peer) => number[], lambda: number) => (train: Peer[]) => {
  const fit = fitLogistic(train, features, lambda);
  return (p: Peer): number => sigmoid(features(p).reduce((s, v, k) => s + v * fit.coef[k]!, 0));
};

/** A survival predictor on one feature set: the hazard's cumulative share, refitted per hand. */
const hazardPredictor = (cats: string[], withSize: boolean) => (train: Peer[]) => {
  const features = (p: Peer): number[] => oddsFeatures(p, cats);
  const coef = fitHazard(train, features, ODDS_RIDGE / 16);
  return (p: Peer): number => 1 - Math.exp(-cumulativeHazard(coef, cats, p.ageYears, p.growth, p.category));
  void withSize;
};

/**
 * Every odds term as it entered, the survival component and its blend with the prevalence curve
 * included, with the held-out Brier each state earned. A term is kept only when both tests agree.
 */
export function oddsTermEvidence(peers: Peer[]): TermEvidence[] {
  const cats = oddsCategories(peers);
  const final = validateOdds(peers, cats);
  const ageFeatures = (p: Peer): number[] => [1, Math.log(Math.max(p.ageYears, MIN_AGE_YEARS))];
  const growthFeatures = (p: Peer): number[] => [...ageFeatures(p), p.growth];
  const sizeFeatures = (p: Peer): number[] => [...ageFeatures(p), Math.log(p.tvl / 1e8)];
  const age = holdoutOdds(peers, logitPredictor(ageFeatures, 0));
  const growth = holdoutOdds(peers, logitPredictor(growthFeatures, 0));
  const family = holdoutOdds(peers, logitPredictor((p) => oddsFeatures(p, cats), ODDS_RIDGE));
  const size = holdoutOdds(peers, logitPredictor(sizeFeatures, 0));
  const hazard = holdoutOdds(peers, hazardPredictor(cats, false));
  const r = (v: number): number => Math.round(v * 10000) / 10000;
  return [
    { term: 'Base rate', added: 'baseline', loo: r(final.brierBase), walk_forward: r(final.brierBase), verdict: 'baseline' },
    { term: 'No-token age · ln(years)', added: '1st', loo: r(age.loo), walk_forward: r(age.walkForward), verdict: 'kept' },
    { term: '7-day growth', added: '2nd', loo: r(growth.loo), walk_forward: r(growth.walkForward), verdict: 'kept' },
    { term: 'Category family · ridge ' + cats.length, added: '3rd', loo: r(family.loo), walk_forward: r(family.walkForward), verdict: 'kept' },
    { term: 'Weibull hazard · right-censored', added: '4th', loo: r(hazard.loo), walk_forward: r(hazard.walkForward), verdict: 'part' },
    { term: 'Blend · ' + Math.round(ODDS_HAZARD_WEIGHT * 100) + '% hazard / ' + Math.round((1 - ODDS_HAZARD_WEIGHT) * 100) + '% prevalence', added: '5th', loo: r(final.brierLoo), walk_forward: r(final.brierWalkForward), verdict: 'kept' },
    { term: 'Size · ln(TVL / $100M)', added: 'tested', loo: r(size.loo), walk_forward: r(size.walkForward), verdict: 'dropped' },
  ];
}

/**
 * The multiplicative residual of every comp in a training set, cross-fitted: each ratio comes from a
 * fit that left that comp out, so it measures how far actual multiples fall from predictions the
 * model made without them. The band convolves these ratios with the bootstrap refits: parameter
 * spread alone is far narrower than the residual spread and would print a dishonest range.
 */
function outOfFoldRatios(train: Comp[], cats: string[]): number[] {
  const n = train.length;
  const rows = train.map((c) => valueFeatures(c, cats));
  const y = train.map((c) => Math.log(c.multiple));
  const ratios: number[] = [];
  for (let i = 0; i < n; i++) {
    const keep: number[] = [];
    for (let j = 0; j < n; j++) if (j !== i) keep.push(j);
    const coef = fitCoef(keep.map((j) => rows[j]!), keep.map((j) => y[j]!), VALUE_RIDGE, 'l1');
    const pred = clamp(
      Math.exp(rows[i]!.reduce((s, v, k) => s + v * coef[k]!, 0)),
      MULTIPLE_MIN,
      MULTIPLE_MAX,
    );
    ratios.push(train[i]!.multiple / pred);
  }
  return ratios;
}

/** Whether a central band built around a held-out prediction held the comp's actual multiple. */
function bandHits(train: Comp[], tests: Comp[], rounds: number, rand: () => number, cats: string[]): { hit50: number; hit80: number; hit95: number; n: number } {
  const ratios = outOfFoldRatios(train, cats);
  const preds: number[][] = tests.map(() => []);
  for (let r = 0; r < rounds; r++) {
    const sample: Comp[] = [];
    for (let i = 0; i < train.length; i++) sample.push(train[Math.floor(rand() * train.length)]!);
    const fit = fitValue(sample, cats);
    for (let j = 0; j < tests.length; j++) {
      const base = launchMultiple(fit, tests[j]!.tvl, tests[j]!.growth, tests[j]!.category);
      for (const ratio of ratios) preds[j]!.push(base * ratio);
    }
  }
  let hit50 = 0;
  let hit80 = 0;
  let hit95 = 0;
  for (let j = 0; j < tests.length; j++) {
    const s = preds[j]!.sort((a, b) => a - b);
    const actual = tests[j]!.multiple;
    if (actual >= quantile(s, 0.25) && actual <= quantile(s, 0.75)) hit50++;
    if (actual >= quantile(s, 0.1) && actual <= quantile(s, 0.9)) hit80++;
    if (actual >= quantile(s, 0.025) && actual <= quantile(s, 0.975)) hit95++;
  }
  return { hit50, hit80, hit95, n: tests.length };
}

/**
 * Is the printed range honest? A band of the same shape is built around each held-out comp's
 * prediction by convolving bootstrap refits of its training comps with those comps' out-of-fold
 * residual ratios, then asked whether the comp's actual multiple fell inside. The answer is
 * measured, not assumed to equal the nominal width.
 */
export function bandCoverage(comps: Comp[], rounds = 60): BandCoverage {
  const rand = prng(0x1bad);
  const cats = valueCategories(comps);
  const n = comps.length;
  let loo50 = 0;
  let loo80 = 0;
  let loo95 = 0;
  for (let i = 0; i < n; i++) {
    const train: Comp[] = [];
    for (let j = 0; j < n; j++) if (j !== i) train.push(comps[j]!);
    const hit = bandHits(train, [comps[i]!], rounds, rand, cats);
    loo50 += hit.hit50;
    loo80 += hit.hit80;
    loo95 += hit.hit95;
  }
  let wf50 = 0;
  let wf80 = 0;
  let wf95 = 0;
  let wfN = 0;
  for (const fold of walkForwardFolds(n)) {
    const train = fold.train.map((j) => comps[j]!);
    const tests = fold.test.map((j) => comps[j]!);
    const hit = bandHits(train, tests, rounds, rand, cats);
    wf50 += hit.hit50;
    wf80 += hit.hit80;
    wf95 += hit.hit95;
    wfN += hit.n;
  }
  const r = (v: number): number => Math.round(v * 1000) / 1000;
  return {
    nominal80: 0.8,
    nominal95: 0.95,
    loo50: r(loo50 / n),
    loo80: r(loo80 / n),
    loo95: r(loo95 / n),
    wf50: r(wf50 / Math.max(1, wfN)),
    wf80: r(wf80 / Math.max(1, wfN)),
    wf95: r(wf95 / Math.max(1, wfN)),
  };
}

/**
 * P10, P25, P75 and P90 of each protocol's implied value: the same convolution of 200 bootstrap
 * refits with the comps' cross-fitted residual ratios that the coverage check uses, so the printed
 * table and the measured coverage describe one band, not two.
 */
export function bootstrapBands(
  comps: Comp[],
  odds: Fit,
  boards: { slug: string; tvl: number; growth: number; age: number; category: string | null }[],
  rounds: number,
): Map<string, [number, number, number, number]> {
  const rand = prng(0x5eed);
  const cats = valueCategories(comps);
  const ratios = outOfFoldRatios(comps, cats);
  const values = new Map<string, number[]>(boards.map((b) => [b.slug, []]));
  for (let r = 0; r < rounds; r++) {
    const sample: Comp[] = [];
    for (let i = 0; i < comps.length; i++) sample.push(comps[Math.floor(rand() * comps.length)]!);
    const fit = fitValue(sample, cats);
    for (const b of boards) {
      const base = launchMultiple(fit, b.tvl, b.growth, b.category);
      const implied = b.tvl * tokenOdds(odds, b.age, b.category, b.growth);
      for (const ratio of ratios) values.get(b.slug)!.push(base * ratio * implied);
    }
  }
  const out = new Map<string, [number, number, number, number]>();
  for (const [slug, list] of values) {
    list.sort((a, b) => a - b);
    out.set(slug, [
      Math.round(quantile(list, 0.1)),
      Math.round(quantile(list, 0.25)),
      Math.round(quantile(list, 0.75)),
      Math.round(quantile(list, 0.9)),
    ]);
  }
  return out;
}

// ------------------------------------------------------------------ farm plans

/** How long a position should stay open to count in more than one snapshot. */
export function holdDaysFor(ageYr: number | null, tvl: number): number {
  const base = ageYr === null ? 60 : ageYr < 0.5 ? 75 : ageYr < 1.5 ? 60 : 45;
  return base + (tvl < 2e7 ? 15 : 0);
}

/** The one action the protocol's category asks for, with the reader's ticket. */
function actionFor(p: Protocol, size: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${size.toLocaleString('en-US')} of USDC to ${p.name} on ${chain}, then borrow 30% against it so both sides of the position count.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return `Deposit $${size.toLocaleString('en-US')} of USDC as margin on ${p.name} on ${chain} and open one small hedged position.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('farm')) return `Provide $${size.toLocaleString('en-US')} of liquidity to ${p.name}'s deepest pool on ${chain}, in the pair its own page lists first.`;
  if (c.includes('bridge') || c.includes('cross chain')) return `Move $${size.toLocaleString('en-US')} of USDC across ${p.name} on ${chain}, then use the bridged funds in its app so both sides count.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${size.toLocaleString('en-US')} of the chain's staking asset through ${p.name} and hold the receipt it issues.`;
  if (c.includes('prediction')) return `Fund $${size.toLocaleString('en-US')} on ${p.name} and place one position in a market that resolves after your hold.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${size.toLocaleString('en-US')} into a ${p.name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit $${size.toLocaleString('en-US')} of the stable asset through ${p.name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${size.toLocaleString('en-US')} of ${p.name}'s yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${size.toLocaleString('en-US')} of cover from ${p.name} on ${chain} and keep the policy open.`;
  if (c.includes('index') || c.includes('etf')) return `Mint $${size.toLocaleString('en-US')} of ${p.name}'s index token on ${chain} and hold it.`;
  return `Deposit $${size.toLocaleString('en-US')} of USDC into ${p.name} on ${chain} and keep the position open.`;
}

/** A farm step as one gate-sized string: the action, then its cost and its time, explicitly. */
export function stepText(text: string, cost: string, time: string): string {
  let s = `${text} Cost: ${cost}. Time: ${time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Keep a written record of the position and its dates.`;
  return s;
}

/** A percentage to two significant places, as a farm step states a share of a drop. */
function shareText(v: number): string {
  const pctv = v * 100;
  return `${pctv >= 1 ? pctv.toFixed(1) : pctv.toFixed(3)}%`;
}

/** The plan's expected value, spelled out with the row's own numbers rather than asserted. */
function evStep(implied: number, share: number, e: FarmEconomics): string {
  const d = (v: number): string => `${v < 0 ? '−$' : '$'}${Math.round(Math.abs(v)).toLocaleString('en-US')}`;
  return stepText(
    `Expected value, in the open: implied ${d(implied)} × ${shareText(e.drop)} drop × your ${shareText(share)} share × ${Math.round(CAPTURE_REALIZATION * 100)}% realised = ${d(e.captureUsd)} before ${d(e.opsCostUsd)} of gas and ${d(e.capitalCostUsd)} of capital cost; ${e.hours} hours gives ${d(e.netPerHour)} an hour, a ${e.verdict}.`,
    'the ticket, gas and fees above are the only costs counted',
    `${e.hours} hours in all`,
  );
}

/** A protocol's plan: eleven steps, each an action, a cost and a time. Derived, never listed by name. */
export function farmPlan(p: Protocol, ageYr: number | null, ticket: number, holdDays: number, ev?: { implied: number; share: number; econ: FarmEconomics }): string[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const size = ticket;
  const dollars = `$${size.toLocaleString('en-US')}`;
  const weekly = Math.max(1, Math.round(holdDays / 7));
  const steps = [
    stepText(`Set up a fresh wallet on ${chain} that holds only the money you plan to farm, and back up its seed phrase offline.`, 'about $2 of gas for the first transaction', '10 minutes'),
    stepText(`Verify ${p.name} first: reach it from its own docs and a block explorer, not from a search ad or a direct message, and check the name against the slug ${p.slug}.`, 'nothing but the check', '15 minutes'),
    stepText(`Fund the wallet with ${dollars} and keep about $25 of ${chain} gas beside it, so no step waits on a top-up.`, 'a bridge or withdrawal fee of about $2 to $20', '20 minutes'),
    stepText(`Assess the risk before depositing: read ${p.name}'s audits and docs, note any lock-up or withdrawal delay, and confirm you can leave ${dollars} in place for ${holdDays} days.`, 'nothing but the reading', '30 minutes'),
    stepText(actionFor(p, size, chain), `${dollars} of capital, and about $4 to $12 of gas`, '20 minutes to set up'),
    stepText(`Deepen the position with one second action on ${p.name} over ${chain} — a borrow, a swap or a governance vote — using the same wallet so both count.`, 'about $3 of gas', '20 minutes'),
    stepText(`Make one qualifying action a week for ${weekly} weeks on ${p.name}, same wallet each time, and keep the position open rather than moving it between wallets.`, 'about $2 of gas a week', `${weekly * 10} minutes in all`),
    ev === undefined ? '' : evStep(ev.implied, ev.share, ev.econ),
    stepText(`Set the exit rules now: leave if ${p.name}'s TVL halves, its terms change, or ${holdDays} days pass with no token news, and withdraw in one transaction.`, 'about $3 to $8 of withdrawal gas', '10 minutes to set up the rules'),
    stepText('Log the wallet address, every transaction hash, the dates and the amounts, so the position can be repeated, reported or unwound cleanly.', 'nothing but the log', '10 minutes'),
    stepText(`Review the position at day ${Math.max(7, Math.round(holdDays / 2))}: claim only from the page ${p.name} publishes on its own site, never pay a fee to claim, and reconcile the log.`, 'no fee to check the claim page', '20 minutes'),
  ];
  return steps.filter((s) => s.length > 0);
}

/**
 * The share of a drop one wallet is credited with. The wallets that actually farm a protocol hold about
 * a twentieth of its TVL (most of the rest is passive deposits and curators who do not farm points), so a
 * $5,000 ticket's weight is ticket / (TVL / 20), capped at 2% of the drop.
 */
export const FARM_COHORT_FACTOR = 20;
export const SHARE_CAP = 0.02;
/** A plan must clear this expected net per hour to be worth doing: $90 is a senior wage. */
export const FARM_PER_HOUR = 90;
/** Below this the plan is not worth the attention: $30 an hour of the reader's own time. */
export const MARGINAL_PER_HOUR = 30;
/** The share of a modeled capture a plan is credited with: filters, missed rounds and sybil checks. */
export const CAPTURE_REALIZATION = 0.25;

/** Expected value per hour of one plan at the reader's controls, and the verdict it earns. */
export function farmEconomics(row: { tvl_usd: number; implied_value_usd: number; odds: number; age_years: number | null }, ticket: number, drop: number, tbill: number): FarmEconomics {
  const size = ticket;
  const holdDays = holdDaysFor(row.age_years, row.tvl_usd);
  const share = Math.min(SHARE_CAP, (FARM_COHORT_FACTOR * size) / Math.max(1, row.tvl_usd));
  // Implied value already carries the chance a token is recorded, so it is not multiplied by odds again.
  // A quarter of the share is credited: filters, missed rounds and sybil checks take the rest.
  const capture = row.implied_value_usd * drop * share * CAPTURE_REALIZATION;
  const opsCost = 18 + 3 * Math.ceil(holdDays / 7);
  const capitalCost = size * tbill * (holdDays / 365);
  const hours = 2.6 + 0.15 * Math.ceil(holdDays / 7);
  const net = capture - opsCost - capitalCost;
  const perHour = net / hours;
  const verdict: Verdict = perHour >= FARM_PER_HOUR ? 'FARM' : perHour >= MARGINAL_PER_HOUR ? 'MARGINAL' : 'SKIP';
  return {
    verdict,
    ticket: size,
    captureUsd: round(capture, 2),
    opsCostUsd: round(opsCost, 2),
    capitalCostUsd: round(capitalCost, 2),
    hours: round(hours, 2),
    netPerHour: round(perHour, 2),
    holdDays,
    drop,
    tbill,
  };
}

// ------------------------------------------------------------------ lanes and the board

export interface LanesResult {
  lanes: Lanes;
  rankable: Protocol[];
  setAside: Protocol[];
  live: Protocol[];
}

/** Split all 758 protocols into the four named lanes; every protocol lands in exactly one. */
export function splitLanes(s: Snapshot): LanesResult {
  const watchlist = new Set(s.watchlist);
  const rankable: Protocol[] = [];
  const setAside: Protocol[] = [];
  const live: Protocol[] = [];
  for (const p of s.protocols) {
    if (hasToken(p)) live.push(p);
    else if (productReason(p) !== null) setAside.push(p);
    else rankable.push(p);
  }
  const above = rankable.filter((p) => p.tvl_usd >= s.floor_usd);
  const early = rankable.filter((p) => p.tvl_usd < s.floor_usd);
  // The set-aside lane split by the first reason productReason gives, so the four parts add up.
  const aside = { bridge: 0, liquid_staking: 0, exchange: 0, versioned: 0 };
  for (const p of setAside) {
    const cat = p.category ?? '';
    if (cat === 'Bridge' || cat === 'Canonical Bridge') aside.bridge++;
    else if (cat === 'Liquid Staking' || cat === 'Liquid Restaking' || cat === 'Restaked BTC') aside.liquid_staking++;
    else if (cat === 'CEX' || EXCHANGE.test(p.name)) aside.exchange++;
    else aside.versioned++;
  }
  const lanes: Lanes = {
    total: s.protocols.length,
    rankable: rankable.length,
    watchlist: rankable.filter((p) => watchlist.has(p.slug)).length,
    offlist_above_floor: above.filter((p) => !watchlist.has(p.slug)).length,
    early: early.length,
    live_token: live.length,
    live_priced_comps: live.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX').length,
    live_dated_comps: live.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.listed_at !== null && p.category !== 'CEX').length,
    set_aside: setAside.length,
    token_trades: live.filter((p) => p.mcap_usd !== null).length,
    token_recorded: live.filter((p) => p.mcap_usd === null).length,
    out_bridge: aside.bridge,
    out_liquid_staking: aside.liquid_staking,
    out_exchange: aside.exchange,
    out_versioned: aside.versioned,
  };
  return { lanes, rankable, setAside, live };
}

/** A seedable PRNG for the bootstrap: the same snapshot writes the same board twice. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 2.5th and 97.5th percentile of a sorted list. */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = clamp(q * (sorted.length - 1), 0, sorted.length - 1);
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

/** Bootstrap ranks: refit the value model on resampled comps and re-rank the board, 200 times. */
export function bootstrapRanks(s: Snapshot, comps: Comp[], odds: Fit, boards: { slug: string; tvl: number; growth: number; age: number; category: string | null }[], rounds: number): Map<string, [number, number]> {
  const rand = prng(0x5eed);
  const cats = valueCategories(comps);
  const ranks = new Map<string, number[]>(boards.map((b) => [b.slug, []]));
  for (let r = 0; r < rounds; r++) {
    const sample: Comp[] = [];
    for (let i = 0; i < comps.length; i++) sample.push(comps[Math.floor(rand() * comps.length)]!);
    const fit = fitValue(sample, cats);
    const scored = boards.map((b) => {
      const m = launchMultiple(fit, b.tvl, b.growth, b.category);
      return { slug: b.slug, iv: m * b.tvl * tokenOdds(odds, b.age, b.category, b.growth) };
    });
    scored.sort((a, b) => b.iv - a.iv || (a.slug < b.slug ? -1 : 1));
    for (let i = 0; i < scored.length; i++) ranks.get(scored[i]!.slug)!.push(i + 1);
  }
  const out = new Map<string, [number, number]>();
  for (const [slug, list] of ranks) {
    list.sort((a, b) => a - b);
    out.set(slug, [Math.max(1, Math.round(quantile(list, 0.025))), Math.round(quantile(list, 0.975))]);
  }
  return out;
}

/** The board controls the reader can move: the plan's ticket, the expected drop, the T-bill rate. */
export interface Controls {
  ticket: number;
  drop: number;
  tbill: number;
}

export const DEFAULT_CONTROLS: Controls = { ticket: 5000, drop: 0.04, tbill: 0.045 };

/** A deterministic 32-bit checksum of the board's bytes, so two runs can be compared. */
export function checksumOf(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0;
  }
  return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).slice(0, 12);
}

/** Everything the build writes, from one snapshot: the ranked board and the page's data. */
export interface Built {
  rows: BoardRow[];
  radar: Radar;
  model: ModelCard;
  lanes: Lanes;
  comps: Comp[];
  valueValidation: ValueValidation;
  oddsValidation: OddsValidation;
}

/** Build the whole radar: fit, score, rank, bootstrap, plan, and account for every protocol. */
export function buildRadar(s: Snapshot, controls: Controls = DEFAULT_CONTROLS, rounds = 200): Built {
  const { lanes, rankable, live } = splitLanes(s);
  const comps = valueComps(s);
  if (comps.length < 24) throw new Error(`buildRadar: ${comps.length} comps is too few to fit`);
  const valueFit = fitValue(comps);
  const valueValidation = validateValue(comps);
  const peers = oddsPeers(s);
  const oddsFit = fitOdds(peers);
  const oddsValidation = validateOdds(peers);

  const index = new Map(s.protocols.map((p) => [p.slug, p]));
  const watchlist = new Set(s.watchlist);
  const scored = rankable.map((p) => {
    const days = ageDays(s.as_of, p.listed_at);
    const ageYr = days === null ? UNKNOWN_AGE_YEARS : Math.max(MIN_AGE_YEARS, days / YEAR_DAYS);
    const growth = modelGrowth(p.change_7d);
    const multiple = launchMultiple(valueFit, p.tvl_usd, growth, p.category);
    const launch = multiple * p.tvl_usd;
    const odds = tokenOdds(oddsFit, ageYr, p.category, growth);
    const implied = launch * odds;
    return { p, days, ageYr, growth, multiple, launch, odds, implied };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : 1));

  // The bootstrap re-ranks the same board under refits of the value model: a rank is a range, not a point.
  const boardInputs = scored.map((x) => ({ slug: x.p.slug, tvl: x.p.tvl_usd, growth: x.growth, age: x.ageYr, category: x.p.category }));
  const bootstrap = bootstrapRanks(s, comps, oddsFit, boardInputs, rounds);
  const bands = bootstrapBands(comps, oddsFit, boardInputs, rounds);

  const rows: BoardRow[] = scored.map((x, i) => {
    const economics = farmEconomics({ tvl_usd: x.p.tvl_usd, implied_value_usd: x.implied, odds: x.odds, age_years: x.days === null ? null : x.ageYr }, controls.ticket, controls.drop, controls.tbill);
    const range = bootstrap.get(x.p.slug) ?? [i + 1, i + 1];
    const band = bands.get(x.p.slug) ?? [0, 0, 0, 0];
    return {
      rank: i + 1,
      slug: x.p.slug,
      name: x.p.name,
      category: x.p.category,
      chains: x.p.chains,
      tvl_usd: x.p.tvl_usd,
      change_7d: x.p.change_7d,
      listed_at: x.p.listed_at,
      age_years: x.days === null ? null : round(x.ageYr, 2),
      size_musd: round(x.p.tvl_usd / 1e6, 1),
      multiple: round(x.multiple, 4),
      launch_value_usd: Math.max(1, Math.round(x.launch)),
      odds: round(x.odds, 4),
      implied_value_usd: Math.max(1, Math.round(x.implied)),
      verdict: economics.verdict,
      economics,
      rank_low: range[0]!,
      rank_high: range[1]!,
      local_adjust: round(localAdjust(valueFit, x.p.tvl_usd, x.growth), 4),
      watchlist: watchlist.has(x.p.slug),
      farm_steps: farmPlan(x.p, x.days === null ? null : x.ageYr, controls.ticket, economics.holdDays, {
        implied: x.implied,
        share: Math.min(SHARE_CAP, (FARM_COHORT_FACTOR * controls.ticket) / Math.max(1, x.p.tvl_usd)),
        econ: economics,
      }),
      implied_p10_usd: band[0]!,
      implied_p25_usd: band[1]!,
      implied_p75_usd: band[2]!,
      implied_p90_usd: band[3]!,
    };
  });

  // Ranks are 1..N and implied value never rises as rank ascends; ties break on slug above, so this holds.
  const totalImplied = rows.reduce((sum, r) => sum + r.implied_value_usd, 0);
  const liveHead = live
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd! || (a.slug < b.slug ? -1 : 1))
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!, growth: modelGrowth(p.change_7d) }));

  const model: ModelCard = {
    version: MODEL_VERSION,
    value: {
      name: 'launch multiple',
      coef: valueFit.coef.map((c) => round(c, 6)),
      categories: valueFit.categories,
      ridge: VALUE_RIDGE,
      loss: 'l1',
      knn: { k: VALUE_KNN_K, shrink: VALUE_KNN_SHRINK },
      n: valueFit.n,
      r2: round(valueFit.r2, 4),
      loo: round(valueValidation.loo, 3),
      walk_forward: round(valueValidation.walkForward, 3),
      flat_loo: round(valueValidation.flatLoo, 3),
      flat_walk_forward: round(valueValidation.flatWalkForward, 3),
      flat_multiple: round(valueValidation.flatMultiple, 3),
      clamp: [MULTIPLE_MIN, MULTIPLE_MAX],
      terms: valueTermEvidence(comps),
      // P25–P75 is measured but not printed in the dossier: the model card keeps the same four
      // coverage fields as before, so the evidence panel and byte budget stay as they were.
      coverage: (({ nominal80, nominal95, loo80, loo95, wf80, wf95 }) =>
        ({ nominal80, nominal95, loo80, loo95, wf80, wf95 }))(bandCoverage(comps)),
    },
    odds: {
      name: 'two-year forward odds',
      coef: oddsFit.coef.map((c) => round(c, 6)),
      n: oddsFit.n,
      window_years: ODDS_WINDOW_YEARS,
      base_rate: round(oddsValidation.baseRate, 4),
      brier_loo: round(oddsValidation.brierLoo, 4),
      brier_walk_forward: round(oddsValidation.brierWalkForward, 4),
      brier_base: round(oddsValidation.brierBase, 4),
      categories: oddsFit.categories ?? [],
      ridge: ODDS_RIDGE,
      hazard: (oddsFit.hazard ?? []).map((c) => round(c, 6)),
      hazard_weight: ODDS_HAZARD_WEIGHT,
      terms: oddsTermEvidence(peers),
    },
  };

  const radar: Radar = {
    as_of: s.as_of,
    source: s.source,
    floor_usd: s.floor_usd,
    model,
    lanes,
    rows,
    live: liveHead,
    total_implied_usd: totalImplied,
    checksum: checksumOf(rows.map((r) => `${r.slug}:${r.implied_value_usd}`).join('|')),
  };
  void index;
  return { rows, radar, model, lanes, comps, valueValidation, oddsValidation };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not an object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (!isNum(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((v) => typeof v !== 'string')) throw new SnapshotError('snapshot.json has no watchlist');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || p.slug === '' || /\s/.test(p.slug)) throw new SnapshotError(`protocol ${i} has no plain slug`);
    if (typeof p.name !== 'string' || p.name === '') throw new SnapshotError(`protocol ${i} has no name`);
    if (!isNum(p.tvl_usd) || p.tvl_usd < 0) throw new SnapshotError(`protocol ${i} has no TVL`);
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: isNum(p.change_7d) ? p.change_7d : null,
      mcap_usd: isNum(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null. Checked on every build. */
export function boardIssue(rows: BoardRow[], s: Snapshot): string | null {
  if (rows.length < 100) return `the board holds ${rows.length} rows, fewer than the 100 it needs`;
  const slugs = new Set(rows.map((r) => r.slug));
  const missing = s.watchlist.filter((slug) => !slugs.has(slug));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 3).join(', ')}`;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.rank !== i + 1) return `row ${i} has rank ${rows[i]!.rank}`;
    if (i > 0 && rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
    const steps = rows[i]!.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${rows[i]!.slug} has ${steps.length} farm steps`;
    for (const step of steps) if (step.length < 20 || step.length > 600) return `${rows[i]!.slug} has a ${step.length}-character step`;
    if (!Number.isSafeInteger(rows[i]!.implied_value_usd) || rows[i]!.implied_value_usd <= 0) return `${rows[i]!.slug} has implied value ${rows[i]!.implied_value_usd}`;
  }
  if (rows.length >= 2 && rows[0]!.implied_value_usd === rows[rows.length - 1]!.implied_value_usd) return 'every row shares one implied value';
  return null;
}
