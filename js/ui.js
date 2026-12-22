// UI-Helfer: Escaping, Dialoge, Toasts, Datum
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const attr = esc;

export function todayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addDays(key, n) { const d = new Date(key + 'T12:00:00'); d.setDate(d.getDate() + n); return todayKey(d); }
export function fmtDate(ts) { return new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
export function debounce(fn, ms = 400) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- Toast ----------
export function toast(msg, ms = 2200) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- Modal ----------
export function modal({ title = '', body = '', actions = [], wide = false, onMount }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
    ${title ? `<div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Schließen">✕</button></div>` : ''}
    <div class="modal-body">${body}</div>
    ${actions.length ? `<div class="modal-actions">${actions.map((a, i) => `<button class="btn ${a.primary ? 'primary' : ''} ${a.danger ? 'danger' : ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
  </div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('no-scroll');
  const close = () => { wrap.remove(); if (!$('.modal-wrap')) document.body.classList.remove('no-scroll'); };
  wrap.addEventListener('click', async (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) return close();
    const b = e.target.closest('.modal-actions [data-i]');
    if (b) {
      const a = actions[+b.dataset.i];
      const r = a.onClick ? await a.onClick(wrap) : undefined;
      if (r !== false) close();
    }
  });
  if (onMount) onMount(wrap, close);
  const first = wrap.querySelector('input:not([type=file]):not([type=checkbox]), textarea');
  if (first && !('ontouchstart' in window)) setTimeout(() => first.focus(), 50);
  return { el: wrap, close };
}

export function confirmDlg(text, okLabel = 'OK', danger = false) {
  return new Promise((resolve) => {
    modal({ title: 'Bitte bestätigen', body: `<p>${esc(text)}</p>`, actions: [
      { label: 'Abbrechen', onClick: () => resolve(false) },
      { label: okLabel, primary: !danger, danger, onClick: () => resolve(true) },
    ] });
  });
}

export function promptDlg(title, value = '', placeholder = '') {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({ title, body: `<input class="input" id="pd-in" value="${attr(value)}" placeholder="${attr(placeholder)}">`, actions: [
      { label: 'Abbrechen', onClick: () => { done = true; resolve(null); } },
      { label: 'OK', primary: true, onClick: (w) => { done = true; resolve($('#pd-in', w).value.trim()); } },
    ] });
    $('#pd-in', m.el).addEventListener('keydown', (e) => { if (e.key === 'Enter') { done = true; resolve(e.target.value.trim()); m.close(); } });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) resolve(null); } });
    obs.observe(document.body, { childList: true });
  });
}

export function downloadFile(name, content, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Teilen über das iOS-Teilen-Menü, sonst Download */
export async function shareFile(name, content, type = 'application/json', text = '') {
  const file = new File([content], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name, text }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  downloadFile(name, content, type);
  return true;
}

export function pickFile(accept = '*/*', capture = false) {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept;
    if (capture) i.setAttribute('capture', 'environment');
    i.style.display = 'none';
    i.onchange = () => { resolve(i.files[0] || null); i.remove(); };
    document.body.appendChild(i); i.click();
  });
}

/** Mehrere Dateien wählen; Abbrechen liefert eine leere Liste */
export function pickFiles(accept = '*/*') {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = true; i.style.display = 'none';
    const done = () => { resolve([...i.files]); i.remove(); };
    i.onchange = done; i.addEventListener('cancel', done);
    document.body.appendChild(i); i.click();
  });
}
