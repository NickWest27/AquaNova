// "Take us to sea" from a dock or near a port (B-062, mapping, 2026-12-19): plot and follow the buoyed channel out, then a safe mile or so into open water.
// The plotting itself is sim.legsFor: a ship at a dock or in its channel first follows the centre line out to the sea end; this adds the open-water point beyond the sea buoy.
import { sim, toward } from './sim.js';
import { seafloor } from './seafloor.js';
import { channelAt, allChannels, channelsReady } from './channelNav.js';

const KEEL_CLEAR = 10;   // metres of water a leg needs in open water (the keel is 8 m, sim.js, plus a margin)
const NM = 60;
/** The channel a ship at p can leave by: the one she is in, or the nearest within `nm` of its line or its dock. Returns { channel, d } or null. */
export function channelFor(p, nm = 1.5) {
  if (!channelsReady()) return null;
  const at = channelAt(p, nm); return at ? { channel: at.channel, d: at.d } : null;
}
/** A point in open water beyond the channel's sea end: up to aheadNm out along the line's direction (or the nearest safe heading), at least 10 m deep all the way and clear of the coast. */
export function seaPoint(channel, aheadNm = 1.2) {
  const end = channel.seaEnd, prev = channel.pts[Math.max(0, channel.pts.length - 6)], kx = Math.cos((end.lat * Math.PI) / 180);
  const base = (Math.atan2((end.lon - prev.lon) * kx, end.lat - prev.lat) * 180) / Math.PI;   // the way the channel runs out to sea
  let best = null;
  for (let off = 0; off <= 180; off += 15) for (const sgn of off ? [1, -1] : [1]) {
    const h = base + sgn * off, r = (h * Math.PI) / 180; let free = 0;
    for (let d = 0.1; d <= aheadNm + 1e-9; d += 0.1) {
      const q = { lat: end.lat + (d * Math.cos(r)) / NM, lon: end.lon + (d * Math.sin(r)) / (NM * kx) }, fl = seafloor.depthAt(q.lat, q.lon);
      if (fl == null || fl < KEEL_CLEAR || seafloor.crossesCoast(end, q, 0)) break;
      // and room either side (0.12 nm): she turns at the sea buoy, so a coast just off the line (Sandy Hook at New York) is not clear
      if ([1, -1].some((sg) => { const w = { lat: q.lat + (sg * -Math.sin(r) * 0.12) / NM, lon: q.lon + (sg * Math.cos(r) * 0.12) / (NM * kx) }, fw = seafloor.depthAt(w.lat, w.lon); return fw == null || fw < KEEL_CLEAR || seafloor.crossesCoast(q, w, 0); })) break;
      free = d;
    }
    if (free >= aheadNm - 1e-9) return { lat: end.lat + (aheadNm * Math.cos(r)) / NM, lon: end.lon + (aheadNm * Math.sin(r)) / (NM * kx), heading: ((h % 360) + 360) % 360, nm: aheadNm };
    if (!best || free > best.nm) best = { lat: end.lat + (free * Math.cos(r)) / NM, lon: end.lon + (free * Math.sin(r)) / (NM * kx), heading: ((h % 360) + 360) % 360, nm: free };
  }
  return best && best.nm >= 0.3 ? best : null;
}
/** Take her to sea by the channel: plots the route (out along the centre line, then to the open-water point) and sets her going, surfaced at about four knots.
 *  Returns { ok, channel, nm, text } or { ok: false } when there is no channel to follow (the caller then picks a safe heading). */
export function takeToSea() {
  const s = sim.s, found = channelFor(s, 1.5); if (!found || !seafloor.ready) return { ok: false };
  const sp = seaPoint(found.channel); if (!sp) return { ok: false };
  const fix = sim.newFix({ lat: sp.lat, lon: sp.lon, name: 'Open water' });
  sim.setWpt(fix); sim.setDepth(0); sim.setThrottle(0.3);
  if (!sim.s.wpt || !sim.s.route || !sim.s.route.length) return { ok: false };
  const out = (s.route || []).filter((q) => q.ch).length, buoys = found.channel.buoys.length / 2;
  return { ok: true, channel: found.channel, nm: sim.s.route.length ? toward(s, sp).nm : 0, text: `out by the ${found.channel.port} channel, ${Math.round(buoys)} pairs of buoys, then ${sp.nm.toFixed(1)} miles to open water` };
}
export { allChannels };
