// The target menu (owner, 2026-12-09): tapping the yellow target box opens a drop-up list above it, the contacts nearest first. The AURA page lists
// only what is within 50 nm of the AURA, the Remora page only what is within 1 nm of Remora. The first row, AUTO, is the page's own choice again
// (what the craft is working on, or the picked contact). A row is picked by a tap; a tap anywhere else closes it; a long list scrolls (bar or swipe).
import { toward } from './sim.js';
import { sim } from './sim.js';
import { contactList, targetOf } from './contacts.js';
import { scrollBar } from './pxScroll.js';

const C = { ink: '#071324', yel: '#FFE066', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', key: '#1D2B53' };
export const TM_ROWS = 7;
/** every known target within maxNm of the craft, nearest first: [{ id, label, nm }] (AQUA NOVA included) */
export function targetChoices(craft, maxNm) {
  const s = sim.s, out = [{ id: 'ship', label: 'AQUA NOVA', t: { lat: s.lat, lon: s.lon } }];
  for (const c of contactList()) { const t = targetOf(c); if (t && t.lat != null && t.lon != null) out.push({ id: c.id, label: String(c.label).toUpperCase(), t }); }
  return out.map((o) => ({ id: o.id, label: o.label, nm: toward(craft, o.t).nm })).filter((o) => o.nm <= maxNm).sort((a, b) => a.nm - b.nm);
}
const dist = (nm) => (nm < 0.1 ? `${Math.round(nm * 1852)}M` : nm < 10 ? `${nm.toFixed(1)}NM` : `${Math.round(nm)}NM`);
/** st: { open, items, sel (the picked id or null), top, setTop(n), pick(id), close() }; box: the target box { x, y, w } (the menu sits on top of it). */
export function drawTargetMenu(scr, st, box) {
  if (!st.open) return;
  const rows = [{ id: null, label: 'AUTO' }, ...st.items], view = Math.min(TM_ROWS, rows.length), RH = 9, h = view * RH + 4, y = box.y - h - 1, bar = rows.length > view;
  const top = Math.max(0, Math.min(st.top, rows.length - view)), w = box.w;
  scr.hit(0, 0, scr.w || 320, 194, () => st.close(), false, 'tmenu.close');   // a tap anywhere else closes it (smaller areas, the rows and the keys, win)
  scr.rect(box.x, y, w, h, C.yel); scr.rect(box.x + 1, y + 1, w - 2, h - 2, C.ink);
  rows.slice(top, top + view).forEach((r, i) => {
    const ry = y + 2 + i * RH, on = (r.id == null ? st.sel == null : st.sel === r.id), rw = w - 4 - (bar ? 8 : 0);
    if (on) scr.rect(box.x + 2, ry, rw, RH, C.key);
    scr.text(scr.fit(r.label, r.nm == null ? rw - 4 : rw - 4 - 6 * 5), box.x + 4, ry + 1, on ? C.yel : C.white);
    if (r.nm != null) scr.text(dist(r.nm), box.x + 2 + rw - 2, ry + 1, C.amber, 'right');
    scr.hit(box.x + 2, ry, rw, RH, () => { st.pick(r.id); st.close(); }, false, 'tmenu.' + (r.id == null ? 'auto' : r.id));
  });
  if (bar) scrollBar(scr, { x: box.x + w - 9, y: y + 2, h: h - 4, total: rows.length, view, pos: top, set: st.setTop, id: 'tmenubar', from: box.x });
}
