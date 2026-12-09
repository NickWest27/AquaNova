// The Launch Bay page on the 320 x 240 grid (owner, 2026-12-09: one layout, two looks). On the left, the hull seen from above with its six docking ports
// (bayDiagram.js, the same drawing as before, smaller); the picked port's panel on the left (DOCKING PORT n, craft, status, the cycle's countdown and the
// step box: red with the step while a cycle runs, red with the reason while something stops it, green READY once all is done), the diagram on the
// right, and a card for each of the six ports along the foot (a lamp: green all good, amber marginal, red not acceptable). The old page's layout (owner,
// 2026-12-09: "I liked the look and layout"), snapped to the 320 x 240 grid. Tap a port on the diagram or its card to pick it.
// What it says and does is in bayView.js; the two banks of keys are drawn by pxKeys.js (top: the craft's own actions, bottom: the rest).
import { drawBay } from './bayDiagram.js';
import { keyBank } from './pxKeys.js';
import { frame, chamfer } from './pxFrame.js';
import * as V from './bayView.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', ringOut: '#36B0BA', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', yel: '#FFE066',
  ok: '#5CD1D4', bad: '#E04358', ink: '#071324', panel: '#12161F', line: '#2F8EC9', green: '#3DDC84', key: '#1D2B53', redBox: '#8A1F31', greenBox: '#008751' };
export const KY = 196;   // the keys' top row, as the other pages
const PANEL = { x: 2, y: 17, w: 130, h: 123 }, DIAG = { x: 134, y: 17, w: 184, h: 123 }, GEOM = { cx: 226, cy: 81, r: 45 };
const CARD = { y: 143, w: 52, h: 49, gap: 0 };
const SHORT_ST = { LAUNCHING: 'LAUNCH', RECOVERING: 'RECOVER', CHARGING: 'CHARGE', UNLOADING: 'UNLOAD', 'RE-EQUIPPING': 'RE-EQUIP', 'NEW TETHER': 'TETHER' };
const shortStatus = (X) => { const t = X.status.split(' · ')[0]; return SHORT_ST[t] || t; };   // a card is eight letters wide
const shortWhy = (w) => (/^DOORS \d+%/.test(w) ? 'DMG ' + w.match(/\d+%/)[0] : { 'DOORS JAMMED': 'JAMMED', 'TETHER LIMIT': 'TETHER', 'TOO FAST': 'FAST', 'NO POWER': 'NO PWR', 'LOW BATT': 'LOW BAT' }[w] || w);
const wrap = (t, n) => { const out = []; let cur = ''; for (const wd of String(t).split(' ')) { if ((cur + ' ' + wd).trim().length > n) { if (cur) out.push(cur); cur = wd; } else cur = (cur + ' ' + wd).trim(); } if (cur) out.push(cur); return out; };
const lampCol = (l) => (l === 'ok' ? C.green : l === 'warn' ? C.amber : C.bad);

function cards(scr, I, sel) {
  for (let p = 1; p <= 6; p++) {
    const X = I[p], w = CARD.w, h = CARD.h, x = 2 + (p - 1) * (w + CARD.gap), y = CARD.y, on = p === sel;
    scr.rect(x, y, w, h, C.bg); scr.box(x, y, w, h, on ? C.amber : C.ring); if (on) scr.box(x + 1, y + 1, w - 2, h - 2, C.amber);
    scr.text(scr.fit(X.name, w - 6), x + 4, y + 4, X.empty ? C.dim : C.ok);
    scr.rect(x + 4, y + 13, 7, 9, C.key); scr.text(String(p), x + 5, y + 14, C.ok);
    if (X.empty) {
      scr.line(x + 3, y + 25, x + w - 4, y + h - 4, C.dim); scr.line(x + w - 4, y + 25, x + 3, y + h - 4, C.dim);
      scr.rect(x + 8, y + 31, w - 16, 9, C.bg); scr.text('EMPTY', x + (w >> 1), y + 32, C.white, 'center');
    } else {
      scr.rect(x + 14, y + 15, 5, 5, lampCol(X.lvl)); if (X.lvl === 'ok') scr.text('OK', x + 22, y + 14, C.txt);
      { const bad = X.lvl !== 'ok' && !X.cyc; scr.text(scr.fit(bad ? shortWhy(X.why) : shortStatus(X), w - 6), x + 4, y + 23, bad ? lampCol(X.lvl) : C.white); }
      let ry = y + 31;
      const bars = X.rows.filter((r) => r.f != null);
      for (const r of (bars.length ? bars : X.rows).slice(0, 2)) {
        if (r.f != null) { scr.text(r.k.slice(0, 2), x + 4, ry, C.dim); scr.rect(x + 17, ry + 1, 13, 5, C.key); scr.rect(x + 17, ry + 1, Math.round(13 * r.f), 5, r.lvl === 'bad' ? C.bad : r.lvl === 'warn' ? C.amber : C.ok); scr.text(scr.fit(r.t.replace('%', ''), 18), x + w - 4, ry, r.lvl === 'bad' ? C.bad : C.white, 'right'); }
        else scr.text(scr.fit(`${r.k.slice(0, 4)} ${r.t}`, w - 8), x + 4, ry, C.dim);
        ry += 8;
      }
    }
    scr.hit(x, y, w, h, () => V.pickPort(p), false, 'port.card.' + p);
  }
}

function panel(scr, X) {
  const { x, y, w, h } = PANEL;
  frame(scr, chamfer(x, y, w, h, [0, 0, 0, 0]), 1, C.ring, C.bg);
  scr.text('DOCKING', x + 5, y + 5, C.white, 'left', 2);
  scr.text('PORT', x + 5, y + 21, C.white, 'left', 2);
  const nx = x + 5 + 5 * 12 + 3; scr.rect(nx, y + 20, 15, 17, C.key); scr.box(nx, y + 20, 15, 17, C.line); scr.text(String(X.p), nx + 7, y + 22, C.yel, 'center', 2);
  let yy = y + 42;
  const kv = (k, v, col) => {
    v = String(v).replace(' · ', ' ');
    scr.text(k, x + 5, yy, C.white);
    if (v.length <= 13) { scr.text(v, x + 5 + 7 * 6, yy, col); yy += 9; } else { yy += 9; scr.text(scr.fit(v, w - 10), x + 5, yy, col); yy += 9; }   // too long beside its label: on its own line
  };
  kv('CRAFT', X.craft, C.white);
  kv('STATUS', X.status, X.cyc ? C.amber : X.lvl === 'bad' ? C.bad : X.ready ? C.ok : C.amber);
  const cy = V.cycle(X);
  if (cy) { scr.rect(x + 5, yy + 1, w - 10 - 30, 5, C.key); scr.rect(x + 5, yy + 1, Math.round((w - 40) * cy.f), 5, C.amber); scr.text(cy.text, x + w - 5, yy, C.amber, 'right'); }
  const by = y + h - 24;   // the status box
  scr.rect(x + 5, by, w - 10, 18, X.ready ? C.greenBox : C.redBox);
  { const L = wrap(String(X.box).toUpperCase(), 19).slice(0, 2); L.forEach((t, i) => scr.text(t, x + (w >> 1), by + (L.length > 1 ? 1 + i * 8 : 5), C.white, 'center')); }
}

/** Draw the Launch Bay page. keys: false where the page draws its own keys. */
export function drawBayPage(scr, redraw, { keys = true } = {}) {
  const I = V.all(), sel = V.port(), X = I[sel];
  frame(scr, chamfer(DIAG.x, DIAG.y, DIAG.w, DIAG.h, [0, 0, 0, 0]), 1, C.ring, C.bg);
  drawBay(scr, sel, V.pickPort, redraw, GEOM);
  panel(scr, X); cards(scr, I, sel);
  if (keys) { const k = V.commands(); keyBank(scr, [k.top, k.bottom], KY); }
}
