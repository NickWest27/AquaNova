// The navigational position log on the pixel NAV page (owner's concept art, 2026-12-06): a framed panel, bottom left of the chart.
//   NAV POSITION LOG
//   MISSION TIME  DD:HH:MM            (days, hours, minutes since the voyage began)
//   CURR POS  latitude longitude      then the nearest site within 10 nm, else the depth of water under her
//   DEST POS  latitude longitude      then the destination's name, and its bearing, range and time to go at this speed
// The destination is the last fix of the Route (or the next waypoint while LNAV steers); with no Route, NONE.
import { sim, toward } from './sim.js';
import { seafloor } from './seafloor.js';

const C = { panel: '#0B0F1A', frame: '#BAC8D9', head: '#87DCFF', key: '#87DCFF', val: '#FFE8B8', time: '#FFB838', dim: '#A1B1C4' };
const pad = (n, k = 2) => String(Math.floor(n)).padStart(k, '0');

/** a latitude or longitude as text: degrees and minutes (whole degrees when the grid step is a degree or more) */
export function posText(v, kind, step = 0) {
  const h = kind === 'lat' ? (v >= 0 ? 'N' : 'S') : v >= 0 ? 'E' : 'W', a = Math.abs(v) + 1e-9, d = Math.floor(a), m = Math.round((a - d) * 60);
  const [dd, mm] = m === 60 ? [d + 1, 0] : [d, m];
  return step >= 1 && mm === 0 ? `${dd}°${h}` : `${dd}°${pad(mm)}'${h}`;
}
const pos = (lat, lon) => `${posText(lat, 'lat')} ${posText(lon, 'lon')}`;

/** measure: only work out the panel's box (the chart keeps its labels clear of it) */
export function drawLog(scr, x, yBottom, measure = false) {
  const s = sim.s, rows = [];
  const t = s.clock || 0;
  rows.push([['NAV POSITION LOG', C.head]]);
  rows.push([['MISSION TIME ', C.key], [`${pad(t / 86400)}:${pad((t / 3600) % 24)}:${pad((t / 60) % 60)}`, C.time]]);
  // where she is: the position, then the nearest site or the water under her
  rows.push([['CURR POS ', C.key], [pos(s.lat, s.lon), C.val]]);
  let near = null, nd = 10;
  for (const p of s.pois || []) { const d = toward(s, p).nm; if (d < nd) { nd = d; near = p; } }
  const fl = seafloor.ready ? seafloor.depthAt(s.lat, s.lon) : null;
  rows.push([['         ', C.key], [near ? (nd < 0.5 ? 'AT ' : 'NEAR ') + near.name.toUpperCase() : fl != null ? `OVER ${Math.round(fl)} M OF WATER` : 'OPEN WATER', C.val]]);
  // where she is going
  const fixes = s.fixes || [], dest = fixes.length ? fixes[fixes.length - 1] : s.wpt || null;
  if (dest) {
    const tw = toward(s, dest), hrs = s.speed > 0.3 ? tw.nm / s.speed : null;
    rows.push([['DEST POS ', C.key], [pos(dest.lat, dest.lon), C.val]]);
    rows.push([['         ', C.key], [String(dest.name || 'WAYPOINT').toUpperCase(), C.val]]);
    rows.push([['         ', C.key], [`${pad(tw.brg, 3)} ${tw.nm.toFixed(1)}NM${hrs != null ? ` ${pad(hrs)}:${pad((hrs * 60) % 60)}` : ''}`, C.dim]]);
  } else rows.push([['DEST POS ', C.key], ['NONE', C.dim]]);
  const lineW = (r) => r.reduce((w, [t2]) => w + t2.length * 6, 0) - 1;
  const w = Math.min(200, Math.max(...rows.map(lineW)) + 10), h = rows.length * 9 + 7, y = yBottom - h;
  if (measure) return { x, y, w, h };
  scr.rect(x, y, w, h, C.panel);
  scr.box(x, y, w, h, C.frame); scr.box(x + 1, y + 1, w - 2, h - 2, '#526075');   // a double frame, as the concept art's panel
  rows.forEach((r, i) => { let cx = x + 5; for (const [t2, c] of r) { const max = Math.floor((x + w - 4 - cx) / 6); scr.text(t2.slice(0, Math.max(0, max)), cx, y + 4 + i * 9, c); cx += t2.length * 6; } });
  return { x, y, w, h };
}
