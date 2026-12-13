// Goal logic: windows, roll-ups, targets, pace and streaks.
//
// Goal shape (all goals are logged day by day):
//   id, name, createdAt
//   kind:      'repeat' | 'challenge'
//   input:     'check' | 'number', unit
//   combine:   'sum' | 'avg' | 'change'      (numbers, non-daily)
//   target:    number | null,  direction: 'atLeast' | 'atMost'
//   repeat:    period 'daily'|'weekly'|'monthly', every (N), weekdaysOnly (daily), anchor 'YYYY-MM-DD'
//   challenge: start 'YYYY-MM-DD', length (N), lengthUnit 'days'|'weeks'|'months'|'date' (+ end 'YYYY-MM-DD')
//   combine 'latest' = most recent value in the window (e.g. reach 180 lbs by the end date)
//   category goals: input 'check' + categorized: true, categories [{ id, name, archived? }], countMode 'each' | 'day'
//     (archived categories are hidden from the picker but kept for history)
//
// Entries: { goalId, date, value: true | number, cats?: [categoryId] }
// getVal(g, dateKey) returns the value; getVal(g, dateKey, true) returns the whole entry.

import {
  dayKey, fromKey, addDays, addMonths, daysBetween, today, isWeekend, weekStartOf, daysIn, rangeLabel,
} from './periods.js';
import { fmtNum } from './ui.js';

export function normalize(g) {
  return {
    kind: 'repeat', period: 'daily', every: 1, weekdaysOnly: false,
    combine: 'sum', direction: 'atLeast', target: null, unit: '',
    categories: [], countMode: 'each',
    ...g,
    categorized: g.categorized ?? (g.input === 'check' && (g.categories || []).length > 0),
    order: g.order ?? g.createdAt ?? 0,
    archived: !!g.archived,
    anchor: g.anchor || dayKey(new Date(g.createdAt || Date.now())),
  };
}

export const isChallenge = (g) => g.kind === 'challenge';
export const isDaily = (g) => !isChallenge(g) && g.period === 'daily';

// ---------- Windows ----------

export function challengeWindow(g) {
  const s = fromKey(g.start);
  let e;
  if (g.lengthUnit === 'date' && g.end) e = fromKey(g.end);
  else if (g.lengthUnit === 'days') e = addDays(s, g.length - 1);
  else if (g.lengthUnit === 'weeks') e = addDays(s, 7 * g.length - 1);
  else e = addDays(addMonths(s, g.length), -1);
  return { start: s, end: e };
}

/** The window of goal g that contains date d. */
export function windowFor(g, d, sd) {
  if (isChallenge(g)) return challengeWindow(g);
  const N = Math.max(1, g.every || 1);
  if (g.period === 'daily') { const s = addDays(d, 0); return { start: s, end: s }; }
  if (g.period === 'weekly') {
    const base = weekStartOf(fromKey(g.anchor), sd);
    const k = Math.floor(daysBetween(base, weekStartOf(d, sd)) / (7 * N));
    const s = addDays(base, k * 7 * N);
    return { start: s, end: addDays(s, 7 * N - 1) };
  }
  const a = fromKey(g.anchor);
  const m = (d.getFullYear() * 12 + d.getMonth()) - (a.getFullYear() * 12 + a.getMonth());
  const k = Math.floor(m / N);
  const s = new Date(a.getFullYear(), a.getMonth() + k * N, 1);
  return { start: s, end: new Date(s.getFullYear(), s.getMonth() + N, 0) };
}

export function prevWindow(g, win, sd) {
  return windowFor(g, addDays(win.start, -1), sd);
}

/** Is this day one the goal is tracked on? */
export function isActiveDay(g, d) {
  if (isDaily(g) && g.weekdaysOnly && isWeekend(d)) return false;
  if (isChallenge(g)) {
    const w = challengeWindow(g);
    return d >= w.start && d <= w.end;
  }
  return true;
}

/** First day the goal could count from: its start/creation day or earliest entry. */
export function sinceOf(g, entries) {
  let since = isChallenge(g) ? g.start : g.anchor;
  const created = dayKey(new Date(g.createdAt));
  if (!isChallenge(g) && created < since) since = created;
  for (const e of entries) if (e.goalId === g.id && e.date < since) since = e.date;
  return fromKey(since);
}

// ---------- Categories ----------

export const hasCats = (g) => g.input === 'check' && !!g.categorized;
export const entryTypeName = (g) => (g.input === 'number' ? 'Number' : hasCats(g) ? 'Category' : 'Checkbox');

/** Make a unique, stable id for a new category name. */
export function newCategoryId(g, name) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cat';
  let id = base;
  for (let i = 2; (g.categories || []).some((c) => c.id === id); i++) id = `${base}-${i}`;
  return id;
}

/** Entry object from getVal, tolerating getters that only return the value. */
function entryOf(g, k, getVal) {
  const e = getVal(g, k, true);
  return e != null && typeof e === 'object' ? e : (e == null ? null : { value: e });
}

/** Valid category ids on an entry (deleted categories are dropped -> counts as "Other"). */
export function entryCats(g, entry) {
  if (!entry?.cats?.length || !hasCats(g)) return [];
  const ids = new Set(g.categories.map((c) => c.id));
  return entry.cats.filter((id) => ids.has(id));
}

/** How much a day's entry counts toward the goal. */
export function entryUnits(g, entry) {
  if (!entry || entry.value !== true) return 0;
  if (hasCats(g) && g.countMode !== 'day') return Math.max(1, entryCats(g, entry).length);
  return 1;
}

/** Short labels per category id, e.g. { lift: 'L', run: 'R', bike: 'B' } (2 letters when first letters clash). */
export function catLabels(g) {
  const cats = g.categories || [];
  const first = cats.map((c) => c.name.trim().charAt(0).toUpperCase());
  const out = {};
  cats.forEach((c, i) => {
    const clash = first.filter((f) => f === first[i]).length > 1;
    const nm = c.name.trim();
    out[c.id] = clash ? nm.charAt(0).toUpperCase() + nm.charAt(1).toLowerCase() : first[i];
  });
  return out;
}

/** Text for a checked cell: "L R" for categories, "✓" otherwise. */
export function cellText(g, entry) {
  if (!entry || entry.value !== true) return '';
  const cats = entryCats(g, entry);
  if (!cats.length) return '✓';
  const lab = catLabels(g);
  return cats.map((id) => lab[id]).join(' ');
}

/** Does this entry match a category filter ('all' or a category id)? */
export function matchesCat(g, entry, filter) {
  if (!entry || entry.value !== true) return false;
  if (!filter || filter === 'all') return true;
  if (filter === 'other') return entryCats(g, entry).length === 0;
  return (entry.cats || []).includes(filter);
}

// ---------- Roll-ups ----------

/** Roll up entries in a window -> { value, n } (n = days with an entry). */
export function aggregate(g, win, getVal) {
  if (g.input === 'check') {
    let units = 0, days = 0;
    for (const d of daysIn(win)) {
      if (!isActiveDay(g, d)) continue;
      const u = entryUnits(g, entryOf(g, dayKey(d), getVal));
      if (u) { units += u; days++; }
    }
    return { value: units, n: days };
  }
  const vals = [];
  for (const d of daysIn(win)) {
    if (!isActiveDay(g, d)) continue;
    const v = getVal(g, dayKey(d));
    if (v != null) vals.push(v);
  }
  if (isDaily(g)) return { value: vals.length ? vals[0] : null, n: vals.length };
  if (!vals.length) return { value: g.combine === 'sum' ? 0 : null, n: 0 };
  if (g.combine === 'avg') return { value: vals.reduce((a, b) => a + b, 0) / vals.length, n: vals.length };
  if (g.combine === 'change') return { value: vals[vals.length - 1] - vals[0], n: vals.length };
  if (g.combine === 'latest') return { value: vals[vals.length - 1], n: vals.length, first: vals[0] };
  return { value: vals.reduce((a, b) => a + b, 0), n: vals.length };
}

const compare = (g, v) => (g.direction === 'atMost' ? v <= g.target : v >= g.target);

export function isMet(g, agg) {
  if (g.input === 'check' && isDaily(g)) return agg.value >= 1;
  if (g.target == null) return agg.n > 0;
  if (agg.value == null) return false;
  return compare(g, agg.value);
}

// ---------- Text ----------

const sym = (g) => (g.direction === 'atMost' ? '≤' : '≥');
const u = (g) => (g.unit ? ` ${g.unit}` : '');
const signed = (v) => `${v > 0 ? '+' : ''}${fmtNum(v)}`;
const num = (g, v) => (g.combine === 'change' && !isDaily(g) ? signed(v) : fmtNum(v));

export function cadence(g) {
  if (isChallenge(g)) return g.lengthUnit === 'date' ? rangeLabel(challengeWindow(g)) : `${g.length} ${g.length === 1 ? g.lengthUnit.slice(0, -1) : g.lengthUnit}`;
  const N = g.every || 1;
  const unit = { daily: 'day', weekly: 'week', monthly: 'month' }[g.period];
  if (g.period === 'daily') return g.weekdaysOnly ? 'weekday' : 'day';
  return N === 1 ? unit : `${N} ${unit}s`;
}

const COMBINE = { sum: 'Total', avg: 'Average', change: 'Change', latest: 'Reach' };

/** One-line description, e.g. "≥ 4× per week", "Total ≤ 15 drinks per 3 months". */
export function describe(g) {
  if (isChallenge(g)) {
    const what = g.input === 'check' ? `${sym(g)} ${fmtNum(g.target)} days` : `${COMBINE[g.combine]} ${sym(g)} ${num(g, g.target)}${u(g)}`;
    return `${what} · ${rangeLabel(challengeWindow(g))}`;
  }
  const per = `per ${cadence(g)}`;
  if (g.input === 'check') {
    if (isDaily(g)) return g.weekdaysOnly ? 'Every weekday' : 'Every day';
    return g.target == null ? `Track ${per}` : `${sym(g)} ${fmtNum(g.target)}× ${per}`;
  }
  if (g.target == null) return `Track ${per}`;
  const how = isDaily(g) ? '' : `${COMBINE[g.combine]} `;
  return `${how}${sym(g)} ${num(g, g.target)}${u(g)} ${per}`;
}

export function aggText(g, agg) {
  if (g.input === 'check') return isDaily(g) ? (agg.value ? '✓' : '—') : `${agg.value}×`;
  if (agg.value == null || (isDaily(g) && agg.n === 0)) return '—';
  return `${!isDaily(g) && g.combine === 'avg' ? 'avg ' : ''}${num(g, agg.value)}${u(g)}`;
}

/** e.g. "3 / 4", "9 / max 15 drinks", "−4.2 / −10 lbs" */
export function progressText(g, agg) {
  if (g.target == null) return aggText(g, agg);
  const max = g.direction === 'atMost' && g.combine !== 'change' ? 'max ' : '';
  if (g.input === 'check') return `${agg.value} / ${max}${fmtNum(g.target)}`;
  if (g.combine === 'latest') return `${agg.value == null ? '—' : fmtNum(agg.value)} → ${fmtNum(g.target)}${u(g)}`;
  if (g.combine === 'avg') return `${agg.value == null ? '—' : 'avg ' + fmtNum(agg.value)} (${sym(g)} ${fmtNum(g.target)}${u(g)})`;
  const v = agg.value == null ? '—' : num(g, agg.value);
  return `${v} / ${max}${num(g, g.target)}${u(g)}`;
}

// ---------- Pace ----------

/**
 * Pace for a non-daily window with a target.
 * Returns { cls: 'good'|'ok'|'warn'|'bad'|'muted', label, detail } or null.
 */
export function pace(g, win, agg, getVal) {
  if (isDaily(g) || g.target == null) return null;
  const t = today();
  const tk = dayKey(t);
  if (tk < dayKey(win.start)) return { cls: 'muted', label: 'Upcoming', detail: `Starts ${rangeLabel({ start: win.start, end: win.start })}` };

  const isCap = g.direction === 'atMost' && g.combine !== 'change' && g.combine !== 'latest';
  const met = isMet(g, agg);
  if (tk > dayKey(win.end)) {
    return { cls: met ? 'good' : 'bad', label: met ? (isCap ? 'Stayed under' : 'Met') : (isCap ? 'Went over' : 'Missed'), detail: '' };
  }

  const total = daysBetween(win.start, win.end) + 1;
  const elapsed = daysBetween(win.start, t) + 1;
  const left = total - elapsed;
  const leftTxt = left === 0 ? 'last day' : `${left} day${left === 1 ? '' : 's'} left`;
  const v = agg.value;

  if (g.input === 'number' && g.combine === 'avg') {
    if (v == null) return { cls: 'muted', label: 'No data', detail: leftTxt };
    return met
      ? { cls: 'good', label: 'On target', detail: leftTxt }
      : { cls: 'warn', label: g.direction === 'atMost' ? 'Above target' : 'Below target', detail: leftTxt };
  }
  if (v == null) return { cls: 'muted', label: 'No data', detail: leftTxt };

  const frac = elapsed / total;

  // Reach a value by the end: compare with a straight line from the first value to the target.
  if (g.combine === 'latest') {
    const toGo = `${fmtNum(Math.abs(g.target - v))}${u(g)} to go · ${leftTxt}`;
    if (met) return { cls: 'good', label: 'Reached', detail: leftTxt };
    const first = agg.first ?? v;
    const expectedNow = first + (g.target - first) * frac;
    const tolL = Math.max(Math.abs(g.target - first) * 0.1, 0.1);
    const sL = g.direction === 'atMost' ? -1 : 1;
    const scoreL = sL * (v - expectedNow);
    const lineTxt = `plan: ${fmtNum(Number(expectedNow.toFixed(1)))} by today · ${toGo}`;
    if (agg.n < 2 || elapsed < 2) return { cls: 'ok', label: 'Just started', detail: toGo };
    if (scoreL >= tolL) return { cls: 'good', label: 'Ahead', detail: lineTxt };
    if (scoreL < -tolL) return { cls: 'warn', label: 'Behind', detail: lineTxt };
    return { cls: 'ok', label: 'On pace', detail: lineTxt };
  }

  const expected = g.target * frac;
  const tol = Math.max(Math.abs(g.target) * 0.1, g.input === 'check' ? 1 : 0);

  if (isCap) {
    const remaining = `${fmtNum(g.target - v)}${u(g)} left · ${leftTxt}`;
    if (v > g.target) return { cls: 'bad', label: 'Over', detail: `${fmtNum(v - g.target)}${u(g)} over · ${leftTxt}` };
    if (v > expected + tol) return { cls: 'warn', label: 'Trending over', detail: `on pace for ${fmtNum(v / frac)} · ${remaining}` };
    if (v < expected - tol) return { cls: 'good', label: 'Under pace', detail: remaining };
    return { cls: 'ok', label: 'On pace', detail: remaining };
  }

  // Achievement goals: at-least totals/counts, or a change in either direction.
  if (met) return { cls: 'good', label: 'Done', detail: leftTxt };
  const need = g.target - v;
  const needTxt = g.combine === 'change' && g.input === 'number'
    ? `${fmtNum(Math.abs(need))}${u(g)} to go · ${leftTxt}`
    : `need ${fmtNum(need)}${g.input === 'check' ? '' : u(g)} · ${leftTxt}`;
  if (g.input === 'check' && !(hasCats(g) && g.countMode !== 'day')) {
    const todayDone = getVal(g, tk) === true;
    if (need > left + (todayDone ? 0 : 1)) return { cls: 'bad', label: 'Out of reach', detail: needTxt };
  }
  const s = g.direction === 'atMost' ? -1 : 1;
  const score = s * (v - expected);
  if (score >= tol) return { cls: 'good', label: 'Ahead', detail: needTxt };
  if (score < -tol) return { cls: 'warn', label: 'Behind', detail: needTxt };
  return { cls: 'ok', label: 'On pace', detail: needTxt };
}

/** 0..1 progress toward the target (for progress bars). */
export function progressFraction(g, agg) {
  if (g.combine === 'latest' && g.input === 'number') {
    if (g.target == null || agg.value == null || agg.first == null || agg.first === g.target) return agg.value != null && isMet(g, agg) ? 1 : 0;
    return Math.max(0, Math.min(1, (agg.first - agg.value) / (agg.first - g.target)));
  }
  if (g.target == null || agg.value == null || g.target === 0) return 0;
  return Math.max(0, Math.min(1, agg.value / g.target));
}

// ---------- Streaks ----------

/** { current, best, met, total } over windows from `since` to now. In-progress windows count only once met. */
export function streakStats(g, sd, getVal, since) {
  const res = { current: 0, best: 0, met: 0, total: 0 };
  if (isChallenge(g)) return res;
  const tk = dayKey(today());
  let win = windowFor(g, today(), sd);
  let run = 0;
  let currentSet = false;
  for (let i = 0; i < 4000 && win.end >= since; i++) {
    if (!(isDaily(g) && !isActiveDay(g, win.start))) {
      const met = isMet(g, aggregate(g, win, getVal));
      const inProgress = dayKey(win.end) >= tk;
      if (!(inProgress && !met)) {
        res.total++;
        if (met) { res.met++; run++; }
        else {
          if (!currentSet) { res.current = run; currentSet = true; }
          res.best = Math.max(res.best, run);
          run = 0;
        }
      }
    }
    win = prevWindow(g, win, sd);
  }
  if (!currentSet) res.current = run;
  res.best = Math.max(res.best, run);
  return res;
}

export function windowUnit(g, n) {
  if (isDaily(g)) return n === 1 ? 'day' : 'days';
  const N = g.every || 1;
  const base = g.period === 'weekly' ? 'week' : 'month';
  if (N === 1) return n === 1 ? base : `${base}s`;
  return n === 1 ? 'period' : 'periods';
}

/** Status of a challenge overall: { label, cls } */
export function challengeStatus(g, getVal) {
  const win = challengeWindow(g);
  const tk = dayKey(today());
  if (tk < dayKey(win.start)) return { label: 'Upcoming', cls: 'muted' };
  const met = isMet(g, aggregate(g, win, getVal));
  if (tk > dayKey(win.end)) return met ? { label: 'Completed', cls: 'good' } : { label: 'Missed', cls: 'bad' };
  return { label: 'Active', cls: 'ok' };
}

// ---------- Sections & ordering ----------

export const SECTIONS = ['daily', 'weekly', 'monthly', 'challenges'];
export const SECTION_NAMES = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', challenges: 'Challenges' };
export const sectionOf = (g) => (isChallenge(g) ? 'challenges' : g.period);

/** Valid section order with any missing sections appended. */
export function cleanSectionOrder(arr) {
  const valid = (Array.isArray(arr) ? arr : []).filter((s) => SECTIONS.includes(s));
  return [...new Set([...valid, ...SECTIONS])];
}

/** Sort goals by section order, then manual order (challenges: by end date). */
export function sortGoals(goals, sectionOrder) {
  const idx = (g) => sectionOrder.indexOf(sectionOf(g));
  return [...goals].sort((a, b) => {
    const d = idx(a) - idx(b);
    if (d) return d;
    if (isChallenge(a)) return (challengeWindow(a).end - challengeWindow(b).end) || (a.order - b.order);
    return a.order - b.order;
  });
}

/** [[section, goals[]], ...] in section order (sections with no goals included). */
export function groupGoals(goals, sectionOrder) {
  const sorted = sortGoals(goals, sectionOrder);
  return sectionOrder.map((s) => [s, sorted.filter((g) => sectionOf(g) === s)]);
}
