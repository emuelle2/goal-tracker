// Small chart helpers: HTML bar charts, SVG line chart, SVG heatmap.

import { h, fmtNum } from './ui.js';

/**
 * Bar chart.
 * items: [{ v: number|null, label, cls?: 'good'|'bad'|'cur', text? }]
 * opts:  { target?: number, max?: number, valueText?: (item) => string }
 */
export function bars(items, opts = {}) {
  const vals = items.map((i) => Math.abs(i.v ?? 0));
  if (opts.target != null) vals.push(Math.abs(opts.target));
  const max = opts.max ?? Math.max(1e-9, ...vals);
  const area = h('div', { class: 'bars-area' });

  if (opts.target != null) {
    const line = h('div', { class: 'bar-target' });
    line.style.bottom = `${(Math.abs(opts.target) / max) * 100}%`;
    area.append(line);
  }
  for (const it of items) {
    const pct = it.v == null ? 0 : (Math.abs(it.v) / max) * 100;
    const bar = h('div', { class: `bar ${it.cls || ''}` });
    bar.style.height = `${Math.max(pct, it.v ? 2 : 0)}%`;
    const txt = it.text ?? (it.v == null ? '' : opts.valueText ? opts.valueText(it) : fmtNum(it.v));
    area.append(h('div', { class: 'bar-col' }, h('span', { class: 'bar-val' }, txt), bar));
  }
  const labels = h('div', { class: 'bar-labels' }, ...items.map((it) => h('span', {}, it.label)));
  return h('div', { class: 'bars' }, area, labels);
}

/**
 * Stacked bar chart.
 * items: [{ label, parts: [{ v, cls }] }], opts: { target?: number }
 */
export function stackedBars(items, opts = {}) {
  const totals = items.map((it) => it.parts.reduce((a, p) => a + p.v, 0));
  const max = Math.max(1, ...totals, opts.target ?? 0);
  const area = h('div', { class: 'bars-area' });
  if (opts.target != null) {
    const line = h('div', { class: 'bar-target' });
    line.style.bottom = `${(opts.target / max) * 100}%`;
    area.append(line);
  }
  items.forEach((it, i) => {
    const stack = h('div', { class: 'bar-stack' });
    stack.style.height = `${(totals[i] / max) * 100}%`;
    for (const p of it.parts) {
      if (!p.v) continue;
      const seg = h('div', { class: `seg ${p.cls}` });
      seg.style.flex = String(p.v);
      stack.append(seg);
    }
    area.append(h('div', { class: 'bar-col' }, h('span', { class: 'bar-val' }, totals[i] ? String(totals[i]) : ''), stack));
  });
  const labels = h('div', { class: 'bar-labels' }, ...items.map((it) => h('span', {}, it.label)));
  return h('div', { class: 'bars' }, area, labels);
}

/**
 * Line chart for daily numbers.
 * n: number of days on the x-axis; points / avg: [{ i, v }]
 */
export function lineChart(n, points, avg, opts = {}) {
  const W = 320, H = 130, L = 34, R = 6, T = 8, B = 8;
  const all = points.map((p) => p.v).concat(avg.map((p) => p.v));
  if (opts.target != null) all.push(opts.target);
  if (opts.path) all.push(...opts.path.map((p) => p.v));
  let min = Math.min(...all), max = Math.max(...all);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.08;
  min -= pad; max += pad;
  const x = (i) => L + (n <= 1 ? 0 : (i / (n - 1)) * (W - L - R));
  const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const f = (v) => v.toFixed(1);

  let svg = `<svg viewBox="0 0 ${W} ${H}" class="line-chart">`;
  for (const v of [max - pad, (max + min) / 2, min + pad]) {
    svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${f(y(v))}" y2="${f(y(v))}"/>`;
    svg += `<text class="axis" x="${L - 4}" y="${f(y(v) + 3)}" text-anchor="end">${fmtNum(Number(v.toPrecision(4)))}</text>`;
  }
  if (opts.target != null) svg += `<line class="target" x1="${L}" x2="${W - R}" y1="${f(y(opts.target))}" y2="${f(y(opts.target))}"/>`;
  if (opts.path) svg += `<polyline class="plan" points="${opts.path.map((p) => `${f(x(p.i))},${f(y(p.v))}`).join(' ')}"/>`;
  svg += points.map((p) => `<circle class="pt" cx="${f(x(p.i))}" cy="${f(y(p.v))}" r="2.2"/>`).join('');
  if (avg.length > 1) svg += `<polyline class="avg" points="${avg.map((p) => `${f(x(p.i))},${f(y(p.v))}`).join(' ')}"/>`;
  svg += '</svg>';
  const el = h('div', { class: 'chart' });
  el.innerHTML = svg;
  return el;
}

/**
 * Heatmap: columns = weeks, rows = days.
 * cols: [[cls|null x7]], marks: [{ col, label }]
 */
export function heatmap(cols, marks) {
  const C = 6, G = 1.2, TOP = 9;
  const W = cols.length * (C + G), H = TOP + 7 * (C + G);
  let svg = `<svg viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" class="heatmap">`;
  for (const m of marks) svg += `<text class="hm-label" x="${(m.col * (C + G)).toFixed(1)}" y="6">${m.label}</text>`;
  cols.forEach((col, ci) => col.forEach((cls, ri) => {
    if (!cls) return;
    svg += `<rect class="${cls}" x="${(ci * (C + G)).toFixed(1)}" y="${(TOP + ri * (C + G)).toFixed(1)}" width="${C}" height="${C}" rx="1.3"/>`;
  }));
  svg += '</svg>';
  const el = h('div', { class: 'chart' });
  el.innerHTML = svg;
  return el;
}
