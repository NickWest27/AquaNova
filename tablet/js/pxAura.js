// The AURA page on the 320 x 240 grid (owner, 2026-12-08: one layout, two looks). The same two views as the HD page.
// With no AURA picked: a chart with every AURA (chamfered teal frame) on the left, a tile for each of the four on the right.
// With one picked: a blue frame with a notch top right (the cut-out holds its name, order, link and battery), over its synthetic view or its nav map,
// VIEW: ... top left, the yellow target box bottom right (tap it for the next contact).
// What it says and does is in auraView.js; the two banks of keys are drawn by pxKeys.js (top: orders, bottom: view).
import { sim, AURA_CODES, auraCraft, toward } from './sim.js';
import { drawNav } from './pxNav.js';
import { keyBank } from './pxKeys.js';
import { frame, chamfer, clipTo, fillPoly } from './pxFrame.js';
import { diamond } from './pxMarks.js';
import { createSnow } from './snow.js';
import { createSynth, instruments } from './synth.js';
import { auraView } from './helmDisplay.js';
import { selectContact } from './contacts.js';
import { fmtNm } from './readout.js';
import * as V from './auraView.js';
import { drawTargetMenu } from './pxTargetMenu.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', ringOut: '#36B0BA', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', yel: '#FFE066',
  ok: '#5CD1D4', bad: '#E04358', ink: '#071324', panel: '#12161F', line: '#2F8EC9', green: '#3DDC84' };
export const KY = 196;   // the keys' top row, as the other pages
const FR = { x: 2, y: 19, w: 316, h: 173 };   // the frame of the picked AURA's view
const CHART = { x: 2, y: 19, w: 146, h: 173 };   // the chart with every AURA
const TILE = { x: 151, y: 28, w: 167, h: 36, gap: 4 };   // the four tiles run between the chart frame's two chamfers (y 27 to 184), as TAC's panel does
const NOTCH = 40;   // the cut-out: 45 degrees, this deep

const navAll = { range: 1, up: 'hdg', grid: false }, navOne = { range: 2, up: 'hdg', grid: false };   // no grid or grid labels: the boxes are small
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360) % 360).padStart(3, '0');
const act = { pick(p) { if (!p) return; if (p.kind === 'aura') V.toggle(p.n); else if (V.ui.sel && p.id != null && !p.kind) { selectContact('poi:' + p.id); sim.touch(); } } };   // a site tapped on the map becomes the contact (Investigate)

// ---- the picked AURA's own layers (camera, synthetic view, instruments over the map), one set per screen ----
const layers = new WeakMap();
function layersFor(scr, box) {
  let L = layers.get(scr);
  if (L && L.bw === box.w && L.bh === box.h && L.hd === !!scr.hd) return L;
  const a = box.w / box.h, craft = () => { const w = V.cur(), c = w ? auraCraft(w) : null; return c ? { ...c, speed: Math.min(c.kt || 0, 20), lights: true } : { lat: 0, lon: 0, heading: 0, depth: 0, speed: 0, lights: false }; };
  const snow = createSnow(document.createElement('canvas'), craft, { aspect: a });
  const vw = Math.round(Math.max(400, 360 * a)), vh = Math.round(vw / a), k = (box.w * (scr.hd ? scr.S : 1)) / vw;
  const syn = createSynth(document.createElement('div'), { overlay: true, scale: k }); syn.setAspect(a);
  const ov = document.createElement('canvas'); ov.width = Math.round(vw * k); ov.height = Math.round(vh * k);
  L = { snow, syn, ov, vw, vh, k, st: {}, t: 0, synAt: 0, bw: box.w, bh: box.h, hd: !!scr.hd };
  layers.set(scr, L);
  return L;
}

const diamondAt = (scr, x, y, r, col) => diamond(scr, x, y, r, col, () => true);
const badge = (scr, n, x, y, r, col) => { diamondAt(scr, x, y, r, col); scr.text(AURA_CODES[n - 1] || 'A' + n, x, y - 3, C.ink, 'center'); };
const lineCol = (l) => (l.bad ? C.bad : l.warn ? C.amber : C.txt);

// ---- with every AURA ----
function tiles(scr) {
  const t = V.gps();
  scr.text('AURA STATUS', FR.x + CHART.w + 5, 20, C.lbl); scr.text(`${t.out}/4 OUT`, FR.x + CHART.w + 5 + scr.textW('AURA STATUS') + 8, 20, C.white);
  scr.text(t.fix ? 'GPS' : 'NO GPS', 318, 20, t.fix ? C.green : C.bad, 'right');
  for (let n = 1; n <= 4; n++) {
    const T = V.tile(n), y = TILE.y + (n - 1) * (TILE.h + TILE.gap), x = TILE.x, w = TILE.w, sel = V.ui.sel === n;
    scr.rect(x, y, w, TILE.h, sel ? C.yel : C.ring); scr.rect(x + 1, y + 1, w - 2, TILE.h - 2, C.panel);
    const q = V.outAura(n), col = T.dark ? '#A1B1C4' : q ? (q.mode === 'task' || q.mode === 'trail' ? C.amber : '#008751') : C.dim;
    badge(scr, n, x + 11, y + 18, 8, col);
    const tx = x + 22;
    scr.text(T.name, tx, y + 2, T.dead ? C.bad : C.ok);
    T.rows.forEach((r, i) => {
      const ry = y + 10 + i * 8, room = T.stack && i < 2 ? 100 : 141;
      scr.text(scr.fit(r.t, r.right ? 96 : room), tx, ry, lineCol(r));
      if (r.right) scr.text(r.right, x + w - 3, ry, r.rightWarn ? C.amber : C.ok, 'right');
    });
    if (T.stack) T.stack.forEach((s, i) => scr.text(s, x + w - 3, y + 2 + i * 8, T.dark ? C.amber : C.ok, 'right'));
    scr.hit(x, y, w, TILE.h, () => V.toggle(n), false, 'tile.' + n);
  }
}
function drawAll(scr) {
  const pts = chamfer(CHART.x, CHART.y, CHART.w, CHART.h, [8, 8, 8, 8]), inner = frame(scr, pts, 2, C.ringOut, C.bg);
  navAll.range = V.ui.range;
  clipTo(scr, inner, () => drawNav(scr, navAll, act, { x: CHART.x + 2, y: CHART.y + 2, w: CHART.w - 4, h: CHART.h - 4 }, { keys: false, auras: { sel: V.ui.sel } }));
  tiles(scr);
}

// ---- with one picked ----
function notchPoly() {
  const { x, y, w, h } = FR, c = 8, x0 = x + Math.round(w * 0.5);
  return [[x + c, y], [x0, y], [x0 + NOTCH, y + NOTCH], [x + w, y + NOTCH], [x + w, y + h - c], [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c]];
}
function cutOut(scr, w, n) {
  const info = V.bigInfo(n), x0 = FR.x + Math.round(FR.w * 0.5) + 44, q = w;
  badge(scr, n, x0 - 8, FR.y + 14, 6, info.lost ? '#A1B1C4' : q && (q.mode === 'task' || q.mode === 'trail') ? C.amber : '#008751');
  scr.text(scr.fit(info.name, 17 * 6), x0, FR.y + 4, w && w.dead ? C.bad : C.ok);
  info.lines.forEach((l, i) => scr.text(scr.fit(l.t, 17 * 6), x0, FR.y + 13 + i * 9, lineCol(l)));
  scr.hit(x0 - 16, FR.y + 2, FR.x + FR.w - x0 + 14, 38, () => V.toggle(n), false, 'cutout');   // tap the cut-out: back to every AURA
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
    const b = toward(craft, t), a = ((b.brg - craft.heading) * Math.PI) / 180, ax = x + w - 18, ay = y + 20, s = Math.sin(a), c = -Math.cos(a), px = -c, py = s;   // an arrow to it, turned to the craft's heading
    fillPoly(scr, [[ax + s * 8, ay + c * 8], [ax - s * 5 + px * 5, ay - c * 5 + py * 5], [ax - s * 2, ay - c * 2], [ax - s * 5 - px * 5, ay - c * 5 - py * 5]], C.yel);
    scr.text(`${fmtNm(b.nm)}NM`, x + w - 3, y + 32, C.yel, 'right');
  }
  scr.hit(x, y, w, h, V.toggleTargetMenu, false, 'target');
  drawTargetMenu(scr, V.targetMenu(), { x, y, w });
}
function drawOne(scr, w, n) {
  const pts = notchPoly(), inner = frame(scr, pts, 2, C.line, C.bg), box = { x: FR.x + 2, y: FR.y + 2, w: FR.w - 4, h: FR.h - 4 };
  const mapView = V.ui.mode === 'map' || (w && w.dark);
  if (!w) {   // in the bay: nothing to see; what it is doing
    clipTo(scr, inner, () => {
      const cx = FR.x + FR.w / 2;
      scr.text(V.tile(n).name, cx, 90, C.ok, 'center'); scr.text(V.bayLine(n), cx, 104, C.white, 'center'); V.tile(n).rows.slice(1).forEach((r, i) => scr.text(r.t, cx, 118 + i * 9, C.txt, 'center'));
    });
  } else {
    const craft0 = V.cur() && !w.dark ? auraView(w, auraCraft(w)) : null, tg = craft0 ? V.targetNow() : null, craft = craft0 && tg ? { ...craft0, tgtBrg: toward(craft0, tg).brg } : craft0, L = layersFor(scr, box), g = scr.g, now = performance.now();
    clipTo(scr, inner, () => {
      if (mapView) {
        const c = w.dark ? sim.auraSeen(w) : craft, st = navOne; st.range = V.ui.mrange; st.upDeg = w.dark ? 0 : c.heading; st.pan = { lat: c.lat, lon: c.lon };
        drawNav(scr, st, act, box, { keys: false, auras: { sel: n }, chrome: false });
        if (craft) {
          const og = L.ov.getContext('2d'); og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, L.ov.width, L.ov.height); og.setTransform(L.k, 0, 0, L.k, 0, 0);
          instruments(og, L.vw, L.vh, { ...craft, speed: craft.kt || 0 }, L.st, { reticle: false });
          g.save(); g.imageSmoothingEnabled = !!scr.hd; g.drawImage(L.ov, box.x, box.y, box.w, box.h); g.restore();
        }
        scr.text(`${V.ui.mrange} NM`, box.x + 5, box.y + box.h - 11, C.yel);
      } else if (craft) {
        const dt = L.t ? Math.min(0.1, (now - L.t) / 1000) : 0; L.t = now;
        L.snow.draw(dt); g.save(); g.imageSmoothingEnabled = false; g.drawImage(L.snow.canvas, box.x, box.y, box.w, box.h); g.restore();
        if (now - L.synAt > 200) { L.synAt = now; L.syn.draw({ ...craft, speed: craft.kt || 0 }); }
        g.save(); g.imageSmoothingEnabled = !!scr.hd; g.drawImage(L.syn.canvas, box.x, box.y, box.w, box.h); g.restore();
      } else scr.text('NO TELEMETRY', FR.x + FR.w / 2, 100, C.bad, 'center');
    });
    if (craft) targetBox(scr, craft);
  }
  const lbl = mapView && w && w.dark ? 'VIEW: LAST KNOWN POSITION' : V.VIEW_LBL[V.ui.mode];
  scr.text(w ? lbl : 'IN THE BAY', FR.x + 7, FR.y + 5, C.white);
  if (w && !w.dark) scr.hit(FR.x + 4, FR.y + 2, 134, 12, V.toggleView, false, 'view');
  if (w) cutOut(scr, w, n);
}

/** Draw the AURA page. keys: false where the page draws its own keys. */
export function drawAura(scr, { keys = true } = {}) {
  V.tick();
  const n = V.ui.sel;
  if (n && !(n >= 1 && n <= 4)) V.ui.sel = null;
  if (V.ui.sel) drawOne(scr, V.cur(), V.ui.sel); else drawAll(scr);
  if (keys) { const k = V.commands(); keyBank(scr, [k.top, k.bottom], KY); }
}
