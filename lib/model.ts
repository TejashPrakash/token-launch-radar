// Token radar model: fit the value of a token that does not exist yet from tokens that do.
//
// Every number below is computed from the sealed snapshot at run time. No protocol is named.
//
//   comps        live-token protocols with a market cap (the peer set), exchanges left out
//   size curve   Huber-robust fit of log10(mcap) on log10(tvl) over the comps:
//                curve(tvl) = 10^(a + b * log10(tvl))                (a, b fitted, not chosen)
//   peer factor  per category: 10^(median log-residual of the category's comps vs the curve,
//                shrunk by comp count n/(n+4)), clamped [0.3, 3.0] - a category that trades
//                rich vs the curve gets lifted, poor gets cut, thin evidence barely moves.
//                Under 3 comps the factor is held at 1.00 and the curve stands alone -
//                printed on the row, never silent.
//   if_launched  size curve x peer factor: what this protocol's size peers traded at.
//                Both ingredients are printed on every detail page so either can be checked.
//   rank ranges  120 seeded bootstrap refits of curve + factors (mulberry32, fixed seed, so
//                runs stay byte-identical): each row carries its 10-90% bootstrap rank range
//   growth       1 + 0.35 * tanh(change_7d / 40)      (damped: a hot week lifts, never doubles)
//   maturity     0.85 + 0.15 * sqrt(min(age_days,1460)/1460), unknown age counts as 365 days
//   launch nudge peer-prevalence propensity p: a 5-feature logistic fit ON the snapshot at
//                run time (smoothed category token rate, log10 TVL, age in days, chain
//                count, 7d change clipped) predicting "already has a token recorded".
//                p is a cross-sectional prevalence, NOT a launch probability - it is only
//                ever applied as the bounded nudge launch_factor = clamp(0.7 + 0.6p,
//                0.72, 1.28). Its honest held-out score is printed from fit.odds_* below.
//   implied      round(if_launched * growth * maturity * launch_factor)   <- the ranked value
//   bear / bull  implied / cv and implied * cv, log-symmetric, where cv is the size curve's
//                5-fold held-out median fold-error computed at run time from the comps -
//                every row carries that measured width instead of false precision
//
// The board ranks exactly the heuristic pre-token universe: tokenless, not an exchange, not a
// versioned pool, not a wrapped/staked product, not in a bridged-token category. 758 protocols
// account as 416 token-recorded + 144 tokenless-excluded + 198 ranked. The watchlist's 40 are
// always in; 20 protocols clear the $50M floor but are not on the watchlist (the house rule also
// drops children of traded parents, a field the sealed snapshot does not carry) - they are ranked
// and flagged, never hidden.

export interface SnapshotProtocol {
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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted curve and peer table the dashboard prints and recomputes from. */
export interface FitInfo {
  intercept: number;
  slope: number;
  comps: number;
  cv_median_fold: number;
  flat_cv_median_fold: number;
  wf_dated_median_fold: number;
  wf_dated_comps: number;
  odds_auc: number;
  odds_brier: number;
  odds_placebo_beats: number;
  odds_placebo_iters: number;
  curve_placebo_beats: number;
  curve_placebo_iters: number;
  bootstrap_iters: number;
  board_checksum: string;
  categories: { category: string; comps: number; raw_factor: number; factor: number; token_rate: number; ranked: number }[];
}

export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    fit_intercept: number;
    fit_slope: number;
    comps_multiple: number;
    curve_multiple: number;
    category_factor: number;
    cat_median_multiple: number;
    rank_lo: number;
    rank_hi: number;
    farm_alloc_usd: number;
    farm_capital_usd: number;
    farm_cost_usd: number;
    farm_hours: number;
    farm_net_per_hour: number;
    farm_verdict: string;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    launch_propensity: number;
    if_launched_usd: number;
    bear_usd: number;
    bull_usd: number;
    peer_comps: number;
    confidence: string;
    on_watchlist: boolean;
    above_floor_not_watchlist: boolean;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  on_watchlist: boolean;
  above_floor_not_watchlist: boolean;
  implied_value_usd: number;
  if_launched_usd: number;
  bear_usd: number;
  bull_usd: number;
  comps_multiple: number;
  curve_multiple: number;
  category_factor: number;
  cat_median_multiple: number;
  rank_lo: number;
  rank_hi: number;
  farm_alloc_usd: number;
  farm_capital_usd: number;
  farm_cost_usd: number;
  farm_hours: number;
  farm_net_per_hour: number;
  farm_verdict: string;
  growth_multiplier: number;
  maturity_multiplier: number;
  launch_propensity: number;
  peer_comps: number;
  confidence: string;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  fit: FitInfo;
  accounting: {
    total: number; token_recorded: number; tokenless_excluded: number; ranked: number; watchlist: number; above_floor_not_watchlist: number;
    token_priced_comps: number; token_no_cap: number;
    excluded_reasons: { reason: string; count: number }[];
    giants: { name: string; tvl_usd: number }[];
  };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED = /\b(wrapped|staked|staking)\b/i;
const EXCLUDED_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIX = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** The ranked universe: pre-token and not somebody else's traded product. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATS.has(p.category)) return false;
  if (VERSIONED.test(p.name) || WRAPPED.test(p.name)) return false;
  if (EXCHANGE_PREFIX.some((x) => p.name.startsWith(x))) return false;
  return true;
}

/** OLS on log-log points, then Huber IRLS so a few meme multiples cannot bend the curve. */
function huberFit(xs: number[], ys: number[]): { a: number; b: number } {
  const ols = (ws: number[]) => {
    const sw = ws.reduce((s, w) => s + w, 0);
    const mx = xs.reduce((s, x, i) => s + ws[i]! * x, 0) / sw;
    const my = ys.reduce((s, y, i) => s + ws[i]! * y, 0) / sw;
    let sxy = 0;
    let sxx = 0;
    for (let i = 0; i < xs.length; i++) {
      sxy += ws[i]! * (xs[i]! - mx) * (ys[i]! - my);
      sxx += ws[i]! * (xs[i]! - mx) ** 2;
    }
    const b = sxx > 0 ? sxy / sxx : 0;
    return { a: my - b * mx, b };
  };
  let { a, b } = ols(xs.map(() => 1));
  for (let it = 0; it < 30; it++) {
    const res = xs.map((x, i) => ys[i]! - (a + b * x));
    const scale = 1.4826 * median(res.map(Math.abs)) || 0.1;
    const c = 1.345 * scale;
    ({ a, b } = ols(res.map((r) => (Math.abs(r) <= c ? 1 : c / Math.abs(r)))));
  }
  return { a, b };
}

interface Scored {
  p: SnapshotProtocol;
  age: number | null;
  implied: number;
  ifLaunched: number;
  compsMultiple: number;
  curveMultiple: number;
  catFactor: number;
  catMedian: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  propensity: number;
  peerComps: number;
  confidence: string;
  rankLo: number;
  rankHi: number;
}

/** Fit the curve and peer factors once, then score every ranked protocol. */
function scoreAll(snapshot: Snapshot): { scored: Scored[]; fit: FitInfo; live: LiveRow[] } {
  const comps = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX',
  );
  const { a, b } = huberFit(
    comps.map((p) => Math.log10(p.tvl_usd)),
    comps.map((p) => Math.log10(p.mcap_usd!)),
  );
  const sizeCurve = (tvl: number): number => 10 ** (a + b * Math.log10(Math.max(tvl, 1)));

  // Held-out honesty, computed not asserted: deterministic 5-fold CV of the size curve over
  // the comps (fold = index % 5). cvFold is the pixel of truth behind every bear/bull range.
  const cvFold = (() => {
    const xs = comps.map((p) => Math.log10(p.tvl_usd));
    const ys = comps.map((p) => Math.log10(p.mcap_usd!));
    const errs: number[] = [];
    const flatErrs: number[] = [];
    for (let fold = 0; fold < 5; fold++) {
      const tx: number[] = [];
      const ty: number[] = [];
      const trainMult: number[] = [];
      comps.forEach((p, i) => {
        if (i % 5 !== fold) { tx.push(xs[i]!); ty.push(ys[i]!); trainMult.push(p.mcap_usd! / p.tvl_usd); }
      });
      const f = huberFit(tx, ty);
      const flatMult = median(trainMult);
      comps.forEach((p, i) => {
        if (i % 5 !== fold) return;
        const foldErr = (pred: number): number => Math.max(p.mcap_usd!, pred) / Math.max(1, Math.min(p.mcap_usd!, pred));
        errs.push(foldErr(10 ** (f.a + f.b * xs[i]!)));
        flatErrs.push(foldErr(flatMult * p.tvl_usd));
      });
    }
    return { cv: Math.max(1.05, median(errs)), flat: Math.max(1.05, median(flatErrs)) };
  })();

  // Temporal check, honestly scoped: fit the curve on the earliest half of the DATED comps
  // (listing date present) and measure the median fold-error on the latest half. The undated
  // comps cannot take part in a time split, and their held-out error runs higher, so this
  // number is optimistic vs the all-comp CV above - the page labels it exactly that way.
  // Curve placebo: seeded shuffles of caps across comps, refit, count |slope| reaching ours.
  const evidence = ((): { wf: number; dated: number; curveBeats: number; curveIters: number } => {
    const dated = comps
      .filter((p) => p.listed_at !== null)
      .sort((x, y) => (x.listed_at! < y.listed_at! ? -1 : x.listed_at! > y.listed_at! ? 1 : x.slug < y.slug ? -1 : 1));
    const half = Math.floor(dated.length / 2);
    const train = dated.slice(0, half);
    const test = dated.slice(half);
    const f = huberFit(train.map((p) => Math.log10(p.tvl_usd)), train.map((p) => Math.log10(p.mcap_usd!)));
    const wfFold = median(test.map((p) => {
      const pred = 10 ** (f.a + f.b * Math.log10(p.tvl_usd));
      return Math.max(p.mcap_usd!, pred) / Math.max(1, Math.min(p.mcap_usd!, pred));
    }));
    let st = 987654321 >>> 0;
    const rndP = (): number => {
      st = (st + 0x6d2b79f5) >>> 0;
      let t = st;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const xsC = comps.map((p) => Math.log10(p.tvl_usd));
    const ysC = comps.map((p) => Math.log10(p.mcap_usd!));
    let beats = 0;
    const IT = 200;
    for (let it = 0; it < IT; it++) {
      const ys = [...ysC];
      for (let i = ys.length - 1; i > 0; i--) {
        const j = Math.floor(rndP() * (i + 1));
        const tmp = ys[i]!;
        ys[i] = ys[j]!;
        ys[j] = tmp;
      }
      if (Math.abs(huberFit(xsC, ys).b) >= Math.abs(b)) beats++;
    }
    return { wf: Math.round(wfFold * 100) / 100, dated: dated.length, curveBeats: beats, curveIters: IT };
  })();

  // Category peer factor from curve residuals, shrunk by comp count: a category whose live
  // comps systematically trade above the size curve (positive median log-residual) earns a
  // lift; below the curve, a cut. Thin categories (< 3 comps) cannot move the curve - the
  // factor is held at 1.00 and the row says so.
  const residuals = new Map<string, number[]>();
  for (const p of comps) {
    const cat = p.category ?? 'Uncategorised';
    const list = residuals.get(cat) ?? [];
    list.push(Math.log10(p.mcap_usd!) - Math.log10(sizeCurve(p.tvl_usd)));
    residuals.set(cat, list);
  }
  const catFactorOf = (cat: string | null): { factor: number; rawFactor: number; n: number } => {
    const list = residuals.get(cat ?? 'Uncategorised') ?? [];
    const rawFactor = list.length > 0 ? 10 ** median(list) : 1;
    if (list.length < 3) return { factor: 1, rawFactor, n: list.length };
    const shrunk = median(list) * (list.length / (list.length + 4));
    return { factor: clamp(10 ** shrunk, 0.3, 3.0), rawFactor, n: list.length };
  };

  // Launch propensity: smoothed category token rate blended with size, deliberately mild.
  const catStats = new Map<string, { tokened: number; n: number }>();
  for (const p of snapshot.protocols) {
    const cat = p.category ?? 'Uncategorised';
    const s = catStats.get(cat) ?? { tokened: 0, n: 0 };
    if (!isPreToken(p)) s.tokened++;
    s.n++;
    catStats.set(cat, s);
  }
  // Peer-prevalence propensity: logistic model fitted on all 758 protocols at run time.
  // Predicts "a token is already recorded" from category token rate, size, age, chain
  // count and 7d change. Deterministic full-batch gradient descent on standardized
  // features, zero init, fixed iterations - two runs stay byte-identical. p is applied
  // ONLY as the bounded launch nudge clamp(0.7 + 0.6p, 0.72, 1.28); it is a prevalence
  // share, never multiplied raw into value and never called a launch probability.
  const featsOf = (p: SnapshotProtocol, catRate: number): number[] => [
    catRate,
    Math.log10(Math.max(p.tvl_usd, 1)),
    ageDays(snapshot.as_of, p.listed_at) ?? 365,
    p.chains.length,
    p.change_7d === null ? 0 : clamp(p.change_7d, -90, 200),
  ];
  const fitLogistic = (rows: { x: number[]; y: number }[], iters: number): ((x: number[]) => number) => {
    const d = rows[0]!.x.length;
    const mean = new Array<number>(d).fill(0);
    const sd = new Array<number>(d).fill(0);
    for (const r of rows) for (let j = 0; j < d; j++) mean[j]! += r.x[j]!;
    for (let j = 0; j < d; j++) mean[j]! /= rows.length;
    for (const r of rows) for (let j = 0; j < d; j++) sd[j]! += (r.x[j]! - mean[j]!) ** 2;
    for (let j = 0; j < d; j++) sd[j] = Math.sqrt(sd[j]! / rows.length) || 1;
    const w = new Array<number>(d).fill(0);
    let b0 = 0;
    const lam = 0.01;
    const lr = 0.3;
    for (let it = 0; it < iters; it++) {
      const gw = new Array<number>(d).fill(0);
      let gb = 0;
      for (const r of rows) {
        let z = b0;
        for (let j = 0; j < d; j++) z += w[j]! * ((r.x[j]! - mean[j]!) / sd[j]!);
        const e = 1 / (1 + Math.exp(-z)) - r.y;
        gb += e;
        for (let j = 0; j < d; j++) gw[j]! += e * ((r.x[j]! - mean[j]!) / sd[j]!);
      }
      for (let j = 0; j < d; j++) w[j]! -= lr * (gw[j]! / rows.length + lam * w[j]!);
      b0 -= lr * (gb / rows.length);
    }
    return (x: number[]): number => {
      let z = b0;
      for (let j = 0; j < d; j++) z += w[j]! * ((x[j]! - mean[j]!) / sd[j]!);
      return 1 / (1 + Math.exp(-z));
    };
  };
  const ratesOf = (protos: SnapshotProtocol[]): Map<string, number> => {
    const m = new Map<string, { t: number; n: number }>();
    for (const p of protos) {
      const cat = p.category ?? 'Uncategorised';
      const s = m.get(cat) ?? { t: 0, n: 0 };
      if (!isPreToken(p)) s.t++;
      s.n++;
      m.set(cat, s);
    }
    const out = new Map<string, number>();
    for (const [cat, s] of m) out.set(cat, (s.t + 3) / (s.n + 6));
    return out;
  };
  const allProtos = snapshot.protocols;
  const fullRates = ratesOf(allProtos);
  const finalLogit = fitLogistic(
    allProtos.map((p) => ({ x: featsOf(p, fullRates.get(p.category ?? 'Uncategorised') ?? 0.5), y: isPreToken(p) ? 0 : 1 })),
    300,
  );
  const propensityOf = (p: SnapshotProtocol): number =>
    clamp(finalLogit(featsOf(p, fullRates.get(p.category ?? 'Uncategorised') ?? 0.5)), 0.05, 0.95);

  // Held-out honesty for the propensity: deterministic 5-fold CV (fold = index % 5 over
  // snapshot order) with fold-internal category rates and standardization, so no test-fold
  // information leaks into its own features. AUC is Mann-Whitney with tie-averaged ranks.
  const aucOf = (ps: number[], ys: number[]): number => {
    const order = ps.map((_, i) => i).sort((x, y) => ps[x]! - ps[y]!);
    const rank = new Array<number>(ps.length);
    for (let i = 0; i < order.length;) {
      let j = i;
      while (j + 1 < order.length && ps[order[j + 1]!] === ps[order[i]!]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) rank[order[k]!] = avg;
      i = j + 1;
    }
    let sumPos = 0;
    let nPos = 0;
    let nNeg = 0;
    ys.forEach((y, i) => { if (y === 1) { sumPos += rank[i]!; nPos++; } else nNeg++; });
    return (sumPos - (nPos * (nPos + 1)) / 2) / (nPos * nNeg);
  };
  const oddsCv = (labels: number[], iters: number): { auc: number; brier: number } => {
    const ps: number[] = [];
    const ys: number[] = [];
    for (let fold = 0; fold < 5; fold++) {
      const trainIdx = allProtos.map((_, i) => i).filter((i) => i % 5 !== fold);
      const testIdx = allProtos.map((_, i) => i).filter((i) => i % 5 === fold);
      const rates = ratesOf(trainIdx.map((i) => allProtos[i]!));
      const model = fitLogistic(
        trainIdx.map((i) => ({ x: featsOf(allProtos[i]!, rates.get(allProtos[i]!.category ?? 'Uncategorised') ?? 0.5), y: labels[i]! })),
        iters,
      );
      for (const i of testIdx) {
        ps.push(model(featsOf(allProtos[i]!, rates.get(allProtos[i]!.category ?? 'Uncategorised') ?? 0.5)));
        ys.push(labels[i]!);
      }
    }
    const brier = ys.reduce((s, y, i) => s + (ps[i]! - y) ** 2, 0) / ys.length;
    return { auc: aucOf(ps, ys), brier };
  };
  const realLabels = allProtos.map((p) => (isPreToken(p) ? 0 : 1));
  const oddsReal = oddsCv(realLabels, 300);
  // Label-shuffle placebo: seeded permutations of the token labels through the same CV
  // pipeline (fewer GD iterations for speed). beats = shuffles whose AUC reached ours.
  const oddsStats = ((): { auc: number; brier: number; beats: number; iters: number } => {
    let st = 20261213 >>> 0;
    const rndS = (): number => {
      st = (st + 0x6d2b79f5) >>> 0;
      let t = st;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const IT = 100;
    let beats = 0;
    for (let it = 0; it < IT; it++) {
      const shuffled = [...realLabels];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(rndS() * (i + 1));
        const tmp = shuffled[i]!;
        shuffled[i] = shuffled[j]!;
        shuffled[j] = tmp;
      }
      if (oddsCv(shuffled, 120).auc >= oddsReal.auc) beats++;
    }
    return { auc: Math.round(oddsReal.auc * 1000) / 1000, brier: Math.round(oddsReal.brier * 1000) / 1000, beats, iters: IT };
  })();

  const ranked = snapshot.protocols.filter(isRankable);
  const scored: Scored[] = ranked.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const { factor, rawFactor, n } = catFactorOf(p.category);
    const curve = sizeCurve(p.tvl_usd);
    const ifLaunched = curve * factor;
    const growthPct = p.change_7d === null ? 0 : clamp(p.change_7d, -90, 200);
    const growthMult = 1 + 0.35 * Math.tanh(growthPct / 40);
    const maturityMult = 0.85 + 0.15 * Math.sqrt(Math.min(age ?? 365, 1460) / 1460);
    const propensity = propensityOf(p);
    const launchFactor = clamp(0.7 + 0.6 * propensity, 0.72, 1.28);
    const implied = Math.max(1, Math.round(ifLaunched * growthMult * maturityMult * launchFactor));
    const confidence = n >= 10 && age !== null ? 'high' : n >= 4 ? 'medium' : 'low';
    return {
      p, age, implied, ifLaunched,
      compsMultiple: ifLaunched / Math.max(p.tvl_usd, 1),
      curveMultiple: curve / Math.max(p.tvl_usd, 1),
      catFactor: factor, catMedian: rawFactor,
      growthPct, growthMult, maturityMult, propensity,
      peerComps: n, confidence, rankLo: 0, rankHi: 0,
    };
  });
  scored.sort((x, y) => y.implied - x.implied || (x.p.slug < y.p.slug ? -1 : 1));

  // Bootstrap rank ranges: 120 seeded refits of curve + category factors on resampled comps.
  // Fixed seed (mulberry32) keeps two runs byte-identical; growth/maturity/odds stay fixed,
  // only the peer evidence moves - which is exactly the uncertainty a rank range should show.
  const BOOT_ITERS = 120;
  let rngState = 20261212 >>> 0;
  const rnd = (): number => {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rankSamples = new Map<string, number[]>(scored.map((s) => [s.p.slug, []]));
  const xsAll = comps.map((p) => Math.log10(p.tvl_usd));
  const ysAll = comps.map((p) => Math.log10(p.mcap_usd!));
  for (let it = 0; it < BOOT_ITERS; it++) {
    const sample: SnapshotProtocol[] = [];
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < comps.length; i++) {
      const j = Math.floor(rnd() * comps.length);
      sample.push(comps[j]!);
      xs.push(xsAll[j]!);
      ys.push(ysAll[j]!);
    }
    const fitB = huberFit(xs, ys);
    const curveB = (tvl: number): number => 10 ** (fitB.a + fitB.b * Math.log10(Math.max(tvl, 1)));
    const residB = new Map<string, number[]>();
    for (const p of sample) {
      const cat = p.category ?? 'Uncategorised';
      const list = residB.get(cat) ?? [];
      list.push(Math.log10(p.mcap_usd!) - Math.log10(curveB(p.tvl_usd)));
      residB.set(cat, list);
    }
    const values = scored.map((s) => {
      const list = residB.get(s.p.category ?? 'Uncategorised') ?? [];
      let factorB = 1;
      if (list.length >= 3) factorB = clamp(10 ** (median(list) * (list.length / (list.length + 4))), 0.3, 3.0);
      const base = curveB(s.p.tvl_usd) * factorB;
      const launchFactor = clamp(0.7 + 0.6 * s.propensity, 0.72, 1.28);
      return { slug: s.p.slug, v: base * s.growthMult * s.maturityMult * launchFactor };
    });
    values.sort((x, y) => y.v - x.v || (x.slug < y.slug ? -1 : 1));
    values.forEach((v, i) => rankSamples.get(v.slug)!.push(i + 1));
  }
  for (const s of scored) {
    const ranks = [...rankSamples.get(s.p.slug)!].sort((x, y) => x - y);
    s.rankLo = ranks[Math.floor(0.1 * (ranks.length - 1))]!;
    s.rankHi = ranks[Math.floor(0.9 * (ranks.length - 1))]!;
  }

  const categories = [...catStats.keys()].sort().map((cat) => {
    const { factor, rawFactor, n } = catFactorOf(cat === 'Uncategorised' ? null : cat);
    const s = catStats.get(cat)!;
    return {
      category: cat,
      comps: n,
      raw_factor: round4(rawFactor),
      factor: round4(factor),
      token_rate: round4((s.tokened + 3) / (s.n + 6)),
      ranked: ranked.filter((p) => (p.category ?? 'Uncategorised') === cat).length,
    };
  }).filter((c) => c.ranked > 0);

  const fit: FitInfo = {
    intercept: round4(a), slope: round4(b), comps: comps.length,
    cv_median_fold: Math.round(cvFold.cv * 100) / 100, flat_cv_median_fold: Math.round(cvFold.flat * 100) / 100,
    wf_dated_median_fold: evidence.wf, wf_dated_comps: evidence.dated,
    odds_auc: oddsStats.auc, odds_brier: oddsStats.brier,
    odds_placebo_beats: oddsStats.beats, odds_placebo_iters: oddsStats.iters,
    curve_placebo_beats: evidence.curveBeats, curve_placebo_iters: evidence.curveIters,
    bootstrap_iters: BOOT_ITERS, board_checksum: '', categories,
  };
  const live: LiveRow[] = [...comps]
    .sort((x, y) => y.mcap_usd! - x.mcap_usd!)
    .map((p) => ({
      slug: p.slug, name: p.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d,
      multiple: round4(p.mcap_usd! / p.tvl_usd),
    }));
  return { scored, fit, live };
}

/**
 * Netted farm verdict for one row. Stated assumptions (printed on the page): a typical eligible
 * wallet captures alloc = clamp(implied x 0.00001, $8, $400) if a token launches - deliberately
 * stingy, so only the top of the board clears the bar; costs are the plan's gas over the hold
 * plus 5%/yr opportunity cost on the locked capital; hours are the plan's logged actions.
 * Net $/hr >= $50 FARM, >= $0 MARGINAL, else DROP IT.
 */
export function farmVerdict(p: SnapshotProtocol, age: number | null, implied: number): {
  alloc: number; capital: number; cost: number; hours: number; netPerHour: number; verdict: string;
} {
  const capital = p.tvl_usd >= 1_000_000_000 ? 200 : p.tvl_usd >= 100_000_000 ? 150 : p.tvl_usd >= 20_000_000 ? 100 : 50;
  const gasSetup = capital >= 150 ? 8 : 4;
  const hold = age === null ? 45 : age < 365 ? 60 : 45;
  const weeks = Math.ceil(hold / 7);
  const gasTotal = 3 + gasSetup + 2 * weeks + 3;
  const oppCost = capital * 0.05 * (hold / 365);
  const cost = Math.round((gasTotal + oppCost) * 100) / 100;
  const hours = Math.round((0.33 + 0.17 * weeks + 0.6) * 100) / 100;
  const alloc = Math.round(clamp(implied * 0.00001, 8, 400));
  const netPerHour = Math.round(((alloc - cost) / hours) * 100) / 100;
  const verdict = netPerHour >= 50 ? 'FARM' : netPerHour >= 0 ? 'MARGINAL' : 'DROP IT';
  return { alloc, capital, cost, hours, netPerHour, verdict };
}

export function stepText(text: string, cost: string, time: string): string {
  let s = `${text} Cost: ${cost}. Time: ${time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('credit'))
    return `Supply $${capital} of USDC to ${name} on ${chain}, borrow nothing, and keep the supply position open.`;
  if (c.includes('dex') || c.includes('exchange') || c.includes('amm'))
    return `Swap $${capital} through ${name} on ${chain} and provide $${capital} of liquidity to its main pool.`;
  if (c.includes('perp') || c.includes('derivative') || c.includes('future'))
    return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small long-running position.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault'))
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares for the whole hold.`;
  if (c.includes('yield') || c.includes('basis'))
    return `Deposit $${capital} of USDC into ${name} on ${chain} and hold the receipt token.`;
  if (c.includes('stable'))
    return `Mint or buy $${capital} of the ${name} stable asset on ${chain} and hold it in the farming wallet.`;
  if (c.includes('rwa') || c.includes('treasury'))
    return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it through the window.`;
  if (c.includes('prediction'))
    return `Fund $${capital} on ${chain} and place positions in two different markets on ${name}.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('restak') || c.includes('stak'))
    return `Route $${capital} through ${name} on ${chain} in the smallest qualifying position and keep the receipt.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** Eight farm steps: action, cost and time in every line, derived from the protocol's own record. */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = p.tvl_usd >= 1_000_000_000 ? 200 : p.tvl_usd >= 100_000_000 ? 150 : p.tvl_usd >= 20_000_000 ? 100 : 50;
  const gas = capital >= 150 ? 8 : 4;
  const hold = age === null ? 45 : age < 365 ? 60 : 45;
  const weekly = p.chains.length > 1 ? 'on the chain where the position sits' : `on ${chain}`;
  return [
    stepText(`Create a fresh wallet for the farm that holds only the $${capital} earmarked for ${p.name}, and keep its seed phrase offline.`, 'under $3 of gas for the first transaction', '10 minutes'),
    stepText(actionFor(p, capital, chain), `$${capital} of capital and about $${gas} of gas`, '20 minutes to set up'),
    stepText(`Make one more qualifying action each week ${weekly}: a top-up, a swap, a vote or a small borrow-repay, so the wallet appears in several weekly snapshots.`, 'about $2 of gas a week', '10 minutes a week'),
    stepText(`Apart from the small weekly action in step 3, leave the position untouched for ${hold} days; airdrop snapshots reward wallets that stayed eligible, not wallets that round-tripped.`, `the $${capital} stays locked in the position`, `${hold} days`),
    stepText(`Open the protocol's own points or rewards page from its official site and screenshot the wallet's standing before any claim window opens.`, 'no fee to check, and never pay to claim', '10 minutes'),
    stepText(`Bridge or swap only if the protocol's own docs name another chain for points; otherwise stay ${chain} to avoid paying bridge fees for no credit.`, `$0 extra, or about $3 if a bridge is required`, '15 minutes if needed'),
    stepText(`Log the wallet, dates, amounts and hashes of every farm transaction in one place so the position can be repeated or unwound cleanly.`, 'nothing but the log', '5 minutes'),
    stepText(`Once a month re-check the protocol's token status and your rank: if a token launches, claim in the first window and then decide whether the farm is still worth its gas.`, 'gas only if a claim is open', '10 minutes a month'),
  ];
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { scored, fit, live } = scoreAll(snapshot);
  const watchSet = new Set(snapshot.watchlist);
  // The watchlist is the floor: force any slug the heuristic somehow dropped back in, scored by the model.
  const have = new Set(scored.map((s) => s.p.slug));
  for (const slug of snapshot.watchlist) {
    const p = snapshot.protocols.find((x) => x.slug === slug);
    if (p && !have.has(slug)) {
      // The heuristic already contains every watchlist slug in this snapshot; this guard only
      // keeps the floor absolute if a future snapshot drops one. Scored at TVL-parity, flagged low.
      scored.push({
        p, age: ageDays(snapshot.as_of, p.listed_at), implied: 1, ifLaunched: Math.max(p.tvl_usd, 1),
        compsMultiple: 1, curveMultiple: 1, catFactor: 1, catMedian: 1, growthPct: 0, growthMult: 1, maturityMult: 1,
        propensity: 0.5, peerComps: 0, confidence: 'low', rankLo: scored.length + 1, rankHi: scored.length + 1,
      });
      have.add(slug);
    }
  }
  scored.sort((x, y) => y.implied - x.implied || (x.p.slug < y.p.slug ? -1 : 1));

  const board: BoardRow[] = scored.map((s, i) => {
    const fv = farmVerdict(s.p, s.age, s.implied);
    return {
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      fit_intercept: fit.intercept,
      fit_slope: fit.slope,
      comps_multiple: round4(s.compsMultiple),
      curve_multiple: round4(s.curveMultiple),
      category_factor: round4(s.catFactor),
      cat_median_multiple: round4(s.catMedian),
      rank_lo: s.rankLo,
      rank_hi: s.rankHi,
      farm_alloc_usd: fv.alloc,
      farm_capital_usd: fv.capital,
      farm_cost_usd: fv.cost,
      farm_hours: fv.hours,
      farm_net_per_hour: fv.netPerHour,
      farm_verdict: fv.verdict,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      launch_propensity: round4(s.propensity),
      if_launched_usd: Math.round(s.ifLaunched),
      bear_usd: Math.max(1, Math.round(s.implied / fit.cv_median_fold)),
      bull_usd: Math.round(s.implied * fit.cv_median_fold),
      peer_comps: s.peerComps,
      confidence: s.confidence,
      on_watchlist: watchSet.has(s.p.slug),
      above_floor_not_watchlist: p_floor(s.p, snapshot) && !watchSet.has(s.p.slug),
    },
    farm_steps: farmSteps(s.p, s.age),
    };
  });

  const tokenRecorded = snapshot.protocols.filter((p) => !isPreToken(p)).length;
  // Cover accounting, computed not asserted: why every tokenless protocol that is not ranked
  // was set aside (same priority order as isRankable), and the biggest of them by name.
  const rankedSlugs = new Set(board.map((r) => r.slug));
  const excluded = snapshot.protocols.filter((p) => isPreToken(p) && !rankedSlugs.has(p.slug));
  const excluded_reasons: { reason: string; count: number }[] = [];
  const bump = (reason: string): void => {
    const hit = excluded_reasons.find((x) => x.reason === reason);
    if (hit) hit.count++;
    else excluded_reasons.push({ reason, count: 1 });
  };
  for (const p of excluded) {
    const cat = p.category ?? '';
    if (cat === 'Bridge' || cat === 'Canonical Bridge') bump('bridged-token categories');
    else if (cat === 'Liquid Staking' || cat === 'Liquid Restaking' || cat === 'Restaked BTC') bump('liquid-staking categories');
    else if (cat === 'CEX') bump('exchange category');
    else if (VERSIONED.test(p.name) || WRAPPED.test(p.name)) bump('versioned / wrapped / staked products');
    else if (EXCHANGE_PREFIX.some((x) => p.name.startsWith(x))) bump('exchange-branded names');
    else bump('other tokenless');
  }
  const giants = [...excluded].sort((x, y) => y.tvl_usd - x.tvl_usd).slice(0, 6).map((p) => ({ name: p.name, tvl_usd: p.tvl_usd }));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: 'radar-6-logistic-evidence',
    fit,
    accounting: {
      total: snapshot.protocols.length,
      token_recorded: tokenRecorded,
      tokenless_excluded: excluded.length,
      ranked: board.length,
      watchlist: snapshot.watchlist.length,
      above_floor_not_watchlist: board.filter((r) => r.model.above_floor_not_watchlist).length,
      token_priced_comps: live.length,
      token_no_cap: tokenRecorded - live.length,
      excluded_reasons,
      giants,
    },
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.model.on_watchlist).length,
    live_size: live.length,
    rows: board.map((r) => ({
      rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains,
      tvl_usd: r.tvl_usd, change_7d: r.change_7d, age_days: r.age_days,
      on_watchlist: r.model.on_watchlist,
      above_floor_not_watchlist: r.model.above_floor_not_watchlist,
      implied_value_usd: r.implied_value_usd,
      if_launched_usd: r.model.if_launched_usd,
      bear_usd: r.model.bear_usd, bull_usd: r.model.bull_usd,
      comps_multiple: r.model.comps_multiple, curve_multiple: r.model.curve_multiple,
      category_factor: r.model.category_factor, cat_median_multiple: r.model.cat_median_multiple,
      rank_lo: r.model.rank_lo, rank_hi: r.model.rank_hi,
      farm_alloc_usd: r.model.farm_alloc_usd, farm_capital_usd: r.model.farm_capital_usd, farm_cost_usd: r.model.farm_cost_usd,
      farm_hours: r.model.farm_hours, farm_net_per_hour: r.model.farm_net_per_hour, farm_verdict: r.model.farm_verdict,
      growth_multiplier: r.model.growth_multiplier, maturity_multiplier: r.model.maturity_multiplier,
      launch_propensity: r.model.launch_propensity, peer_comps: r.model.peer_comps,
      confidence: r.model.confidence, farm_steps: r.farm_steps,
    })),
    live,
  };
  return { board, radar };
}

function p_floor(p: SnapshotProtocol, snapshot: Snapshot): boolean {
  return p.tvl_usd >= snapshot.floor_usd;
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return `all ${board.length} rows share one implied value`;
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
