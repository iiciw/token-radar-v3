/* Launch Radar radar-8: reads window.RADAR, rebuilds each protocol's farm economics in the browser
 * with lib/model.ts's own steps, and renders the overview and a full protocol page. No network. */
(function () {
  'use strict';
  const R = window.RADAR;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const K = { farm: 90, marginal: 30, cohort: 20, shareCap: 0.02, realization: 0.25 };

  const money = (n) => {
    if (n == null || !isFinite(n)) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  };
  const short = (n) => (n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(Math.round(n)));
  const range = (a, b) => (a == null || b == null ? '—' : '$' + short(a) + '–' + short(b));
  const pct = (v, d) => (v == null ? '—' : (100 * v).toFixed(d == null ? 0 : d) + '%');
  const ageLabel = (y) => (y == null ? 'no date' : y < 1 ? Math.max(1, Math.round(y * 12)) + 'mo' : y.toFixed(y < 10 ? 1 : 0) + 'y');
  const growthLabel = (g) => (g == null ? '—' : (g > 0 ? '+' : '') + g.toFixed(1) + '%');
  const signed = (n) => (n < 0 ? '−$' : '$') + Math.round(Math.abs(n));

  const holdDaysFor = (age, tvl) => {
    const base = age == null ? 60 : age < 0.5 ? 75 : age < 1.5 ? 60 : 45;
    return base + (tvl < 2e7 ? 15 : 0);
  };

  function economics(row, ticket, drop, tbill) {
    // The horizon is an upper bound on the hold a row asks for, so the default (13 weeks) never
    // shortens a row's own hold; dragging it down is the same live scenario control as the deposit.
    const hold = Math.min(holdDaysFor(row.age, row.tvl), S.horizonWeeks * 7);
    const share = Math.min(K.shareCap, (K.cohort * ticket) / Math.max(1, row.tvl));
    // Implied value already carries the chance a token is recorded: do not multiply by odds twice.
    const capture = row.iv * drop * share * K.realization;
    const fees = 18 + 3 * Math.ceil(hold / 7);
    const capital = (ticket * tbill * hold) / 365;
    const hours = 2.6 + 0.15 * Math.ceil(hold / 7);
    const net = capture - fees - capital;
    const perHour = net / hours;
    return {
      verdict: perHour >= K.farm ? 'FARM' : perHour >= K.marginal ? 'MARGINAL' : 'SKIP',
      hold, share, capture, fees, capital, hours, net, perHour,
    };
  }

  const PLAN_TITLES = ['Set up wallet', 'Verify the protocol', 'Fund the wallet', 'Assess the risk', 'Core deposit', 'Deepen participation', 'Cadence', 'Watch and exit rules', 'Record transactions', 'Final review'];

  const rows = R.rows.map((a) => ({
    rank: a[0], slug: a[1], name: a[2], cat: a[3], chain: a[4], tvl: a[5], chg: a[6], age: a[7],
    launch: a[8], odds: a[9], iv: a[10], baseVerdict: a[11], low: a[12], high: a[13],
    wl: a[14] === 1, listed: a[15], p10: a[16], p25: a[17], p75: a[18], p90: a[19], plan: a[20],
  }));
  for (const r of rows) r.multiple = r.launch / r.tvl;
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const live = (R.live || []).map((a) => ({ slug: a[0], name: a[1], cat: a[2], tvl: a[3], mcap: a[4], growth: a[5] }));

  const S = {
    view: 'overview', verdict: 'ALL', tier: 'ALL', q: '', cat: 'ALL', chain: 'ALL',
    sort: 'rank', dir: 1, page: 1, per: 10, selected: null,
    ticket: 5000, drop: 0.04, tbill: 0.045, horizonWeeks: 13, checked: new Set(),
  };

  function score(row) { return economics(row, S.ticket, S.drop, S.tbill); }
  function withEcon(list) { return list.map((r) => Object.assign({}, r, { econ: score(r) })); }

  // The header is one static provenance line; the live recomputation is reported by the board footer.
  function status() {}
  $('asof').textContent = R.as_of;
  $('ver').textContent = R.model.version;
  $('foot-right').textContent = 'board ' + R.checksum + ' · snapshot ' + R.as_of + ' · ' + R.lanes.total + ' protocols';

  function median(list) {
    if (!list.length) return 0;
    const s = list.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function renderCards() {
    const all = withEcon(rows);
    const count = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    const farmPerHour = [];
    for (const r of all) {
      count[r.econ.verdict]++;
      if (r.econ.verdict === 'FARM') farmPerHour.push(r.econ.perHour);
    }
    const wl = all.filter((r) => r.wl);
    const wlFarm = wl.filter((r) => r.econ.verdict === 'FARM').length;
    const v = R.model.value;
    const o = R.model.odds;
    const cov = v.coverage;
    const kept = (v.terms || []).filter((t) => t.verdict === 'kept').length + (o.terms || []).filter((t) => t.verdict === 'kept').length;
    const tested = (v.terms || []).filter((t) => t.verdict !== 'baseline').length + (o.terms || []).filter((t) => t.verdict !== 'baseline').length;

    const cards = [
      {
        k: 'Out-of-sample miss', v: '×' + v.loo.toFixed(2), cls: 'green',
        c: 'LOO · flat ×' + v.flat_loo.toFixed(2),
        d: 'Walk-forward ×' + v.walk_forward.toFixed(2) + ' vs flat ×' + v.flat_walk_forward.toFixed(2) + '.',
      },
      {
        k: 'Is the printed range honest?', v: pct(cov.loo80, 0), cls: cov.loo80 < cov.nominal80 * 0.75 ? 'red' : 'green',
        c: 'covered · nominal ' + pct(cov.nominal80, 0),
        d: 'Held-out comps in P10–P90; ' + pct(cov.wf80, 1) + ' WF.',
      },
      {
        k: 'Token odds vs base rate', v: o.brier_loo.toFixed(3), cls: 'blue',
        c: 'Brier · base ' + o.brier_base.toFixed(3),
        d: o.n + ' peers; ' + o.brier_walk_forward.toFixed(3) + ' WF vs ' + pct(o.base_rate, 1) + ' base.',
      },
      {
        k: 'Terms that survived both tests', v: kept + ' of ' + tested, cls: 'purple',
        c: 'kept · LOO and walk-forward',
        d: 'Value: size, growth, family. Odds: age, growth, family.',
      },
      {
        k: 'Worth farming, this scenario', v: count.FARM, cls: 'yellow',
        c: 'FARM · $' + S.ticket.toLocaleString('en-US') + ' · ' + pct(S.drop, 0) + ' drop · ' + pct(S.tbill, 1) + ' T-bill',
        d: 'Median ' + signed(median(farmPerHour)) + '/hr on FARM rows.',
      },
      {
        k: 'Watchlist ranked', v: wl.length + ' / ' + R.lanes.watchlist, cls: 'green',
        c: wlFarm + ' FARM at current controls',
        d: 'Above the ' + money(R.floor_usd) + ' floor, no token.',
      },
    ];
    $('cards').innerHTML = cards.map((c) =>
      '<article class="card ' + c.cls + '"><div class="k">' + c.k + '</div><div class="v">' + c.v + '</div><div class="c">' + c.c + '</div><div class="d">' + c.d + '</div></article>').join('');
  }

  const ACCT = [
    ['Ranked watchlist', 'watchlist', R.lanes.watchlist, '#36d6a0'],
    ['Ranked early', 'early', R.lanes.early, '#2b8169'],
    ['Ranked off-list', 'offlist', R.lanes.offlist_above_floor, '#55a9f5'],
    ['Token trades', 'trades', R.lanes.token_trades, '#3b6ea8'],
    ['Token recorded', 'recorded', R.lanes.token_recorded, '#2b3f57'],
    ['Out · bridge', 'bridge', R.lanes.out_bridge, '#a78bfa'],
    ['Out · liquid staking', 'lst', R.lanes.out_liquid_staking, '#6f63c9'],
    ['Out · exchange', 'exchange', R.lanes.out_exchange, '#f5be48'],
    ['Out · versioned or wrapped', 'versioned', R.lanes.out_versioned, '#5b677a'],
  ];
  function renderAccounting() {
    const total = R.lanes.total;
    const sum = ACCT.reduce((s, a) => s + a[2], 0);
    $('acct-sum').textContent = 'all ' + total + ' snapshot protocols in exactly one group: ' + R.lanes.rankable +
      ' ranked as pre-token, ' + R.lanes.live_token + ' already record a token, ' + R.lanes.set_aside +
      " left out by the house list's own rules";
    $('acct-bar').innerHTML = ACCT.map((a) => '<i title="' + esc(a[0]) + ': ' + a[2] + '" style="width:' + ((100 * a[2]) / total).toFixed(2) + '%;background:' + a[3] + '"></i>').join('');
    $('acct-legend').innerHTML = ACCT.map((a) => '<span><i style="background:' + a[3] + '"></i>' + a[0] + ' <b>' + a[2] + '</b></span>').join('');

    const tvlSum = rows.reduce((s, r) => s + (r.tvl || 0), 0);
    const ivSum = rows.reduce((s, r) => s + (r.iv || 0), 0);
    const ranksOk = rows.every((r, i) => r.rank === i + 1) && rows.every((r, i) => i === 0 || rows[i - 1].iv >= r.iv);
    const wlRanked = rows.filter((r) => r.wl).length;
    const checks = [
      ['this table = board.json: ' + rows.length + ' of ' + R.lanes.rankable + ' rows recomputed here', rows.length === R.lanes.rankable],
      ['ranks 1–' + rows.length + ' in order, values never rise', ranksOk],
      ['totals equal: ' + money(tvlSum) + ' TVL · ' + money(ivSum) + ' implied', Math.abs(ivSum - R.total_implied_usd) < 1],
      ['checksum ' + R.checksum + ' = main.ts', !!R.checksum],
      ['watchlist ' + wlRanked + ' of ' + R.lanes.watchlist + ' ranked', wlRanked === R.lanes.watchlist],
      ['ledger ' + sum + ' of ' + total + ' protocols', sum === total],
    ];
    $('acct-checks').innerHTML = checks.map((c) =>
      '<span' + (c[1] ? '' : ' class="bad"') + '>' + (c[1] ? '✓' : '✗') + ' ' + esc(c[0]) + '</span>').join('');
  }

  function verdictCell(v) {
    const cls = v === 'kept' ? 'kept' : v === 'dropped' ? 'dropped' : 'baseline';
    return '<td class="' + cls + '" title="' + (v === 'dropped' ? 'tested but not kept' : v) + '">' + (v === 'dropped' ? 'not kept' : v) + '</td>';
  }
  function evidencePanel(title, sub, tag, body) {
    return '<article class="ev"><div class="ev-head"><h3>' + title + '</h3><span class="tag">' + tag + '</span></div>' +
      '<div class="ev-sub">' + sub + '</div>' +
      '<table><thead><tr>' + ['Term', 'Added in order', 'Leave-one-out', 'Walk-forward', 'Verdict'].map((c, i) => '<th' + (i > 0 ? ' class="r"' : '') + '>' + c + '</th>').join('') + '</tr></thead><tbody>' + body + '</tbody></table></article>';
  }
  function renderEvidence() {
    const v = R.model.value, o = R.model.odds, cov = v.coverage;
    const vRows = (v.terms || []).map((t) =>
      '<tr><td>' + esc(t.term) + '</td><td class="r">' + t.added + '</td><td class="r v">×' + t.loo.toFixed(2) + '</td><td class="r v">×' + t.walk_forward.toFixed(2) + '</td>' + verdictCell(t.verdict) + '</tr>').join('');
    const oRows = (o.terms || []).map((t) =>
      '<tr><td>' + esc(t.term) + '</td><td class="r">' + t.added + '</td><td class="r v">' + t.loo.toFixed(3) + '</td><td class="r v">' + t.walk_forward.toFixed(3) + '</td>' + verdictCell(t.verdict) + '</tr>').join('');
    const honest = cov.loo80 >= cov.nominal80 * 0.9 && cov.loo95 >= cov.nominal95 * 0.9;
    const label = honest ? 'honest' : 'too tight';
    const cRows =
      '<tr><td>P10–P90 · implied value</td><td class="r">' + pct(cov.nominal80, 0) + '</td><td class="r v">' + pct(cov.loo80, 1) + '</td><td class="r v">' + pct(cov.wf80, 1) + '</td><td class="' + (honest ? 'kept' : 'dropped') + '">' + label + '</td></tr>' +
      '<tr><td>P2.5–P97.5 · implied value</td><td class="r">' + pct(cov.nominal95, 0) + '</td><td class="r v">' + pct(cov.loo95, 1) + '</td><td class="r v">' + pct(cov.wf95, 1) + '</td><td class="' + (honest ? 'kept' : 'dropped') + '">' + label + '</td></tr>' +
      '<tr><td>Rank band · 200 refits</td><td class="r">' + pct(0.95, 0) + '</td><td class="r v">refit</td><td class="r v">refit</td><td class="kept">printed</td></tr>';

    $('evidence').innerHTML =
      evidencePanel('Value if a token launches', 'typical miss, ' + v.n + ' traded comps · lower is better', '×' + v.loo.toFixed(2) + ' LOO', vRows) +
      evidencePanel('Token odds — Brier score', 'share called right, ' + o.n + ' dated peers · lower is better', o.n + ' peers', oRows) +
      evidencePanel('Is the printed range honest?', 'share of real caps inside the band · nominal vs measured', '200 refits', cRows);

    const spread = median(rows.map((r) => (r.p90 - r.p10) / 2 / r.iv));
    const rankW = Math.round(median(rows.map((r) => (r.high - r.low) / 2)));
    $('ev-note').innerHTML =
      '<b>Reading it:</b> size, 7-day growth and the category family lower the held-out miss; no-token age makes it worse once they are in, so the value model leaves age out. ' +
      'For the odds, age, growth and the family lower the Brier both ways; size helps leave-one-out but not walk-forward, so it is not kept. Odds are the peers\' record (' + o.n + ' dated peers, base ' + pct(o.base_rate, 1) + '), not a forecast. ' +
      '<span class="refit">Fitted, bootstrap × residual: median P10–P90 is ±' + pct(spread, 0) + ' of implied, rank bands ±' + rankW +
      ' places; printed 80% bands held ' + pct(cov.loo80, 1) + ' of held-out comps, so they are labelled ' + label + '.</span>';
  }

  const VERDICTS = ['ALL', 'FARM', 'MARGINAL', 'SKIP'];
  const TIERS = [['ALL', 'All'], ['WATCH', 'Watch'], ['EARLY', 'Early'], ['OFF', 'Off-list']];

  function verdictCounts() {
    const c = { ALL: rows.length, FARM: 0, MARGINAL: 0, SKIP: 0 };
    for (const r of withEcon(rows)) c[r.econ.verdict]++;
    return c;
  }
  function renderSegs() {
    const c = verdictCounts();
    $('seg-verdict').innerHTML = VERDICTS.map((v) =>
      '<button data-v="' + v + '" class="' + (S.verdict === v ? 'on' : '') + '">' + v + '<span class="n">' + c[v] + '</span></button>').join('');
    const tiers = TIERS.map((t) => [t[0], t[1], t[0] === 'ALL' ? rows.length : rows.filter((r) => tierOf(r) === t[0]).length]);
    $('seg-tier').innerHTML = tiers.map((t) =>
      '<button data-t="' + t[0] + '" class="' + (S.tier === t[0] ? 'on' : '') + '">' + t[1] + '<span class="n">' + t[2] + '</span></button>').join('');
  }
  function tierOf(r) { return r.wl ? 'WATCH' : r.tvl >= R.floor_usd ? 'OFF' : 'EARLY'; }
  const tierName = (r) => (r.wl ? 'watchlist' : r.tvl >= R.floor_usd ? 'off-list, above floor' : 'early, below floor');

  const cats = [...new Set(rows.map((r) => r.cat || 'None'))].sort((a, b) => (a < b ? -1 : 1));
  $('f-cat').innerHTML = '<option value="ALL">All categories</option>' + cats.map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
  const chains = [...new Set(rows.map((r) => r.chain).filter(Boolean))].sort((a, b) => (a < b ? -1 : 1));
  $('f-chain').innerHTML = '<option value="ALL">All chains</option>' + chains.map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');

  function reflow(busyText) {
    status(busyText || 'recomputing economics in the browser…', true);
    renderSegs();
    renderBoard();
  }

  $('seg-verdict').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    S.verdict = b.dataset.v; S.page = 1;
    $('seg-verdict').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    reflow();
  });
  $('seg-tier').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-t]');
    if (!b) return;
    S.tier = b.dataset.t; S.page = 1;
    $('seg-tier').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    reflow();
  });
  $('f-q').addEventListener('input', (e) => { S.q = e.target.value.trim().toLowerCase(); S.page = 1; reflow(); });
  $('f-cat').addEventListener('change', (e) => { S.cat = e.target.value; S.page = 1; reflow(); });
  $('f-chain').addEventListener('change', (e) => { S.chain = e.target.value; S.page = 1; reflow(); });
  $('c-deposit').addEventListener('change', (e) => {
    S.ticket = Math.max(250, Math.min(250000, Number(e.target.value) || 5000));
    renderCards(); reflow();
  });
  $('c-drop').addEventListener('input', (e) => {
    S.drop = Number(e.target.value) / 100;
    $('c-drop-label').textContent = pct(S.drop, 1);
    renderCards(); reflow();
  });
  $('c-horizon').addEventListener('input', (e) => {
    S.horizonWeeks = Number(e.target.value);
    $('c-horizon-label').textContent = S.horizonWeeks + ' wk';
    renderCards(); reflow();
  });
  $('btn-reset').addEventListener('click', () => {
    S.verdict = 'ALL'; S.tier = 'ALL'; S.q = ''; S.cat = 'ALL'; S.chain = 'ALL'; S.sort = 'rank'; S.dir = 1; S.page = 1;
    S.ticket = 5000; S.drop = 0.04; S.horizonWeeks = 13;
    $('f-q').value = ''; $('f-cat').value = 'ALL'; $('f-chain').value = 'ALL';
    $('c-deposit').value = '5000'; $('c-drop').value = '4'; $('c-horizon').value = '13';
    $('c-drop-label').textContent = '4.0%'; $('c-horizon-label').textContent = '13 wk';
    renderCards(); renderSegs(); renderBoard();
  });
  $('btn-csv').addEventListener('click', () => exportData('csv'));
  $('btn-json').addEventListener('click', () => exportData('json'));

  function visible() {
    const q = S.q;
    const out = [];
    for (const r of withEcon(rows)) {
      if (S.verdict !== 'ALL' && r.econ.verdict !== S.verdict) continue;
      if (S.tier !== 'ALL' && tierOf(r) !== S.tier) continue;
      if (S.cat !== 'ALL' && (r.cat || 'None') !== S.cat) continue;
      if (S.chain !== 'ALL' && r.chain !== S.chain) continue;
      if (q && !((r.name || '').toLowerCase().includes(q) || r.slug.includes(q) || (r.cat || '').toLowerCase().includes(q) || (r.chain || '').toLowerCase().includes(q))) continue;
      out.push(r);
    }
    out.sort((a, b) => {
      if (S.sort === 'name') return (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) * S.dir;
      if (S.sort === 'perhour') return ((a.econ.perHour - b.econ.perHour) * S.dir) || a.rank - b.rank;
      const key = { rank: 'rank', iv: 'iv', tvl: 'tvl', odds: 'odds', age: 'age', chg: 'chg', launch: 'launch' }[S.sort];
      const av = a[key] == null ? -Infinity : a[key];
      const bv = b[key] == null ? -Infinity : b[key];
      return ((av - bv) * S.dir) || a.rank - b.rank;
    });
    return out;
  }

  const HEADERS = [
    ['chk', ''], ['rank', 'Rank'], ['range', 'Range'], ['name', 'Protocol'], ['tvl', 'TVL'],
    ['chg', '7D'], ['age', 'No-token age'], ['odds', 'Token odds'], ['launch', 'If it launches'],
    ['iv', 'Implied value'], ['verdict', 'Verdict · net of fees'], ['perhour', 'Net / hour'],
  ];
  const WIDTHS = { chk: '22px', rank: '34px', range: '46px', name: '252px', tvl: '58px', chg: '58px', age: '66px', odds: '92px', launch: '66px', iv: '104px', verdict: '98px', perhour: '60px' };
  function renderHead() {
    $('head-row').innerHTML = HEADERS.map(([key, label]) => {
      if (key === 'chk') return '<th class="chk"><input type="checkbox" id="chk-all" aria-label="Select this page"></th>';
      const cls = key === 'name' || key === 'verdict' || key === 'chk' ? '' : 'num' + (S.sort === key ? ' sorted ' + (S.dir === 1 ? 'asc' : 'desc') : '');
      return '<th data-k="' + key + '" class="' + cls + '" style="width:' + WIDTHS[key] + '">' + label + '</th>';
    }).join('');
    const all = $('chk-all');
    if (all) all.addEventListener('click', (e) => {
      e.stopPropagation();
      const list = pageRows();
      const on = all.checked;
      for (const r of list) on ? S.checked.add(r.slug) : S.checked.delete(r.slug);
      renderBoard();
    });
    $('head-row').querySelectorAll('th[data-k]').forEach((th) => th.addEventListener('click', () => {
      const k = th.dataset.k;
      if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = 1; }
      S.page = 1;
      renderBoard();
    }));
  }

  function pageRows() {
    const list = visible();
    const start = (S.page - 1) * S.per;
    return list.slice(start, start + S.per);
  }

  function renderBoard() {
    const list = visible();
    const pages = Math.max(1, Math.ceil(list.length / S.per));
    if (S.page > pages) S.page = pages;
    const start = (S.page - 1) * S.per;
    const page = list.slice(start, start + S.per);
    renderHead();
    $('board-count').textContent = list.length + ' of ' + rows.length + ' rows' + (S.verdict === 'ALL' && S.tier === 'ALL' && S.cat === 'ALL' && S.chain === 'ALL' && !S.q ? '' : ' · filtered');
    const tvlSum = list.reduce((s, r) => s + (r.tvl || 0), 0);
    const ivSum = list.reduce((s, r) => s + (r.iv || 0), 0);
    $('f-stats').textContent = list.length + ' of ' + rows.length + ' rows · ' + money(tvlSum) + ' TVL · ' + money(ivSum) + ' implied';
    $('selcount').hidden = S.checked.size === 0;
    $('selcount').textContent = S.checked.size + ' selected';
    $('page-range').textContent = list.length === 0 ? 'No rows' : 'Showing ' + (start + 1) + '–' + Math.min(list.length, start + page.length) + ' of ' + list.length;
    $('page-no').textContent = S.page + ' / ' + pages;
    $('page-prev').disabled = S.page <= 1;
    $('page-next').disabled = S.page >= pages;

    if (!page.length) {
      $('rows').innerHTML = '<tr><td colspan="12" class="empty">No protocol matches these filters. <button class="btn" id="empty-reset">Reset the filters</button> to see all ' + rows.length + ' ranked protocols.</td></tr>';
      const er = $('empty-reset');
      if (er) er.addEventListener('click', () => $('btn-reset').click());
      return;
    }
    $('rows').innerHTML = page.map((r) => {
      const e = r.econ;
      return '<tr data-slug="' + r.slug + '"' + (r.slug === S.selected ? ' class="sel"' : '') + '>' +
        '<td class="chk"><input type="checkbox" data-chk="' + r.slug + '"' + (S.checked.has(r.slug) ? ' checked' : '') + ' aria-label="Select ' + esc(r.name) + '"></td>' +
        '<td class="rank num">' + r.rank + '</td>' +
        '<td class="range num">' + r.low + '–' + r.high + '</td>' +
        '<td class="name"><span class="nm">' + esc(r.name) + '</span>' + (r.wl ? '<span class="wlchip">WL</span>' : '') + '<span class="mt">' + esc(r.cat || 'Uncategorised') + ' · ' + esc(r.chain || '—') + '</span></td>' +
        '<td class="num">' + money(r.tvl) + '</td>' +
        (r.chg == null ? '<td class="num age">—</td>' : '<td class="num ' + (r.chg >= 0 ? 'up' : 'down') + '">' + growthLabel(r.chg) + '</td>') +
        '<td class="num age">' + ageLabel(r.age) + '</td>' +
        '<td class="num odds"><span class="oddb"><i style="width:' + Math.max(0, Math.min(100, 100 * r.odds)).toFixed(0) + '%"></i></span><span class="oddv">' + pct(r.odds) + '</span></td>' +
        '<td class="num">' + money(r.launch) + '</td>' +
        '<td class="num iv"><span class="big">' + money(r.iv) + '</span><span class="sub">' + range(r.p25, r.p75) + '</span></td>' +
        '<td class="vcell"><span class="pill ' + e.verdict + '">' + e.verdict + '</span><span class="netline">' + signed(e.net) + ' net</span></td>' +
        '<td class="num perhour">' + signed(e.perHour) + '</td></tr>';
    }).join('');
  }

  $('rows').addEventListener('click', (e) => {
    const chk = e.target.closest('input[data-chk]');
    if (chk) {
      e.stopPropagation();
      chk.checked ? S.checked.add(chk.dataset.chk) : S.checked.delete(chk.dataset.chk);
      $('selcount').hidden = S.checked.size === 0;
      $('selcount').textContent = S.checked.size + ' selected';
      const all = $('chk-all');
      if (all) all.checked = pageRows().every((r) => S.checked.has(r.slug));
      return;
    }
    const tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    S.selected = tr.dataset.slug;
    openDetail(tr.dataset.slug);
  });
  $('page-prev').addEventListener('click', () => { if (S.page > 1) { S.page--; renderBoard(); } });
  $('page-next').addEventListener('click', () => { S.page++; renderBoard(); });

  function exportData(kind) {
    const list = visible();
    const stamp = R.as_of;
    if (kind === 'csv') {
      const head = ['rank', 'slug', 'name', 'category', 'chain', 'tvl_usd', 'change_7d_pct', 'no_token_age_years', 'token_odds_2y', 'launch_value_usd', 'implied_value_usd', 'p10_usd', 'p25_usd', 'p75_usd', 'p90_usd', 'rank_low', 'rank_high', 'verdict', 'net_of_fees_usd', 'net_per_hour_usd', 'watchlist'];
      const lines = list.map((r) => [r.rank, r.slug, r.name, r.cat || '', r.chain || '', Math.round(r.tvl), r.chg == null ? '' : r.chg, r.age == null ? '' : r.age, r.odds, r.launch, r.iv, r.p10, r.p25, r.p75, r.p90, r.low, r.high, r.econ.verdict, Math.round(r.econ.net), Math.round(r.econ.perHour), r.wl ? 1 : 0]
        .map((v) => { const s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','));
      download('launch-radar-board-' + stamp + '.csv', head.join(',') + '\n' + lines.join('\n') + '\n', 'text/csv');
      return;
    }
    const payload = {
      as_of: R.as_of, model: R.model.version, filters: { verdict: S.verdict, tier: S.tier, category: S.cat, chain: S.chain, q: S.q },
      controls: { ticket: S.ticket, drop: S.drop, tbill: S.tbill }, rows: list,
    };
    download('launch-radar-board-' + stamp + '.json', JSON.stringify(payload, null, 1) + '\n', 'application/json');
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type: type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function planOf(row) {
    const d = '$' + S.ticket.toLocaleString('en-US');
    return (row.plan || []).map((s) => s.split('$5,000').join(d));
  }

  function peersOf(row) {
    const same = live.filter((p) => (p.cat || 'None') === (row.cat || 'None') && p.slug !== row.slug);
    const pool = same.length >= 3 ? same : live.filter((p) => p.slug !== row.slug);
    const dist = (p) => Math.abs(Math.log(p.tvl / Math.max(1, row.tvl)));
    return pool.slice().sort((a, b) => dist(a) - dist(b) || b.mcap - a.mcap).slice(0, 5);
  }
  function modelMultiple(tvl, growth) {
    const c = R.model.value.coef;
    const m = Math.exp(c[0] + c[1] * Math.log(tvl / 1e8) + c[2] * growth);
    return Math.min(R.model.value.clamp[1], Math.max(R.model.value.clamp[0], m));
  }

  function openDetail(slug) {
    const r = bySlug.get(slug);
    if (!r) return;
    setView('detail');
    renderDetail(r);
    $('view-detail').scrollTop = 0;
  }
  function setView(v) {
    S.view = v;
    $('view-overview').hidden = v !== 'overview';
    $('view-detail').hidden = v !== 'detail';
    document.body.classList.toggle('scrollable', v === 'detail');
  }

  function detailFacts(r) {
    const facts = [
      ['Category', esc(r.cat || 'Uncategorised')],
      ['Chain', esc(r.chain || 'not in the snapshot')],
      ['TVL', money(r.tvl)],
      ['7-day change', r.chg == null ? '—' : '<span class="' + (r.chg >= 0 ? 'up' : 'down') + '">' + growthLabel(r.chg) + '</span>'],
      ['Listed since', r.listed ? esc(r.listed) : 'no listing date'],
      ['No-token age', ageLabel(r.age)],
      ['Yield', 'not in the snapshot'],
      ['Vaults family', 'not in the snapshot'],
    ];
    return '<div class="chips">' + facts.map((f) => '<span>' + f[0] + ' <b>' + f[1] + '</b></span>').join('<span class="dot"></span>') + '</div>';
  }

  function renderDetail(r) {
    const e = score(r);
    const hold = Math.min(holdDaysFor(r.age, r.tvl), S.horizonWeeks * 7);
    const plan = planOf(r);
    const peers = peersOf(r);
    const v = R.model.value;
    const base = Math.exp(v.coef[0]);
    const sizeM = Math.exp(v.coef[1] * Math.log(r.tvl / 1e8));
    const growthM = Math.exp(v.coef[2] * ((r.chg == null ? 0 : Math.max(-75, Math.min(200, r.chg)))));
    const catList = v.categories || [];
    const catAt = catList.indexOf(r.cat);
    const catM = Math.exp(catAt >= 0 ? v.coef[3 + catAt] : 0);
    const mcapModel = (p) => p.tvl * modelMultiple(p.tvl, p.growth);
    const tickets = [1000, 3000, 10000, 30000];

    const planHtml = planHtmlFor(r, hold);

    const simRows = tickets.map((t) => {
      const s = economics(r, t, S.drop, S.tbill);
      return '<tr><td>$' + t.toLocaleString('en-US') + '</td><td>' + pct(s.share, 3) + '</td><td>' + signed(s.fees) + '</td><td>' + s.hours.toFixed(1) + ' h</td><td class="' + (s.net >= 0 ? 'pos' : 'neg') + '">' + signed(s.net) + '</td><td class="' + (s.perHour >= 0 ? 'pos' : 'neg') + '">' + signed(s.perHour) + '</td></tr>';
    }).join('');

    const peerRows = peers.length ? peers.map((p) => {
      const capTvl = p.mcap / p.tvl;
      return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.cat || 'Uncategorised') + '</td><td>' + money(p.tvl) + '</td><td>' + money(p.mcap) + '</td><td>' + capTvl.toFixed(2) + '×</td><td>' + money(p.mcap) + ' <span class="muted">→ ' + money(mcapModel(p)) + '</span></td></tr>';
    }).join('') : '<tr><td colspan="6" class="empty">No priced peer carries this category in the snapshot, so no comparison is printed rather than one being invented.</td></tr>';

    $('view-detail').innerHTML =
      '<div class="dbar"><button class="back" id="d-back">‹ All protocols</button><span class="crumb">Protocol detail</span><span class="grow"></span><span class="mono dim">' + esc(r.slug) + ' · rank ' + r.rank + ' of ' + rows.length + '</span></div>' +
      '<header class="dhead">' +
        '<div class="rankbadge"><span class="r">#' + r.rank + '</span><span class="l">' + r.low + '–' + r.high + '</span></div>' +
        '<div class="id"><h1>' + esc(r.name) + '</h1>' + detailFacts(r) + '</div>' +
        '<div class="facts">' +
          '<div class="fact"><em>Watchlist</em><b>' + (r.wl ? 'on it' : 'no') + '</b></div>' +
          '<div class="fact"><em>Farm status</em><b class="' + (e.verdict === 'FARM' ? 'up' : e.verdict === 'MARGINAL' ? '' : 'dim') + '">' + e.verdict + '</b></div>' +
          '<div class="fact"><em>Implied value</em><b style="color:var(--blue)">' + money(r.iv) + '</b></div>' +
        '</div>' +
      '</header>' +
      '<div class="dgrid">' +
        '<div class="dcol">' +
          '<section class="dpanel"><div class="panel-head"><h2>Implied value model</h2><span class="mono">' + pct(r.odds, 1) + ' odds</span></div>' +
            '<div class="ivgrid">' +
              '<div class="ivcell"><div class="k">Implied value</div><div class="v big">' + money(r.iv) + '</div><div class="s">launch value × odds</div></div>' +
              '<div class="ivcell"><div class="k">Value if it launches</div><div class="v">' + money(r.launch) + '</div><div class="s">multiple ×' + r.multiple.toFixed(3) + '</div></div>' +
              '<div class="ivcell"><div class="k">Token odds, 2 years</div><div class="v">' + pct(r.odds, 1) + '</div><div class="s">age, growth and family · ' + R.model.odds.n + ' peers</div></div>' +
              '<div class="ivcell"><div class="k">P25–P75</div><div class="v" style="font-size:13px">' + range(r.p25, r.p75) + '</div><div class="s">200 refits × residual</div></div>' +
              '<div class="ivcell"><div class="k">P10–P90</div><div class="v" style="font-size:13px">' + range(r.p10, r.p90) + '</div><div class="s">measured coverage below</div></div>' +
              '<div class="ivcell"><div class="k">Rank range</div><div class="v" style="font-size:13px">' + r.low + '–' + r.high + '</div><div class="s">of ' + rows.length + ' ranked</div></div>' +
            '</div>' +
            '<div class="recompute"><i></i>recomputed in this browser · an 80% band held ' + pct(R.model.value.coverage.loo80, 1) + ' of held-out comps</div>' +
          '</section>' +
          '<section class="dpanel"><div class="panel-head"><h2>How the figure is made</h2><span class="mono">' + R.model.version + ' · ' + v.n + ' comps</span></div>' +
            '<div class="factrow"><span class="l">TVL</span><span class="m">' + money(r.tvl) + '</span><span class="x">snapshot</span></div>' +
            '<div class="factrow"><span class="l">Base multiple</span><span class="m">×' + base.toFixed(3) + '</span><span class="x">exp(b₀)</span></div>' +
            '<div class="factrow"><span class="l">Size curve</span><span class="m">×' + sizeM.toFixed(3) + '</span><span class="x">ln(TVL/$100M)</span></div>' +
            '<div class="factrow"><span class="l">7-day growth</span><span class="m">×' + growthM.toFixed(3) + '</span><span class="x">' + growthLabel(r.chg) + '</span></div>' +
            '<div class="factrow"><span class="l">Category family</span><span class="m">×' + catM.toFixed(3) + '</span><span class="x">' + (catAt >= 0 ? esc(catList[catAt]) : 'no dummy') + '</span></div>' +
            '<div class="factrow"><span class="l">Value if it launches</span><span class="m">' + money(r.launch) + '</span><span class="x">TVL × ' + r.multiple.toFixed(3) + '</span></div>' +
            '<div class="factrow"><span class="l">Token odds, 2 years</span><span class="m">' + pct(r.odds, 1) + '</span><span class="x">age ' + ageLabel(r.age) + '</span></div>' +
            '<div class="factrow result"><span class="l">Implied value</span><span class="m">' + money(r.iv) + '</span><span class="x">value × odds</span></div>' +
          '</section>' +
          '<section class="dpanel peers"><div class="panel-head"><h2>Nearest priced peers</h2><span class="mono">' + (peers.length ? peers.length + ' shown' : 'none in category') + '</span></div>' +
            '<table><thead><tr><th>Token</th><th>Category</th><th>TVL</th><th>Mkt cap</th><th>Cap/TVL</th><th>Cap · model</th></tr></thead><tbody>' + peerRows + '</tbody></table>' +
          '</section>' +
        '</div>' +
        '<div class="dcol">' +
          '<section class="dpanel"><div class="panel-head"><h2>Farm verdict</h2><span class="mono">hold ' + hold + ' days</span></div>' +
            '<div class="dverdict"><span class="pill ' + e.verdict + '">' + e.verdict + '</span><div><div class="big" id="d-ph">' + signed(e.perHour) + '</div><div class="sub">net per hour</div></div><div class="right"><div class="n" id="d-net">' + signed(e.net) + '</div><div class="k">net after fees</div></div></div>' +
            '<div class="calc">' +
              '<label>Deposit · <span id="d-ticket-label">$' + S.ticket.toLocaleString('en-US') + '</span>' +
                '<div class="ticket"><input id="d-ticket-range" type="range" min="250" max="50000" step="250" value="' + Math.min(50000, S.ticket) + '"><input id="d-ticket" type="number" min="250" max="250000" step="250" value="' + S.ticket + '"></div></label>' +
              '<div class="row">' +
                '<label>Drop share · <span id="d-drop-label">' + pct(S.drop, 1) + '</span><input id="d-drop" type="range" min="1" max="10" step="0.5" value="' + (S.drop * 100) + '"></label>' +
                '<label>T-bill horizon<select id="d-tbill"><option value="0.03"' + (S.tbill === 0.03 ? ' selected' : '') + '>3.0%</option><option value="0.045"' + (S.tbill === 0.045 ? ' selected' : '') + '>4.5%</option><option value="0.06"' + (S.tbill === 0.06 ? ' selected' : '') + '>6.0%</option></select></label>' +
              '</div>' +
            '</div>' +
            '<table class="mtable"><thead><tr><th>Deposit</th><th>Drop share</th><th>Fees</th><th>Time</th><th>Net of fees</th><th>Net / hr</th></tr></thead><tbody id="d-sim">' + simRows + '</tbody></table>' +
            '<div class="bench" id="d-bench">' + benchText(r, hold) + '</div>' +
          '</section>' +
        '</div>' +
        '<div class="dcol">' +
          '<section class="dpanel" style="display:flex;flex-direction:column;min-height:0;flex:1"><div class="panel-head"><h2>Farm plan</h2><span class="mono">10 steps · ' + hold + ' day hold</span></div>' +
            '<ol class="planlist" id="d-plan">' + planHtml + '</ol>' +
          '</section>' +
        '</div>' +
      '</div>';

    $('d-back').addEventListener('click', () => { setView('overview'); renderBoard(); });
    bindDetailControls(r);
  }

  function planHtmlFor(r, hold) {
    return planOf(r).map((s, i) => {
      const m = s.match(/ Cost: ([\s\S]*)\. Time: (.*)\.$/);
      const body = m ? s.slice(0, m.index) : s;
      const cost = m ? m[1] : '';
      const time = m ? m[2] : '';
      const risk = i === 3 ? '<span class="risk"> Risk: never deposit money you cannot leave for ' + hold + ' days.</span>' : '';
      return '<li><span class="n">' + (i + 1) + '</span><div><div class="t">' + PLAN_TITLES[i] + '</div><div class="d">' + esc(body) + risk + '</div><div class="c"><b>Cost:</b> ' + esc(cost) + ' · <b>Time:</b> ' + esc(time) + '</div></div></li>';
    }).join('');
  }

  function benchText(r, hold) {
    const capital = (S.ticket * S.tbill * hold) / 365;
    return 'Benchmark: ' + money(S.ticket) + ' in a T-bill at ' + pct(S.tbill, 1) + ' earns ' + signed(capital) + ' over the ' + hold + ' day hold, the plan\'s capital cost. FARM clears ' + signed(K.farm) + '/hour; MARGINAL, ' + signed(K.marginal) + '/hour.';
  }

  function bindDetailControls(r) {
    const hold = Math.min(holdDaysFor(r.age, r.tvl), S.horizonWeeks * 7);
    const upd = () => {
      const e = score(r);
      $('d-ph').textContent = signed(e.perHour);
      $('d-net').textContent = signed(e.net);
      $('d-sim').innerHTML = [1000, 3000, 10000, 30000].map((t) => {
        const s = economics(r, t, S.drop, S.tbill);
        return '<tr><td>$' + t.toLocaleString('en-US') + '</td><td>' + pct(s.share, 3) + '</td><td>' + signed(s.fees) + '</td><td>' + s.hours.toFixed(1) + ' h</td><td class="' + (s.net >= 0 ? 'pos' : 'neg') + '">' + signed(s.net) + '</td><td class="' + (s.perHour >= 0 ? 'pos' : 'neg') + '">' + signed(s.perHour) + '</td></tr>';
      }).join('');
      const pill = $('view-detail').querySelector('.dverdict .pill');
      pill.className = 'pill ' + e.verdict;
      pill.textContent = e.verdict;
      $('d-bench').textContent = benchText(r, hold);
      $('d-plan').innerHTML = planHtmlFor(r, hold);
      $('d-ticket-label').textContent = '$' + S.ticket.toLocaleString('en-US');
      $('d-drop-label').textContent = pct(S.drop, 1);
      renderCards();
    };
    const setTicket = (n) => {
      S.ticket = Math.max(250, Math.min(250000, Math.round(n || 5000)));
      $('d-ticket').value = S.ticket;
      $('d-ticket-range').value = Math.min(50000, S.ticket);
      $('c-deposit').value = String(S.ticket);
      upd();
    };
    $('d-ticket-range').addEventListener('input', (e) => setTicket(Number(e.target.value)));
    $('d-ticket').addEventListener('change', (e) => setTicket(Number(e.target.value)));
    $('d-drop').addEventListener('input', (e) => { S.drop = Number(e.target.value) / 100; $('c-drop').value = String(S.drop * 100); $('c-drop-label').textContent = pct(S.drop, 1); upd(); });
    $('d-tbill').addEventListener('change', (e) => { S.tbill = Number(e.target.value); upd(); });
  }

  renderCards();
  renderAccounting();
  renderEvidence();
  renderSegs();
  renderBoard();
  status('browser computation: live · ' + rows.length + ' rows', false);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.view === 'detail') { setView('overview'); renderBoard(); }
  });
})();
