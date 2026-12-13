// Stats view: weekly hit rate, challenges, and per-goal streaks, trend, day-of-week and year heatmap.

import { h, fmtNum } from '../ui.js';
import { DOW_NAMES, dayKey, addDays, today, weekStartOf, daysBetween, md, rangeLabel, monthName } from '../periods.js';
import {
  isDaily, isChallenge, isActiveDay, windowFor, prevWindow, aggregate, isMet, aggText, progressText, pace,
  streakStats, windowUnit, challengeWindow, challengeStatus, describe, hasCats, entryCats, matchesCat,
} from '../goals.js';
import { bars, stackedBars, lineChart, heatmap } from '../charts.js';

export function renderStats(ctx, head, main) {
  const { state } = ctx;
  const options = ctx.ordered({ archived: true });
  if (!state.goals.some((g) => g.id === state.statsGoal)) state.statsGoal = options[0]?.id ?? null;
  const goal = state.goals.find((g) => g.id === state.statsGoal);

  const select = h('select', { class: 'goal-select', 'aria-label': 'Goal' },
    ...options.map((g) => h('option', { value: g.id, selected: g === goal }, ctx.goalLabel(g))));
  select.addEventListener('change', () => { state.statsGoal = select.value; state.statsCat = 'all'; ctx.rerender(); });

  head.replaceChildren(ctx.topbar('Stats'));

  if (!state.goals.length) {
    main.replaceChildren(h('div', { class: 'empty' }, h('p', {}, 'Add a goal to see stats.')));
    return;
  }

  const parts = [];
  const hit = hitRateCard(ctx);
  if (hit) parts.push(hit);
  const ch = challengesCard(ctx);
  if (ch) parts.push(ch);
  parts.push(h('div', { class: 'select-wrap inline' }, select));
  if (goal && hasCats(goal)) {
    if (state.statsCat !== 'all' && state.statsCat !== 'other' && !goal.categories.some((c) => c.id === state.statsCat)) state.statsCat = 'all';
    const cs = h('select', { class: 'goal-select', 'aria-label': 'Category filter' },
      h('option', { value: 'all', selected: state.statsCat === 'all' }, 'All categories'),
      ...goal.categories.map((c) => h('option', { value: c.id, selected: state.statsCat === c.id }, `Only ${c.name}${c.archived ? ' (hidden)' : ''}`)),
      h('option', { value: 'other', selected: state.statsCat === 'other' }, 'Only Other (no category)'));
    cs.addEventListener('change', () => { state.statsCat = cs.value; ctx.rerender(); });
    parts.push(h('div', { class: 'select-wrap inline' }, cs));
  }
  if (goal) parts.push(...goalCards(ctx, goal));
  main.replaceChildren(...parts);
}

const card = (title, ...kids) => h('div', { class: 'card' }, h('h3', {}, title), ...kids);
const tile = (val, label) => h('div', { class: 'stat' }, h('b', {}, val), h('span', {}, label));

// ---------- Weekly hit rate ----------

function hitRateCard(ctx) {
  const { state, getVal } = ctx;
  const sd = state.weekStartDow;
  const goals = state.goals.filter((g) => !g.archived).filter((g) => isDaily(g) || (g.kind !== 'challenge' && g.period === 'weekly' && (g.every || 1) === 1));
  if (!goals.length) return null;

  const t = today();
  const cur = weekStartOf(t, sd);
  const items = [];
  for (let w = 11; w >= 0; w--) {
    const ws = addDays(cur, -7 * w);
    const we = addDays(ws, 6);
    let met = 0, total = 0;
    for (const g of goals) {
      const since = ctx.since(g);
      if (we < since) continue;
      if (isDaily(g)) {
        for (let d = ws; d <= we && d <= t; d = addDays(d, 1)) {
          if (!isActiveDay(g, d) || d < since) continue;
          total++;
          if (isMet(g, aggregate(g, { start: d, end: d }, getVal))) met++;
        }
      } else {
        const ok = isMet(g, aggregate(g, { start: ws, end: we }, getVal));
        if (we < t || ok) { total++; if (ok) met++; }
      }
    }
    const pct = total ? Math.round((met / total) * 100) : null;
    items.push({ v: pct, label: `${ws.getMonth() + 1}/${ws.getDate()}`, cls: w === 0 ? 'cur' : pct >= 80 ? 'good' : '', text: pct == null ? '' : `${pct}` });
  }
  const latest = [...items].reverse().find((i) => i.v != null);
  return card('Weekly hit rate',
    h('p', { class: 'note' }, `Share of daily and weekly goals met each week${latest ? ` · this week ${latest.v}%` : ''}.`),
    bars(items, { max: 100 }));
}

// ---------- Challenges ----------

function challengesCard(ctx) {
  const list = ctx.state.goals.filter((g) => isChallenge(g) && !g.archived);
  if (!list.length) return null;
  const order = { Active: 0, Upcoming: 1, Completed: 2, Missed: 3 };
  const rows = list.map((g) => ({ g, s: challengeStatus(g, ctx.getVal) }))
    .sort((a, b) => order[a.s.label] - order[b.s.label]);
  return card('Challenges',
    ...rows.map(({ g, s }) => {
      const agg = aggregate(g, challengeWindow(g), ctx.getVal);
      return h('button', { class: 'list-row', onclick: () => ctx.openDetail(g) },
        h('span', { class: 'lr-main' }, h('b', {}, g.name), h('span', { class: 'muted' }, rangeLabel(challengeWindow(g)))),
        h('span', { class: 'lr-side' }, h('span', { class: `badge ${s.cls}` }, s.label), h('span', { class: 'muted' }, progressText(g, agg))));
    }));
}

// ---------- Per-goal ----------

function goalCards(ctx, g) {
  const out = [summaryCard(ctx, g)];
  if (hasCats(g) && g.categories.length) out.push(breakdownCard(ctx, g));
  if (g.input === 'number') out.push(trendCard(ctx, g));
  if (!isDaily(g) && !isChallenge(g)) out.push(periodsCard(ctx, g));
  const dow = dowCard(ctx, g);
  if (dow) out.push(dow);
  out.push(yearCard(ctx, g));
  return out;
}

function summaryCard(ctx, g) {
  const { getVal, state } = ctx;
  if (isChallenge(g)) {
    const win = challengeWindow(g);
    const agg = aggregate(g, win, getVal);
    const s = challengeStatus(g, getVal);
    const p = pace(g, win, agg, getVal);
    const left = Math.max(0, daysBetween(today(), win.end));
    return card(g.name,
      h('p', { class: 'note' }, describe(g)),
      h('div', { class: 'stats' },
        tile(progressText(g, agg), 'Progress'),
        tile(s.label === 'Active' && p ? p.label : s.label, 'Status'),
        tile(s.label === 'Active' ? `${left}` : '—', 'Days left')),
      p?.detail ? h('p', { class: 'note' }, p.detail) : null);
  }
  const st = streakStats(g, state.weekStartDow, getVal, ctx.since(g));
  const rate = st.total ? `${Math.round((st.met / st.total) * 100)}%` : '—';
  return card(g.name,
    h('p', { class: 'note' }, describe(g)),
    h('div', { class: 'stats four' },
      tile(`${st.current}`, `Streak (${windowUnit(g, st.current)})`),
      tile(`${st.best}`, 'Best streak'),
      tile(rate, 'Success rate'),
      tile(`${st.met}`, 'Times met')));
}

function trendCard(ctx, g) {
  const t = today();
  let start = addDays(t, -89);
  let end = t;
  const reach = isChallenge(g) && g.combine === 'latest' && g.target != null;
  if (isChallenge(g)) {
    const w = challengeWindow(g);
    start = w.start;
    end = reach || w.end < t ? w.end : t;   // reach goals show the whole plan to the end date
  }
  const n = Math.max(1, daysBetween(start, end) + 1);
  const vals = [];
  for (let i = 0; i < n; i++) vals.push(ctx.getVal(g, dayKey(addDays(start, i))));
  const points = vals.map((v, i) => ({ i, v })).filter((p) => typeof p.v === 'number');
  if (points.length < 2) return card('Trend', h('p', { class: 'note' }, 'Log at least two values to see a trend.'));

  const avg7 = (i) => {
    const w = vals.slice(Math.max(0, i - 6), i + 1).filter((v) => typeof v === 'number');
    return w.length ? w.reduce((a, b) => a + b, 0) / w.length : null;
  };
  const avg = [];
  for (let i = 0; i < n; i++) { const a = avg7(i); if (a != null) avg.push({ i, v: a }); }

  const lastAvg = avg[avg.length - 1];
  const prior = avg.filter((p) => p.i <= lastAvg.i - 28).pop();
  const unit = g.unit ? ` ${g.unit}` : '';
  let note = `7-day average: ${fmtNum(lastAvg.v)}${unit}`;
  if (prior) {
    const diff = lastAvg.v - prior.v;
    note += ` (${diff > 0 ? '+' : ''}${fmtNum(diff)} vs 4 weeks earlier ${diff > 0 ? '↑' : diff < 0 ? '↓' : '→'})`;
  }
  return card(isChallenge(g) ? 'Trend (challenge)' : 'Trend (last 90 days)',
    h('p', { class: 'note' }, note),
    lineChart(n, points, avg, {
      target: isDaily(g) || reach ? g.target : null,
      path: reach ? [{ i: points[0].i, v: points[0].v }, { i: n - 1, v: g.target }] : null,
    }),
    h('div', { class: 'chart-foot' }, h('span', {}, md(start)),
      h('span', {}, reach ? '• daily  — 7-day avg  ┄ plan' : '• daily  — 7-day avg'), h('span', {}, md(end))));
}

function periodsCard(ctx, g) {
  const { getVal, state } = ctx;
  const since = ctx.since(g);
  const items = [];
  let win = windowFor(g, today(), state.weekStartDow);
  for (let i = 0; i < 12 && win.end >= since; i++) {
    const agg = aggregate(g, win, getVal);
    const current = i === 0;
    const label = g.period === 'monthly' && (g.every || 1) === 1 ? monthName(win.start, false) : `${win.start.getMonth() + 1}/${win.start.getDate()}`;
    items.unshift({
      v: agg.value, label,
      cls: current ? 'cur' : g.target == null ? '' : isMet(g, agg) ? 'good' : 'bad',
      text: agg.value == null ? '' : g.input === 'check' ? `${agg.value}` : fmtNum(agg.value),
    });
    win = prevWindow(g, win, state.weekStartDow);
  }
  return card('Recent periods',
    h('p', { class: 'note' }, `${aggText(g, aggregate(g, windowFor(g, today(), state.weekStartDow), getVal))} so far this period · dashed line = target`),
    bars(items, { target: g.target }));
}

function dowCard(ctx, g) {
  const { getVal, state } = ctx;
  const sd = state.weekStartDow;
  const t = today();
  let from = ctx.since(g);
  if (daysBetween(from, t) > 364) from = addDays(t, -364);
  const sum = Array(7).fill(0), cnt = Array(7).fill(0);
  const filter = hasCats(g) ? state.statsCat : 'all';
  for (let d = from; d <= t; d = addDays(d, 1)) {
    if (!isActiveDay(g, d)) continue;
    const v = getVal(g, dayKey(d));
    const w = d.getDay();
    if (g.input === 'check') { cnt[w]++; if (matchesCat(g, getVal(g, dayKey(d), true), filter)) sum[w]++; }
    else if (typeof v === 'number') { cnt[w]++; sum[w] += v; }
  }
  if (cnt.every((c) => c === 0)) return null;

  const order = [0, 1, 2, 3, 4, 5, 6].map((i) => (sd + i) % 7);
  const val = (w) => (cnt[w] ? (g.input === 'check' ? (sum[w] / cnt[w]) * 100 : sum[w] / cnt[w]) : null);
  const items = order.map((w) => ({
    v: val(w), label: DOW_NAMES[w].slice(0, 3),
    text: val(w) == null ? '' : g.input === 'check' ? `${Math.round(val(w))}%` : fmtNum(val(w)),
  }));

  const ranked = order.filter((w) => cnt[w]).sort((a, b) => val(b) - val(a));
  let insight = '';
  if (ranked.length >= 2) {
    const hi = ranked[0], lo = ranked[ranked.length - 1];
    insight = g.input === 'check'
      ? `Most consistent: ${DOW_NAMES[hi]} (${Math.round(val(hi))}%) · Most missed: ${DOW_NAMES[lo]} (${Math.round(val(lo))}%)`
      : `Highest: ${DOW_NAMES[hi]} (avg ${fmtNum(val(hi))}) · Lowest: ${DOW_NAMES[lo]} (avg ${fmtNum(val(lo))})`;
  }
  return card('By day of week',
    h('p', { class: 'note' }, g.input === 'check' ? `% of days checked off${catNote(g, filter)}` : 'Average of logged values'),
    bars(items, g.input === 'check' ? { max: 100 } : {}),
    insight ? h('p', { class: 'insight' }, insight) : null);
}

function yearCard(ctx, g) {
  const { getVal, state } = ctx;
  const t = today();
  const tKey = dayKey(t);
  const since = ctx.since(g);
  const first = addDays(weekStartOf(t, state.weekStartDow), -52 * 7);
  const filter = hasCats(g) ? state.statsCat : 'all';

  let maxAbs = 0;
  if (g.input === 'number') {
    for (let d = first; d <= t; d = addDays(d, 1)) {
      const v = getVal(g, dayKey(d));
      if (typeof v === 'number') maxAbs = Math.max(maxAbs, Math.abs(v));
    }
  }

  const cols = [], marks = [];
  let lastMonth = -1;
  for (let c = 0; c < 53; c++) {
    const ws = addDays(first, c * 7);
    if (ws.getMonth() !== lastMonth) {
      if (c < 51) marks.push({ col: c, label: monthName(ws, false).slice(0, 3) });
      lastMonth = ws.getMonth();
    }
    const col = [];
    for (let r = 0; r < 7; r++) {
      const d = addDays(ws, r);
      const k = dayKey(d);
      if (k > tKey) { col.push(null); continue; }
      if (d < since || !isActiveDay(g, d)) { col.push('hm-off'); continue; }
      const v = getVal(g, k);
      if (v == null || v === false) { col.push('hm-empty'); continue; }
      if (g.input === 'check') { col.push(matchesCat(g, getVal(g, k, true), filter) ? 'hm4' : 'hm-empty'); continue; }
      if (isDaily(g) && g.target != null) { col.push(isMet(g, { value: v, n: 1 }) ? 'hm4' : 'hm-miss'); continue; }
      const r2 = maxAbs ? Math.abs(v) / maxAbs : 0;
      col.push(r2 > 0.75 ? 'hm4' : r2 > 0.5 ? 'hm3' : r2 > 0.25 ? 'hm2' : 'hm1');
    }
    cols.push(col);
  }
  const note = g.input === 'check' ? `Green = done${catNote(g, filter)}`
    : isDaily(g) && g.target != null ? 'Green = met target · red = missed'
      : 'Darker = higher value';
  return card('Past year', heatmap(cols, marks), h('p', { class: 'note' }, note));
}

// ---------- Categories ----------

function catNote(g, filter) {
  if (!filter || filter === 'all') return '';
  if (filter === 'other') return ' (Other only)';
  return ` (${g.categories.find((c) => c.id === filter)?.name} only)`;
}

function breakdownCard(ctx, g) {
  const { state, getVal } = ctx;
  const sd = state.weekStartDow;
  const since = ctx.since(g);
  const t = today();
  const cls = (i) => `cat${i % 6}`;

  // Windows: the goal's own periods for weekly/monthly goals, otherwise calendar weeks.
  const wins = [];
  if (!isDaily(g) && !isChallenge(g)) {
    let w = windowFor(g, t, sd);
    for (let i = 0; i < 8 && w.end >= since; i++) { wins.unshift(w); w = prevWindow(g, w, sd); }
  } else {
    let ws = weekStartOf(t, sd);
    for (let i = 0; i < 8 && addDays(ws, 6) >= since; i++) { wins.unshift({ start: ws, end: addDays(ws, 6) }); ws = addDays(ws, -7); }
  }

  const count = (start, end) => {
    const c = Object.fromEntries(g.categories.map((x) => [x.id, 0]));
    let other = 0;
    for (let d = start; d <= end && d <= t; d = addDays(d, 1)) {
      if (!isActiveDay(g, d)) continue;
      const e = getVal(g, dayKey(d), true);
      if (e?.value !== true) continue;
      const cats = entryCats(g, e);
      if (!cats.length) other++;
      cats.forEach((id) => { c[id]++; });
    }
    return { c, other };
  };

  const monthly = g.period === 'monthly' && (g.every || 1) === 1 && !isChallenge(g);
  const items = wins.map((w) => {
    const { c, other } = count(w.start, w.end);
    return {
      label: monthly ? monthName(w.start, false) : `${w.start.getMonth() + 1}/${w.start.getDate()}`,
      parts: [...g.categories.map((x, i) => ({ v: c[x.id], cls: cls(i) })), { v: other, cls: 'cat-other' }],
    };
  });

  const all = count(since, t);
  const totalAll = Object.values(all.c).reduce((a, b) => a + b, 0) + all.other;
  const legend = h('div', { class: 'cat-legend' },
    ...g.categories.map((x, i) => h('span', {}, h('i', { class: cls(i) }), `${x.name} ${all.c[x.id]}`)),
    all.other ? h('span', {}, h('i', { class: 'cat-other' }), `Other ${all.other}`) : null);

  const top = g.categories.map((x) => [x.name, all.c[x.id]]).sort((a, b) => b[1] - a[1])[0];
  const share = top && totalAll ? `${top[0]} is ${Math.round((top[1] / totalAll) * 100)}% of everything logged.` : '';

  const usePeriodTarget = !isDaily(g) && !isChallenge(g) && g.countMode !== 'day';
  return card('Breakdown',
    h('p', { class: 'note' }, `Per ${isDaily(g) || isChallenge(g) ? 'week' : 'period'}, by category${usePeriodTarget && g.target != null ? ' · dashed line = target' : ''}`),
    stackedBars(items, { target: usePeriodTarget ? g.target : null }),
    legend,
    share ? h('p', { class: 'insight' }, share) : null);
}
