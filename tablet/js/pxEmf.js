// The EMF page of Alex's Sensors station (owner, 2026-12-08: it moved here from the Comms Controls page). A magnetometer: wrecks and power cables
// disturb the ship's magnetic field. It gives a field strength and, near one, a bearing; never a range or a name beyond 0.4 nm. One 320 x 240 layout.
//   Left: the reading in microtesla and a bar. Right: a ring with a needle for the bearing (relative to the bow). Under them what it found.
//   Keys: top DETECTOR (ON/OFF).
import { sim } from './sim.js';
import { cm, emf } from './commsModel.js';
import { keyBank } from './pxKeys.js';
import { chamfer, frame } from './pxFrame.js';
import { wrap } from './commsView.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', yel: '#FFE066', ok: '#5CD1D4', panel: '#12161F' };
const KY = 196;
const panel = (scr, x, y, w, h, title) => { frame(scr, chamfer(x, y, w, h, [4, 4, 4, 4]), 1, C.ring, C.bg); if (title) { const tw = scr.textW(title) + 4; scr.rect(x + 6, y, tw, 1, C.bg); scr.text(title, x + 8, y - 3, C.lbl); } };
export const emfToggle = () => { cm.emf = !cm.emf; sim.touch(); };
/** what the detector says now, or null when it is off */
export function emfInfo() {
  if (!cm.emf) return null;
  const e = emf(sim.s);
  return { uT: e.uT, bar: Math.min(1, Math.max(0, (e.uT - 30) / 600)), rel: e.brg == null ? null : e.brg - sim.s.heading, brg: e.brg,
    note: e.what ? `${e.what}${e.name ? `: ${e.name}` : ''}, ${e.brg} DEG, ${e.d.toFixed(1)} NM`.toUpperCase() : 'BACKGROUND FIELD ONLY.' };
}
export function drawEmf(scr) {
  const e = emfInfo();
  panel(scr, 1, 22, 158, 80, 'FIELD');
  scr.text(e ? String(e.uT) : '--', 8, 38, e ? C.white : C.dim, 'left', 3); scr.text('UT', 8 + String(e ? e.uT : '--').length * 18 + 3, 52, C.dim);
  scr.rect(8, 70, 144, 6, C.panel); if (e) scr.rect(8, 70, Math.round(144 * e.bar), 6, C.ok);
  scr.text('QUIET', 8, 80, C.dim); scr.text('METAL NEAR', 152, 80, C.dim, 'right');
  scr.text(cm.emf ? 'DETECTOR ON' : 'DETECTOR OFF', 8, 91, cm.emf ? C.ok : C.amber);
  panel(scr, 161, 22, 158, 80, 'BEARING');
  const cx = 240, cy = 66, r = 28;
  for (let a = 0; a < 360; a += 6) scr.px(Math.round(cx + Math.sin((a * Math.PI) / 180) * r), Math.round(cy - Math.cos((a * Math.PI) / 180) * r), a % 90 === 0 ? C.lbl : C.ring);
  scr.text('BOW', cx, cy - r - 9, C.dim, 'center');
  if (e && e.rel != null) { const a = (e.rel * Math.PI) / 180; scr.line(cx, cy, cx + Math.sin(a) * (r - 3), cy - Math.cos(a) * (r - 3), C.yel); scr.rect(Math.round(cx + Math.sin(a) * (r - 3)) - 1, Math.round(cy - Math.cos(a) * (r - 3)) - 1, 3, 3, C.yel); }
  else scr.text('--', cx, cy - 3, C.dim, 'center');
  panel(scr, 1, 106, 318, 86, 'FOUND');
  wrap(e ? e.note : 'DETECTOR OFF.', 50).slice(0, 2).forEach((t, i) => scr.text(t, 8, 118 + i * 9, e && e.rel != null ? C.yel : C.txt));
  wrap('A WRECK OR A POWER CABLE BENDS THE FIELD. THE NEEDLE SHOWS WHERE IT IS, FROM THE BOW. THERE IS NO RANGE: THE FIELD GROWS AS YOU CLOSE.', 50).forEach((t, i) => scr.text(t, 8, 144 + i * 9, C.dim));
  keyBank(scr, [[{ l: 'DETECTOR', v: cm.emf ? 'ON' : 'OFF', fn: emfToggle, on: cm.emf }], []], KY);
}
