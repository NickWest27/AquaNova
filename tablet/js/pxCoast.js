// The coast outline on the TAC and SNR plots (owner, 2026-12-09: both should show the land, and land blocks sound: traffic.js).
// Drawn heading up (or whatever the plot is turned to), centred on the listener, in the chart's coast amber, clipped by ok(x, y).
import { seafloor } from './seafloor.js';
const COAST = '#FFA300';
export function drawCoast(scr, { lat, lon, hd, cx, cy, ppn, ext, ok }) {   // ppn: art pixels per nautical mile; ext: how far the plot reaches from its centre in art pixels
  const coast = seafloor.ready && seafloor.rough && seafloor.rough.find((l) => l.l === 0); if (!coast) return;
  const kx = Math.cos((lat * Math.PI) / 180), reachNm = ext / ppn, dLat = reachNm / 60, dLon = dLat / kx, h = (hd * Math.PI) / 180, ch = Math.cos(h), sh = Math.sin(h);
  const P = (lo, la) => { const e = (lo - lon) * 60 * kx, n = (la - lat) * 60; return { x: cx + (e * ch - n * sh) * ppn, y: cy - (e * sh + n * ch) * ppn }; };
  for (const ln of coast.lines) {
    if (ln.x1 < lon - dLon || ln.x0 > lon + dLon || ln.y1 < lat - dLat || ln.y0 > lat + dLat) continue;
    const a = ln.a, n = a.length / 2; let p0 = P(a[0], a[1]);
    for (let i = 1; i < n; i++) {
      const p1 = P(a[i * 2], a[i * 2 + 1]);
      if (Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y) < 1 && i < n - 1) continue;   // under a pixel: skip ahead
      if (Math.abs(p0.x - cx) < ext + 2 && Math.abs(p0.y - cy) < ext + 2 || Math.abs(p1.x - cx) < ext + 2 && Math.abs(p1.y - cy) < ext + 2) scr.line(p0.x, p0.y, p1.x, p1.y, COAST, (j, x, y) => (ok(x, y) ? COAST : null));
      p0 = p1;
    }
  }
}
