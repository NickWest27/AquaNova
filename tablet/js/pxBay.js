// The Launch Bay page on the 320 x 240 grid (owner, 2026-12-09: one layout, two looks). On the left, the hull seen from above with its six docking ports
// (bayDiagram.js, the same drawing as before, smaller); on the right, the six ports in a list (a lamp for each: green all good, amber marginal, red not
// acceptable) and the picked port's panel: its craft and status, the level lines, the cycle's countdown and the step box (red with the step while a
// cycle runs, red with the reason while something stops it, green READY once all is done). Tap a port on the diagram or in the list to pick it.
// What it says and does is in bayView.js; the two banks of keys are drawn by pxKeys.js (top: the craft's own actions, bottom: the rest).
import { drawBay } from './bayDiagram.js';
import { keyBank } from './pxKeys.js';
import { frame, chamfer } from './pxFrame.js';
import * as V from './bayView.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', ringOut: '#36B0BA', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', yel: '#FFE066',
  ok: '#5CD1D4', bad: '#E04358', ink: '#071324', panel: '#12161F', line: '#2F8EC9', green: '#3DDC84', key: '#1D2B53', redBox: '#8A1F31', greenBox: '#008751' };
export const KY = 196;   // the keys' top row, as the other pages
const DIAG = { x: 2, y: 19, w: 188, h: 173 }, GEOM = { cx: 96, cy: 105, r: 66 };
const LIST = { x: 194, y: 19, w: 124, h: 59 }, PANEL = { x: 194, y: 81, w: 124, h: 111 };
const lampCol = (l) => (l === 'ok' ? C.green : l === 'warn' ? C.amber : C.bad);
const SHORT = (X) => (X.cyc ? (X.cyc.kind === 'launch' ? 'LAUNCH' : 'RECOVER') : X.empty ? 'EMPTY' : X.status.startsWith('CHARG') ? 'CHARGE' : X.status.slice(0, 8));

function portList(scr, I, sel) {
  frame(scr, chamfer(LIST.x, LIST.y, LIST.w, LIST.h, [6, 0, 6, 0]), 1, C.ring, C.bg);
  for (let p = 1; p <= 6; p++) {
    const X = I[p], y = LIST.y + 3 + (p - 1) * 9, on = p === sel;
    if (on) { scr.rect(LIST.x + 2, y - 1, LIST.w - 4, 9, C.key); scr.box(LIST.x + 2, y - 1, LIST.w - 4, 9, C.yel); }
    scr.text(String(p), LIST.x + 6, y, on ? C.yel : C.white);
    scr.rect(LIST.x + 16, y + 1, 5, 5, X.empty ? C.dim : lampCol(X.lvl));
    scr.text(scr.fit(X.name, 48), LIST.x + 25, y, X.empty ? C.dim : C.ok);
    scr.text(SHORT(X), LIST.x + LIST.w - 5, y, X.cyc ? C.amber : X.empty ? C.dim : X.lvl === 'ok' ? C.txt : lampCol(X.lvl), 'right');
    scr.hit(LIST.x + 2, y - 1, LIST.w - 4, 9, () => V.pickPort(p), false, 'port.card.' + p);
  }
}

function panel(scr, X) {
  const { x, y, w, h } = PANEL;
  frame(scr, chamfer(x, y, w, h, [0, 6, 0, 6]), 1, C.line, C.bg);
  const title = `DOCKING PORT ${X.p}`, tw = scr.textW(title) + 4; scr.rect(x + 6, y, tw, 1, C.bg); scr.text(title, x + 8, y - 3, C.yel);
  let yy = y + 6;
  const kv = (k, v, col) => { scr.text(k, x + 5, yy, C.dim); scr.text(scr.fit(v, w - 10 - 8 * 6), x + 5 + 8 * 6, yy, col); yy += 9; };
  kv('CRAFT', X.craft, C.white);
  kv('STATUS', X.status, X.cyc ? C.amber : X.lvl === 'bad' ? C.bad : X.ready ? C.ok : C.amber);
  for (const r of X.rows) {
    if (r.f == null) { kv(r.k, r.t, C.white); continue; }
    scr.text(r.k, x + 5, yy, C.dim);
    const bx = x + 5 + 8 * 6, bw = 20; scr.rect(bx, yy + 1, bw, 5, C.key); scr.rect(bx, yy + 1, Math.round(bw * r.f), 5, r.lvl === 'bad' ? C.bad : r.lvl === 'warn' ? C.amber : C.ok);
    scr.text(scr.fit(r.t, x + w - 5 - (bx + bw + 4)), x + w - 5, yy, r.lvl === 'bad' ? C.bad : C.white, 'right'); yy += 9;
  }
  const cy = V.cycle(X);
  if (cy) { scr.rect(x + 5, yy + 1, w - 10 - 30, 5, C.key); scr.rect(x + 5, yy + 1, Math.round((w - 40) * cy.f), 5, C.amber); scr.text(cy.text, x + w - 5, yy, C.amber, 'right'); }
  const by = y + h - 17;   // the status box
  scr.rect(x + 4, by, w - 8, 13, X.ready ? C.greenBox : C.redBox);
  scr.text(scr.fit(X.box, w - 14), x + (w >> 1), by + 3, C.white, 'center');
}

/** Draw the Launch Bay page. keys: false where the page draws its own keys. */
export function drawBayPage(scr, redraw, { keys = true } = {}) {
  const I = V.all(), sel = V.port(), X = I[sel];
  frame(scr, chamfer(DIAG.x, DIAG.y, DIAG.w, DIAG.h, [8, 8, 8, 8]), 1, C.ring, C.bg);
  drawBay(scr, sel, V.pickPort, redraw, GEOM);
  portList(scr, I, sel); panel(scr, X);
  if (keys) { const k = V.commands(); keyBank(scr, [k.top, k.bottom], KY); }
}
