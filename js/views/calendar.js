// Calendar view: a month grid for one goal, or an overview of all daily goals.

import { h, fmtNum } from '../ui.js';
import { DOW_NAMES, dayKey, addDays, today, monthStart, rangeLabel, weekStartOf } from '../periods.js';
import {
  isDaily, isChallenge, isActiveDay, windowFor, aggregate, isMet, aggText, progressText, pace,
  hasCats, cellText, entryCats, matchesCat,
} from '../goals.js';

export function renderCalendar(ctx, head, main) {
  const { state } = ctx;
  const sd = state.weekStartDow;
  const m = state.calMonth;
  const monthEnd = new Date(m.getFullYear(), m.getMonth() + 1, 0);
  const tKey = dayKey(today());
  if (state.calGoal !== 'all' && !state.goals.some((g) => g.id === state.calGoal)) state.calGoal = 'all';
  const options = ctx.ordered({ archived: true });
  const goal = state.goals.find((g) => g.id === state.calGoal);

  const select = h('select', { class: 'goal-select', 'aria-label': 'Goal' },
    h('option', { value: 'all', selected: !goal }, 'All daily goals (overview)'),
    ...options.map((g) => h('option', { value: g.id, selected: g === goal }, ctx.goalLabel(g))));
  select.addEventListener('change', () => { state.calGoal = select.value; state.calCat = 'all'; ctx.rerender(); });

  let catSelect = null;
  if (goal && hasCats(goal)) {
    if (state.calCat !== 'all' && state.calCat !== 'other' && !goal.categories.some((c) => c.id === state.calCat)) state.calCat = 'all';
    catSelect = h('select', { class: 'goal-select', 'aria-label': 'Category' },
      h('option', { value: 'all', selected: state.calCat === 'all' }, 'All categories'),
      ...goal.categories.map((c) => h('option', { value: c.id, selected: state.calCat === c.id }, c.name)),
      h('option', { value: 'other', selected: state.calCat === 'other' }, 'Other (no category)'));
    catSelect.addEventListener('change', () => { state.calCat = catSelect.value; ctx.rerender(); });
  }

  const shift = (n) => { state.calMonth = new Date(m.getFullYear(), m.getMonth() + n, 1); ctx.rerender(); };
  head.replaceChildren(
    ctx.topbar('Calendar'),
    h('div', { class: 'nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => shift(-1) }, '‹'),
      h('button', { class: 'nav-label', onclick: () => { state.calMonth = monthStart(today()); ctx.rerender(); } },
        h('span', { class: 'nl-title' }, m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
        h('span', { class: 'nl-sub' }, goal ? goal.name : 'All daily goals')),
      h('button', { class: 'icon-btn', 'aria-label': 'Next month', disabled: monthStart(today()) <= m, onclick: () => shift(1) }, '›')),
    h('div', { class: `select-wrap ${catSelect ? 'two' : ''}` }, select, catSelect)
  );

  const dowRow = h('div', { class: 'cal-dow' },
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => h('span', {}, DOW_NAMES[(sd + i) % 7].slice(0, 3))));

  const lead = (m.getDay() - sd + 7) % 7;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h('div', { class: 'cal-cell blank' }));
  for (let d = m; d <= monthEnd; d = addDays(d, 1)) {
    cells.push(goal ? goalCell(ctx, goal, d, tKey) : overviewCell(ctx, d, tKey));
  }

  main.replaceChildren(
    h('div', { class: 'card cal' }, dowRow, h('div', { class: 'cal-grid' }, ...cells)),
    goal ? goalSummary(ctx, goal, m, monthEnd, tKey) : overviewSummary(ctx, m, monthEnd, tKey)
  );
}

function goalCell(ctx, g, d, tKey) {
  const k = dayKey(d);
  const future = k > tKey;
  const dateEl = h('span', { class: 'cd' }, d.getDate());
  let cls = 'cal-cell';
  if (k === tKey) cls += ' today';
  if (!isActiveDay(g, d)) return h('div', { class: `${cls} off` }, dateEl);

  const v = ctx.getVal(g, k);
  let content = '';
  if (g.input === 'check') {
    const entry = ctx.getVal(g, k, true);
    const filter = ctx.state.calCat || 'all';
    if (v && matchesCat(g, entry, filter)) {
      cls += ' on';
      content = filter === 'all' ? cellText(g, entry) : cellText(g, { ...entry, cats: (entry.cats || []).filter((c) => filter === 'other' || c === filter) });
    } else if (v) {
      cls += ' dim-on';
    }
  } else if (v != null) {
    content = fmtNum(v);
    cls += ' has';
    if (isDaily(g) && g.target != null) cls += isMet(g, { value: v, n: 1 }) ? ' met' : ' miss';
  }
  const onclick = () => (g.input === 'check' ? ctx.toggleCheck(g, k) : ctx.openEntry(g, d));
  return h('button', { class: cls, disabled: future, onclick }, dateEl, h('span', { class: 'cv' }, content));
}

/** Share of daily goals met on day d: { met, total } */
function dayScore(ctx, d) {
  let met = 0, total = 0;
  for (const g of ctx.state.goals) {
    if (g.archived || !isDaily(g) || !isActiveDay(g, d) || d < ctx.since(g)) continue;
    total++;
    if (isMet(g, aggregate(g, { start: d, end: d }, ctx.getVal))) met++;
  }
  return { met, total };
}

function overviewCell(ctx, d, tKey) {
  const k = dayKey(d);
  const dateEl = h('span', { class: 'cd' }, d.getDate());
  let cls = 'cal-cell';
  if (k === tKey) cls += ' today';
  let content = '';
  if (k <= tKey) {
    const { met, total } = dayScore(ctx, d);
    if (total) {
      const r = met / total;
      cls += ` lv${r === 0 ? 0 : r < 0.34 ? 1 : r < 0.67 ? 2 : r < 1 ? 3 : 4}`;
      content = `${met}/${total}`;
    }
  }
  const onclick = () => { ctx.state.weekStart = weekStartOf(d, ctx.state.weekStartDow); ctx.goTo('week'); };
  return h('button', { class: cls, disabled: k > tKey, onclick }, dateEl, h('span', { class: 'cv small' }, content));
}

function goalSummary(ctx, g, m, monthEnd, tKey) {
  const { getVal, state } = ctx;
  const lines = [];
  const since = ctx.since(g);

  if (isDaily(g)) {
    let met = 0, total = 0;
    const vals = [];
    for (let d = m; d <= monthEnd && dayKey(d) <= tKey; d = addDays(d, 1)) {
      if (!isActiveDay(g, d) || d < since) continue;
      total++;
      if (isMet(g, aggregate(g, { start: d, end: d }, getVal))) met++;
      const v = getVal(g, dayKey(d));
      if (typeof v === 'number') vals.push(v);
    }
    if (hasCats(g)) lines.push(...categoryRows(ctx, g, m, monthEnd));
    if (g.input === 'check' || g.target != null) {
      lines.push(row('Days met', total ? `${met} of ${total} (${Math.round((met / total) * 100)}%)` : '—'));
    }
    if (vals.length) {
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      lines.push(row('Average', `${fmtNum(avg)}${g.unit ? ' ' + g.unit : ''}`));
      lines.push(row('Range', `${fmtNum(Math.min(...vals))} – ${fmtNum(Math.max(...vals))}`));
    }
  } else {
    if (hasCats(g)) lines.push(...categoryRows(ctx, g, m, monthEnd));
    const monthAgg = aggregate(g, { start: m, end: monthEnd }, getVal);
    lines.push(row(g.input === 'check' ? 'Logged this month' : `This month (${g.combine === 'avg' ? 'average' : g.combine === 'change' ? 'change' : 'total'})`, aggText(g, monthAgg)));

    const inMonth = dayKey(today()).slice(0, 7) === dayKey(m).slice(0, 7);
    const win = windowFor(g, inMonth ? today() : addDays(m, 14), state.weekStartDow);
    if (win.start <= monthEnd && win.end >= m) {
      const agg = aggregate(g, win, getVal);
      const p = pace(g, win, agg, getVal);
      lines.push(row(isChallenge(g) ? 'Challenge' : 'Goal period', rangeLabel(win)));
      lines.push(row('Progress', progressText(g, agg)));
      if (p) lines.push(h('div', { class: 'sum-row' }, h('span', { class: `badge ${p.cls}` }, p.label), h('span', { class: 'muted' }, p.detail)));
    }
  }
  return h('div', { class: 'card summary-card' }, h('h3', {}, 'Month summary'), ...lines);
}

/** Per-category counts for a range. */
export function categoryCounts(ctx, g, start, end) {
  const counts = Object.fromEntries(g.categories.map((c) => [c.id, 0]));
  let other = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (!isActiveDay(g, d)) continue;
    const e = ctx.getVal(g, dayKey(d), true);
    if (e?.value !== true) continue;
    const cats = entryCats(g, e);
    if (!cats.length) other++;
    cats.forEach((id) => { counts[id]++; });
  }
  return { counts, other };
}

function categoryRows(ctx, g, m, monthEnd) {
  const { counts, other } = categoryCounts(ctx, g, m, monthEnd);
  const rows = g.categories.map((c) => row(c.name, `${counts[c.id]}`));
  if (other) rows.push(row('Other', `${other}`));
  return rows;
}

function overviewSummary(ctx, m, monthEnd, tKey) {
  let met = 0, total = 0;
  for (let d = m; d <= monthEnd && dayKey(d) <= tKey; d = addDays(d, 1)) {
    const s = dayScore(ctx, d);
    met += s.met;
    total += s.total;
  }
  const legend = h('div', { class: 'legend' }, h('span', {}, 'Less'),
    ...[0, 1, 2, 3, 4].map((i) => h('i', { class: `lv${i}` })), h('span', {}, 'More'));
  return h('div', { class: 'card summary-card' },
    h('h3', {}, 'Month summary'),
    row('Daily goals met', total ? `${met} of ${total} goal-days (${Math.round((met / total) * 100)}%)` : 'No daily goals yet'),
    h('p', { class: 'note' }, 'Each day shows how many daily goals you met. Tap a day to open that week.'),
    legend);
}

const row = (label, value) => h('div', { class: 'sum-row' }, h('span', { class: 'muted' }, label), h('b', {}, value));
