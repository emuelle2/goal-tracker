// Week view: every goal as a row, one cell per day.

import { h, fmtNum } from '../ui.js';
import { dayKey, addDays, today, weekStartOf, weekLabel, rangeLabel, longDate } from '../periods.js';
import {
  isDaily, isChallenge, isActiveDay, windowFor, aggregate, isMet, progressText, pace, progressFraction, challengeWindow,
  hasCats, cellText,
} from '../goals.js';

const dow3 = (d) => d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 3);

export function renderWeek(ctx, head, main) {
  const { state, getVal } = ctx;
  const sd = state.weekStartDow;
  const start = state.weekStart;
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(start, i));
  const tKey = dayKey(today());
  const { title, sub } = weekLabel(start, sd);

  head.replaceChildren(
    ctx.topbar('Goals'),
    h('div', { class: 'nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous week', onclick: () => { state.weekStart = addDays(start, -7); ctx.rerender(); } }, '‹'),
      h('button', { class: 'nav-label', onclick: () => { state.weekStart = weekStartOf(today(), sd); ctx.rerender(); } },
        h('span', { class: 'nl-title' }, title), h('span', { class: 'nl-sub' }, sub)),
      h('button', {
        class: 'icon-btn', 'aria-label': 'Next week', disabled: addDays(start, 7) > today(),
        onclick: () => { state.weekStart = addDays(start, 7); ctx.rerender(); },
      }, '›')),
    h('div', { class: 'days' }, ...days.map((d) =>
      h('div', { class: `dh ${dayKey(d) === tKey ? 'today' : ''}` }, h('span', {}, dow3(d)), h('b', {}, d.getDate()))))
  );

  if (!state.goals.length) {
    main.replaceChildren(h('div', { class: 'empty' },
      h('p', {}, 'No goals yet.'),
      h('button', { class: 'btn primary', onclick: () => ctx.openGoalForm() }, 'Add your first goal')));
    return;
  }

  const focus = days.find((d) => dayKey(d) === tKey) || days[3];
  const weekWin = { start: days[0], end: days[6] };
  const overlaps = (g) => { const w = challengeWindow(g); return w.start <= weekWin.end && w.end >= weekWin.start; };

  const groups = [
    ['Daily', state.goals.filter(isDaily)],
    ['Weekly', state.goals.filter((g) => !isChallenge(g) && g.period === 'weekly')],
    ['Monthly', state.goals.filter((g) => !isChallenge(g) && g.period === 'monthly')],
    ['Challenges', state.goals.filter((g) => isChallenge(g) && overlaps(g))],
  ];

  const sections = groups.filter(([, gs]) => gs.length).map(([label, gs]) =>
    h('section', {}, h('h2', { class: 'group' }, label), ...gs.map((g) => goalRow(ctx, g, days, focus, tKey))));

  const hidden = state.goals.filter((g) => isChallenge(g) && !overlaps(g)).length;
  if (hidden) {
    sections.push(h('button', { class: 'link', onclick: () => ctx.goTo('stats') },
      `${hidden} challenge${hidden === 1 ? '' : 's'} outside this week · see Stats`));
  }
  main.replaceChildren(...sections);
}

function goalRow(ctx, g, days, focus, tKey) {
  const { getVal, state } = ctx;
  let progress = '';
  let status = '';
  let meta = null;
  let bar = null;
  let win = null;

  if (isDaily(g)) {
    const active = days.filter((d) => isActiveDay(g, d));
    if (g.input === 'check' || g.target != null) {
      const met = active.filter((d) => isMet(g, aggregate(g, { start: d, end: d }, getVal))).length;
      progress = `${met} / ${active.length}`;
    } else {
      const vals = active.map((d) => getVal(g, dayKey(d))).filter((v) => v != null);
      if (vals.length) progress = `avg ${fmtNum(vals.reduce((a, b) => a + b, 0) / vals.length)}${g.unit ? ' ' + g.unit : ''}`;
    }
    if (g.weekdaysOnly) meta = h('div', { class: 'row-meta' }, h('span', {}, 'Weekdays only'));
  } else {
    win = windowFor(g, focus, state.weekStartDow);
    const agg = aggregate(g, win, getVal);
    progress = progressText(g, agg);
    const p = pace(g, win, agg, getVal);
    const showRange = isChallenge(g) || g.period === 'monthly' || (g.every || 1) > 1;
    const text = [p?.detail, showRange ? rangeLabel(win) : null].filter(Boolean).join(' · ');
    if (p || text) meta = h('div', { class: 'row-meta' }, p ? h('span', { class: `badge ${p.cls}` }, p.label) : null, h('span', {}, text));
    if (p?.cls === 'bad') status = 'bad';
    else if (p?.cls === 'warn') status = 'warn';
    else if (g.target != null && isMet(g, agg)) status = 'good';
    if (isChallenge(g) && g.target != null) {
      bar = h('div', { class: `progress ${p?.cls || ''}` }, h('div', { class: 'progress-fill' }));
      bar.firstChild.style.width = `${progressFraction(g, agg) * 100}%`;
    }
  }

  const head = h('button', { class: 'row-head', onclick: () => ctx.openDetail(g) },
    h('span', { class: 'row-name' }, g.name),
    h('span', { class: 'row-progress' }, progress));

  const cells = h('div', { class: 'cells' }, ...days.map((d) => dayCell(ctx, g, d, win, tKey)));
  return h('div', { class: `row ${status}` }, head, meta, bar, cells);
}

function dayCell(ctx, g, d, win, tKey) {
  const k = dayKey(d);
  if (!isActiveDay(g, d)) return h('div', { class: 'cell off' });
  const v = ctx.getVal(g, k);
  let cls = 'cell';
  if (k === tKey) cls += ' today';
  if (win && (d < win.start || d > win.end)) cls += ' other';
  const label = `${g.name} ${longDate(d)}`;

  if (g.input === 'check') {
    const text = v ? cellText(g, ctx.getVal(g, k, true)) : '✓';
    return h('button', {
      class: `${cls} check ${v ? 'on' : ''} ${hasCats(g) && text !== '✓' ? 'cats' : ''}`, disabled: k > tKey, 'aria-label': label,
      onclick: () => ctx.toggleCheck(g, k),
    }, text);
  }
  if (v != null) {
    cls += ' has';
    if (isDaily(g) && g.target != null) cls += isMet(g, { value: v, n: 1 }) ? ' met' : ' miss';
  }
  return h('button', {
    class: `${cls} num`, disabled: k > tKey, 'aria-label': label,
    onclick: () => ctx.openEntry(g, d),
  }, v == null ? '' : fmtNum(v));
}
