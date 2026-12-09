// The Remora page on the 320 x 240 grid (owner, 2026-12-09: the ROV station, one layout, two looks), laid out like the AURA page's picked view:
// a blue frame with a notch top right (the cut-out holds her name, link lamp, tether, order and samples) over her synthetic view or her nav map,
// VIEW: ... top left, the yellow target box bottom right, her readings (SITE, FLOOR, WORKING) bottom left, her three sample slots along the foot of the frame.
// Aboard (or lost, or coming aboard) her screens go blank and the frame says what the bay is doing with her.
// What it says and does is in remoraView.js; the two banks of keys are drawn by pxKeys.js (top: what you do, bottom: where and how you look).
import { sim, toward } from './sim.js';
import { drawNav } from './pxNav.js';
import { keyBank } from './pxKeys.js';
import { frame, chamfer, clipTo, fillPoly } from './pxFrame.js';
import { createSnow } from './snow.js';
import { createSynth, instruments } from './synth.js';
import { fmtNm } from './readout.js';
import * as V from './remoraView.js';
import { drawTargetMenu } from './pxTargetMenu.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', yel: '#FFE066',
  ok: '#5CD1D4', bad: '#E04358', ink: '#071324', panel: '#12161F', line: '#2F8EC9', green: '#3DDC84', key: '#1D2B53' };
export const KY = 196;   // the keys' top row, as the other pages
const FR = { x: 2, y: 19, w: 316, h: 173 };   // the frame of her view, as the AURA page's
const NOTCH = 40;   // the cut-out: 45 degrees, this deep
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360) % 360).padStart(3, '0');
const tone = (t) => (t === 'ok' ? C.green : t === 'warn' ? C.amber : C.bad);
const lineCol = (l) => (l.bad ? C.bad : l.warn ? C.amber : C.txt);
const navSt = { range: 0.5, up: 'hdg', grid: false };
const act = { pick() {} };

// ---- her view layers (camera, synthetic view, instruments over the map), one set per screen ----
const layers = new WeakMap();
function layersFor(scr, box) {
  let L = layers.get(scr);
  if (L && L.bw === box.w && L.bh === box.h && L.hd === !!scr.hd) return L;
  const a = box.w / box.h, craft = () => { const c = V.craftNow(); return c ? { ...c, speed: Math.min(c.kt || 0, 20), lights: true } : { lat: 0, lon: 0, heading: 0, depth: 0, speed: 0, lights: false }; };
  const snow = createSnow(document.createElement('canvas'), craft, { aspect: a });
  const vw = Math.round(Math.max(400, 360 * a)), vh = Math.round(vw / a), k = (box.w * (scr.hd ? scr.S : 1)) / vw;
  const syn = createSynth(document.createElement('div'), { overlay: true, scale: k }); syn.setAspect(a);
  const ov = document.createElement('canvas'); ov.width = Math.round(vw * k); ov.height = Math.round(vh * k);
  L = { snow, syn, ov, vw, vh, k, st: {}, t: 0, synAt: 0, bw: box.w, bh: box.h, hd: !!scr.hd };
  layers.set(scr, L);
  return L;
}

function notchPoly() {
  const { x, y, w, h } = FR, c = 8, x0 = x + Math.round(w * 0.5);
  return [[x + c, y], [x0, y], [x0 + NOTCH, y + NOTCH], [x + w, y + NOTCH], [x + w, y + h - c], [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c]];
}
function cutOut(scr, info) {
  const x0 = FR.x + Math.round(FR.w * 0.5) + 44;
  scr.text(info.name, x0, FR.y + 4, C.ok);
  scr.rect(x0, FR.y + 14, 5, 5, tone(info.tone)); scr.text(scr.fit(info.code, 17 * 6 - 8), x0 + 8, FR.y + 13, tone(info.tone));
  info.lines.forEach((l, i) => scr.text(scr.fit(l.t, 18 * 6), x0, FR.y + 22 + i * 9, lineCol(l)));
}
function targetBox(scr, craft) {
  const t = V.targetNow(), x = 218, w = 96, h = t ? 44 : 24, y = 189 - h;
  scr.rect(x, y, w, h, C.yel); scr.rect(x + 1, y + 1, w - 2, h - 2, C.ink);
  if (!t) { scr.text('NO TARGET', x + 4, y + 4, C.yel); scr.text('TAP TO PICK', x + 4, y + 14, C.amber); }
  else {
    scr.text(scr.fit(t.name, w - 8), x + 4, y + 4, C.yel);
    scr.text(`SPD ${t.kt != null ? t.kt.toFixed(1) : '--'}`, x + 4, y + 14, C.white);
    scr.text(`DEP ${t.depth == null ? '--' : t.depth === 'surface' ? 'SURF' : Math.round(t.depth)}`, x + 4, y + 23, C.white);
    scr.text(`HDG ${t.hdg != null ? pad3(t.hdg) : '---'}`, x + 4, y + 32, C.white);
    const b = toward(craft, t), a = ((b.brg - craft.heading) * Math.PI) / 180, ax = x + w - 18, ay = y + 20, s = Math.sin(a), c = -Math.cos(a), px = -c, py = s;
    fillPoly(scr, [[ax + s * 8, ay + c * 8], [ax - s * 5 + px * 5, ay - c * 5 + py * 5], [ax - s * 2, ay - c * 2], [ax - s * 5 - px * 5, ay - c * 5 - py * 5]], C.yel);
    scr.text(`${fmtNm(b.nm)}NM`, x + w - 3, y + 32, C.yel, 'right');
  }
  scr.hit(x, y, w, h, V.toggleTargetMenu, false, 'target');
  drawTargetMenu(scr, V.targetMenu(), { x, y, w });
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
      const og = L.ov.getContext('2d'); og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, L.ov.width, L.ov.height); og.setTransform(L.k, 0, 0, L.k, 0, 0);
      instruments(og, L.vw, L.vh, { ...craft, speed: craft.kt || 0 }, L.st, { reticle: false });
      g.save(); g.imageSmoothingEnabled = !!scr.hd; g.drawImage(L.ov, box.x, box.y, box.w, box.h); g.restore();
      scr.text(`${V.ui.range} NM`, box.x + 5, box.y + box.h - 11, C.yel);
    } else {
      const dt = L.t ? Math.min(0.1, (now - L.t) / 1000) : 0; L.t = now;
      L.snow.draw(dt); g.save(); g.imageSmoothingEnabled = false; g.drawImage(L.snow.canvas, box.x, box.y, box.w, box.h); g.restore();
      if (now - L.synAt > 200) { L.synAt = now; L.syn.draw({ ...craft, speed: craft.kt || 0 }); }
      g.save(); g.imageSmoothingEnabled = !!scr.hd; g.drawImage(L.syn.canvas, box.x, box.y, box.w, box.h); g.restore();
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
  if (craft) { drawOut(scr, craft, inner); readings(scr); targetBox(scr, craft); } else drawAboard(scr, inner, info);
  scr.text(craft ? V.VIEW_LBL[V.ui.mode] : 'IN THE BAY', FR.x + 7, FR.y + 5, C.white);
  if (craft) scr.hit(FR.x + 4, FR.y + 2, 134, 12, V.toggleView, false, 'view');
  cutOut(scr, info);
  if (keys) { const k = V.commands(); keyBank(scr, [k.top, k.bottom], KY); }
}
