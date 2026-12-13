// Week view: every goal as a row, one cell per day.

import { h, fmtNum } from '../ui.js';
import { dayKey, addDays, today, weekStartOf, weekLabel, rangeLabel, longDate } from '../periods.js';
import {
  isDaily, isChallenge, isActiveDay, windowFor, aggregate, isMet, progressText, pace, progressFraction, challengeWindow,
  hasCats, cellText, SECTION_NAMES,
} from '../goals.js';

const dow3 = (d) => d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 3);

export function renderWeek(ctx, head, main) {
  const { state, getVal } = ctx;
  const sd = state.weekStartDow;
  const start = state.weekStart;
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(start, i));
  const tKey = dayKey(today());
  const { title, sub } = weekLabel(start, sd);
  const active = state.goals.filter((g) => !g.archived);
  const reorderBtn = active.length > 1
    ? h('button', { class: 'text-btn', onclick: ctx.toggleReorder }, state.reorder ? 'Done' : 'Reorder')
    : null;

  if (state.reorder) {
    head.replaceChildren(ctx.topbar('Goals', reorderBtn));
    main.replaceChildren(reorderView(ctx));
    return;
  }

  head.replaceChildren(
    ctx.topbar('Goals', reorderBtn),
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

  if (!active.length) {
    main.replaceChildren(h('div', { class: 'empty' },
      h('p', {}, state.goals.length ? 'All goals are archived. Restore them in Settings.' : 'No goals yet.'),
      h('button', { class: 'btn primary', onclick: () => ctx.openGoalForm() }, 'Add your first goal')));
    return;
  }

  const focus = days.find((d) => dayKey(d) === tKey) || days[3];
  const weekWin = { start: days[0], end: days[6] };
  const overlaps = (g) => { const w = challengeWindow(g); return w.start <= weekWin.end && w.end >= weekWin.start; };

  const groups = ctx.groups().map(([sec, gs]) => [sec, sec === 'challenges' ? gs.filter(overlaps) : gs]);

  const sections = groups.filter(([, gs]) => gs.length).map(([sec, gs]) =>
    h('section', {}, h('h2', { class: 'group' }, SECTION_NAMES[sec]), ...gs.map((g) => goalRow(ctx, g, days, focus, tKey))));

  const hidden = active.filter((g) => isChallenge(g) && !overlaps(g)).length;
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

/** Compact outline for moving sections and goals (goals only move within their section). */
function reorderView(ctx) {
  const groups = ctx.groups();
  const arrows = (label, up, down, canUp, canDown) => h('span', { class: 'arrows' },
    h('button', { class: 'arrow', 'aria-label': `Move ${label} up`, disabled: !canUp, onclick: up }, '↑'),
    h('button', { class: 'arrow', 'aria-label': `Move ${label} down`, disabled: !canDown, onclick: down }, '↓'));

  return h('div', { class: 'reorder' },
    h('p', { class: 'note' }, 'Move whole sections, or goals within a section. Changes save as you go.'),
    ...groups.map(([sec, gs], si) => h('div', { class: 'ro-section' },
      h('div', { class: 'ro-head' },
        h('span', {}, SECTION_NAMES[sec]),
        arrows(SECTION_NAMES[sec], () => ctx.moveSection(sec, -1), () => ctx.moveSection(sec, 1), si > 0, si < groups.length - 1)),
      gs.length === 0 ? h('div', { class: 'ro-empty' }, 'No goals') : null,
      sec === 'challenges' && gs.length ? h('div', { class: 'ro-empty' }, 'Challenges are sorted by end date.') : null,
      ...gs.map((g, i) => h('div', { class: 'ro-goal' },
        h('span', { class: 'ro-name' }, g.name),
        sec === 'challenges' ? null
          : arrows(g.name, () => ctx.moveGoal(g, -1), () => ctx.moveGoal(g, 1), i > 0, i < gs.length - 1))))),
    h('button', { class: 'btn primary ro-done', onclick: ctx.toggleReorder }, 'Done'));
}
