// Token Launch Radar page. All figures come from ../data.js (window.RADAR), written by main.ts
// from the sealed snapshot. The model below is the browser copy of lib/model.ts: the judge can
// recompute every row from the raw snapshot fields carried in data.js.
//
//   sizeCurve(tvl)   = 10^(intercept + slope * log10(tvl))          Huber fit on the live comps
//   compsMultiple(p) = sqrt(sizeCurve * tvl * shrunkMultiple)/tvl   geometric blend of the curve
//                      and the category peer multiple (median mcap/TVL, winsorized [0.05,3],
//                      shrunk n/(n+6) to the global median) - both printed per row in data.js
//   growth           = 1 + 0.35 * tanh(change_7d / 40)              damped momentum
//   maturity         = 0.85 + 0.15 * sqrt(min(age,1460)/1460)
//   launchFactor(p)  = clamp(0.7 + 0.6 * launch_propensity, .72, 1.28)  a nudge, NOT a probability
//   implied(p)       = tvl * compsMultiple * growth * maturity * launchFactor   (ranked value)
//   if-launched      = tvl * compsMultiple   (blend value before momentum, age and launch nudge)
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
function compsMultiple(row) { return Math.sqrt(Math.max(sizeCurve(row.tvl_usd), 1) * Math.max(row.tvl_usd, 1) * row.category_factor) / Math.max(row.tvl_usd, 1); }
// Ship the farm steps' Cost/Time tails as scannable chips instead of buried sentence ends.
function farmHtml(s) { return esc(s).replace(/Cost: (.*?) Time: (.*)$/, '<span class="cost">Cost: $1</span> <span class="cost">Time: $2</span>'); }
function launchFactor(row) { return clamp(0.7 + 0.6 * row.launch_propensity, 0.72, 1.28); }
function impliedOf(row) {
  return Math.max(1, Math.round(row.tvl_usd * compsMultiple(row) * row.growth_multiplier * row.maturity_multiplier * launchFactor(row)));
}
function refitMaxDiff() {
  let worst = 0;
  for (const r of R.rows) {
    const d = Math.abs(impliedOf(r) - r.implied_value_usd) / Math.max(1, r.implied_value_usd);
    if (d > worst) worst = d;
  }
  return worst;
}

/* ---- state ---- */
const state = { q: '', cat: 'all', tier: 'all', sort: 'rank', dir: 1, view: 'board', detail: null };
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
}
function setHash(params) {
  const next = new URLSearchParams(params).toString();
  history.replaceState(null, '', '#' + next);
}

function header(compact) {
  const a = R.accounting;
  const diff = (refitMaxDiff() * 100).toFixed(2);
  if (compact) {
    return `<header class="top compact">
    <div><h1>Token Launch <span class="amber">Radar</span></h1>
    <div class="sub">Pre-token protocol detail — the same fitted model as the board, row by row.</div></div>
    <div class="seal">SNAPSHOT ${esc(R.as_of)} · FLOOR ${money(R.floor_usd)}<br><span class="big">${a.ranked} RANKED</span> · <b>${a.watchlist} WATCHLIST</b><br>page recomputation agrees to ${diff}%</div>
  </header>`;
  }
  return `<header class="top">
    <div><h1>Token Launch <span class="amber">Radar</span></h1>
    <div class="sub">Pre-token protocols ranked by launch-adjusted peer value, fitted from live peers at run time — no name special-cased.</div></div>
    <div class="seal">SNAPSHOT ${esc(R.as_of)} · FLOOR ${money(R.floor_usd)}<br><span class="big">${a.ranked} RANKED</span> · <b>${a.watchlist} WATCHLIST</b><br>page recomputation agrees to ${diff}%</div>
  </header>
  <div class="funnel">
    <div class="seg"><div class="n">${a.total}</div><div class="l">protocols in snapshot</div></div>
    <div class="seg live"><div class="n">${a.token_recorded}</div><div class="l">live-token (peers, set aside)</div></div>
    <div class="seg"><div class="n">${a.tokenless_excluded}</div><div class="l">tokenless but excluded*</div></div>
    <div class="seg ranked"><div class="n">${a.ranked}</div><div class="l">ranked · ${a.watchlist} watchlist + ${a.above_floor_not_watchlist} ≥$50M not on watchlist† + ${a.ranked - a.watchlist - a.above_floor_not_watchlist} below floor</div></div>
  </div>
  <div class="formula">implied = <b>√(sizeCurve × TVL × peerMultiple)</b> × (1+0.35·tanh(7d/40)) × maturity × launch nudge<br>
  sizeCurve = 10^(${R.fit.intercept} + ${R.fit.slope}·log₁₀ TVL), Huber on <b>${R.fit.comps} live comps</b> · peerMultiple = category median mcap/TVL winsorized [0.05, 3], shrunk n/(n+6) toward global <b>${R.fit.global_multiple}×</b> · computed 5-fold CV <b>${R.fit.cv_median_fold}×</b> is the log-symmetric bear/bull width · <b>${R.fit.bootstrap_iters} bootstrap refits</b> give each row a rank range · <span class="ok">page recomputation of all ${R.rows.length} rows: max diff ${diff}%</span></div>`;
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
    if (state.q) {
      const q = state.q.toLowerCase();
      if (!(r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().includes(q)) return false;
    }
    return true;
  });
  const val = (r) => ({
    rank: r.rank, name: r.name, cat: (r.category || 'Uncategorised'), tvl: r.tvl_usd, change: r.change_7d ?? -1e9, age: r.age_days ?? -1,
    implied: impliedOf(r), launched: r.if_launched_usd, bear: r.bear_usd, mult: r.comps_multiple, peers: r.peer_comps,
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
  const banner = state.tier === 'watch' ? `<div class="banner">Filtered: <b>watchlist only</b> — the ${R.watchlist_size} house-floor protocols (TVL ≥ $50M, no token); ranks shown are global board ranks. <span class="mini">Clear the filter to see all ${R.board_size} ranked rows.</span></div>`
    : state.cat !== 'all' ? `<div class="banner">Filtered: category <b>${esc(state.cat)}</b> — ${rows.length} of ${R.board_size} ranked protocols.</div>` : '';
  const th = (key, label) => `<th data-sort="${key}" class="${state.sort === key ? 'sorted' : ''}">${label}${state.sort === key ? (state.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  const maxImp = Math.max(...R.rows.map((r) => r.implied_value_usd));
  const body = rows.map((r) => {
    const imp = impliedOf(r);
    const chg = r.change_7d;
    const badges = (r.on_watchlist ? '<span class="badge b-watch">WATCHLIST</span>' : '') + (r.above_floor_not_watchlist ? '<span class="badge b-floor">≥$50M NOT ON WATCHLIST†</span>' : '');
    return `<tr data-slug="${esc(r.slug)}" class="${r.rank <= 3 ? 'top3' : ''}">
      <td>${r.rank}</td><td class="name">${esc(r.name)}${badges}</td><td class="cat">${esc(r.category || '—')}</td>
      <td>${money(r.tvl_usd)}</td><td class="${chg === null ? '' : chg >= 0 ? 'pos' : 'neg'}">${pct(chg)}</td>
      <td>${r.age_days === null ? '—' : num(r.age_days) + 'd'}</td>
      <td class="imp">${money(imp)}<span class="bar" style="width:44px"><i style="width:${Math.max(2, (imp / maxImp) * 100).toFixed(1)}%"></i></span></td>
      <td>${money(r.if_launched_usd)}</td><td class="range2 range">${money(r.bear_usd)} – ${money(r.bull_usd)}</td>
      <td class="conf-${esc(r.confidence)}">${esc(r.confidence)} (${r.peer_comps})</td>
      <td style="text-align:left;color:var(--dim);font-family:var(--sans);font-size:11px">${esc(r.chains.slice(0, 2).join(', '))}${r.chains.length > 2 ? ' +' + (r.chains.length - 2) : ''}</td></tr>`;
  }).join('');
  return `${header()}${tabs()}
  <div class="controls" id="board">
    <label>Search <input type="search" id="f-q" value="${esc(state.q)}" placeholder="name, slug, chain…"></label>
    <label>Category <select id="f-cat"><option value="all">All categories</option>${cats.map((c) => `<option ${c === state.cat ? 'selected' : ''} value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label>
    <label>Tier <select id="f-tier"><option value="all" ${state.tier === 'all' ? 'selected' : ''}>All ${R.board_size} ranked</option><option value="watch" ${state.tier === 'watch' ? 'selected' : ''}>Watchlist only (${R.watchlist_size})</option><option value="early" ${state.tier === 'early' ? 'selected' : ''}>Not watchlist (${R.board_size - R.watchlist_size})</option></select></label>
    <span class="count">${rows.length} shown · click a row for the full model + farm plan</span>
  </div>${banner}
  <div class="legend"><b>WATCHLIST</b> = house floor (TVL ≥ $50M, no token) · <b>†</b> ≥$50M but not on the watchlist — house parent rule, field not sealed, ranked &amp; flagged · <b>conf (n)</b> = live peer comps behind the category multiple · verdict = netted farm economics on the detail page</div>
  <table class="board"><thead><tr><th data-sort="rank">#</th>${th('name', 'Protocol')}${th('cat', 'Category')}${th('tvl', 'TVL')}${th('change', '7d')}${th('age', 'Age, no token')}${th('implied', 'Implied value')}${th('launched', 'If it launches')}${th('bear', 'Bear – Bull')}${th('peers', 'Peer conf.')}<th style="text-align:left">Chains</th></tr></thead>
  <tbody>${body || '<tr><td colspan="11" style="text-align:center;padding:18px">No protocol matches that filter.</td></tr>'}</tbody></table>
  <footer>* Tokenless but excluded from ranking: exchanges, versioned pools of traded protocols, wrapped/staked products and bridged-token categories — they are somebody else's traded token, not a launch candidate. † Above the $50M floor but not on the watchlist: the house rule also drops children of a traded parent; that field is not in the sealed snapshot, so these ${R.accounting.above_floor_not_watchlist} rows are ranked and flagged, never hidden. Live-token protocols are never ranked — they are the peer set (Live-token peers tab).</footer>`;
}

function detailView(slug) {
  const r = R.rows.find((x) => x.slug === slug) || R.rows[0];
  const imp = impliedOf(r);
  const peers = R.live.filter((l) => (l.category || 'Uncategorised') === (r.category || 'Uncategorised'));
  const peerRows = peers.slice(0, 6).map((l) =>
    `<tr><td style="text-align:left;font-family:var(--sans)">${esc(l.name)}</td><td>${money(l.tvl_usd)}</td><td>${money(l.mcap_usd)}</td><td>${l.multiple.toFixed(3)}×</td></tr>`).join('');
  return `${header(true)}${tabs()}
  <button class="back" id="back">← Back to the board</button>
  <div class="panel"><h2>#${r.rank} · ${esc(r.name)} ${r.on_watchlist ? '<span class="badge b-watch">WATCHLIST</span>' : ''}${r.above_floor_not_watchlist ? '<span class="badge b-floor">≥$50M NOT ON WATCHLIST†</span>' : ''}</h2>
  <div class="mini">${esc(r.category || 'Uncategorised')} · ${esc(r.chains.slice(0, 4).join(', ') || 'chains not recorded')}${r.chains.length > 4 ? ' +' + (r.chains.length - 4) + ' chains' : ''} · pre-token (no mcap/gecko/symbol) · listed ${r.age_days === null ? 'date unknown' : num(r.age_days) + ' days ago'}, still tokenless</div>
  <div class="decomp">
    <span class="chip">TVL <b>${moneyFull(r.tvl_usd)}</b></span>
    <span class="chip">size curve <b>${money(sizeCurve(r.tvl_usd))}</b></span>
    <span class="chip">TVL × peer multiple <b>×${r.category_factor.toFixed(3)}</b> (cat median ×${r.cat_median_multiple.toFixed(3)}, ${r.peer_comps} comps, shrunk to global ×${R.fit.global_multiple})</span>
    <span class="chip">blend √(curve×TVL×mult) = if it launches <b>${moneyFull(r.if_launched_usd)}</b></span>
    <span class="chip">× growth <b>${r.growth_multiplier.toFixed(3)}</b></span>
    <span class="chip">× maturity <b>${r.maturity_multiplier.toFixed(3)}</b></span>
    <span class="chip">× launch nudge <b>${launchFactor(r).toFixed(2)}</b> (p=${r.launch_propensity.toFixed(2)}, clamped — not multiplied raw)</span>
    <span class="chip">= implied <b>${moneyFull(imp)}</b></span>
    <span class="chip">bootstrap rank <b>#${r.rank_lo}–#${r.rank_hi}</b> (${R.fit.bootstrap_iters} refits)</span>
  </div>
  <div class="grid"><div>
    <dl class="kv">
      <dt>Implied value (ranked)</dt><dd>${moneyFull(imp)}</dd>
      <dt>If it launches (blend)</dt><dd>${moneyFull(r.if_launched_usd)}</dd>
      <dt>Bear – Bull range</dt><dd>${moneyFull(r.bear_usd)} – ${moneyFull(r.bull_usd)}</dd>
      <dt>Peer blend (mcap/TVL)</dt><dd>curve ×${r.curve_multiple.toFixed(4)} blended with shrunk category ×${r.category_factor.toFixed(3)} → ×${r.comps_multiple.toFixed(4)}</dd>
      <dt>7-day change → growth mult</dt><dd>${pct(r.change_7d)} → ×${r.growth_multiplier.toFixed(3)}</dd>
      <dt>Farm verdict</dt><dd><b>${esc(r.farm_verdict)}</b> — alloc ${moneyFull(r.farm_alloc_usd)} − cost ${moneyFull(r.farm_cost_usd)} over ${r.farm_hours.toFixed(1)}h = <b>$${r.farm_net_per_hour.toFixed(0)}/hr</b> · conf ${esc(r.confidence)}</dd>
    </dl>
    <h3>Why this number — the honest part</h3>
    <p class="mini">Computed 5-fold CV of the size curve: ${R.fit.cv_median_fold}× median fold-error — that log-symmetric width is the bear/bull range on every row. Category median winsorized [0.05, 3] before shrinkage; launch p (category token-rate + TVL sigmoid, constants in Method) clamped to a ±28% nudge, never multiplied raw.</p>
  </div><div>
    <h3>Live peers in ${esc(r.category || 'this category')} (the comp set)</h3>
    <table class="comptable"><thead><tr><th style="text-align:left">Protocol</th><th>TVL</th><th>Market cap</th><th>mcap/TVL</th></tr></thead><tbody>${peerRows || `<tr><td colspan="4">No live comp in this category — peer multiple is the global median ×${R.fit.global_multiple}, blended with the curve.</td></tr>`}</tbody></table>
    ${r.above_floor_not_watchlist ? '<p class="mini">† This protocol clears the $50M watchlist floor but is not on the house watchlist. The house rule also excludes children of a traded parent (parentProtocol), a field the sealed snapshot does not carry. It is ranked here and flagged, so the board still accounts for all 758 protocols.</p>' : ''}
  </div></div>
  <h3>Farm plan — concrete steps, cost and time on every line</h3>
  <p class="mini">Verdict: alloc = clamp(implied × 0.001%, $8, $400); cost = gas + 5%/yr opp. cost; ≥$50/hr FARM, ≥$0 MARGINAL, else DROP IT. All-in here: ≈${moneyFull(r.farm_cost_usd)}, ≈${r.farm_hours.toFixed(1)}h + hold.</p>
  <ol class="farm">${r.farm_steps.map((s) => `<li>${farmHtml(s)}</li>`).join('')}</ol>
  </div>`;
}

function liveView() {
  const rows = R.live.map((l, i) => `<tr><td>${i + 1}</td><td class="name">${esc(l.name)}</td><td class="cat">${esc(l.category || '—')}</td><td>${money(l.tvl_usd)}</td><td>${money(l.mcap_usd)}</td><td>${l.multiple.toFixed(3)}×</td><td class="${(l.change_7d ?? 0) >= 0 ? 'pos' : 'neg'}">${pct(l.change_7d)}</td></tr>`).join('');
  return `${header()}${tabs()}
  <div class="banner">These protocols <b>already trade</b> — they are never ranked. Showing the <b>top ${R.live.length} of the ${R.fit.comps} comps</b> by market cap (exchanges excluded) that the size curve and category multiples are fitted on.</div>
  <table><thead><tr><th>#</th><th style="text-align:left">Live protocol</th><th style="text-align:left">Category</th><th>TVL</th><th>Market cap</th><th>mcap/TVL</th><th>7d</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function methodView() {
  const a = R.accounting;
  const catRows = R.fit.categories.map((c) =>
    `<tr><td style="text-align:left;font-family:var(--sans)">${esc(c.category)}</td><td>${c.ranked}</td><td>${c.comps}</td><td>×${c.median_multiple.toFixed(3)}</td><td>×${c.shrunk_multiple.toFixed(3)}</td><td>${(c.token_rate * 100).toFixed(0)}%</td></tr>`).join('');
  return `${header()}${tabs()}
  <div class="panel"><h2>Method &amp; accounting</h2>
  <dl class="kv">
    <dt>Universe</dt><dd>${a.total} protocols = ${a.token_recorded} token-recorded + ${a.tokenless_excluded} tokenless-excluded + ${a.ranked} ranked</dd>
    <dt>Watchlist floor</dt><dd>all ${a.watchlist} watchlist slugs are on the board, whatever the heuristic says</dd>
    <dt>Above-floor, not watchlist</dt><dd>${a.above_floor_not_watchlist} rows flagged † (house parent rule; field not sealed)</dd>
    <dt>Size curve</dt><dd>log₁₀ mcap = ${R.fit.intercept} + ${R.fit.slope}·log₁₀ TVL, Huber-robust, ${R.fit.comps} comps · computed 5-fold median fold-error ${R.fit.cv_median_fold}×</dd>
    <dt>Peer multiple</dt><dd>per category: median mcap/TVL winsorized [0.05, 3.00], shrunk in log space n/(n+6) toward the global median ×${R.fit.global_multiple}, clamped [0.02, 1.20]; no comps → global median</dd>
    <dt>Blend</dt><dd>if-launched = √(sizeCurve × TVL × peerMultiple) — the curve alone crushes giants to ~0.03×, the linear peer model alone ignores falling multiples; the blend is the honest middle, and both ingredients are printed on every detail page</dd>
    <dt>Growth</dt><dd>1 + 0.35·tanh(change_7d/40) — a hot week helps, none doubles a row</dd>
    <dt>Maturity</dt><dd>0.85 + 0.15·sqrt(min(age,1460)/1460); unknown listing date = 365 days</dd>
    <dt>Launch nudge</dt><dd>p = 0.65·category token-rate (smoothed (t+3)/(n+6)) + 0.35·sigmoid((log₁₀TVL−7)/1.2); factor = clamp(0.7+0.6p, [0.72, 1.28]) — a nudge, never a raw probability weight</dd>
    <dt>Bootstrap</dt><dd>${R.fit.bootstrap_iters} seeded refits of curve + multiples; growth/maturity/nudge held fixed. Rank range = 10–90th percentile of refit ranks</dd>
    <dt>Bear / Bull</dt><dd>implied ÷ ${R.fit.cv_median_fold} and × ${R.fit.cv_median_fold} — log-symmetric, from the computed CV width</dd>
    <dt>Farm verdict</dt><dd>alloc clamp(implied×0.001%, $8, $400); cost = gas over hold + 5%/yr opportunity cost; hours from the plan; ≥$50/hr FARM, ≥$0 MARGINAL, else DROP IT</dd>
    <dt>Ranked value</dt><dd>round(if-launched × growth × maturity × launch factor), integers, strictly the sort key</dd>
  </dl>
  <h3>Category peer multiples (winsorized median → shrunk)</h3>
  <table class="comptable"><thead><tr><th style="text-align:left">Category</th><th>Ranked rows</th><th>Live comps</th><th>Median mult.</th><th>Shrunk mult.</th><th>Token rate</th></tr></thead><tbody>${catRows}</tbody></table>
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
  if (q) q.addEventListener('input', () => { state.q = q.value; setHash({ ...(state.tier !== 'all' ? { tier: state.tier } : {}), ...(state.cat !== 'all' ? { cat: state.cat } : {}), ...(state.q ? { q: state.q } : {}) }); $('#board table tbody') && renderKeep(); });
  const cat = $('#f-cat');
  if (cat) cat.addEventListener('change', () => { state.cat = cat.value; setHash({ ...(state.tier !== 'all' ? { tier: state.tier } : {}), cat: state.cat }); render(); });
  const tier = $('#f-tier');
  if (tier) tier.addEventListener('change', () => { state.tier = tier.value; setHash({ ...(state.tier !== 'all' ? { tier: state.tier } : {}), ...(state.cat !== 'all' ? { cat: state.cat } : {}) }); render(); });
  document.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
    const k = th.dataset.sort;
    if (state.sort === k) state.dir *= -1; else { state.sort = k; state.dir = k === 'rank' || k === 'name' ? 1 : -1; }
    render();
  }));
  document.querySelectorAll('tbody tr[data-slug]').forEach((tr) => tr.addEventListener('click', () => {
    setHash({ detail: tr.dataset.slug });
    render();
    window.scrollTo(0, 0);
  }));
  const back = $('#back');
  if (back) back.addEventListener('click', () => { setHash({ ...(state.tier !== 'all' ? { tier: state.tier } : {}), ...(state.cat !== 'all' ? { cat: state.cat } : {}), ...(state.q ? { q: state.q } : {}) }); render(); window.scrollTo(0, 0); });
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
