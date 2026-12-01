/* Token Radar — the page behind the board (radar-6).
 *
 * Reads window.RADAR (written by main.ts), rebuilds each protocol's farm economics at the reader's
 * own controls with the same steps lib/model.ts uses, and renders the board, the accounting, the
 * evidence scatter and the detail drawer. No network, no framework.
 *
 * What changed from radar-5, all of it measured on held-out folds of this snapshot:
 *   - odds peers: 453 dated protocols that are not exchange, bridge or liquid-staking products,
 *     not all 645 dated protocols. The 192 product peers carry their parent's token record, and
 *     including them flattened the size slope to 0.037. On the 453, age plus size scored 0.2162
 *     leave-one-out but 0.2321 walk-forward; age alone scored 0.2184 / 0.2261 (base 0.2481), so
 *     the size term failed the forward test and was dropped.
 *   - the odds shown here are forward: (R(a+2) - R(a)) / (1 - R(a)) on the fitted age curve, not
 *     the cumulative share R(a), which radar-5 printed as if it were a two-year chance.
 *   - value: size and seven-day growth carried both tests (LOO x3.212, walk-forward x3.018
 *     against flat x3.986 / x3.695); ln(age) made both worse once they were in (x3.292 / x3.213)
 *     and was dropped.
 */
(function () {
  'use strict';
  const R = window.RADAR;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const C = { farm: 90, marginal: 30, cohort: 20, shareCap: 0.02, realization: 0.25 };

  const money = (n) => {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  };
  const ageLabel = (y) => (y == null ? 'no date' : y < 1 ? Math.max(1, Math.round(y * 12)) + 'mo' : y.toFixed(1) + 'y');
  const growthLabel = (g) => (g == null ? '—' : (g > 0 ? '+' : '') + g.toFixed(1) + '%');
  const holdDaysFor = (age, tvl) => {
    const base = age == null ? 60 : age < 0.5 ? 75 : age < 1.5 ? 60 : 45;
    return base + (tvl < 2e7 ? 15 : 0);
  };
  const stepText = (text, cost, time) => text + ' Cost: ' + cost + '. Time: ' + time + '.';

  function actionFor(row, size) {
    const c = (row.cat || '').toLowerCase();
    const chain = row.chain || 'its main chain';
    const n = row.name;
    const s = '$' + size.toLocaleString('en-US');
    if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Supply ' + s + ' of USDC to ' + n + ' on ' + chain + ', then borrow 30% against it so both sides of the position count.';
    if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return 'Deposit ' + s + ' of USDC as margin on ' + n + ' on ' + chain + ' and open one small hedged position.';
    if (c.includes('dex') || c.includes('yield') || c.includes('farm')) return "Provide " + s + " of liquidity to " + n + "'s deepest pool on " + chain + ', in the pair its own page lists first.';
    if (c.includes('bridge') || c.includes('cross chain')) return 'Move ' + s + ' of USDC across ' + n + ' on ' + chain + ', then use the bridged funds in its app so both sides count.';
    if (c.includes('staking') || c.includes('restak')) return "Stake " + s + " of the chain's staking asset through " + n + ' and hold the receipt it issues.';
    if (c.includes('prediction')) return 'Fund ' + s + ' on ' + n + ' and place one position in a market that resolves after your hold.';
    if (c.includes('curator') || c.includes('allocator')) return 'Deposit ' + s + ' into a ' + n + ' vault on ' + chain + ' and keep the vault shares.';
    if (c.includes('stable')) return 'Mint or deposit ' + s + ' of the stable asset through ' + n + ' on ' + chain + '.';
    if (c.includes('rwa')) return "Mint " + s + " of " + n + "'s yield asset on " + chain + ' and hold it.';
    if (c.includes('insurance')) return 'Buy ' + s + ' of cover from ' + n + ' on ' + chain + ' and keep the policy open.';
    if (c.includes('index') || c.includes('etf')) return "Mint " + s + " of " + n + "'s index token on " + chain + ' and hold it.';
    return 'Deposit ' + s + ' of USDC into ' + n + ' on ' + chain + ' and keep the position open.';
  }

  function planFor(row, ticket, hold) {
    const size = ticket;
    const weekly = Math.max(1, Math.round(hold / 7));
    const chain = row.chain || 'its main chain';
    const dollars = '$' + size.toLocaleString('en-US');
    return [
      stepText('Create a fresh wallet on ' + chain + ' that holds only the money you plan to farm, and back up its seed phrase offline.', 'about $2 of gas for the first transaction', '10 minutes'),
      stepText(actionFor(row, size), dollars + ' of capital, and about $4 to $12 of gas', '20 minutes to set up'),
      stepText('Make one qualifying action a week for ' + weekly + ' weeks: a deposit, a borrow, a swap or a governance vote, using the same wallet each time.', 'about $2 of gas a week', weekly * 10 + ' minutes in all'),
      stepText('Keep the position open for ' + hold + ' days so your activity is counted in more than one of ' + row.name + "'s snapshots.", 'the ' + dollars + ' stays at work in the protocol', hold + ' days'),
      stepText("Read " + row.name + "'s own docs and points page for its airdrop terms, and note whether it counts deposits, volume or referrals.", 'nothing but the reading', '20 minutes'),
      stepText('Before you withdraw, claim only from the link ' + row.name + ' publishes on its own site; never pay a fee to claim.', 'no fee to check the claim page', '10 minutes'),
      stepText('Log the wallet address, every transaction hash, the dates and the amounts, so the position can be repeated or unwound cleanly.', 'nothing but the log', '5 minutes'),
    ];
  }

  function economics(row, ticket, drop, tbill) {
    const hold = holdDaysFor(row.age, row.tvl);
    const share = Math.min(C.shareCap, (C.cohort * ticket) / Math.max(1, row.tvl));
    const capture = row.iv * drop * share * C.realization;
    const ops = 18 + 3 * Math.ceil(hold / 7);
    const capital = (ticket * tbill * hold) / 365;
    const hours = 2.6 + 0.15 * Math.ceil(hold / 7);
    const net = (capture - ops - capital) / hours;
    return {
      verdict: net >= C.farm ? 'FARM' : net >= C.marginal ? 'MARGINAL' : 'SKIP',
      hold: hold, share: share, capture: capture, ops: ops, capital: capital, hours: hours, net: net,
    };
  }

  // ---------------------------------------------------------------- state
  const rows = R.rows.map((a) => ({
    rank: a[0], slug: a[1], name: a[2], cat: a[3], chain: a[4], tvl: a[5],
    chg: a[6], age: a[7], launch: a[8], odds: a[9], iv: a[10],
    baseVerdict: a[11], low: a[12], high: a[13], wl: a[14] === 1,
  }));
  for (const r of rows) r.multiple = r.launch / r.tvl;
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const state = {
    ticket: 5000, drop: 0.04, tbill: 0.045,
    verdict: 'ALL', lane: 'ALL', cat: 'ALL', q: '', sort: 'iv',
    selected: rows[0] ? rows[0].slug : null, mode: 'tvl',
  };

  function score(row) { return economics(row, state.ticket, state.drop, state.tbill); }
  function withEcon(list) { return list.map((r) => Object.assign({}, r, { econ: score(r) })); }

  // ---------------------------------------------------------------- static chrome
  $('asof').textContent = R.as_of;
  $('floor').textContent = money(R.floor_usd);
  $('foot-src').textContent = 'snapshot ' + R.as_of;
  $('checksum').textContent = 'board ' + R.checksum;
  $('ver').textContent = R.model.version;

  function renderKpis() {
    const all = withEcon(rows);
    const count = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    let total = 0;
    for (const r of all) { count[r.econ.verdict]++; total += r.iv; }
    const cards = [
      ['rankable', rows.length, 'pre-token rows', ''],
      ['farm', count.FARM, 'worth the hours', 'farm'],
      ['marginal', count.MARGINAL, 'thin at this ticket', 'marg'],
      ['skip', count.SKIP, 'not worth it', 'skip'],
      ['total implied', money(total), 'launch value x odds', 'imp'],
    ];
    $('kpis').innerHTML = cards.map((c) => '<div class="kpi ' + c[3] + '"><div class="k">' + c[0] + '</div><div class="v">' + c[1] + '</div><div class="s">' + c[2] + '</div></div>').join('');
  }

  function renderIntegrity() {
    const v = R.model.value, o = R.model.odds;
    const cells = [
      ['Value model · leave one out', '&times;' + v.loo.toFixed(2) + ' <em>vs flat &times;' + v.flat_loo.toFixed(2) + '</em>'],
      ['Value model · walk-forward', '&times;' + v.walk_forward.toFixed(2) + ' <em>vs flat &times;' + v.flat_walk_forward.toFixed(2) + '</em>'],
      ['Two-year odds · Brier', o.brier_loo.toFixed(3) + ' <em>vs base ' + o.brier_base.toFixed(3) + ', ' + o.n + ' peers</em>'],
      ['Fit · comps / peers', v.n + ' / ' + o.n + ' <em>value size+growth, odds age · r&sup2; ' + v.r2.toFixed(2) + '</em>'],
    ];
    $('integrity').innerHTML = cells.map((c) => '<div class="icell"><div class="lab">' + c[0] + '</div><div class="fig">' + c[1] + '</div></div>').join('');
  }

  function renderAccounting() {
    const l = R.lanes;
    $('acct-total').textContent = l.rankable + ' + ' + l.live_token + ' + ' + l.set_aside + ' = ' + l.total + ' protocols';
    const bar = [['b-rank', l.rankable], ['b-live', l.live_token], ['b-set', l.set_aside]];
    $('acct-bar').innerHTML = bar.map((b) => '<i class="' + b[0] + '" style="width:' + (100 * b[1]) / l.total + '%"></i>').join('');
    $('acct-legend').innerHTML = [
      ['r', l.rankable, 'rankable — ' + l.watchlist + ' watchlist, ' + l.offlist_above_floor + ' off-list above the floor, ' + l.early + ' early'],
      ['l', l.live_token, 'live token — ' + l.live_priced_comps + ' priced, ' + l.live_dated_comps + ' with a listing date'],
      ['s', l.set_aside, 'set aside — wrapped, staked, bridged, versioned or exchange products'],
    ].map((x) => '<span class="' + x[0] + '"><i></i><b>' + x[1] + '</b> ' + x[2] + '</span>').join('');
  }

  // ---------------------------------------------------------------- controls
  const segVerdict = $('seg-verdict');
  const verdictCounts = () => {
    const c = { ALL: rows.length, FARM: 0, MARGINAL: 0, SKIP: 0 };
    for (const r of withEcon(rows)) c[r.econ.verdict]++;
    return c;
  };
  function renderSeg() {
    const c = verdictCounts();
    segVerdict.innerHTML = ['ALL', 'FARM', 'MARGINAL', 'SKIP'].map((v) =>
      '<button data-v="' + v + '" class="' + (state.verdict === v ? 'on' : '') + '">' + v + '<span class="n">' + c[v] + '</span></button>').join('');
  }
  const lanes = [['ALL', 'All 198 rows'], ['WATCH', 'Watchlist'], ['ABOVE', 'Off-list above floor'], ['EARLY', 'Early, below floor']];
  $('f-lane').innerHTML = lanes.map((l) => '<option value="' + l[0] + '">' + l[1] + '</option>').join('');
  const cats = [...new Set(rows.map((r) => r.cat || 'None'))].sort((a, b) => (a < b ? -1 : 1));
  $('f-cat').innerHTML = '<option value="ALL">All categories</option>' + cats.map((c) => '<option>' + esc(c) + '</option>').join('');
  const sorts = [['iv', 'Implied value ↓'], ['net', 'Net $/hour ↓'], ['tvl', 'TVL ↓'], ['odds', 'Odds ↓'], ['age', 'Age ↓'], ['growth', '7-day growth ↓'], ['value', 'Launch value ↓'], ['name', 'Name A–Z']];
  $('f-sort').innerHTML = sorts.map((s) => '<option value="' + s[0] + '">' + s[1] + '</option>').join('');

  segVerdict.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    state.verdict = b.dataset.v;
    renderSeg(); renderBoard();
  });
  $('f-lane').addEventListener('change', (e) => { state.lane = e.target.value; renderBoard(); });
  $('f-cat').addEventListener('change', (e) => { state.cat = e.target.value; renderBoard(); });
  $('f-q').addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); renderBoard(); });
  $('f-sort').addEventListener('change', (e) => { state.sort = e.target.value; renderBoard(); });
  $('c-ticket').addEventListener('change', (e) => {
    const n = Math.max(250, Math.min(250000, Number(e.target.value) || 5000));
    state.ticket = n; e.target.value = n;
    renderKpis(); renderSeg(); renderBoard(); renderSide();
  });
  $('c-drop').addEventListener('change', (e) => { state.drop = Number(e.target.value); renderKpis(); renderSeg(); renderBoard(); renderSide(); });
  $('c-tbill').addEventListener('change', (e) => { state.tbill = Number(e.target.value); renderKpis(); renderSeg(); renderBoard(); renderSide(); });
  $('seg-scatter').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    state.mode = b.dataset.mode;
    for (const x of $('seg-scatter').children) x.classList.toggle('on', x === b);
    renderScatter();
  });

  // ---------------------------------------------------------------- board
  function visible() {
    const q = state.q;
    const out = [];
    for (const r of withEcon(rows)) {
      if (state.verdict !== 'ALL' && r.econ.verdict !== state.verdict) continue;
      if (state.lane === 'WATCH' && !r.wl) continue;
      if (state.lane === 'ABOVE' && (r.wl || r.tvl < R.floor_usd)) continue;
      if (state.lane === 'EARLY' && r.tvl >= R.floor_usd) continue;
      if (state.cat !== 'ALL' && (r.cat || 'None') !== state.cat) continue;
      if (q && !(r.name.toLowerCase().includes(q) || r.slug.includes(q) || (r.cat || '').toLowerCase().includes(q) || r.chain.toLowerCase().includes(q))) continue;
      out.push(r);
    }
    out.sort((a, b) => {
      if (state.sort === 'name') return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
      if (state.sort === 'net') return b.econ.net - a.econ.net || a.rank - b.rank;
      const key = { iv: 'iv', tvl: 'tvl', odds: 'odds', age: 'age', growth: 'chg', value: 'launch' }[state.sort];
      const av = a[key] == null ? -Infinity : a[key];
      const bv = b[key] == null ? -Infinity : b[key];
      return bv - av || a.rank - b.rank;
    });
    return out;
  }

  function renderBoard() {
    const list = visible();
    $('board-count').textContent = list.length + ' of ' + rows.length + ' rows' + (state.verdict === 'ALL' ? '' : ' · ' + state.verdict);
    $('rows').innerHTML = list.map((r) => {
      const cls = r.econ.verdict;
      const sel = r.slug === state.selected ? ' class="sel"' : '';
      const g = r.chg == null ? '<td class="num age">—</td>' : '<td class="num ' + (r.chg >= 0 ? 'up' : 'down') + '">' + growthLabel(r.chg) + '</td>';
      return '<tr data-slug="' + r.slug + '"' + sel + '>' +
        '<td class="rank">' + r.rank + '<span class="rr">' + r.low + '–' + r.high + '</span></td>' +
        '<td class="name"><span class="nm">' + esc(r.name) + '</span><span class="mt">' + esc(r.cat || 'Uncategorised') + (r.wl ? '<span class="wl">WL</span>' : '') + '</span></td>' +
        '<td class="num">' + money(r.tvl) + '</td>' +
        '<td class="num age">' + ageLabel(r.age) + '</td>' + g +
        '<td class="num">' + money(r.launch) + '</td>' +
        '<td class="num ' + (r.odds >= 0.5 ? 'up' : 'age') + '">' + (100 * r.odds).toFixed(0) + '%</td>' +
        '<td class="num imp">' + money(r.iv) + '</td>' +
        '<td><span class="pill ' + cls + '">' + cls + '</span></td></tr>';
    }).join('');
    for (const th of document.querySelectorAll('thead th')) th.classList.remove('sorted');
    const map = { iv: 7, tvl: 2, odds: 6, age: 3, growth: 4, value: 5 };
    if (map[state.sort] != null) document.querySelectorAll('thead th')[map[state.sort]].classList.add('sorted');
  }

  $('rows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    state.selected = tr.dataset.slug;
    renderBoard(); renderSide(); openDrawer(state.selected);
  });

  // ---------------------------------------------------------------- scatter
  function renderScatter() {
    const svg = $('scatter');
    const W = 420, H = 250, L = 46, Rr = 10, T = 10, B = 28;
    const list = withEcon(rows);
    const xOf = state.mode === 'tvl'
      ? (r) => L + ((Math.log10(Math.max(r.tvl, 5e6)) - Math.log10(5e6)) / (Math.log10(3e9) - Math.log10(5e6))) * (W - L - Rr)
      : (r) => L + r.odds * (W - L - Rr);
    const yOf = (r) => T + (1 - (Math.log10(Math.max(r.iv, 1e5)) - Math.log10(1e5)) / (Math.log10(1e8) - Math.log10(1e5))) * (H - T - B);
    const colors = { FARM: '#3df2a5', MARGINAL: '#ffc861', SKIP: '#4c5e75' };
    const parts = [];
    parts.push('<rect x="' + L + '" y="' + T + '" width="' + (W - L - Rr) + '" height="' + (H - T - B) + '" fill="none" stroke="#1b2432"/>');
    let xt = [], xl = [];
    if (state.mode === 'tvl') {
      xt = [5e6, 2e7, 1e8, 5e8, 2e9];
      xl = ['$5M', '$20M', '$100M', '$500M', '$2B'];
    } else {
      xt = [0, 0.25, 0.5, 0.75, 1];
      xl = ['0', '25%', '50%', '75%', '100%'];
    }
    for (let i = 0; i < xt.length; i++) {
      const x = state.mode === 'tvl'
        ? L + ((Math.log10(xt[i]) - Math.log10(5e6)) / (Math.log10(3e9) - Math.log10(5e6))) * (W - L - Rr)
        : L + xt[i] * (W - L - Rr);
      parts.push('<line x1="' + x + '" y1="' + T + '" x2="' + x + '" y2="' + (H - B) + '" stroke="#151d29"/>');
      parts.push('<text x="' + x + '" y="' + (H - 10) + '" fill="#5d6b80" font-size="9" text-anchor="middle" font-family="ui-monospace,monospace">' + xl[i] + '</text>');
    }
    const yt = [1e5, 1e6, 1e7, 1e8];
    for (const v of yt) {
      const y = yOf({ iv: v });
      parts.push('<line x1="' + L + '" y1="' + y + '" x2="' + (W - Rr) + '" y2="' + y + '" stroke="#151d29"/>');
      parts.push('<text x="' + (L - 6) + '" y="' + (y + 3) + '" fill="#5d6b80" font-size="9" text-anchor="end" font-family="ui-monospace,monospace">' + money(v) + '</text>');
    }
    for (const r of list) {
      if (r.slug === state.selected) continue;
      parts.push('<circle cx="' + xOf(r).toFixed(1) + '" cy="' + yOf(r).toFixed(1) + '" r="2.6" fill="' + colors[r.econ.verdict] + '" opacity="' + (r.econ.verdict === 'SKIP' ? 0.5 : 0.8) + '"><title>' + esc(r.name) + ' · ' + money(r.iv) + '</title></circle>');
    }
    const s = bySlug.get(state.selected);
    if (s) {
      const se = score(s);
      parts.push('<circle cx="' + xOf(s).toFixed(1) + '" cy="' + yOf(s).toFixed(1) + '" r="6" fill="none" stroke="#8cf5ff" stroke-width="1.5"/>');
      const x = xOf(s);
      const right = x > W - 130;
      parts.push('<text x="' + (right ? x - 9 : x + 9).toFixed(1) + '" y="' + (yOf(s) - 7).toFixed(1) + '" fill="#8cf5ff" font-size="10" text-anchor="' + (right ? 'end' : 'start') + '" font-family="ui-monospace,monospace">' + esc(s.name.length > 22 ? s.name.slice(0, 21) + '…' : s.name) + '</text>');
      void se;
    }
    parts.push('<text x="' + (W / 2) + '" y="' + (H - 0.5) + '" fill="#5d6b80" font-size="9" text-anchor="middle">' + (state.mode === 'tvl' ? 'TVL, log scale' : 'fitted two-year odds') + '</text>');
    svg.innerHTML = parts.join('');
    $('scatter-legend').innerHTML = [['FARM', '#3df2a5'], ['MARGINAL', '#ffc861'], ['SKIP', '#4c5e75']].map((c) => '<span><i style="background:' + c[1] + '"></i>' + c[0] + '</span>').join('');
  }

  // ---------------------------------------------------------------- side ladder
  function renderLadder() {
    const r = bySlug.get(state.selected);
    if (!r) return;
    const e = score(r);
    const logw = (v, lo, hi) => Math.max(0.01, Math.min(1, (Math.log10(Math.max(v, lo)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))));
    const rungs = [
      ['TVL', logw(r.tvl, 5e6, 3e9), money(r.tvl)],
      ['launch ×', Math.min(1, r.multiple / 2), '×' + r.multiple.toFixed(3)],
      ['launch value', logw(r.launch, 1e5, 1e8), money(r.launch)],
      ['odds', r.odds, (100 * r.odds).toFixed(0) + '%'],
      ['implied value', logw(r.iv, 1e5, 1e8), money(r.iv)],
    ];
    $('ladder').innerHTML = '<h3>Evidence ladder <a href="#" id="ladder-open">open dossier →</a></h3>' +
      '<div class="name">' + esc(r.name) + '<span>' + esc(r.cat || 'Uncategorised') + ' · rank ' + r.rank + ' (' + r.low + '–' + r.high + ')</span></div>' +
      rungs.map((x, i) => '<div class="rung' + (i === rungs.length - 1 ? ' result' : '') + '"><span class="l">' + x[0] + '</span><span class="bar"><i style="width:' + Math.max(2, Math.min(100, x[1] * 100)).toFixed(1) + '%"></i></span><span class="v">' + x[2] + '</span></div>').join('') +
      '<div class="rung"><span class="l">net / hour</span><span class="bar"><i style="width:' + Math.max(2, Math.min(100, (Math.max(0, e.net) / 300) * 100)).toFixed(1) + '%;background:linear-gradient(90deg,#7a5b1f,#ffc861)"></i></span><span class="v">$' + Math.round(e.net) + '</span></div>';
    const open = $('ladder-open');
    if (open) open.addEventListener('click', (ev) => { ev.preventDefault(); openDrawer(r.slug); });
  }

  function renderSide() { renderScatter(); renderLadder(); }

  // ---------------------------------------------------------------- drawer
  const drawer = $('drawer');
  const scrim = $('scrim');
  function closeDrawer() {
    drawer.hidden = true; scrim.hidden = true; document.body.style.overflow = '';
  }
  scrim.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

  function openDrawer(slug) {
    const r = bySlug.get(slug);
    if (!r) return;
    const e = score(r);
    const plan = planFor(r, state.ticket, e.hold);
    const chain = r.chain || 'its main chain';
    const verdictClass = e.verdict;
    drawer.innerHTML =
      '<div class="d-top"><div class="d-crumb"><span>Protocol dossier</span><button id="d-close">Close ✕</button></div>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="d-meta"><span class="pill ' + verdictClass + '">' + verdictClass + '</span><span>' + esc(r.cat || 'Uncategorised') + '</span><span class="dot"></span><span>' + esc(chain) + '</span><span class="dot"></span><span>' + (r.wl ? 'watchlist' : r.tvl >= R.floor_usd ? 'off-list, above floor' : 'early, below floor') + '</span><span class="dot"></span><span class="mono">' + r.slug + '</span></div></div>' +
      '<div class="d-body">' +
      '<div class="d-grid">' +
        '<div class="d-stat"><div class="k">TVL</div><div class="v">' + money(r.tvl) + '</div></div>' +
        '<div class="d-stat"><div class="k">Age</div><div class="v">' + ageLabel(r.age) + '</div></div>' +
        '<div class="d-stat"><div class="k">Odds, 2 yr</div><div class="v">' + (100 * r.odds).toFixed(0) + '%</div></div>' +
        '<div class="d-stat"><div class="k">Implied value</div><div class="v" style="color:#8cf5ff">' + money(r.iv) + '</div></div>' +
        '<div class="d-stat"><div class="k">Rank range</div><div class="v">' + r.low + '–' + r.high + '</div></div>' +
      '</div>' +
      '<div class="die">The ladder <span>each figure from the snapshot</span></div>' +
      '<div class="chain"><span class="l">TVL</span><span class="v">' + money(r.tvl) + '</span><span class="note">7-day ' + growthLabel(r.chg) + '</span></div>' +
      '<div class="chain"><span class="l">launch multiple</span><span class="v">×' + r.multiple.toFixed(3) + '</span><span class="note">fitted on ' + R.model.value.n + ' comps</span></div>' +
      '<div class="chain"><span class="l">growth read</span><span class="v">' + growthLabel(r.chg) + '</span><span class="note">seven days, from the snapshot</span></div>' +
      '<div class="chain"><span class="l">launch value</span><span class="v">' + money(r.launch) + '</span><span class="note">multiple × TVL</span></div>' +
      '<div class="chain"><span class="l">two-year odds</span><span class="v">' + (100 * r.odds).toFixed(1) + '%</span><span class="note">sigmoid(age), forward 2 yr</span></div>' +
      '<div class="chain"><span class="l">implied value</span><span class="v" style="color:#8cf5ff">' + money(r.iv) + '</span><span class="note">launch value × odds · rank ' + r.rank + ' of ' + rows.length + '</span></div>' +
      '<div class="die">Farm economics <span>at a $' + state.ticket.toLocaleString('en-US') + ' ticket, ' + (state.drop * 100).toFixed(0) + '% drop, ' + (state.tbill * 100).toFixed(1) + '% T-bill</span></div>' +
      '<div class="econ">' +
        '<div><span>share of drop</span><span>' + (100 * e.share).toFixed(3) + '%</span></div>' +
        '<div><span>expected capture</span><span>' + money(e.capture) + '</span></div>' +
        '<div><span>gas and fees</span><span>−' + money(e.ops) + '</span></div>' +
        '<div><span>capital cost</span><span>−' + money(e.capital) + '</span></div>' +
        '<div><span>hours of work</span><span>' + e.hours.toFixed(1) + ' h</span></div>' +
        '<div class="big"><span>net per hour</span><span>' + (e.net < 0 ? '−$' : '$') + Math.abs(Math.round(e.net)) + '</span></div>' +
      '</div>' +
      '<div class="die">Farm plan <span>7 steps · ' + e.hold + ' day hold</span></div>' +
      '<ol class="plan">' + plan.map((s) => '<li>' + esc(s).replace(/ Cost: (.*?)\. Time: (.*?)\.$/, ' <b>Cost:</b> $1. <b>Time:</b> $2.') + '</li>').join('') + '</ol>' +
      '<div class="d-note">Rank ' + r.rank + ' is one draw: 200 bootstrap refits of the comps put this protocol between ' + r.low + ' and ' + r.high + '. The verdict moves with the controls in the toolbar — a larger ticket buys a larger share of the drop, and a higher T-bill makes the capital costlier. Implied value is the board\'s claim, not make.fun\'s, and says nothing about whether a token is issued.</div>' +
      '</div>';
    drawer.hidden = false; scrim.hidden = false; document.body.style.overflow = 'hidden';
    $('d-close').addEventListener('click', closeDrawer);
  }

  // ---------------------------------------------------------------- boot
  renderKpis(); renderIntegrity(); renderAccounting(); renderSeg(); renderBoard(); renderSide();
})();
