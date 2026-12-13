// Date helpers. Every entry is stored under a day key: "2026-12-01".

const pad = (n) => String(n).padStart(2, '0');

export const DOW_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const PERIOD_NAMES = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };

export function dayKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Same day-of-month n months later, clamped to the month's last day. */
export function addMonths(d, n) {
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
}

/** Whole days from a to b (DST-safe). */
export function daysBetween(a, b) {
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}

export function today() {
  return addDays(new Date(), 0);
}

export function isWeekend(d) {
  const w = d.getDay();
  return w === 0 || w === 6;
}

export function weekStartOf(d, startDow) {
  return addDays(d, -((d.getDay() - startDow + 7) % 7));
}

export function monthStart(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function daysIn(win) {
  const out = [];
  for (let d = win.start; d <= win.end; d = addDays(d, 1)) out.push(d);
  return out;
}

const fmt = (d, opts) => d.toLocaleDateString(undefined, opts);
export const md = (d) => fmt(d, { month: 'short', day: 'numeric' });
export const monthName = (d, long = true) => fmt(d, { month: long ? 'long' : 'short' });

export function weekLabel(start, startDow) {
  const cur = weekStartOf(today(), startDow);
  const diff = Math.round(daysBetween(cur, start) / 7);
  const title = diff === 0 ? 'This week' : diff === -1 ? 'Last week' : `${Math.abs(diff)} weeks ago`;
  return { title, sub: `${md(start)} – ${md(addDays(start, 6))}` };
}

/** Friendly label for any window. */
export function rangeLabel(win) {
  const { start: s, end: e } = win;
  if (dayKey(s) === dayKey(e)) return fmt(s, { weekday: 'short', month: 'short', day: 'numeric' });
  const wholeMonths = s.getDate() === 1 && addDays(e, 1).getDate() === 1;
  if (wholeMonths) {
    if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) return fmt(s, { month: 'long', year: 'numeric' });
    return `${fmt(s, { month: 'short', year: 'numeric' })} – ${fmt(e, { month: 'short', year: 'numeric' })}`;
  }
  const yr = e.getFullYear() !== today().getFullYear() || s.getFullYear() !== e.getFullYear();
  return `${md(s)} – ${md(e)}${yr ? `, ${e.getFullYear()}` : ''}`;
}

export function longDate(d) {
  return fmt(d, { weekday: 'long', month: 'short', day: 'numeric' });
}
