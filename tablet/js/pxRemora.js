// The Remora page on the 320 x 240 grid (owner, 2026-12-09: the ROV station, one layout, two looks), laid out like the AURA page's picked view:
// a blue frame with a notch top right (the cut-out holds her name, link lamp, tether, order and samples) over her synthetic view or her nav map,
// VIEW: ... top left, the yellow target box bottom right, her readings (SITE, FLOOR, WORKING) bottom left, her three sample slots along the foot of the frame.
// Aboard (or lost, or coming aboard) her screens go blank and the frame says what the bay is doing with her.
// What it says and does is in remoraView.js; the two banks of keys are drawn by pxKeys.js (top: what you do, bottom: where and how you look).
import { drawNav } from './pxNav.js';
import { keyBank } from './pxKeys.js';
import { frame, clipTo } from './pxFrame.js';
import * as V from './remoraView.js';
import { C, FR, notchPoly, lineCol, makeLayers, drawInstruments, drawSynthView, targetBox } from './pxCraft.js';

const layersFor = makeLayers(() => V.craftNow());

export const KY = 196;   // the keys' top row, as the other pages
const tone = (t) => (t === 'ok' ? C.green : t === 'warn' ? C.amber : C.bad);
const navSt = { range: 0.5, up: 'hdg', grid: false, bearings: true };
const act = { pick() {} };

function cutOut(scr, info) {
  const x0 = FR.x + Math.round(FR.w * 0.5) + 44;
  scr.text(info.name, x0, FR.y + 4, C.ok);
  scr.rect(x0, FR.y + 14, 5, 5, tone(info.tone)); scr.text(scr.fit(info.code, 17 * 6 - 8), x0 + 8, FR.y + 13, tone(info.tone));
  info.lines.forEach((l, i) => scr.text(scr.fit(l.t, 18 * 6), x0, FR.y + 22 + i * 9, lineCol(l)));
}
/** her readings (bottom left) and her sample slots, over the picture on a dark plate */
function readings(scr) {
  const rows = V.readings(), sl = V.slots(), y0 = 189 - 8 * (rows.length + 1) - 4;
  scr.rect(FR.x + 3, y0, 158, 8 * (rows.length + 1) + 4, C.ink);
  rows.forEach((r, i) => {
    const y = y0 + 3 + i * 8;
    scr.text(r.k, FR.x + 6, y, C.dim); scr.text(scr.fit(r.t, 158 - 6 * 9), FR.x + 6 + 6 * 8, y, r.warn ? C.amber : r.ok ? C.green : C.white);
  });
  const y = y0 + 3 + rows.length * 8;
  scr.text('SAMPLES', FR.x + 6, y, C.dim);
  sl.forEach((s, i) => { const x = FR.x + 6 + 6 * 8 + i * 35; scr.rect(x, y - 1, 33, 9, s ? C.ok : C.key); scr.text(s || 'EMPTY', x + 16, y, s ? C.ink : C.dim, 'center'); });
}

function drawOut(scr, craft, inner) {
  const box = { x: FR.x + 2, y: FR.y + 2, w: FR.w - 4, h: FR.h - 4 }, L = layersFor(scr, box), g = scr.g, now = Date.now(), map = V.ui.mode === 'map';
  clipTo(scr, inner, () => {
    if (map) {
      navSt.range = V.ui.range; navSt.upDeg = craft.heading; navSt.pan = { lat: craft.lat, lon: craft.lon };
      drawNav(scr, navSt, act, box, { keys: false, chrome: false });
      drawInstruments(scr, L, box, craft);
      scr.text(`${V.ui.range} NM`, box.x + 5, box.y + box.h - 11, C.yel);
    } else {
      drawSynthView(scr, L, box, craft, now);
    }
  });
}
function drawAboard(scr, inner, info) {
  const cx = FR.x + FR.w / 2, st = V.state();
  clipTo(scr, inner, () => {
    scr.text(info.name, cx, 78, C.ok, 'center', 2);
    scr.text(st.lost ? 'LOST: SEND THE TERN TO FETCH HER' : st.op ? 'IN HER DOCKING PORT' : 'ABOARD', cx, 100, st.lost ? C.bad : C.white, 'center');
    const lines = info.lines.length ? info.lines : [{ t: st.rr || st.fix ? '' : 'READY TO LAUNCH' }];
    lines.forEach((l, i) => scr.text(l.t, cx, 114 + i * 10, l.bad ? C.bad : l.warn ? C.amber : C.green, 'center'));
    if (!st.r) V.slots().forEach((s, i) => { const x = cx - 51 + i * 36; scr.rect(x, 146, 33, 9, s ? C.ok : C.key); scr.text(s || 'EMPTY', x + 16, 147, s ? C.ink : C.dim, 'center'); });
  });
}

/** Draw the Remora page. keys: false where the page draws its own keys. */
export function drawRemora(scr, { keys = true } = {}) {
  const info = V.bigInfo(), pts = notchPoly(), inner = frame(scr, pts, 2, C.line, C.bg), craft = V.hidden() ? null : V.craftNow();
  if (craft) { drawOut(scr, craft, inner); readings(scr); targetBox(scr, craft, V); } else drawAboard(scr, inner, info);
  scr.text(craft ? V.VIEW_LBL[V.ui.mode] : 'IN THE BAY', FR.x + 7, FR.y + 5, C.white);
  if (craft) scr.hit(FR.x + 4, FR.y + 2, 134, 12, V.toggleView, false, 'view');
  cutOut(scr, info);
  if (keys) { const k = V.commands(); keyBank(scr, [k.top, k.bottom], KY); }
}
