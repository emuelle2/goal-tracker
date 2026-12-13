// UI helpers: element builder, number parsing/formatting, bottom sheet, toast.

/** Tiny element builder: h('div', { class: 'x', onclick: fn }, child, 'text') */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

/** "" -> null, "12.5" -> 12.5, junk -> NaN */
export function parseNumber(str) {
  const s = String(str ?? '').trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function fmtNum(v) {
  if (v == null) return '';
  return String(Number(v.toFixed(Math.abs(v) >= 1000 ? 0 : 2)));
}

// ---------- Bottom sheet ----------

let hideTimer;

export function initSheet() {
  document.querySelector('.sheet-backdrop').addEventListener('click', closeSheet);
}

export function openSheet(content) {
  clearTimeout(hideTimer);
  const sheet = document.getElementById('sheet');
  const panel = document.getElementById('sheetPanel');
  panel.replaceChildren(content);
  panel.scrollTop = 0;
  sheet.classList.remove('hidden');
  requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('open')));
}

export function closeSheet() {
  const sheet = document.getElementById('sheet');
  sheet.classList.remove('open');
  document.activeElement?.blur?.();
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => sheet.classList.add('hidden'), 220);
}

// ---------- Toast ----------

let toastTimer;

export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2200);
}
