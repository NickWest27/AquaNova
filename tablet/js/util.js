// Small helpers shared by the tablet modules.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const norm360 = (d) => ((d % 360) + 360) % 360;
export const angDiff = (to, from) => ((to - from + 540) % 360) - 180; // signed shortest turn
export const pad = (n, w = 3) => String(Math.round(n)).padStart(w, '0');

export function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid.nodeType ? kid : document.createTextNode(kid));
  return node;
}

export const $ = (sel, root = document) => root.querySelector(sel);

/** Pointer-based drag helper that works with finger, pencil and mouse. */
export function drag(node, { start, move, end }) {
  let id = null;
  node.addEventListener('pointerdown', (e) => {
    if (id !== null) return;
    id = e.pointerId;
    node.setPointerCapture(id);
    start && start(e);
    e.preventDefault();
  });
  node.addEventListener('pointermove', (e) => { if (e.pointerId === id) move && move(e); });
  const up = (e) => { if (e.pointerId === id) { id = null; end && end(e); } };
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', up);
}

/** App sets this: true while the bridge is on screen with no station or overlay open. Notices then go to the upper display only. */
export const viewProbe = { fn: () => false };

/** The console line: one docked readout at the bottom edge (no floating cards). In a station it stays until replaced; elsewhere it fades after a few seconds. */
let lineTimer = null;
export function consoleLine(text, kind = '', speaker = '', face = null) {
  const box = document.getElementById('console-line');
  if (!box) return;
  const words = Object.assign(document.createElement('span'), { className: 'cl-text' });
  words.append(...(speaker ? [Object.assign(document.createElement('span'), { className: 'cl-who', textContent: speaker.toUpperCase() + ':' })] : []), document.createTextNode(text));
  box.replaceChildren(...(face ? [face] : []), words); box.className = `on ${kind}${face ? ' has-face' : ''}`;
  clearTimeout(lineTimer);
  lineTimer = setTimeout(() => { box.classList.add('old'); box.classList.remove('on'); }, Math.max(7000, Math.min(20000, 2500 + text.length * 70)));   // long lines stay up long enough to read
}
export function toast(text, kind = '') {
  document.dispatchEvent(new CustomEvent('notice', { detail: { text, kind } }));   // the bridge's upper display shows it
  if (kind === 'error') console.warn('notice:', text);   // no box at the foot of the screen (owner, 2026-12-04: it breaks immersion); real faults go to the log panel
}

/** A pop-up ignores taps for this long after it appears (owner, 2026-11-28: one jumped up as he tapped something else and was dismissed). */
export const TAP_GUARD_MS = 700;
let lastTap = 0; document.addEventListener('pointerdown', () => { lastTap = Date.now(); }, true);
export function modal({ title, body, actions }) {
  const root = document.getElementById('modal-root'), opened = Date.now() - (Date.now() - lastTap < 1500 ? TAP_GUARD_MS : 0);   // opened by the Captain's own tap: no guard
  const close = () => back.remove();
  const bar = el('div', { class: 'actions' }, (actions || [{ label: 'OK', primary: true }]).map((a) =>
    el('button', { class: `btn ${a.primary ? 'primary' : ''} ${a.kind || ''}`, text: a.label, onclick: () => { if (Date.now() - opened < TAP_GUARD_MS) return; close(); a.run && a.run(); } })));   // a tap meant for what was underneath does not dismiss it
  const back = el('div', { class: 'modal-back' }, el('div', { class: 'modal', role: 'dialog' }, title && el('h3', { text: title }), body, bar));
  root.append(back);
  return close;
}

/** Run fn at most once per animation frame. */
export function frameThrottle(fn) {
  let queued = false;
  return () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; fn(); }); };
}

/** A 90s style scroll bar for a scrolling box on a computer screen (owner, 2026-12-02: if a display must scroll, make it obvious):
 * ▲ and ▼ buttons, a track and a chunky thumb you can drag. It shows only while the content is taller than the box.
 * Returns a wrapper holding the box and its bar; put the wrapper where the box was. Dialogue boxes (people talking) get no bar. */
export function retroScroll(box) {
  const up = el('button', { class: 'rs-btn', 'aria-label': 'Scroll up', text: '▲' }), dn = el('button', { class: 'rs-btn', 'aria-label': 'Scroll down', text: '▼' });
  const thumb = el('div', { class: 'rs-thumb' }), track = el('div', { class: 'rs-track' }, thumb), bar = el('div', { class: 'rs-bar' }, up, track, dn);
  const wrap = el('div', { class: 'rs-wrap' });
  box.classList.add('rs-box');
  const geo = () => { const H = box.scrollHeight, h = box.clientHeight, th = track.clientHeight, tH = Math.max(28, H > 0 ? (th * h) / H : th); return { H, h, th, tH }; };
  const sync = () => {
    const { H, h, th, tH } = geo(), need = H > h + 2;
    wrap.classList.toggle('rs-on', need); if (!need) return;
    thumb.style.height = `${tH}px`; thumb.style.top = `${((th - tH) * box.scrollTop) / Math.max(1, H - h)}px`;
  };
  const page = (d) => box.scrollBy({ top: d * box.clientHeight * 0.8, behavior: 'smooth' });
  up.addEventListener('click', () => page(-1)); dn.addEventListener('click', () => page(1));
  track.addEventListener('pointerdown', (e) => { if (e.target !== track) return; page(e.offsetY < thumb.offsetTop ? -1 : 1); });
  thumb.addEventListener('pointerdown', (e) => {
    e.preventDefault(); thumb.setPointerCapture(e.pointerId); const y0 = e.clientY, s0 = box.scrollTop;
    const move = (ev) => { const { H, h, th, tH } = geo(); box.scrollTop = s0 + ((ev.clientY - y0) * (H - h)) / Math.max(1, th - tH); };
    const end = () => { thumb.removeEventListener('pointermove', move); thumb.removeEventListener('pointerup', end); thumb.removeEventListener('pointercancel', end); };
    thumb.addEventListener('pointermove', move); thumb.addEventListener('pointerup', end); thumb.addEventListener('pointercancel', end);
  });
  box.addEventListener('scroll', sync, { passive: true });
  const ro = new ResizeObserver(sync); ro.observe(box);
  new MutationObserver(sync).observe(box, { childList: true, subtree: true, characterData: true });
  if (box.parentNode) box.parentNode.replaceChild(wrap, box);
  wrap.append(box, bar); requestAnimationFrame(sync);
  wrap.sync = sync;
  return wrap;
}

// The lists and panels on computer screens that can scroll (owner, 2026-12-03: "the scroll bar should be used whenever there is
// scrolling required"). Dialogue (the communicator, crew talk) is people talking and keeps no bar.
const SCROLLERS = '.log-list, .cc .cp-list, .route-list, .snr-list, .snr-info, .tg-list, .sys-grid, .tab-body, .sp-scroll, .nav-side';
/** Watch a root and give each scrolling box in SCROLLERS a retroScroll bar as it appears. The wrapper takes the box's place in the
 * layout (its flex, grid cell, self alignment and max height); the box fills the wrapper. */
export function autoRetroScroll(root = document.body) {
  const adopt = (box) => {
    if (box.classList.contains('rs-box') || !box.parentNode || box.parentNode.classList.contains('rs-wrap')) return;   // a page that rewrites its box's class loses rs-box: its wrapper still says it has a bar
    const cs = getComputedStyle(box), w = retroScroll(box);
    w.style.flex = cs.flex; w.style.gridArea = cs.gridArea; w.style.alignSelf = cs.alignSelf; w.style.maxHeight = cs.maxHeight; w.style.minHeight = '0';
    if (cs.maxHeight !== 'none') box.style.maxHeight = '100%';
    // a box shown and hidden as a tab page takes its wrapper with it
    const vis = () => { w.style.display = box.style.display === 'none' || box.hidden ? 'none' : ''; }; vis();
    new MutationObserver(vis).observe(box, { attributes: true, attributeFilter: ['style', 'hidden'] });
  };
  const scan = () => { for (const b of root.querySelectorAll(SCROLLERS)) adopt(b); };
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; scan(); }); }).observe(root, { childList: true, subtree: true });
  scan();
}
