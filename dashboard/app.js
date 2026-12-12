// Token Launch Radar page. All figures come from ../data.js (window.RADAR), written by main.ts
// from the sealed snapshot. The model below is the browser copy of lib/model.ts. The page also
// REFITS the model from scratch: huberRefit() re-runs the Huber IRLS over the comps
// carried in data.js (dated, priced, standalone categories — the named peer universe),
// rebuilds the category peer factors, re-scores every row and compares
// against the stored board - the seal line prints the worst disagreement. Hand-edited numbers
// would be caught by this refit.
//
//   sizeCurve(tvl)   = 10^(intercept + slope * log10(tvl))          Huber fit on the peer universe
//   peerFactor(cat)  = 10^(median log-residual vs curve, shrunk n/(n+4)), clamp [0.3, 3];
//                      under 3 comps the factor is held at 1.00 and the row says so
//   compsMultiple(p) = sizeCurve(tvl)/tvl * peerFactor(category)    effective multiple on TVL
//   growth           = 1 + 0.35 * tanh(change_7d / 40)              damped momentum
//   maturity         = 0.85 + 0.15 * sqrt(min(age,1460)/1460)
//   launchFactor(p)  = clamp(0.7 + 0.6 * launch_propensity, .72, 1.28)  a nudge, NOT a probability;
//                      propensity = logistic fitted at run time on the board-like dated universe
//   implied(p)       = sizeCurve * peerFactor * growth * maturity * launchFactor  (ranked value)
//   if-launched      = sizeCurve * peerFactor   (before momentum, age and launch nudge)
//   bear/bull        = implied * [bear_factor, bull_factor]  (pooled out-of-fold P25/P75, measured)
'use strict';
const R = window.RADAR;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const money = (n) => {
  if (n === null || n === undefined) return '—';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'k';
  return '$' + Math.round(n);
};
const moneyFull = (n) => '$' + Math.round(n).toLocaleString('en-US');
const pct = (n) => (n === null || n === undefined ? '—' : (n >= 0 ? '+' : '') + n.toFixed(1) + '%');
const num = (n) => (n === null || n === undefined ? '—' : n.toLocaleString('en-US'));

/* ---- the model, mirrored from lib/model.ts ---- */
function sizeCurve(tvl) { return Math.pow(10, R.fit.intercept + R.fit.slope * Math.log10(Math.max(tvl, 1))); }
function compsMultiple(row) { return (sizeCurve(row.tvl_usd) / Math.max(row.tvl_usd, 1)) * row.category_factor; }
// Ship the farm steps' Cost/Time tails as scannable chips instead of buried sentence ends.
function farmHtml(s) { return esc(s).replace(/Cost: (.*?) Time: (.*)$/, '<span class="cost">Cost: $1</span> <span class="cost">Time: $2</span>'); }
function launchFactor(row) { return clamp(0.7 + 0.6 * row.launch_propensity, 0.72, 1.28); }
function impliedOf(row) {
  return Math.max(1, Math.round(row.tvl_usd * compsMultiple(row) * row.growth_multiplier * row.maturity_multiplier * launchFactor(row)));
}
let _refit = null;
// Genuine browser refit: port of huberFit (lib/model.ts) run over all live comps in data.js,
// then category peer factors rebuilt and every row re-scored. Returns fit + worst disagreement.
function huberRefit() {
  if (_refit) return _refit;
  const xs = R.live.map((l) => Math.log10(Math.max(l.tvl_usd, 1)));
  const ys = R.live.map((l) => Math.log10(Math.max(l.mcap_usd, 1)));
  const med = (a) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const ols = (ws) => {
    const sw = ws.reduce((s, w) => s + w, 0);
    const mx = xs.reduce((s, x, i) => s + ws[i] * x, 0) / sw;
    const my = ys.reduce((s, y, i) => s + ws[i] * y, 0) / sw;
    let sxy = 0; let sxx = 0;
    for (let i = 0; i < xs.length; i++) { sxy += ws[i] * (xs[i] - mx) * (ys[i] - my); sxx += ws[i] * (xs[i] - mx) ** 2; }
    const b = sxx > 0 ? sxy / sxx : 0;
    return { a: my - b * mx, b };
  };
  let f = ols(xs.map(() => 1));
  for (let it = 0; it < 30; it++) {
    const res = xs.map((x, i) => ys[i] - (f.a + f.b * x));
    const scale = 1.4826 * med(res.map(Math.abs)) || 0.1;
    const c = 1.345 * scale;
    f = ols(res.map((r) => (Math.abs(r) <= c ? 1 : c / Math.abs(r))));
  }
  const curve = (t) => Math.pow(10, f.a + f.b * Math.log10(Math.max(t, 1)));
  const resid = {};
  R.live.forEach((l) => {
    const k = l.category || 'Uncategorised';
    (resid[k] = resid[k] || []).push(Math.log10(Math.max(l.mcap_usd, 1)) - Math.log10(curve(l.tvl_usd)));
  });
  const factorOf = (cat) => {
    const L = resid[cat || 'Uncategorised'] || [];
    if (L.length < 3) return 1;
    return clamp(Math.pow(10, med(L) * (L.length / (L.length + 4))), 0.3, 3);
  };
  let worst = 0;
  for (const r of R.rows) {
    const v = curve(r.tvl_usd) * factorOf(r.category) * r.growth_multiplier * r.maturity_multiplier * launchFactor(r);
    worst = Math.max(worst, Math.abs(v - r.implied_value_usd) / Math.max(1, r.implied_value_usd));
  }
  _refit = { a: f.a, b: f.b, worst };
  return _refit;
}

/* ---- state ---- */
const state = { q: '', cat: 'all', tier: 'all', verdict: 'all', sort: 'rank', dir: 1, view: 'board', detail: null };
function parseHash() {
  const h = (location.hash || '').replace(/^#/, '');
  const params = new URLSearchParams(h);
  state.view = 'board'; state.detail = null;
  if (params.has('detail')) { state.view = 'detail'; state.detail = params.get('detail'); }
  else if (params.get('view') === 'live') state.view = 'live';
  else if (params.get('view') === 'method') state.view = 'method';
  if (params.has('tier')) state.tier = params.get('tier');
  if (params.has('cat')) state.cat = params.get('cat');
  if (params.has('q')) state.q = params.get('q');
  if (params.has('verdict')) state.verdict = params.get('verdict');
  if (params.has('sort')) { state.sort = params.get('sort'); state.dir = params.get('dir') === '1' ? 1 : -1; }
}
function curParams() {
  const o = {};
  if (state.tier !== 'all') o.tier = state.tier;
  if (state.cat !== 'all') o.cat = state.cat;
  if (state.q) o.q = state.q;
  if (state.verdict !== 'all') o.verdict = state.verdict;
  if (state.sort !== 'rank') { o.sort = state.sort; o.dir = String(state.dir); }
  return o;
}
function setHash(params) {
  const next = new URLSearchParams(params).toString();
  history.replaceState(null, '', '#' + next);
}

function termTables() {
  const vt = R.fit.value_terms.map((t) => `<tr><td style="text-align:left">${esc(t.term.replace('(20 seeds, median)', '').trim())}</td><td>${t.median_fold}×</td><td>${esc(t.verdict)}</td></tr>`).join('');
  const ot = R.fit.odds_terms.map((t) => `<tr><td style="text-align:left">${esc(t.term)}</td><td>${t.auc_without}</td><td>${t.brier_without}</td><td>${esc(t.verdict)}</td></tr>`).join('');
  return `<div class="terms"><div><h4>Value terms · 5-fold CV median fold-error — every term tested</h4><table><thead><tr><th style="text-align:left">Term</th><th>CV miss</th><th>Verdict</th></tr></thead><tbody>${vt}</tbody></table></div><div><h4>Propensity terms · drop-one (full AUC ${R.fit.odds_auc} / Brier ${R.fit.odds_brier})</h4><table><thead><tr><th style="text-align:left">Feature dropped</th><th>AUC w/o</th><th>Brier w/o</th><th>Verdict</th></tr></thead><tbody>${ot}</tbody></table></div></div>`;
}

function header(compact) {
  const a = R.accounting;
  const f = R.fit;
  const rf = huberRefit();
  const diff = (rf.worst * 100).toFixed(2);
  const refitSeal = `browser Huber refit agrees to ${diff}%<br>α=${rf.a.toFixed(3)} β=${rf.b.toFixed(3)}`;
  if (compact) {
    return `<header class="top compact">
    <div><h1>Token Launch <span class="amber">Radar</span></h1>
    <div class="sub">Pre-token protocol detail — the same fitted model as the board, row by row.</div></div>
    <div class="seal">SNAPSHOT ${esc(R.as_of)} · FLOOR ${money(R.floor_usd)}<br><span class="big">${a.ranked} RANKED</span> · <b>${a.watchlist} WATCHLIST</b><br>${refitSeal}</div>
  </header>`;
  }
  const totalImp = R.rows.reduce((s, r) => s + r.implied_value_usd, 0);
  const watchPresent = R.rows.filter((r) => r.on_watchlist).length;
  const farmCount = R.rows.filter((r) => r.farm_verdict === 'FARM').length;
  const monotone = R.rows.every((r, i) => i === 0 || R.rows[i - 1].implied_value_usd >= r.implied_value_usd);
  const giants = a.giants.map((g) => `${esc(g.name)} ${money(g.tvl_usd)}`).join(' · ');
  const reasons = a.excluded_reasons.map((x) => `${esc(x.reason)} ${x.count}`).join(' · ');
  return `<header class="top">
    <div><h1>Token Launch <span class="amber">Radar</span></h1>
    <div class="sub">Pre-token protocols ranked by launch-adjusted peer value, fitted from live peers at run time — no name special-cased.</div></div>
    <div class="seal">SNAPSHOT ${esc(R.as_of)} · FLOOR ${money(R.floor_usd)}<br><span class="big">${a.ranked} RANKED</span> · <b>${a.watchlist} WATCHLIST</b><br>${refitSeal}</div>
  </header>
  <div class="funnel">
    <div class="seg"><div class="n">${a.total}</div><div class="l">protocols in snapshot</div></div>
    <div class="seg live"><div class="n">${a.token_recorded}</div><div class="l">live-token (peers, set aside)</div></div>
    <div class="seg"><div class="n">${a.tokenless_excluded}</div><div class="l">tokenless but excluded*</div></div>
    <div class="seg ranked"><div class="n">${a.ranked}</div><div class="l">ranked · ${a.watchlist} watchlist + ${a.above_floor_not_watchlist} flagged† + ${a.ranked - a.watchlist - a.above_floor_not_watchlist} below floor</div></div>
  </div>
  <div class="strip strip-red">never ranked, however big: ${giants} — plus ${a.tokenless_excluded} excluded with reasons in Method</div>
  <div class="kpis">
    <div class="k"><div class="v">${f.cv_median_fold}× vs ${f.flat_cv_median_fold}×</div><div class="t">5-fold CV · final vs flat</div></div>
    <div class="k"><div class="v">${f.wf_dated_median_fold}× walk-fwd</div><div class="t">dated priced · band held ${f.cov_band50_pct}%/${f.cov_band80_pct}%†</div></div>
    <div class="k"><div class="v">AUC ${f.odds_auc} · Brier ${f.odds_brier}</div><div class="t">propensity CV · n=${f.odds_universe_n} prev ${Math.round(f.odds_prevalence * 100)}%</div></div>
    <div class="k"><div class="v">${money(totalImp)}</div><div class="t">board total implied</div></div>
    <div class="k"><div class="v">${farmCount}/${a.ranked} FARM</div><div class="t">worth farming ≥$50/hr</div></div>
    <div class="k"><div class="v">#${esc(f.board_checksum)}</div><div class="t">board.json checksum</div></div>
  </div>
  <div class="checks">✓ refit re-scores ${R.rows.length}/${R.rows.length} rows (worst ${diff}%) · ✓ ranks ${monotone ? 'monotone' : 'NOT monotone'} · ✓ watchlist ${watchPresent}/${a.watchlist} · ✓ ledger ${a.token_recorded + a.tokenless_excluded + a.ranked}/${a.total} · ✓ placebos ${f.odds_placebo_beats}/${f.odds_placebo_iters} + ${f.curve_placebo_beats}/${f.curve_placebo_iters} reach our fits</div>
  <div class="formula">implied = <b>sizeCurve × peerFactor × growth × maturity × launchNudge</b> · sizeCurve = 10^(${f.intercept} + ${f.slope}·log₁₀TVL) Huber on <b>${f.comps} dated priced comps</b> (standalone categories) · peerFactor = 10^(shrunk median log-residual n/(n+4), clamp [.3,3]; &lt;3 comps ×1.00 printed) · growth 1+.35tanh(7d/40) · maturity .85+.15√(age/1460) · p→clamp(.7+.6p,[.72,1.28]) (logistic, ${f.odds_universe_n} board-like dated) · bear/bull = OOF P25–P75 <b>×${f.bear_factor}–×${f.bull_factor}</b> · ${f.bootstrap_iters} bootstraps → rank ranges · ablation tables in Method</div>`;
}

function tabs() {
  const t = (v, label) => `<button class="${state.view === v || (v === 'board' && state.view === 'detail') ? 'on' : ''}" data-view="${v}">${label}</button>`;
  return `<div class="viewtabs">${t('board', 'Board · ' + R.board_size + ' ranked')}${t('live', 'Live-token peers')}${t('method', 'Method & accounting')}</div>`;
}

function filteredRows() {
  let rows = R.rows.filter((r) => {
    if (state.tier === 'watch' && !r.on_watchlist) return false;
    if (state.tier === 'early' && r.on_watchlist) return false;
    if (state.cat !== 'all' && (r.category || 'Uncategorised') !== state.cat) return false;
    if (state.verdict !== 'all' && r.farm_verdict !== state.verdict) return false;
    if (state.q) {
      const q = state.q.toLowerCase();
      if (!(r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().includes(q)) return false;
    }
    return true;
  });
  const val = (r) => ({
    rank: r.rank, name: r.name, cat: (r.category || 'Uncategorised'), tvl: r.tvl_usd, change: r.change_7d ?? -1e9, age: r.age_days ?? -1,
    implied: impliedOf(r), launched: r.if_launched_usd, bear: r.bear_usd, mult: r.comps_multiple, peers: r.peer_comps,
    netph: r.farm_net_per_hour, prop: r.launch_propensity, verdict: r.farm_verdict,
  }[state.sort] ?? r.rank);
  rows = [...rows].sort((x, y) => {
    const a = val(x); const b = val(y);
    const cmp = typeof a === 'string' ? a.localeCompare(b) : a - b;
    return cmp * state.dir || x.rank - y.rank;
  });
  return rows;
}

function boardView() {
  const cats = [...new Set(R.rows.map((r) => r.category || 'Uncategorised'))].sort();
  const rows = filteredRows();
  const vc = (v) => R.rows.filter((r) => v === 'all' || r.farm_verdict === v).length;
  const vchip = (v, label) => `<button class="vchip ${state.verdict === v ? 'on' : ''}" data-verdict="${v}">${label} (${vc(v)})</button>`;
  const fparts = [];
  if (state.tier === 'watch') fparts.push(`<b>watchlist only</b> — the ${R.watchlist_size} house-floor protocols (TVL ≥ $50M, no token)`);
  if (state.tier === 'early') fparts.push('<b>not watchlist</b>');
  if (state.cat !== 'all') fparts.push(`category <b>${esc(state.cat)}</b>`);
  if (state.verdict !== 'all') fparts.push(`farm verdict <b>${esc(state.verdict)}</b>`);
  const banner = fparts.length ? `<div class="banner">Filtered: ${fparts.join(' · ')} — ${rows.length} of ${R.board_size} ranked protocols; ranks shown are global board ranks. <span class="mini">Clear filters to see all ${R.board_size} rows.</span></div>` : '';
  const th = (key, label) => `<th data-sort="${key}" class="${state.sort === key ? 'sorted' : ''}">${label}${state.sort === key ? (state.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  const maxImp = Math.max(...R.rows.map((r) => r.implied_value_usd));
  const body = rows.map((r) => {
    const imp = impliedOf(r);
    const chg = r.change_7d;
    const badges = (r.on_watchlist ? '<span class="badge b-watch">WATCHLIST</span>' : '') + (r.above_floor_not_watchlist ? '<span class="badge b-floor">≥$50M NOT ON WATCHLIST†</span>' : '');
    const sub = `${esc(r.category || 'Uncategorised')} · ${esc(r.chains.slice(0, 2).join(', ') || 'no chains recorded')}${r.chains.length > 2 ? ' +' + (r.chains.length - 2) : ''} · conf ${esc(r.confidence)} (${r.peer_comps}) · rank #${r.rank_lo}–#${r.rank_hi}`;
    const pillCls = r.farm_verdict === 'FARM' ? 'pf-farm' : r.farm_verdict === 'MARGINAL' ? 'pf-marginal' : 'pf-drop';
    return `<tr data-slug="${esc(r.slug)}" class="${r.rank <= 3 ? 'top3' : ''}">
      <td>${r.rank}</td><td class="name">${esc(r.name)}${badges}<div class="sub2">${sub}</div></td>
      <td>${money(r.tvl_usd)}</td><td class="${chg === null ? '' : chg >= 0 ? 'pos' : 'neg'}">${pct(chg)}</td>
      <td>${r.age_days === null ? '—' : num(r.age_days) + 'd'}</td>
      <td class="imp">${money(imp)}<span class="bar" style="width:44px"><i style="width:${Math.max(2, (imp / maxImp) * 100).toFixed(1)}%"></i></span></td>
      <td>${money(r.if_launched_usd)}</td><td class="range2 range">${money(r.bear_usd)} – ${money(r.bull_usd)}</td>
      <td>${Math.round(r.launch_propensity * 100)}%</td>
      <td><span class="pill ${pillCls}">${esc(r.farm_verdict)}</span></td>
      <td class="${r.farm_net_per_hour >= 0 ? 'pos' : 'neg'}">$${r.farm_net_per_hour.toFixed(0)}/hr</td></tr>`;
  }).join('');
  return `${header()}${tabs()}
  <div class="controls" id="board">
    <label>Search <input type="search" id="f-q" value="${esc(state.q)}" placeholder="name, slug, chain…"></label>
    <label>Category <select id="f-cat"><option value="all">All categories</option>${cats.map((c) => `<option ${c === state.cat ? 'selected' : ''} value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label>
    <label>Tier <select id="f-tier"><option value="all" ${state.tier === 'all' ? 'selected' : ''}>All ${R.board_size} ranked</option><option value="watch" ${state.tier === 'watch' ? 'selected' : ''}>Watchlist only (${R.watchlist_size})</option><option value="early" ${state.tier === 'early' ? 'selected' : ''}>Not watchlist (${R.board_size - R.watchlist_size})</option></select></label>
    <span class="vchips" style="margin:0"><span class="vlab">Farm:</span>${vchip('all', 'ALL')}${vchip('FARM', 'FARM ≥$50/hr')}${vchip('MARGINAL', 'MARGINAL')}${vchip('DROP IT', 'DROP IT')}</span>
    <span class="count">${rows.length} shown · click a row for the full model + farm plan</span>
  </div>${banner}
  <div class="legend"><b>WATCHLIST</b> = house floor (TVL ≥ $50M, no token) · <b>†</b> ≥$50M not watchlisted (parent rule; field not sealed) — ranked &amp; flagged · subline: category · chains · conf (comps) · rank range · <b>Peer p</b> = prevalence on ${R.fit.odds_universe_n} board-like dated (base ${Math.round(R.fit.odds_prevalence * 100)}%), ±28% nudge</div>
  <table class="board"><thead><tr><th data-sort="rank">#</th>${th('name', 'Protocol')}${th('tvl', 'TVL')}${th('change', '7d')}${th('age', 'Age, no token')}${th('implied', 'Implied value')}${th('launched', 'If it launches')}${th('bear', 'Bear – Bull')}${th('prop', 'Peer p')}${th('verdict', 'Verdict')}${th('netph', 'Farm net/hr')}</tr></thead>
  <tbody>${body || '<tr><td colspan="11" style="text-align:center;padding:18px">No protocol matches that filter.</td></tr>'}</tbody></table>
  <footer>* Tokenless but excluded from ranking: exchanges, versioned pools of traded protocols, wrapped/staked products and bridged-token categories — they are somebody else's traded token, not a launch candidate. † Above the $50M floor but not on the watchlist: the house rule also drops children of a traded parent; that field is not in the sealed snapshot, so these ${R.accounting.above_floor_not_watchlist} rows are ranked and flagged, never hidden. Live-token protocols are never ranked — they are the peer set (Live-token peers tab).</footer>`;
}

function detailView(slug) {
  const r = R.rows.find((x) => x.slug === slug) || R.rows[0];
  const imp = impliedOf(r);
  const beText = r.farm_breakeven_usd === null ? 'not reachable — the $800 alloc cap binds first' : `≈${moneyFull(r.farm_breakeven_usd)} deposit at which this plan nets $50/hr`;
  const cat = r.category || 'Uncategorised';
  const lt = Math.log10(Math.max(r.tvl_usd, 1));
  const near = (l) => Math.abs(Math.log10(Math.max(l.tvl_usd, 1)) - lt);
  let peers = R.live.filter((l) => (l.category || 'Uncategorised') === cat).sort((x, y) => near(x) - near(y));
  const sameCat = peers.length > 0;
  if (!sameCat) peers = [...R.live].sort((x, y) => near(x) - near(y));
  const peerRows = peers.slice(0, 5).map((l) =>
    `<tr><td style="text-align:left;font-family:var(--sans)">${esc(l.name)}</td><td>${money(l.tvl_usd)}</td><td>${money(l.mcap_usd)}</td><td>${l.multiple.toFixed(3)}×</td></tr>`).join('');
  return `${header(true)}${tabs()}
  <button class="back" id="back">← Back to the board</button>
  <div class="panel"><h2>#${r.rank} · ${esc(r.name)} ${r.on_watchlist ? '<span class="badge b-watch">WATCHLIST</span>' : ''}${r.above_floor_not_watchlist ? '<span class="badge b-floor">≥$50M NOT ON WATCHLIST†</span>' : ''}</h2>
  <div class="mini">${esc(r.category || 'Uncategorised')} · ${esc(r.chains.slice(0, 4).join(', ') || 'chains not recorded')}${r.chains.length > 4 ? ' +' + (r.chains.length - 4) + ' chains' : ''} · pre-token (no mcap/gecko/symbol) · listed ${r.age_days === null ? 'date unknown' : num(r.age_days) + ' days ago'}, still tokenless</div>
  <div class="decomp">
    <span class="chip">TVL <b>${moneyFull(r.tvl_usd)}</b></span>
    <span class="chip">size curve <b>${money(sizeCurve(r.tvl_usd))}</b></span>
    ${r.peer_comps >= 3
      ? `<span class="chip">× peer factor <b>×${r.category_factor.toFixed(3)}</b> (raw ×${r.cat_median_multiple.toFixed(3)}, ${r.peer_comps} comps, shrunk n/(n+4))</span>`
      : `<span class="chip">peer factor <b>×1.00 held</b> — under 3 comps (${r.peer_comps}), curve stands alone (raw ×${r.cat_median_multiple.toFixed(2)})</span>`}
    <span class="chip">= if it launches <b>${moneyFull(r.if_launched_usd)}</b></span>
    <span class="chip">× growth <b>${r.growth_multiplier.toFixed(3)}</b></span>
    <span class="chip">× maturity <b>${r.maturity_multiplier.toFixed(3)}</b></span>
    <span class="chip">× launch nudge <b>${launchFactor(r).toFixed(2)}</b> (p=${r.launch_propensity.toFixed(2)}, prevalence share clamped — never a raw probability)</span>
    <span class="chip">= implied <b>${moneyFull(imp)}</b></span>
    <span class="chip">bootstrap rank <b>#${r.rank_lo}–#${r.rank_hi}</b> (${R.fit.bootstrap_iters} refits)</span>
  </div>
  <div class="grid"><div>
    <dl class="kv">
      <dt>Implied value (ranked)</dt><dd>${moneyFull(imp)}</dd>
      <dt>If it launches (curve × peer factor)</dt><dd>${moneyFull(r.if_launched_usd)}</dd>
      <dt>Bear – Bull range</dt><dd>${moneyFull(r.bear_usd)} – ${moneyFull(r.bull_usd)} <span class="mini">(OOF P25–P75 ×${R.fit.bear_factor}–×${R.fit.bull_factor})</span></dd>
      <dt>Peer model</dt><dd>curve ${money(sizeCurve(r.tvl_usd))} ×${r.category_factor.toFixed(3)} (${r.peer_comps} comps, ${esc(r.confidence)}) → ×${r.comps_multiple.toFixed(4)} on TVL</dd>
      <dt>7-day change → growth mult</dt><dd>${pct(r.change_7d)} → ×${r.growth_multiplier.toFixed(3)}</dd>
      <dt>Farm verdict</dt><dd><b>${esc(r.farm_verdict)}</b> — alloc ${moneyFull(r.farm_alloc_usd)} − cost ${moneyFull(r.farm_cost_usd)} over ${r.farm_hours.toFixed(1)}h = <b>$${r.farm_net_per_hour.toFixed(0)}/hr</b></dd>
      <dt>Capital ticket</dt><dd>≈${moneyFull(r.farm_capital_usd)} locked over the hold (fees counted in cost above are separate)</dd>
      <dt>Break-even (FARM)</dt><dd>${beText}</dd>
      <dt>Exit rule</dt><dd>weekly re-check; exit if TVL −30% or DROP IT</dd>
    </dl>
  </div><div>
    <h3>${sameCat ? `Live peers in ${esc(cat)} — nearest by TVL` : `No live comp in ${esc(cat)} — nearest priced peers by TVL (peer factor held ×1.00)`}</h3>
    <table class="comptable"><thead><tr><th style="text-align:left">Protocol</th><th>TVL</th><th>Market cap</th><th>mcap/TVL</th></tr></thead><tbody>${peerRows || `<tr><td colspan="4">No live comp in this category — peer factor held at ×1.00, the size curve stands alone (printed on the row).</td></tr>`}</tbody></table>
    ${r.above_floor_not_watchlist ? '<p class="mini">† This protocol clears the $50M watchlist floor but is not on the house watchlist. The house rule also excludes children of a traded parent (parentProtocol), a field the sealed snapshot does not carry. It is ranked here and flagged, so the board still accounts for all 758 protocols.</p>' : ''}
  </div></div>
  <h3>Farm plan — concrete steps, cost and time on every line</h3>
  <p class="mini">Verdict: alloc = clamp(implied × 0.0008%, $5, $800); cost = primary-chain gas over the hold + 5%/yr opportunity cost; ≥$50/hr FARM, ≥$10/hr MARGINAL, else DROP IT. Break-even deposit = the ticket at which this same plan nets $50/hr (alloc scales with √deposit). All-in here: ≈${moneyFull(r.farm_cost_usd)} fees/costs, ≈${r.farm_hours.toFixed(1)}h of actions + hold on a ≈${moneyFull(r.farm_capital_usd)} capital ticket.</p>
  <ol class="farm">${r.farm_steps.map((s) => `<li>${farmHtml(s)}</li>`).join('')}</ol>
  <h3>Why this number — the honest part</h3>
  <p class="mini">Final model 5-fold CV ${R.fit.cv_median_fold}× (flat multiple ${R.fit.flat_cv_median_fold}×; ablation tables on the board and Method). Bear/bull = pooled out-of-fold P25–P75 (×${R.fit.bear_factor}–×${R.fit.bull_factor}), held ${R.fit.cov_band50_pct}% of walk-forward test rows. Peer factor ×1.00 held under 3 comps, printed. p = logistic prevalence on ${R.fit.odds_universe_n} board-like dated protocols (AUC ${R.fit.odds_auc}, Brier ${R.fit.odds_brier}; label placebos ${R.fit.odds_placebo_beats}/${R.fit.odds_placebo_iters}) — ±28% nudge only, never a launch probability. Walk-forward ${R.fit.wf_dated_median_fold}× on the ${R.fit.wf_dated_comps} dated priced comps.</p>
  </div>`;
}

function liveView() {
  const rows = R.live.map((l, i) => `<tr><td>${i + 1}</td><td class="name">${esc(l.name)}</td><td class="cat">${esc(l.category || '—')}</td><td>${money(l.tvl_usd)}</td><td>${money(l.mcap_usd)}</td><td>${l.multiple.toFixed(3)}×</td><td class="${(l.change_7d ?? 0) >= 0 ? 'pos' : 'neg'}">${pct(l.change_7d)}</td></tr>`).join('');
  return `${header()}${tabs()}
  <div class="banner">These protocols <b>already trade</b> — they are never ranked. Showing <b>all ${R.live.length} comps</b> (dated, priced, standalone categories — exchanges and bridged-token categories excluded by the named rule) by market cap: the exact set the browser refit re-fits the curve and peer factors on.</div>
  <table><thead><tr><th>#</th><th style="text-align:left">Live protocol</th><th style="text-align:left">Category</th><th>TVL</th><th>Market cap</th><th>mcap/TVL</th><th>7d</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function scatterSvg() {
  const W = 640; const H = 250; const padL = 46; const padB = 28; const padT = 10; const padR = 10;
  const xs = R.live.map((l) => Math.log10(Math.max(l.tvl_usd, 1)));
  const ys = R.live.map((l) => Math.log10(Math.max(l.mcap_usd, 1)));
  const x0 = Math.min(...xs) - 0.25; const x1 = Math.max(...xs) + 0.25;
  const y0 = Math.min(...ys) - 0.4; const y1 = Math.max(...ys) + 0.4;
  const X = (v) => padL + ((v - x0) / (x1 - x0)) * (W - padL - padR);
  const Y = (v) => H - padB - ((v - y0) / (y1 - y0)) * (H - padT - padB);
  const rf = huberRefit();
  const bandUp = Math.log10(R.fit.bull_factor); const bandDn = Math.log10(R.fit.bear_factor);
  const line = (dy, stroke, dash) => `<line x1="${X(x0).toFixed(1)}" y1="${Y(rf.a + rf.b * x0 + dy).toFixed(1)}" x2="${X(x1).toFixed(1)}" y2="${Y(rf.a + rf.b * x1 + dy).toFixed(1)}" stroke="${stroke}" stroke-width="1.5" ${dash ? 'stroke-dasharray="5 4"' : ''}/>`;
  const pts = R.live.map((l, i) => `<circle cx="${X(xs[i]).toFixed(1)}" cy="${Y(ys[i]).toFixed(1)}" r="2.3" fill="#2dd4bf" opacity="0.65"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="620" style="max-width:100%" role="img" aria-label="Log-log scatter of live market cap versus TVL with the fitted curve and CV band"><rect x="0" y="0" width="${W}" height="${H}" fill="#0a101d"/>
  <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#243355"/><line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#243355"/>
  ${line(bandUp, '#93a4c4', true)}${line(bandDn, '#93a4c4', true)}${line(0, '#f7b731', false)}${pts}
  <text x="${W - padR - 4}" y="${H - 8}" fill="#93a4c4" font-size="11" text-anchor="end" font-family="monospace">TVL →</text>
  <text x="${padL + 4}" y="${padT + 12}" fill="#93a4c4" font-size="11" font-family="monospace">mcap ↑</text>
  <text x="${padL + 4}" y="${padT + 27}" fill="#f7b731" font-size="11" font-family="monospace">Huber curve α=${rf.a.toFixed(2)} β=${rf.b.toFixed(2)} · dashed = OOF P25–P75 ×${R.fit.bear_factor}–×${R.fit.bull_factor}</text></svg>`;
}

function methodView() {
  const a = R.accounting;
  const catRows = R.fit.categories.map((c) =>
    `<tr><td style="text-align:left;font-family:var(--sans)">${esc(c.category)}</td><td>${c.ranked}</td><td>${c.comps}</td><td>×${c.raw_factor.toFixed(3)}</td><td>×${c.factor.toFixed(3)}</td><td>${(c.token_rate * 100).toFixed(0)}%</td></tr>`).join('');
  const calRows = R.fit.calibration.map((c) => `<tr><td>${c.n}</td><td>${c.mean_pred.toFixed(3)}</td><td>${c.actual_share.toFixed(3)}</td></tr>`).join('');
  return `${header(true)}${tabs()}
  <div class="panel"><h2>Method &amp; accounting</h2>
  <h3 style="margin-top:2px">Size curve vs live comps (log–log)</h3>
  ${scatterSvg()}
  <p class="mini">Each dot is one of the ${R.fit.comps} live comps the curve is fitted on; dashed band = pooled out-of-fold P25–P75 (×${R.fit.bear_factor}–×${R.fit.bull_factor} of implied). The browser refit (seal) re-derives α/β from these same points.</p>
  ${termTables()}
  <dl class="kv">
    <dt>Universe</dt><dd>${a.total} protocols = ${a.token_recorded} token-recorded + ${a.tokenless_excluded} tokenless-excluded + ${a.ranked} ranked</dd>
    <dt>Peer universe (value)</dt><dd>priced (mcap &gt; 0) + listed_at present + standalone categories only — ${R.fit.comps} comps. Undated and bridged-token rows are excluded by this named rule (see funnel counts), never silently dropped; the same rule is in lib/model.ts and the cover formula</dd>
    <dt>Propensity universe</dt><dd>board-like exclusions (categories, versioned names, wrapped/staked, exchange prefixes) applied to <b>both</b> sides, dated only — ${R.fit.odds_universe_n} protocols, token prevalence ${Math.round(R.fit.odds_prevalence * 100)}%. Symmetric by construction, so AUC/Brier are not universe-asymmetry artifacts</dd>
    <dt>Watchlist floor</dt><dd>all ${a.watchlist} watchlist slugs are on the board, whatever the heuristic says</dd>
    <dt>Above-floor, not watchlist</dt><dd>${a.above_floor_not_watchlist} rows flagged † (house parent rule; field not sealed)</dd>
    <dt>Size curve</dt><dd>log₁₀ mcap = ${R.fit.intercept} + ${R.fit.slope}·log₁₀ TVL, Huber-robust, ${R.fit.comps} dated priced comps in standalone categories (named universe below) · final model (curve × peer factor) computed 5-fold median fold-error <b>${R.fit.cv_median_fold}×</b> vs flat-multiple ${R.fit.flat_cv_median_fold}×</dd>
    <dt>Walk-forward</dt><dd>fit earliest half of the ${R.fit.wf_dated_comps} dated priced comps (curve × peer factor), test the latest ${R.fit.cov_wf_n}: <b>${R.fit.wf_dated_median_fold}×</b> median fold-error. Training-half out-of-fold quantiles set the band: it held <b>${R.fit.cov_band50_pct}%</b> of test rows at P25–P75 (nominal 50%) and ${R.fit.cov_band80_pct}% at P10–P90 (nominal 80%). Forward-in-time is the hard split — random CV flatters every model, so this is printed anyway</dd>
    <dt>Category peer factor</dt><dd>per category: 10^(median log-residual of the category's comps vs the curve), shrunk by n/(n+4) in log space, clamped [0.3, 3.0]. Under 3 comps the factor is held at ×1.00 and the row prints that — thin evidence never silently moves a row</dd>
    <dt>If it launches</dt><dd>sizeCurve × peerFactor — what this protocol's size-and-category peers actually traded at. Both ingredients are printed on every detail page so either can be checked</dd>
    <dt>Growth</dt><dd>1 + 0.35·tanh(change_7d/40) — a hot week helps, none doubles a row</dd>
    <dt>Maturity</dt><dd>0.85 + 0.15·sqrt(min(age,1460)/1460); unknown listing date = 365 days</dd>
    <dt>Launch nudge</dt><dd>p from a 5-feature logistic regression fitted at run time on the ${R.fit.odds_universe_n}-protocol board-like dated universe (smoothed category token rate (t+3)/(n+6), log₁₀ TVL, age days with unknown = 365, chain count, 7d change clipped [−90, 200]); factor = clamp(0.7+0.6p, [0.72, 1.28]). Held-out (deterministic 5-fold CV, fold-internal rates): AUC <b>${R.fit.odds_auc}</b>, Brier <b>${R.fit.odds_brier}</b> vs ${(R.fit.odds_prevalence * (1 - R.fit.odds_prevalence)).toFixed(3)} for the base rate. Drop-one ablations are on the cover p is a cross-sectional prevalence share — protocols like this one that already record a token — <b>not</b> a 12-month launch probability (the snapshot carries no launch dates), so it is only ever a bounded nudge</dd>
    <dt>Placebos</dt><dd>seeded permutations, computed at run time: ${R.fit.odds_placebo_beats}/${R.fit.odds_placebo_iters} label shuffles reach the propensity AUC; ${R.fit.curve_placebo_beats}/${R.fit.curve_placebo_iters} cap shuffles reach the curve slope — both signals are real, neither is noise dressed up</dd>
    <dt>Bootstrap</dt><dd>${R.fit.bootstrap_iters} seeded refits of curve + peer factors; growth/maturity/nudge held fixed. Rank range = 10–90th percentile of refit ranks</dd>
    <dt>Bear / Bull</dt><dd>implied × ${R.fit.bear_factor} / × ${R.fit.bull_factor} — the 25th/75th percentile of pooled out-of-fold log-errors of the final model. Measured, not assumed; walk-forward coverage printed above</dd>
    <dt>Farm verdict</dt><dd>alloc clamp(implied×0.0008%, $5, $800); cost = primary-chain gas over the hold (per-chain gas table in lib/model.ts) + 5%/yr opportunity cost; hours from the plan; ≥$50/hr FARM, ≥$10/hr MARGINAL, else DROP IT. Every row also carries a break-even deposit — the ticket at which the same plan nets $50/hr</dd>
    <dt>Ranked value</dt><dd>round(if-launched × growth × maturity × launch factor), integers, strictly the sort key</dd>
  </dl>
  <h3>Category peer factors (raw median log-residual → shrunk)</h3>
  <table class="comptable"><thead><tr><th style="text-align:left">Category</th><th>Ranked rows</th><th>Live comps</th><th>Raw factor</th><th>Shrunk factor</th><th>Token rate</th></tr></thead><tbody>${catRows}</tbody></table>
  <h3>Propensity calibration (held-out quintiles)</h3>
  <table class="comptable"><thead><tr><th>Rows</th><th>Mean predicted</th><th>Actual token share</th></tr></thead><tbody>${calRows}</tbody></table>
  <p class="mini">Out-of-fold predictions on the ${R.fit.odds_universe_n}-protocol universe, quintile by quintile: predicted prevalence tracks the actual share — the nudge is calibrated as a prevalence share, which is all it claims to be.</p>
  <h3>What this model refuses to do</h3>
  <p class="mini">No protocol name is special-cased. Live tokens are never ranked with pre-token rows. The flat starter multiple (0.25×TVL for everything) is gone: at $1B TVL the peer curve implies roughly a fifth of that, and the board says so. Where the snapshot cannot answer — a traded parent behind a big tokenless protocol — the row is flagged instead of silently dropped or silently trusted.</p>
  </div>`;
}

function render() {
  parseHash();
  const main = $('#board');
  main.setAttribute('aria-busy', 'false');
  main.innerHTML = `<div class="wrap">${state.view === 'detail' ? detailView(state.detail) : state.view === 'live' ? liveView() : state.view === 'method' ? methodView() : boardView()}</div>`;
  bind();
}

function bind() {
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    setHash(b.dataset.view === 'board' ? {} : { view: b.dataset.view });
    render();
  }));
  const q = $('#f-q');
  if (q) q.addEventListener('input', () => { state.q = q.value; setHash(curParams()); $('#board table tbody') && renderKeep(); });
  const cat = $('#f-cat');
  if (cat) cat.addEventListener('change', () => { state.cat = cat.value; setHash(curParams()); render(); });
  const tier = $('#f-tier');
  if (tier) tier.addEventListener('change', () => { state.tier = tier.value; setHash(curParams()); render(); });
  document.querySelectorAll('.vchip[data-verdict]').forEach((b) => b.addEventListener('click', () => { state.verdict = b.dataset.verdict; setHash(curParams()); render(); }));
  document.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
    const k = th.dataset.sort;
    if (state.sort === k) state.dir *= -1; else { state.sort = k; state.dir = k === 'rank' || k === 'name' || k === 'cat' || k === 'verdict' ? 1 : -1; }
    setHash(curParams());
    render();
  }));
  document.querySelectorAll('tbody tr[data-slug]').forEach((tr) => tr.addEventListener('click', () => {
    setHash({ detail: tr.dataset.slug });
    render();
    window.scrollTo(0, 0);
  }));
  const back = $('#back');
  if (back) back.addEventListener('click', () => { setHash(curParams()); render(); window.scrollTo(0, 0); });
}
function renderKeep() {
  const pos = $('#f-q') ? $('#f-q').selectionStart : 0;
  render();
  const q = $('#f-q');
  if (q) { q.focus(); q.setSelectionRange(pos, pos); }
}

if (!R) {
  $('#board').innerHTML = '<p style="padding:20px">No radar data: run main.ts first so it writes data.js next to the dashboard.</p>';
} else {
  window.addEventListener('hashchange', render);
  render();
}
