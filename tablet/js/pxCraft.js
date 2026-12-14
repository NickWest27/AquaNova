// What the AURA page (pxAura.js) and the Remora page (pxRemora.js) draw the same way (owner, 2026-12-09: one layout for a craft's view):
// the blue frame with the notch top right, her view layers (camera, synthetic view, instruments), the yellow target box, and the two views.
// Each page keeps what is its own: the cut-out's contents, the readings, the tiles. Logic shared with it is in craftTarget.js.
import { toward } from './sim.js';
import { fillPoly } from './pxFrame.js';
import { createSnow } from './snow.js';
import { createSynth, instruments } from './synth.js';
import { fmtNm } from './readout.js';
import { drawTargetMenu } from './pxTargetMenu.js';

export const FR = { x: 2, y: 19, w: 316, h: 173 };   // the frame of a craft's view
export const NOTCH = 40;   // the cut-out: 45 degrees, this deep
export const C = { bg: '#0B0F1A', ring: '#1C7082', ringOut: '#36B0BA', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', yel: '#FFE066',
  ok: '#5CD1D4', bad: '#E04358', ink: '#071324', panel: '#12161F', line: '#2F8EC9', green: '#3DDC84', key: '#1D2B53' };
export const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360) % 360).padStart(3, '0');
export const lineCol = (l) => (l.bad ? C.bad : l.warn ? C.amber : C.txt);

/** The frame's outline: chamfered, with the notch top right. */
export function notchPoly() {
  const { x, y, w, h } = FR, c = 8, x0 = x + Math.round(w * 0.5);
  return [[x + c, y], [x0, y], [x0 + NOTCH, y + NOTCH], [x + w, y + NOTCH], [x + w, y + h - c], [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c]];
}

/** A page's view layers, one set per screen: layersFor(scr, box) gives { snow, syn, ov, ... }. craftFn() is the craft to look from ({ lat, lon, heading, depth, kt }, or null). */
export function makeLayers(craftFn) {
  const layers = new WeakMap();
  return function layersFor(scr, box) {
    let L = layers.get(scr);
    if (L && L.bw === box.w && L.bh === box.h && L.hd === !!scr.hd && L.S === scr.S) return L;
    const a = box.w / box.h, craft = () => { const c = craftFn(); return c ? { ...c, speed: Math.min(c.kt || 0, 20), lights: true } : { lat: 0, lon: 0, heading: 0, depth: 0, speed: 0, lights: false }; };
    const snow = createSnow(document.createElement('canvas'), craft, { aspect: a });
    const vw = Math.round(Math.max(400, 360 * a)), vh = Math.round(vw / a), k = (box.w * (scr.hd ? scr.S : 1)) / vw;
    const syn = createSynth(document.createElement('div'), { overlay: true, scale: k }); syn.setAspect(a);
    const ov = document.createElement('canvas'); ov.width = Math.round(vw * k); ov.height = Math.round(vh * k);
    L = { snow, syn, ov, vw, vh, k, st: {}, t: 0, synAt: 0, bw: box.w, bh: box.h, hd: !!scr.hd, S: scr.S };
    layers.set(scr, L);
    return L;
  };
}

/** The instruments (tapes, readouts) drawn over a nav map. */
export function drawInstruments(scr, L, box, craft) {
  const og = L.ov.getContext('2d'), g = scr.g;
  og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, L.ov.width, L.ov.height); og.setTransform(L.k, 0, 0, L.k, 0, 0);
  instruments(og, L.vw, L.vh, { ...craft, speed: craft.kt || 0 }, L.st, { reticle: false });
  g.save(); g.imageSmoothingEnabled = !!scr.hd; g.drawImage(L.ov, box.x, box.y, box.w, box.h); g.restore();
}
/** The synthetic view: sea snow, then the plan-grid view (redrawn five times a second). */
export function drawSynthView(scr, L, box, craft, now) {
  const g = scr.g, dt = L.t ? Math.min(0.1, (now - L.t) / 1000) : 0; L.t = now;
  L.snow.draw(dt); g.save(); g.imageSmoothingEnabled = false; g.drawImage(L.snow.canvas, box.x, box.y, box.w, box.h); g.restore();
  if (now - L.synAt > 200) { L.synAt = now; L.syn.draw({ ...craft, speed: craft.kt || 0 }); }
  g.save(); g.imageSmoothingEnabled = !!scr.hd; g.drawImage(L.syn.canvas, box.x, box.y, box.w, box.h); g.restore();
}

/** The yellow target box (bottom right): V is the page's view module (targetNow, toggleTargetMenu, targetMenu). */
export function targetBox(scr, craft, V) {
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
