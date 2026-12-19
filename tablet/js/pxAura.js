// The AURA page on the 320 x 240 grid (owner, 2026-12-08: one layout, two looks). The same two views as the HD page.
// With no AURA picked: a chart with every AURA (chamfered teal frame) on the left, a tile for each of the four on the right.
// With one picked: a blue frame with a notch top right (the cut-out holds its name, order, link and battery), over its synthetic view or its nav map,
// VIEW: ... top left, the yellow target box bottom right (tap it for the next contact).
// What it says and does is in auraView.js; the two banks of keys are drawn by pxKeys.js (top: orders, bottom: view).
import { sim, AURA_CODES, auraCraft, toward, shapeOffsets } from './sim.js';
import { drawNav } from './pxNav.js';
import { keyBank } from './pxKeys.js';
import { frame, chamfer, clipTo } from './pxFrame.js';
import { diamond } from './pxMarks.js';
import { auraView } from './helmDisplay.js';
import { selectContact } from './contacts.js';
import * as V from './auraView.js';
import { C, FR, notchPoly, lineCol, makeLayers, drawInstruments, drawSynthView, targetBox } from './pxCraft.js';

const layersFor = makeLayers(() => { const w = V.cur(); return w ? auraCraft(w) : null; });

export const KY = 196;   // the keys' top row, as the other pages
const CHART = { x: 2, y: 19, w: 146, h: 173 };   // the chart with every AURA
const TILE = { x: 151, y: 28, w: 167, h: 36, gap: 4 };   // the four tiles run between the chart frame's two chamfers (y 27 to 184), as TAC's panel does

const navAll = { range: 1, up: 'hdg', grid: false, bearings: true }, navOne = { range: 2, up: 'hdg', grid: false, bearings: true };   // no grid or grid labels: the boxes are small
const act = { pick(p) { if (!p) return; if (p.kind === 'aura') V.toggle(p.n); else if (V.ui.sel && p.id != null && !p.kind) { selectContact('poi:' + p.id); sim.touch(); } } };   // a site tapped on the map becomes the contact (Investigate)

const diamondAt = (scr, x, y, r, col) => diamond(scr, x, y, r, col, () => true);
const badge = (scr, n, x, y, r, col) => { diamondAt(scr, x, y, r, col); scr.text(AURA_CODES[n - 1] || 'A' + n, x, y - 3, C.ink, 'center'); };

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
/** The formation shape box (owner B-068): a small drawing of the shape with the ship at its middle, and its name; tap to change the shape (locked until the research Advanced AURA control). Floats over the chart's bottom left corner. */
const SHAPE_BOX = { x: CHART.x + 6, y: CHART.y + CHART.h - 28, w: 72, h: 22 };
function shapeBox(scr) {
  const b = SHAPE_BOX, st = V.shapeInfo(), cx = b.x + 13, cy = b.y + 12;
  scr.rect(b.x, b.y, b.w, b.h, st.unlocked ? C.ring : C.dim); scr.rect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, C.panel);
  scr.rect(cx - 1, cy - 1, 3, 3, C.white);   // the ship, heading up
  if (st.unlocked || st.now === 'screen') (st.now === 'screen' ? [{ f: 0.6, s: -0.9 }, { f: 1, s: 0 }, { f: 0.6, s: 0.9 }, { f: -0.9, s: 0 }] : shapeOffsets(st.now, 4)).forEach((q) => scr.rect(Math.round(cx + q.s * 7) - 1, Math.round(cy - q.f * 7) - 1, 3, 3, C.ok));
  scr.text(st.unlocked ? st.name.toUpperCase().replace('LINE ', '') : 'LOCKED', b.x + 28, b.y + 7, st.unlocked ? C.ok : C.dim);
  scr.hit(b.x, b.y, b.w, b.h, () => V.cycleShape(), false, 'shape');
}
function drawAll(scr) {
  const pts = chamfer(CHART.x, CHART.y, CHART.w, CHART.h, [8, 8, 8, 8]), inner = frame(scr, pts, 2, C.ringOut, C.bg);
  navAll.range = V.ui.range;
  clipTo(scr, inner, () => drawNav(scr, navAll, act, { x: CHART.x + 2, y: CHART.y + 2, w: CHART.w - 4, h: CHART.h - 4 }, { keys: false, auras: { sel: V.ui.sel } }));
  tiles(scr); shapeBox(scr);
}

// ---- with one picked ----
function cutOut(scr, w, n) {
  const info = V.bigInfo(n), x0 = FR.x + Math.round(FR.w * 0.5) + 44, q = w;
  badge(scr, n, x0 - 8, FR.y + 14, 6, info.lost ? '#A1B1C4' : q && (q.mode === 'task' || q.mode === 'trail') ? C.amber : '#008751');
  scr.text(scr.fit(info.name, 17 * 6), x0, FR.y + 4, w && w.dead ? C.bad : C.ok);
  info.lines.forEach((l, i) => scr.text(scr.fit(l.t, 17 * 6), x0, FR.y + 13 + i * 9, lineCol(l)));
  scr.hit(x0 - 16, FR.y + 2, FR.x + FR.w - x0 + 14, 38, () => V.toggle(n), false, 'cutout');   // tap the cut-out: back to every AURA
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
          drawInstruments(scr, L, box, craft);
        }
        scr.text(`${V.ui.mrange} NM`, box.x + 5, box.y + box.h - 11, C.yel);
      } else if (craft) {
        drawSynthView(scr, L, box, craft, now);
      } else scr.text('NO TELEMETRY', FR.x + FR.w / 2, 100, C.bad, 'center');
    });
    if (craft) targetBox(scr, craft, V);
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
