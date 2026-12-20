// The VW page on the 320 x 240 grid (owner, 2026-12-08: one layout everywhere): the forward camera (marine snow, the lit floor: snow.js)
// with the synthetic view and its tapes over it (synth.js), one key row along the bottom (LIGHTS, SYNTH, SV 3D).
// The camera and the synthetic view are drawn off screen and laid into the page's box: smooth in HD, the camera keeps its hard pixels.
// Each screen keeps its own layers (a WeakMap on the screen), so the bridge's two copies and the Main display do not share a canvas.
import { sim } from './sim.js';
import { createSnow } from './snow.js';
import { createSynth, svV2, setSvV2 } from './synth.js';
import { shipView } from './helmDisplay.js';
import { research } from './science.js';
import { GATES_ON } from './unlocks.js';

export const VIEW_BOX = { x: 0, y: 17, w: 320, h: 199 };
export const vwOpt = { mode: 'synth' };   // the synthetic view on or off: one choice for the desk, the bridge screens and the Main display
export const synthOk = () => !GATES_ON || research.has('synthetic-view');
export const synthOn = () => vwOpt.mode === 'synth' && synthOk();
export const toggleSynth = () => { if (synthOk()) vwOpt.mode = vwOpt.mode === 'synth' ? 'camera' : 'synth'; };

const layers = new WeakMap();
function layersFor(scr, box) {
  let L = layers.get(scr);
  if (L && L.bw === box.w && L.bh === box.h && L.S === scr.S) return L;   // a screen that changes size (the bridge's) gets new layers
  const a = box.w / box.h, snow = createSnow(document.createElement('canvas'), undefined, { aspect: a });
  // the synthetic view: its view units (at least 400 across) scaled to the box's real pixels (1920 across in HD)
  const vw = Math.round(Math.max(400, 360 * a)), host = document.createElement('div');
  const syn = createSynth(host, { overlay: true, scale: (box.w * (scr.hd ? scr.S : 1)) / vw }); syn.setAspect(a);
  L = { snow, syn, t: 0, synAt: 0, bw: box.w, bh: box.h, S: scr.S };
  layers.set(scr, L);
  return L;
}

/** Draw the view into its box (the bridge's screens give the whole screen). Called every frame the page is on screen (pxPage.js and mainDisplay.js run the loop). */
export function drawVw(scr, VIEW = VIEW_BOX) {
  const L = layersFor(scr, VIEW), g = scr.g, now = performance.now(), dt = L.t ? Math.min(0.1, (now - L.t) / 1000) : 0;
  L.t = now;
  L.snow.draw(dt);
  g.save(); g.imageSmoothingEnabled = false; g.drawImage(L.snow.canvas, VIEW.x, VIEW.y, VIEW.w, VIEW.h); g.restore();
  if (synthOn()) {
    if (now - L.synAt > 200) { L.synAt = now; L.syn.draw(shipView()); }   // a few redraws a second is plenty (it builds the floor from the chart)
    g.save(); g.imageSmoothingEnabled = !!scr.hd; g.drawImage(L.syn.canvas, VIEW.x, VIEW.y, VIEW.w, VIEW.h); g.restore();
  }
  if (!sim.s.lights && !synthOn()) scr.text('LIGHTS OFF', VIEW.x + VIEW.w / 2, VIEW.y + 6, '#4A6582', 'center');
}

/** the VW keys: two banks' rows. Top: LIGHTS (an action). Bottom: SYNTH (the view). */
export const vwKeys = () => [
  [{ l: 'LIGHTS', fn: () => { sim.s.lights = !sim.s.lights; }, on: () => !!sim.s.lights }],
  [{ l: 'SYNTH', fn: toggleSynth, on: synthOn, unusable: () => !synthOk() }, { l: 'SV 3D', fn: () => setSvV2(!svV2()), on: svV2, unusable: () => !synthOn() }],   // SV 3D: the new floor (one surface for contours, lattice and hidden lines; owner's comparison, 2026-12-20)
];
