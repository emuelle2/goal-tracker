import * as db from './db.js';
import { DOW_NAMES, dayKey, fromKey, addDays, today, weekStartOf, monthStart, rangeLabel, longDate, daysBetween } from './periods.js';
import {
  normalize, isDaily, isChallenge, sinceOf, windowFor, prevWindow, aggregate, isMet, describe, aggText,
  progressText, pace, streakStats, windowUnit, challengeWindow, challengeStatus, hasCats, entryCats, cellText,
  entryTypeName, newCategoryId, SECTION_NAMES, sectionOf, cleanSectionOrder, sortGoals, groupGoals,
} from './goals.js';
import { h, parseNumber, fmtNum, initSheet, openSheet, closeSheet, toast } from './ui.js';
import { renderWeek } from './views/week.js';
import { renderCalendar } from './views/calendar.js';
import { renderStats } from './views/stats.js';

export const APP_VERSION = '1.2.1';

const state = {
  view: 'week',
  goals: [],
  entries: new Map(),     // "goalId|YYYY-MM-DD" -> entry
  weekStartDow: 1,        // 0 = Sunday ... 6 = Saturday
  sectionOrder: cleanSectionOrder(),
  reorder: false,         // Week view reorder mode
  weekStart: null,        // first day of the week shown in Week view
  calMonth: monthStart(today()),
  calGoal: 'all',
  calCat: 'all',
  statsCat: 'all',
  statsGoal: null,
  lastActive: new Date(),
};

const $ = (s) => document.querySelector(s);
const ek = (id, date) => `${id}|${date}`;
/** Value for a goal on a day; pass full=true to get the whole entry (with categories). */
const getVal = (goal, date, full = false) => {
  const e = state.entries.get(ek(goal.id, date));
  return full ? e : e?.value;
};
const uuid = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

let sinceCache = new Map();

// Shared context handed to the views.
const ctx = {
  state,
  getVal,
  since: (g) => {
    if (!sinceCache.has(g.id)) sinceCache.set(g.id, sinceOf(g, state.entries.values()));
    return sinceCache.get(g.id);
  },
  rerender: render,
  goTo: (view) => { state.view = view; window.scrollTo(0, 0); render(); },
  topbar: (title, extra = null) => h('header', { class: 'topbar' },
    h('h1', {}, title),
    h('div', { class: 'topbar-actions' }, extra,
      h('button', { class: 'icon-btn', 'aria-label': 'Settings', onclick: openSettings }, '⚙︎'))),
  /** Goals in display order. Archived goals excluded unless asked for (they come last). */
  ordered: ({ archived = false } = {}) => {
    const active = sortGoals(state.goals.filter((g) => !g.archived), state.sectionOrder);
    return archived ? [...active, ...sortGoals(state.goals.filter((g) => g.archived), state.sectionOrder)] : active;
  },
  groups: () => groupGoals(state.goals.filter((g) => !g.archived), state.sectionOrder),
  goalLabel: (g) => (g.archived ? `${g.name} (archived)` : g.name),
  moveSection: async (sec, dir) => {
    const o = [...state.sectionOrder];
    const i = o.indexOf(sec), j = i + dir;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    state.sectionOrder = o;
    await db.setSetting('sectionOrder', o);
    render();
  },
  moveGoal: async (goal, dir) => {
    const list = sortGoals(state.goals.filter((g) => !g.archived && sectionOf(g) === sectionOf(goal)), state.sectionOrder);
    const i = list.findIndex((g) => g.id === goal.id), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    for (let k = 0; k < list.length; k++) {
      if (list[k].order !== k) { list[k].order = k; await db.saveGoal(list[k]); }
    }
    render();
  },
  toggleReorder: () => { state.reorder = !state.reorder; render(); },
  toggleCheck: async (goal, date) => {
    if (hasCats(goal)) { openCategoryPicker(goal, date); return; }
    await setValue(goal, date, getVal(goal, date) ? null : true);
    render();
  },
  openEntry: (goal, d) => openNumberEntry(goal, d),
  openDetail: (goal) => openDetail(goal),
  openGoalForm: (goal) => openGoalForm(goal),
};

init();

async function init() {
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  initSheet();
  bind();
  await load();
  state.weekStart = weekStartOf(today(), state.weekStartDow);
  render();
}

async function load() {
  const [goals, entries, settings] = await Promise.all([db.getGoals(), db.getAllEntries(), db.getSettings()]);
  state.goals = goals.map(normalize).sort((a, b) => a.createdAt - b.createdAt);
  state.entries = new Map(entries.map((e) => [ek(e.goalId, e.date), e]));
  state.weekStartDow = settings.weekStart ?? 1;
  state.sectionOrder = cleanSectionOrder(settings.sectionOrder);
}

function bind() {
  $('#addBtn').addEventListener('click', () => openGoalForm());
  document.querySelectorAll('.tabbar button').forEach((b) =>
    b.addEventListener('click', () => ctx.goTo(b.dataset.view)));

  // Reopening the app in a new week/month: follow "current" if that's where you were.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { state.lastActive = new Date(); return; }
    const last = state.lastActive;
    if (dayKey(state.weekStart) === dayKey(weekStartOf(last, state.weekStartDow))) state.weekStart = weekStartOf(today(), state.weekStartDow);
    if (dayKey(state.calMonth) === dayKey(monthStart(last))) state.calMonth = monthStart(today());
    state.lastActive = new Date();
    render();
  });
}

function render() {
  sinceCache = new Map();
  const head = $('#head');
  const main = $('#main');
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  if (state.view !== 'week') state.reorder = false;
  $('#addBtn').hidden = state.view !== 'week' || state.reorder;
  if (state.view === 'calendar') renderCalendar(ctx, head, main);
  else if (state.view === 'stats') renderStats(ctx, head, main);
  else renderWeek(ctx, head, main);
}

async function setValue(goal, date, value, cats) {
  const k = ek(goal.id, date);
  if (value == null) {
    await db.deleteEntry(goal.id, date);
    state.entries.delete(k);
  } else {
    const entry = { goalId: goal.id, date, value, updatedAt: Date.now() };
    if (cats?.length) entry.cats = cats;
    await db.saveEntry(entry);
    state.entries.set(k, entry);
  }
}

// ---------- Category picker (checkbox goals with categories) ----------

async function saveGoalNow(goal) {
  await db.saveGoal(goal);
  const i = state.goals.findIndex((x) => x.id === goal.id);
  if (i >= 0) state.goals[i] = goal;
}

function openCategoryPicker(goal, date) {
  const entry = getVal(goal, date, true);
  const chosen = new Set(entryCats(goal, entry));
  const chipBox = h('div', { class: 'chips' });

  const makeChip = (c) => {
    const b = h('button', { class: `chip ${chosen.has(c.id) ? 'on' : ''}`, 'aria-pressed': String(chosen.has(c.id)) }, c.name);
    b.addEventListener('click', () => {
      if (chosen.has(c.id)) chosen.delete(c.id); else chosen.add(c.id);
      b.classList.toggle('on', chosen.has(c.id));
      b.setAttribute('aria-pressed', String(chosen.has(c.id)));
    });
    return b;
  };
  // Hidden (archived) categories only show if this day already uses them.
  const drawChips = () => chipBox.replaceChildren(
    ...goal.categories.filter((c) => !c.archived || chosen.has(c.id)).map(makeChip));
  drawChips();

  const newName = h('input', { type: 'text', placeholder: 'Add new category…', maxlength: 24, autocapitalize: 'words', enterkeyhint: 'done' });
  const addNew = async () => {
    const nm = newName.value.trim();
    if (!nm) { newName.focus(); return; }
    let cat = goal.categories.find((c) => c.name.toLowerCase() === nm.toLowerCase());
    if (cat) {
      if (cat.archived) { delete cat.archived; await saveGoalNow(goal); toast(`“${cat.name}” is back in the list`); }
    } else {
      cat = { id: newCategoryId(goal, nm), name: nm };
      goal.categories.push(cat);
      await saveGoalNow(goal);
    }
    chosen.add(cat.id);
    newName.value = '';
    newName.blur();
    drawChips();
  };
  newName.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addNew(); } });
  const addRow = h('div', { class: 'add-cat' }, newName, h('button', { class: 'btn small', onclick: addNew }, 'Add'));

  const count = goal.countMode === 'day' ? 'Counts once for the day.' : 'Each category counts toward the goal.';
  const hasOther = entry?.value === true && entryCats(goal, entry).length === 0;

  openSheet(h('div', {},
    h('h2', {}, goal.name),
    h('p', { class: 'sub' }, `${longDate(fromKey(date))} · ${count}`),
    chipBox,
    addRow,
    hasOther ? h('p', { class: 'note' }, 'This day is logged without a category (“Other”). Pick one to replace it, or keep it as is.') : null,
    h('div', { class: 'actions' },
      h('button', { class: 'btn', onclick: async () => { await setValue(goal, date, null); closeSheet(); render(); } }, 'Clear'),
      h('button', {
        class: 'btn primary',
        onclick: async () => {
          if (!chosen.size) {
            if (hasOther) { closeSheet(); return; }
            toast(goal.categories.length ? 'Pick or add a category' : 'Add a category first'); return;
          }
          if (newName.value.trim()) await addNew();
          const order = goal.categories.map((c) => c.id).filter((id) => chosen.has(id));
          await setValue(goal, date, true, order);
          closeSheet();
          render();
        },
      }, 'Save'))
  ));
}

// ---------- Number entry ----------

function openNumberEntry(goal, d) {
  const k = dayKey(d);
  const cur = getVal(goal, k);
  // Most recent earlier value: shown as a hint, and where + / − start from when the box is empty.
  let prev = null;
  for (const e of state.entries.values()) {
    if (e.goalId === goal.id && e.date < k && typeof e.value === 'number' && (!prev || e.date > prev.date)) prev = e;
  }
  const input = h('input', {
    class: 'big-input', type: 'text', inputmode: 'decimal', enterkeyhint: 'done',
    autocomplete: 'off', placeholder: prev ? fmtNum(prev.value) : '0', value: cur == null ? '' : fmtNum(cur),
  });
  // Tapping the box opens the keypad with the number selected, so typing replaces it.
  input.addEventListener('focus', () => setTimeout(() => input.select(), 0));
  const step = (n) => {
    const v = parseNumber(input.value);
    const base = v == null || Number.isNaN(v) ? (prev ? prev.value : 0) : v;
    input.value = fmtNum(base + n);
  };
  const save = async () => {
    const v = parseNumber(input.value);
    if (Number.isNaN(v)) { toast('Enter a number'); return; }
    await setValue(goal, k, v);
    closeSheet();
    render();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });

  openSheet(h('div', {},
    h('h2', {}, goal.name),
    h('p', { class: 'sub' }, longDate(d)),
    h('div', { class: 'stepper' },
      h('button', { class: 'step-btn', onclick: () => step(-1), 'aria-label': 'Minus one' }, '−'),
      h('div', { class: 'big-wrap' }, input, goal.unit ? h('span', { class: 'unit' }, goal.unit) : null),
      h('button', { class: 'step-btn', onclick: () => step(1), 'aria-label': 'Plus one' }, '+')),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', onclick: async () => { await setValue(goal, k, null); closeSheet(); render(); } }, 'Clear'),
      h('button', { class: 'btn primary', onclick: save }, 'Save'))
  ));
  // No automatic focus: the keypad only opens when you tap the box.
}

// ---------- Goal detail ----------

function openDetail(goal) {
  const sd = state.weekStartDow;
  const since = ctx.since(goal);
  const stat = (val, label) => h('div', { class: 'stat' }, h('b', {}, val), h('span', {}, label));
  let tiles, history, paceLine = null;

  if (isChallenge(goal)) {
    const win = challengeWindow(goal);
    const agg = aggregate(goal, win, getVal);
    const s = challengeStatus(goal, getVal);
    const p = pace(goal, win, agg, getVal);
    tiles = [stat(progressText(goal, agg), 'Progress'), stat(s.label, 'Status'),
      stat(s.label === 'Active' ? `${daysBetween(today(), win.end)}` : '—', 'Days left')];
    if (p) paceLine = h('div', { class: 'row-meta' }, h('span', { class: `badge ${p.cls}` }, p.label), h('span', {}, p.detail));
    const rows = [];
    const last = win.end < today() ? win.end : today();
    for (let d = last; d >= win.start && rows.length < 14; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)) {
      const v = getVal(goal, dayKey(d));
      rows.push(h('li', { class: v != null && v !== false ? 'met' : '' },
        h('span', {}, rangeLabel({ start: d, end: d })),
        h('span', { class: 'hv' }, v == null ? '—' : v === true ? cellText(goal, getVal(goal, dayKey(d), true)) : fmtNum(v))));
    }
    history = rows;
  } else {
    const st = streakStats(goal, sd, getVal, since);
    const current = aggregate(goal, windowFor(goal, today(), sd), getVal);
    tiles = [stat(`${st.current}`, `Streak (${windowUnit(goal, st.current)})`), stat(`${st.best}`, 'Best streak'),
      stat(isDaily(goal) ? aggText(goal, current) : progressText(goal, current), isDaily(goal) ? 'Today' : 'This period')];
    const rows = [];
    let win = windowFor(goal, today(), sd);
    const count = isDaily(goal) ? 14 : 8;
    for (let i = 0; rows.length < count && i < 60 && win.end >= since; i++) {
      if (!(isDaily(goal) && goal.weekdaysOnly && [0, 6].includes(win.start.getDay()))) {
        const agg = aggregate(goal, win, getVal);
        rows.push(h('li', { class: isMet(goal, agg) ? 'met' : '' },
          h('span', {}, rangeLabel(win)), h('span', { class: 'hv' }, aggText(goal, agg))));
      }
      win = prevWindow(goal, win, sd);
    }
    history = rows;
    if (!isDaily(goal)) {
      const w = windowFor(goal, today(), sd);
      const p = pace(goal, w, current, getVal);
      if (p) paceLine = h('div', { class: 'row-meta' }, h('span', { class: `badge ${p.cls}` }, p.label), h('span', {}, p.detail));
    }
  }

  openSheet(h('div', {},
    h('h2', {}, goal.name),
    h('p', { class: 'sub' }, `${entryTypeName(goal)} · ${describe(goal)}`),
    h('div', { class: 'stats' }, ...tiles),
    paceLine,
    h('ul', { class: 'history' }, ...history),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', onclick: () => { state.statsGoal = goal.id; closeSheet(); ctx.goTo('stats'); } }, 'Stats'),
      h('button', { class: 'btn', onclick: () => openGoalForm(goal) }, 'Edit'),
      h('button', { class: 'btn', onclick: () => setArchived(goal, !goal.archived) }, goal.archived ? 'Restore' : 'Archive')),
    h('div', { class: 'actions' },
      h('button', { class: 'btn danger', onclick: () => removeGoal(goal) }, 'Delete'),
      h('button', { class: 'btn', onclick: closeSheet }, 'Close'))
  ));
}

/** Archive hides a goal from the Week view but keeps all its history. */
async function setArchived(goal, archived) {
  goal.archived = archived;
  if (!archived) {
    // Restored goals go to the bottom of their section.
    const same = state.goals.filter((g) => !g.archived && g !== goal && sectionOf(g) === sectionOf(goal));
    goal.order = same.length ? Math.max(...same.map((g) => g.order)) + 1 : 0;
  }
  await db.saveGoal(goal);
  closeSheet();
  render();
  toast(archived ? `“${goal.name}” archived — history kept` : `“${goal.name}” restored`);
}

async function removeGoal(goal) {
  if (!confirm(`Delete "${goal.name}" and all of its history?`)) return;
  await db.deleteGoal(goal.id);
  state.goals = state.goals.filter((g) => g.id !== goal.id);
  for (const k of [...state.entries.keys()]) if (k.startsWith(`${goal.id}|`)) state.entries.delete(k);
  closeSheet();
  render();
}

// ---------- Add / edit goal ----------

function select(options, current, disabled = false) {
  return h('select', { disabled },
    ...options.map(([v, label]) => h('option', { value: v, selected: v === current }, label)));
}

function field(label, ...controls) {
  const lbl = h('span', {}, label);
  const el = h('label', { class: 'field' }, lbl, controls.length > 1 ? h('div', { class: 'field-row' }, ...controls) : controls[0]);
  el.setLabel = (t) => { lbl.textContent = t; };
  return el;
}

function openGoalForm(existing) {
  const editing = !!existing?.id;
  const tk = dayKey(today());
  const g = normalize({
    name: '', input: 'check', period: 'daily', start: tk, length: 6, lengthUnit: 'weeks', ...existing,
  });

  const name = h('input', { type: 'text', value: g.name, placeholder: 'e.g. Work out, Drinks, Body weight', maxlength: 60, autocapitalize: 'sentences' });
  const kind = select([['repeat', 'Repeating (resets each period)'], ['challenge', 'Challenge (start → end date)']], g.kind);
  const entryType = g.input === 'number' ? 'number' : hasCats(g) ? 'category' : 'check';
  const typeOptions = [['check', 'Checkbox (done / not done)'], ['number', 'Number'], ['category', 'Category (pick one when logging)']];
  // Editing: a number goal stays a number; checkbox and category goals can switch between each other.
  const input = select(editing ? typeOptions.filter(([v]) => (entryType === 'number') === (v === 'number')) : typeOptions, entryType, editing && entryType === 'number');
  const unit = h('input', { type: 'text', value: g.unit || '', placeholder: 'e.g. drinks, lbs, mi', maxlength: 12 });
  const period = select([['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']], g.period);
  const weekdays = h('input', { type: 'checkbox', checked: !!g.weekdaysOnly });
  const every = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 52, value: g.every || 1, class: 'short' });
  const everyUnit = h('span', { class: 'field-text' }, '');
  const anchor = h('input', { type: 'date', value: isChallenge(g) ? tk : g.anchor || tk });
  const start = h('input', { type: 'date', value: g.start || tk });
  const length = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 999, value: g.length || 6, class: 'short' });
  const lengthUnit = select([['days', 'days'], ['weeks', 'weeks'], ['months', 'months'], ['date', 'until a date…']], g.lengthUnit || 'weeks');
  const endDate = h('input', { type: 'date', value: g.end || dayKey(addDays(today(), 90)) });
  const combine = select([
    ['sum', 'Total (add the days up)'], ['avg', 'Average of logged days'],
    ['change', 'Change (last − first value)'], ['latest', 'Latest value (reach a target by the end)'],
  ], g.combine);
  const direction = select([['atLeast', 'At least'], ['atMost', 'At most']], g.direction);
  const target = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'Optional', value: g.target == null ? '' : fmtNum(g.target) });
  const hint = h('p', { class: 'note' }, '');

  const countMode = select([['each', 'Each category logged counts 1'], ['day', 'Count once per day']], g.countMode || 'each');
  const catNote = h('p', { class: 'note' }, 'You pick or add categories (e.g. Lifting, Running, Biking) when you log a day. They stay for future periods; hide old ones in Settings.');
  const fCount = field('How to count', countMode);

  const fInput = field('Entry type', input);
  const fUnit = field('Unit', unit);
  const fPeriod = field('Track', period);
  const fWeekdays = h('label', { class: 'switch-row' }, h('span', {}, 'Weekdays only (Mon–Fri)'), weekdays);
  const fEvery = field('Repeat every', every, everyUnit);
  const fAnchor = field('First period starts', anchor);
  const fStart = field('Starts on', start);
  const fLength = field('Lasts', length, lengthUnit);
  const fEnd = field('Ends on', endDate);
  const fCombine = field('Measure', combine);
  const fDirection = field('Goal', direction);
  const fTarget = field('Target', target);

  const sync = () => {
    const isNum = input.value === 'number';
    const ch = kind.value === 'challenge';
    const p = period.value;
    const daily = !ch && p === 'daily';
    const N = Math.max(1, parseInt(every.value, 10) || 1);

    fUnit.hidden = !isNum;
    fPeriod.hidden = ch;
    fWeekdays.hidden = !daily;
    fEvery.hidden = ch || daily;
    everyUnit.textContent = p === 'weekly' ? (N === 1 ? 'week' : 'weeks') : (N === 1 ? 'month' : 'months');
    fAnchor.hidden = ch || daily || N === 1;
    fStart.hidden = !ch;
    fLength.hidden = !ch;
    const byDate = lengthUnit.value === 'date';
    length.hidden = byDate;
    fEnd.hidden = !ch || !byDate;
    fCombine.hidden = !isNum || daily;
    const isCat = input.value === 'category';
    fCount.hidden = !isCat;
    catNote.hidden = !isCat;
    const dailyCheck = !isNum && daily;
    fDirection.hidden = dailyCheck;
    fTarget.hidden = dailyCheck;
    target.placeholder = ch ? 'Required' : 'Optional';

    const span = ch ? 'over the challenge' : `per ${N === 1 ? { daily: 'day', weekly: 'week', monthly: 'month' }[p] : `${N} ${everyUnit.textContent}`}`;
    if (!isNum) fTarget.setLabel(ch ? 'Days completed' : `Times ${span}`);
    else if (daily) fTarget.setLabel('Daily target');
    else if (combine.value === 'latest') fTarget.setLabel(ch ? 'Target by the end date' : `Target by the end of each ${span.replace('per ', '')}`);
    else fTarget.setLabel(`${{ sum: 'Total', avg: 'Average', change: 'Change' }[combine.value]} ${span}`);
    hint.textContent = !isNum || daily ? ''
      : combine.value === 'change'
        ? 'Change = last logged value minus first. For a loss use a negative target with "At most" (e.g. at most −10).'
        : combine.value === 'latest'
          ? 'Met when your most recent value reaches the target. Pace follows a straight line from your first value to the target on the end date. For weight loss use "At most" (e.g. at most 180).'
          : '';
    hint.hidden = !hint.textContent;
  };
  [kind, input, period, combine, lengthUnit].forEach((el) => el.addEventListener('change', sync));
  every.addEventListener('input', sync);
  sync();

  const save = async () => {
    const nm = name.value.trim();
    if (!nm) { toast('Give the goal a name'); name.focus(); return; }
    const isNum = input.value === 'number';
    const ch = kind.value === 'challenge';
    const p = period.value;
    const daily = !ch && p === 'daily';

    let tgt = null;
    if (isNum || !daily) {
      tgt = parseNumber(target.value.replace('−', '-'));
      if (Number.isNaN(tgt)) { toast('Target must be a number'); return; }
      if (ch && tgt == null) { toast('Challenges need a target'); return; }
    }
    const goal = {
      id: g.id || uuid(),
      name: nm,
      kind: kind.value,
      input: isNum ? 'number' : 'check',
      categorized: input.value === 'category',
      unit: isNum ? unit.value.trim() : '',
      combine: isNum && !daily ? combine.value : 'sum',
      categories: g.categories || [],
      countMode: countMode.value,
      target: tgt,
      direction: direction.value,
      createdAt: g.createdAt || Date.now(),
    };
    if (ch) {
      const L = parseInt(length.value, 10);
      if (!start.value) { toast('Pick a start date'); return; }
      const byDate = lengthUnit.value === 'date';
      if (byDate) {
        if (!endDate.value) { toast('Pick an end date'); return; }
        if (endDate.value < start.value) { toast('End date must be after the start'); return; }
      } else if (!(L >= 1)) { toast('Length must be at least 1'); return; }
      Object.assign(goal, {
        start: start.value, length: byDate ? (daysBetween(fromKey(start.value), fromKey(endDate.value)) + 1) : L,
        lengthUnit: lengthUnit.value, period: 'daily', anchor: start.value,
      });
      if (byDate) goal.end = endDate.value;
    } else {
      const N = daily ? 1 : parseInt(every.value, 10);
      if (!(N >= 1)) { toast('Repeat every must be at least 1'); return; }
      Object.assign(goal, {
        period: p, every: N, weekdaysOnly: daily && weekdays.checked,
        anchor: N > 1 ? (anchor.value || tk) : (g.anchor && !isChallenge(g) ? g.anchor : tk),
      });
    }
    goal.archived = !!g.archived;
    const newSection = sectionOf(normalize(goal));
    if (editing && sectionOf(g) === newSection) goal.order = g.order;
    else {
      const same = state.goals.filter((x) => x.id !== goal.id && !x.archived && sectionOf(x) === newSection);
      goal.order = same.length ? Math.max(...same.map((x) => x.order)) + 1 : 0;
    }
    await db.saveGoal(goal);
    const ng = normalize(goal);
    const i = state.goals.findIndex((x) => x.id === goal.id);
    if (i >= 0) state.goals[i] = ng; else state.goals.push(ng);
    closeSheet();
    render();
    toast(editing ? 'Goal updated' : 'Goal added');
  };

  openSheet(h('div', {},
    h('h2', {}, editing ? 'Edit goal' : 'New goal'),
    h('p', { class: 'sub' }, editing ? 'Entry type can’t be changed after creation.' : 'Every goal is logged day by day.'),
    field('Name', name),
    field('Kind', kind),
    fInput, catNote, fCount, fUnit, fPeriod, fWeekdays, fEvery, fAnchor, fStart, fLength, fEnd, fCombine, fDirection, fTarget, hint,
    h('div', { class: 'actions' },
      h('button', { class: 'btn', onclick: closeSheet }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: save }, 'Save'))
  ));
}

// ---------- Settings / backup ----------

function openSettings() {
  const weekSel = select(DOW_NAMES.map((n, i) => [String(i), n]), String(state.weekStartDow));
  weekSel.addEventListener('change', async () => {
    state.weekStartDow = Number(weekSel.value);
    await db.setSetting('weekStart', state.weekStartDow);
    state.weekStart = weekStartOf(today(), state.weekStartDow);
    render();
    toast(`Weeks now start on ${DOW_NAMES[state.weekStartDow]}`);
  });

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'hidden-input' });
  fileInput.addEventListener('change', () => importData(fileInput.files[0]));

  openSheet(h('div', {},
    h('h2', {}, 'Settings'),
    h('p', { class: 'sub' }, `${state.goals.length} goals · ${state.entries.size} entries`),
    field('Week starts on', weekSel),
    categorySettings(),
    archivedSettings(),
    h('div', { class: 'section' },
      h('h3', {}, 'Backup'),
      h('p', { class: 'note' }, 'Your data lives only on this device. Export a backup now and then (e.g. to iCloud Drive).'),
      h('div', { class: 'stack' },
        h('button', { class: 'btn primary', onclick: exportData }, 'Export backup'),
        h('button', { class: 'btn', onclick: () => fileInput.click() }, 'Import backup…'),
        fileInput)),
    h('p', { class: 'note version' }, `Version ${APP_VERSION} · entry types: Checkbox, Number, Category`),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: closeSheet }, 'Close'))
  ));
}

/** Settings section: rename or hide categories. Hiding keeps all history. */
function categorySettings() {
  const goals = state.goals.filter((g) => hasCats(g) && g.categories.length);
  if (!goals.length) return null;
  const box = h('div', { class: 'section' });
  const move = async (g, c, dir) => {
    const active = g.categories.filter((x) => !x.archived);
    const i = active.indexOf(c), j = i + dir;
    if (j < 0 || j >= active.length) return;
    [active[i], active[j]] = [active[j], active[i]];
    g.categories = [...active, ...g.categories.filter((x) => x.archived)];
    await saveGoalNow(g);
    draw(); render();
  };
  const draw = () => box.replaceChildren(
    h('h3', {}, 'Categories'),
    h('p', { class: 'note' }, 'Hide removes a category from the picker but keeps its history. Hidden categories can be restored, or deleted permanently along with their history.'),
    ...goals.map((g) => h('div', { class: 'cat-manage' },
      h('b', {}, g.name),
      ...[...g.categories.filter((c) => !c.archived), ...g.categories.filter((c) => c.archived)].map((c, i, arr) => h('div', { class: `cat-mrow ${c.archived ? 'archived' : ''}` },
        c.archived ? h('span', { class: 'arrows-gap' }) : h('span', { class: 'arrows' },
          h('button', { class: 'arrow', 'aria-label': `Move ${c.name} up`, disabled: i === 0, onclick: () => move(g, c, -1) }, '↑'),
          h('button', { class: 'arrow', 'aria-label': `Move ${c.name} down`, disabled: i === arr.length - 1 || arr[i + 1].archived, onclick: () => move(g, c, 1) }, '↓')),
        h('span', {}, c.name, c.archived ? h('em', {}, ' · hidden') : null),
        h('button', {
          class: 'btn small',
          onclick: async () => {
            const nm = prompt('Rename category', c.name);
            if (!nm || !nm.trim()) return;
            if (g.categories.some((x) => x !== c && x.name.toLowerCase() === nm.trim().toLowerCase())) { toast('That name is already used'); return; }
            c.name = nm.trim();
            await saveGoalNow(g);
            draw(); render();
          },
        }, 'Rename'),
        h('button', {
          class: `btn small ${c.archived ? '' : 'danger'}`,
          onclick: async () => {
            if (c.archived) delete c.archived; else c.archived = true;
            // Keep hidden categories at the end; restored ones rejoin at the end of the active list.
            g.categories = [...g.categories.filter((x) => !x.archived && x !== c), ...(c.archived ? [] : [c]), ...g.categories.filter((x) => x.archived)];
            await saveGoalNow(g);
            draw(); render();
            toast(c.archived ? `“${c.name}” hidden — history kept` : `“${c.name}” restored`);
          },
        }, c.archived ? 'Restore' : 'Hide'),
        c.archived ? h('button', { class: 'btn small danger', onclick: () => deleteCategory(g, c).then(draw) }, 'Delete') : null)))));
  draw();
  return box;
}

/** Settings section: archived goals with Restore / Delete. */
function archivedSettings() {
  const list = sortGoals(state.goals.filter((g) => g.archived), state.sectionOrder);
  if (!list.length) return null;
  return h('div', { class: 'section' },
    h('h3', {}, 'Archived goals'),
    h('p', { class: 'note' }, 'Hidden from the Week view. History stays in Calendar and Stats.'),
    ...list.map((g) => h('div', { class: 'cat-mrow' },
      h('span', {}, g.name, h('em', {}, ` · ${SECTION_NAMES[sectionOf(g)]}`)),
      h('button', { class: 'btn small', onclick: () => setArchived(g, false) }, 'Restore'),
      h('button', { class: 'btn small danger', onclick: () => removeGoal(g) }, 'Delete'))));
}

/** Permanently delete a category and remove it from every logged day. */
async function deleteCategory(goal, cat) {
  const touched = [...state.entries.values()].filter((e) => e.goalId === goal.id && (e.cats || []).includes(cat.id));
  const onlyThis = touched.filter((e) => e.cats.filter((id) => id !== cat.id && goal.categories.some((c) => c.id === id)).length === 0);
  const msg = `Permanently delete "${cat.name}" from ${goal.name}?\n\n`
    + `This deletes all of its history: it is removed from ${touched.length} logged day${touched.length === 1 ? '' : 's'}`
    + (onlyThis.length ? `, and ${onlyThis.length} of those day${onlyThis.length === 1 ? '' : 's'} had only ${cat.name} and will be deleted entirely` : '')
    + '. Streaks, totals and stats will change.\n\nThis can’t be undone (unless you restore a backup).';
  if (!confirm(msg)) return;

  for (const e of touched) {
    const rest = e.cats.filter((id) => id !== cat.id && goal.categories.some((c) => c.id === id && c.id !== cat.id));
    if (rest.length) await setValue(goal, e.date, true, rest);
    else await setValue(goal, e.date, null);
  }
  goal.categories = goal.categories.filter((c) => c.id !== cat.id);
  await saveGoalNow(goal);
  render();
  toast(`“${cat.name}” deleted`);
}

async function exportData() {
  const data = await db.exportAll();
  const fileName = `goal-tracker-backup-${dayKey(new Date())}.json`;
  const file = new File([JSON.stringify(data, null, 2)], fileName, { type: 'application/json' });

  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Goal Tracker backup' }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function importData(file) {
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { toast('That file isn’t valid JSON'); return; }

  const okGoals = Array.isArray(data?.goals) && data.goals.every((g) => g.id && g.name && g.input);
  const okEntries = Array.isArray(data?.entries) && data.entries.every((e) => e.goalId && e.date);
  if (!okGoals || !okEntries) { toast('Not a compatible Goal Tracker backup'); return; }

  if (!confirm(`Replace ALL current data with this backup (${data.goals.length} goals, ${data.entries.length} entries)?`)) return;
  await db.importAll(data);
  await load();
  state.weekStart = weekStartOf(today(), state.weekStartDow);
  closeSheet();
  render();
  toast('Backup restored');
}

