// The navigational position log on the pixel NAV page (owner's concept art, 2026-12-06): a framed panel, top left of the chart (2026-12-08).
//   NAV POSITION LOG
//   MISSION TIME  DD:HH:MM            (days, hours, minutes since the voyage began)
//   CURR POS  latitude longitude      then DOCKED AT the port, or how far and which way she is from the nearest place within 100 nm
//                                     (12NM EAST OF MYSTIC REEF), else OPEN WATER (owner, 2026-12-08)
//   DEST POS  latitude longitude      then the destination's name, and its bearing, range and time to go at this speed
// The destination is the last fix of the Route (or the next waypoint while LNAV steers); with no Route, NONE.
import { sim, toward } from './sim.js';

const C = { panel: '#0B0F1A', frame: '#BAC8D9', head: '#87DCFF', key: '#87DCFF', val: '#E8B894', time: '#FFB838', dim: '#A1B1C4' };
const pad = (n, k = 2) => String(Math.floor(n)).padStart(k, '0');

/** a latitude or longitude as text: degrees and minutes (whole degrees when the grid step is a degree or more) */
export function posText(v, kind, step = 0) {
  const h = kind === 'lat' ? (v >= 0 ? 'N' : 'S') : v >= 0 ? 'E' : 'W', a = Math.abs(v) + 1e-9, d = Math.floor(a), m = Math.round((a - d) * 60);
  const [dd, mm] = m === 60 ? [d + 1, 0] : [d, m];
  return step >= 1 && mm === 0 ? `${dd}°${h}` : `${dd}°${pad(mm)}'${h}`;
}
const pos = (lat, lon) => `${posText(lat, 'lat')} ${posText(lon, 'lon')}`;

/** measure: only work out the panel's box (the chart keeps its labels clear of it) */
export function drawLog(scr, x, y, measure = false) {
  const s = sim.s, rows = [];
  const t = s.clock || 0;
  if (scr.coarse) {   // the bridge's NAV screens draw on a coarse grid (about 2 CSS px an art pixel): two short lines, and none at all on the small desk display (the overhead panel has the position)
    if (scr.w < 250) return { x, y, w: 0, h: 0 };
    const fixes = s.fixes || [], dest = fixes.length ? fixes[fixes.length - 1] : s.wpt || null, tw = dest ? toward(s, dest) : null;
    const cr = [[['POS ', C.key], [pos(s.lat, s.lon), C.val]], ...(dest ? [[['TO ', C.key], [`${String(dest.name || 'WAYPOINT').toUpperCase().slice(0, 14)} ${pad(tw.brg, 3)} ${tw.nm.toFixed(1)}NM`, C.val]]] : [])];
    const w = Math.max(...cr.map((r) => r.reduce((a, [t2]) => a + t2.length * 6, 0))) + 8, h = cr.length * 9 + 5;
    if (measure) return { x, y, w, h };
    scr.rect(x, y, w, h, C.panel); scr.box(x, y, w, h, C.frame);
    cr.forEach((r, i) => { let cx = x + 4; for (const [t2, c] of r) { scr.text(t2, cx, y + 3 + i * 9, c); cx += t2.length * 6; } });
    return { x, y, w, h };
  }
  rows.push([['NAV POSITION LOG', C.head]]);
  rows.push([['MISSION TIME ', C.key], [`${pad(t / 86400)}:${pad((t / 3600) % 24)}:${pad((t / 60) % 60)}`, C.time]]);
  // where she is: the position, then the nearest site or the water under her
  rows.push([['CURR POS ', C.key], [pos(s.lat, s.lon), C.val]]);
  // where: one line (DOCKED AT, OPEN WATER), or two: how far and which way, then the place's name on a line of its own so long names fit
  for (const ln of whereText(s).split('\n')) rows.push(ln.startsWith(' ') && ln.length > 28 ? [[ln.trim(), C.val]] : [['         ', C.key], [ln.trim(), C.val]]);   // a very long name uses the full width
  // where she is going
  const fixes = s.fixes || [], dest = fixes.length ? fixes[fixes.length - 1] : s.wpt || null;
  if (dest) {
    const tw = toward(s, dest);
    rows.push([['DEST POS ', C.key], [pos(dest.lat, dest.lon), C.val]]);
    rows.push([['         ', C.key], [String(dest.name || 'WAYPOINT').toUpperCase(), C.val]]);
    rows.push([['         ', C.key], [`${pad(tw.brg, 3)} ${tw.nm.toFixed(1)}NM`, C.dim]]);
    // the whole way (owner, 2026-12-09): along the route's steering points when there are some, else the fixes in order, and the time at this speed
    let tot = 0, from = s; for (const q of (s.route && s.route.length ? s.route : fixes.length ? fixes : [dest])) { tot += toward(from, q).nm; from = q; }
    const th = s.speed > 0.3 ? tot / s.speed : null;
    rows.push([['TOTAL ', C.key], [`${tot.toFixed(1)}NM`, C.val], [' ETA ', C.key], [th != null ? `${pad(th)}:${pad((th * 60) % 60)}` : '--:--', C.time]]);
  } else rows.push([['DEST POS ', C.key], ['NONE', C.dim]]);
  const tz = scr.tz || 1, P = Math.round(9 * tz), CW = 6 * tz;   // the bridge's screens draw their text larger (scr.tz): the rows and columns follow
  const lineW = (r) => r.reduce((w, [t2]) => w + t2.length * CW, 0) - 1;
  const w = Math.min(230 * tz, Math.max(...rows.map(lineW)) + 10), h = rows.length * P + 7;
  if (measure) return { x, y, w, h };
  scr.rect(x, y, w, h, C.panel);
  scr.box(x, y, w, h, C.frame); scr.box(x + 1, y + 1, w - 2, h - 2, '#526075');   // a double frame, as the concept art's panel
  rows.forEach((r, i) => { let cx = x + 5; for (const [t2, c] of r) { const max = Math.floor((x + w - 4 - cx) / CW); scr.text(t2.slice(0, Math.max(0, max)), cx, y + 4 + i * P, c); cx += t2.length * CW; } });
  return { x, y, w, h };
}

/** the short position log for the bridge's main screen (a DOM box): where she is, and the destination's bearing, range and ETA when there is one */
export function navLogData() {
  const s = sim.s, fixes = s.fixes || [], dest = fixes.length ? fixes[fixes.length - 1] : s.wpt || null, d = { pos: pos(s.lat, s.lon), where: whereText(s).replace('\n ', ' ').replace('\n', ' '), dest: 'DEST NONE', to: '' };
  if (dest) {
    const tw = toward(s, dest), h = s.speed > 0.3 ? tw.nm / s.speed : null;
    d.dest = String(dest.name || 'WAYPOINT').toUpperCase();
    d.to = `BRG ${pad(tw.brg, 3)}  RNG ${tw.nm.toFixed(1)} NM  ETA ${h != null ? `${pad(h)}:${pad((h * 60) % 60)}` : '--:--'}`;
  }
  return d;
}
const POINTS = ['NORTH', 'NORTHEAST', 'EAST', 'SOUTHEAST', 'SOUTH', 'SOUTHWEST', 'WEST', 'NORTHWEST'];
/** where she is, in words: DOCKED AT the port; 12NM EAST OF the nearest place within 100 nm (from the place to her), the name on a second
 *  line (it starts with a space: drawn from the left edge); else OPEN WATER */
export function whereText(s) {
  if (s.docked && s.at && s.at.name) return 'DOCKED AT\n ' + s.at.name.toUpperCase();
  let near = null, nd = 100;
  for (const p of s.pois || []) { const d = toward(s, p).nm; if (d < nd) { nd = d; near = p; } }
  if (!near) return 'OPEN WATER';
  if (nd < 0.1) return 'AT ' + near.name.toUpperCase();
  const brg = toward(near, s).brg, dir = POINTS[Math.round((((brg % 360) + 360) % 360) / 45) % 8];
  return `${nd < 10 ? nd.toFixed(1) : Math.round(nd)}NM ${dir} OF\n ${near.name.toUpperCase()}`;
}
