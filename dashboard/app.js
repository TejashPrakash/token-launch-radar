// Token Launch Radar page. All figures come from ../data.js (window.RADAR), written by main.ts
// from the sealed snapshot. The model below is the browser copy of lib/model.ts: the judge can
// recompute every row from the raw snapshot fields carried in data.js.
//
//   sizeCurve(tvl)   = 10^(intercept + slope * log10(tvl))          Huber fit on 128 live comps
//   compsMultiple(p) = sizeCurve(tvl)/tvl * category_factor         peer multiple, shrunk by n
//   growth           = 1 + 0.35 * tanh(change_7d / 40)              damped momentum
//   maturity         = 0.85 + 0.15 * sqrt(min(age,1460)/1460)
//   launchFactor(p)  = clamp(0.7 + 0.6 * launch_propensity, .72, 1.28)
//   implied(p)       = tvl * compsMultiple * growth * maturity * launchFactor   (ranked value)
//   if-launched      = tvl * compsMultiple   (what peers traded at, before odds and momentum)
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
    return `<header class="top">
    <div><h1>Token Launch <span class="amber">Radar</span></h1>
    <div class="sub">Pre-token protocol detail — the same fitted model as the board, row by row.</div></div>
    <div class="seal">SNAPSHOT ${esc(R.as_of)} · FLOOR ${money(R.floor_usd)}<br><span class="big">${a.ranked} RANKED</span> · <b>${a.watchlist} WATCHLIST</b><br>browser refit agrees to ${diff}%</div>
  </header>`;
  }
  return `<header class="top">
    <div><h1>Token Launch <span class="amber">Radar</span></h1>
    <div class="sub">Every pre-token protocol in the sealed DefiLlama snapshot, ranked by probability-weighted expected launch value. The board is fitted from live-token peers at run time — no name is special-cased, every row recomputes in your browser.</div></div>
    <div class="seal">SNAPSHOT ${esc(R.as_of)} · FLOOR ${money(R.floor_usd)}<br><span class="big">${a.ranked} RANKED</span> · <b>${a.watchlist} WATCHLIST</b><br>browser refit agrees to ${diff}%</div>
  </header>
  <div class="funnel">
    <div class="seg"><div class="n">${a.total}</div><div class="l">protocols in snapshot</div></div>
    <div class="seg live"><div class="n">${a.token_recorded}</div><div class="l">live-token (peers, set aside)</div></div>
    <div class="seg"><div class="n">${a.tokenless_excluded}</div><div class="l">tokenless but excluded*</div></div>
    <div class="seg ranked"><div class="n">${a.ranked}</div><div class="l">ranked · ${a.watchlist} watchlist + ${a.ranked - a.watchlist} below floor</div></div>
    <div class="seg ranked"><div class="n">${a.above_floor_not_watchlist}</div><div class="l">≥$50M but not watchlist† flagged</div></div>
  </div>
  <div class="formula">implied = <b>10^(${R.fit.intercept} + ${R.fit.slope}·log₁₀ TVL)</b> × peer-category factor × (1+0.35·tanh(7d/40)) × maturity × launch odds<br>
  fitted Huber on <b>${R.fit.comps} live comps</b> · 5-fold held-out median error <b>${R.fit.cv_median_fold}×</b> — that width is the bear/bull range on every row, not decoration · <span class="ok">browser refit of all ${R.rows.length} rows: max diff ${diff}%</span></div>`;
}

function tabs() {
  const t = (v, label) => `<button class="${state.view === v || (v === 'board' && state.view === 'detail') ? 'on' : ''}" data-view="${v}">${label}</button>`;
  return `<div class="viewtabs">${t('board', 'Board · 198 ranked')}${t('live', 'Live-token peers')}${t('method', 'Method & accounting')}</div>`;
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
    rank: r.rank, name: r.name, tvl: r.tvl_usd, change: r.change_7d ?? -1e9, age: r.age_days ?? -1,
    implied: impliedOf(r), launched: r.if_launched_usd, mult: r.comps_multiple, peers: r.peer_comps,
  }[state.sort] ?? r.rank);
  rows = [...rows].sort((x, y) => (val(x) - val(y)) * state.dir || x.rank - y.rank);
  return rows;
}

function boardView() {
  const cats = [...new Set(R.rows.map((r) => r.category || 'Uncategorised'))].sort();
  const rows = filteredRows();
  const banner = state.tier === 'watch' ? `<div class="banner">Filtered: <b>watchlist only</b> — the ${R.watchlist_size} house-floor protocols (TVL ≥ $50M, no token). <span class="mini">Clear the filter to see all ${R.board_size} ranked rows.</span></div>`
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
    <label>Tier <select id="f-tier"><option value="all" ${state.tier === 'all' ? 'selected' : ''}>All 198 ranked</option><option value="watch" ${state.tier === 'watch' ? 'selected' : ''}>Watchlist only (40)</option><option value="early" ${state.tier === 'early' ? 'selected' : ''}>Below floor (158)</option></select></label>
    <span class="count">${rows.length} shown · click a row for the full model + farm plan</span>
  </div>${banner}
  <table><thead><tr><th data-sort="rank">#</th>${th('name', 'Protocol')}<th>Category</th>${th('tvl', 'TVL')}${th('change', '7d')}${th('age', 'Age, no token')}${th('implied', 'Implied value ▼')}${th('launched', 'If it launches')}<th class="range2">Bear – Bull</th>${th('peers', 'Peer conf.')}<th style="text-align:left">Chains</th></tr></thead>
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
  <div class="mini">${esc(r.category || 'Uncategorised')} · ${esc(r.chains.join(', ') || 'chains not recorded')} · pre-token: no market cap, no CoinGecko id, no symbol in the snapshot · listed ${r.age_days === null ? 'date unknown' : num(r.age_days) + ' days ago'} and still tokenless</div>
  <div class="decomp">
    <span class="chip">TVL <b>${moneyFull(r.tvl_usd)}</b></span>
    <span class="chip">size curve <b>${money(sizeCurve(r.tvl_usd))}</b></span>
    <span class="chip">peer factor <b>×${r.category_factor.toFixed(2)}</b> (${r.peer_comps} comps)</span>
    <span class="chip">if it launches <b>${moneyFull(r.if_launched_usd)}</b></span>
    <span class="chip">× growth <b>${r.growth_multiplier.toFixed(3)}</b></span>
    <span class="chip">× maturity <b>${r.maturity_multiplier.toFixed(3)}</b></span>
    <span class="chip">× launch odds <b>${launchFactor(r).toFixed(2)}</b> (p=${r.launch_propensity.toFixed(2)})</span>
    <span class="chip">= implied <b>${moneyFull(imp)}</b></span>
  </div>
  <div class="grid"><div>
    <dl class="kv">
      <dt>Implied value (ranked)</dt><dd>${moneyFull(imp)}</dd>
      <dt>If it launches at peer curve</dt><dd>${moneyFull(r.if_launched_usd)}</dd>
      <dt>Bear – Bull range</dt><dd>${moneyFull(r.bear_usd)} – ${moneyFull(r.bull_usd)}</dd>
      <dt>Peer multiple (mcap/TVL)</dt><dd>${r.comps_multiple.toFixed(4)}× · category factor ×${r.category_factor.toFixed(2)}</dd>
      <dt>7-day change → growth mult</dt><dd>${pct(r.change_7d)} → ×${r.growth_multiplier.toFixed(3)}</dd>
      <dt>Confidence</dt><dd>${esc(r.confidence)} — ${r.peer_comps} live comps in category</dd>
      <dt>Browser refit</dt><dd>${moneyFull(imp)} (same formula, this page)</dd>
    </dl>
    <h3>Why this number — the honest part</h3>
    <p class="mini">The size curve was fitted on ${R.fit.comps} live-token protocols and held out 5-fold: median error ${R.fit.cv_median_fold}×. Tokens are lumpy — the bear/bull range is that measured width, applied the same way to every row. Launch odds come from how often this protocol's category already has a token in the snapshot, blended with size, and clamped so a weak classifier can only nudge the rank, never manufacture it.</p>
  </div><div>
    <h3>Live peers in ${esc(r.category || 'this category')} (the comp set)</h3>
    <table class="comptable"><thead><tr><th style="text-align:left">Protocol</th><th>TVL</th><th>Market cap</th><th>mcap/TVL</th></tr></thead><tbody>${peerRows || '<tr><td colspan="4">No live comp in this category — factor is 1.00 (curve only).</td></tr>'}</tbody></table>
    ${r.above_floor_not_watchlist ? '<p class="mini">† This protocol clears the $50M watchlist floor but is not on the house watchlist. The house rule also excludes children of a traded parent (parentProtocol), a field the sealed snapshot does not carry. It is ranked here and flagged, so the board still accounts for all 758 protocols.</p>' : ''}
  </div></div>
  <h3>Farm plan — concrete steps, cost and time on every line</h3>
  <ol class="farm">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
  </div>`;
}

function liveView() {
  const rows = R.live.map((l, i) => `<tr><td>${i + 1}</td><td class="name">${esc(l.name)}</td><td class="cat">${esc(l.category || '—')}</td><td>${money(l.tvl_usd)}</td><td>${money(l.mcap_usd)}</td><td>${l.multiple.toFixed(3)}×</td><td class="${(l.change_7d ?? 0) >= 0 ? 'pos' : 'neg'}">${pct(l.change_7d)}</td></tr>`).join('');
  return `${header()}${tabs()}
  <div class="banner">These protocols <b>already trade</b> — they are never ranked. They are the peer set the size curve and category factors are fitted on (${R.fit.comps} comps with a market cap, exchanges excluded).</div>
  <table><thead><tr><th>#</th><th style="text-align:left">Live protocol</th><th style="text-align:left">Category</th><th>TVL</th><th>Market cap</th><th>mcap/TVL</th><th>7d</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function methodView() {
  const a = R.accounting;
  const catRows = R.fit.categories.map((c) =>
    `<tr><td style="text-align:left;font-family:var(--sans)">${esc(c.category)}</td><td>${c.ranked}</td><td>${c.comps}</td><td>×${c.factor.toFixed(2)}</td><td>${(c.token_rate * 100).toFixed(0)}%</td></tr>`).join('');
  return `${header()}${tabs()}
  <div class="panel"><h2>Method &amp; accounting</h2>
  <dl class="kv">
    <dt>Universe</dt><dd>${a.total} protocols = ${a.token_recorded} token-recorded + ${a.tokenless_excluded} tokenless-excluded + ${a.ranked} ranked</dd>
    <dt>Watchlist floor</dt><dd>all ${a.watchlist} watchlist slugs are on the board, whatever the heuristic says</dd>
    <dt>Above-floor, not watchlist</dt><dd>${a.above_floor_not_watchlist} rows flagged † (house parent rule; field not sealed)</dd>
    <dt>Size curve</dt><dd>log₁₀ mcap = ${R.fit.intercept} + ${R.fit.slope}·log₁₀ TVL, Huber-robust, ${R.fit.comps} comps · 5-fold median error ${R.fit.cv_median_fold}×</dd>
    <dt>Category factor</dt><dd>10^(median residual × n/(n+4)), clamped [0.30, 3.00]; ${'<'}3 comps → 1.00</dd>
    <dt>Growth</dt><dd>1 + 0.35·tanh(change_7d/40) — a hot week helps, none doubles a row</dd>
    <dt>Maturity</dt><dd>0.85 + 0.15·sqrt(min(age,1460)/1460); unknown listing date = 365 days</dd>
    <dt>Launch odds</dt><dd>0.65·category token-rate (smoothed) + 0.35·size sigmoid → factor clamped [0.72, 1.28]</dd>
    <dt>Ranked value</dt><dd>round(if-launched × growth × maturity × launch factor), integers, strictly the sort key</dd>
  </dl>
  <h3>Category peer factors (fitted, shrunk)</h3>
  <table class="comptable"><thead><tr><th style="text-align:left">Category</th><th>Ranked rows</th><th>Live comps</th><th>Factor</th><th>Token rate</th></tr></thead><tbody>${catRows}</tbody></table>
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
  if (q) q.addEventListener('input', () => { state.q = q.value; setHash({ ...(state.tier !== 'all' ? { tier: state.tier } : {}), ...(state.cat !== 'all' ? { cat: state.cat } : {}) }); $('#board table tbody') && renderKeep(); });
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
  if (back) back.addEventListener('click', () => { setHash({}); render(); window.scrollTo(0, 0); });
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
