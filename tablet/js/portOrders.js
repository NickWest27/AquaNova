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
/** A point just past the channel's sea end where the helm is handed back: aheadNm out along the line's direction (or the nearest safe heading), deep enough all the way and clear of the coast
 *  with room either side (she turns at the sea buoy, so a coast just off the line, Sandy Hook at New York, is not clear). It tries the roomy case first and relaxes (the shelf off New York is
 *  shallow past the end of its channel): [aheadNm, depth m, room nm]. Never nearer the channel line than 0.27 nm, so the planner does not take it for a way in. */
const TIERS = [[0.45, 10, 0.12], [0.4, 9, 0.06], [0.32, 8.5, 0]];
export function seaPoint(channel) {
  const end = channel.seaEnd, prev = channel.pts[Math.max(0, channel.pts.length - 6)], kx = Math.cos((end.lat * Math.PI) / 180);
  const base = (Math.atan2((end.lon - prev.lon) * kx, end.lat - prev.lat) * 180) / Math.PI;   // the way the channel runs out to sea
  for (const [ahead, deep, room] of TIERS) for (let off = 0; off <= 180; off += 15) for (const sgn of off ? [1, -1] : [1]) {
    const h = base + sgn * off, r = (h * Math.PI) / 180; let ok = true;
    for (let d = 0.05; d <= ahead + 1e-9 && ok; d += 0.05) {
      const q = { lat: end.lat + (d * Math.cos(r)) / NM, lon: end.lon + (d * Math.sin(r)) / (NM * kx) }, fl = seafloor.depthAt(q.lat, q.lon);
      if (fl == null || fl < deep || seafloor.crossesCoast(end, q, 0)) { ok = false; break; }
      if (room > 0 && [1, -1].some((sg) => { const w = { lat: q.lat + (sg * -Math.sin(r) * room) / NM, lon: q.lon + (sg * Math.cos(r) * room) / (NM * kx) }, fw = seafloor.depthAt(w.lat, w.lon); return fw == null || fw < deep || seafloor.crossesCoast(q, w, 0); })) ok = false;
    }
    const tip = { lat: end.lat + (ahead * Math.cos(r)) / NM, lon: end.lon + (ahead * Math.sin(r)) / (NM * kx) };
    if (ok && !channelAt(tip, 0.27)) return { ...tip, heading: ((h % 360) + 360) % 360, nm: ahead };
  }
  return null;
}
/** Take her to sea by the channel (owner, 2026-12-19: "Take us to sea/out is to undock and LNAV out the port at 5 kts"): LNAV plots the route out through the channel to just past
 *  its sea buoy and steers it at 5 knots, then hands the helm back to the captain there (the 'arrived' event carries handback: the port's name; app.js says so plainly).
 *  She keeps her 5 knots and course at the hand-back. Returns { ok, channel, text } or { ok: false } when there is no channel to follow (the caller then picks a safe heading). */
export const OUT_KT = 5;
export function takeToSea() {
  const s = sim.s, found = channelFor(s, 1.5); if (!found || !seafloor.ready) return { ok: false };
  const sp = seaPoint(found.channel); if (!sp) return { ok: false };   // just past the last pair of buoys
  const fix = sim.newFix({ lat: sp.lat, lon: sp.lon, name: 'Sea buoy' }); fix.handback = found.channel.port.replace(/ \(.*\)$/, '').replace(/,.*$/, '');
  sim.setWpt(fix); sim.setDepth(0);
  if (!sim.s.wpt || !sim.s.route || !sim.s.route.length) return { ok: false };
  sim.s.speedFree = true; sim.setThrottle(Math.min(1, OUT_KT / sim.maxKt()));   // 5 knots, held through the hand-back
  const buoys = found.channel.buoys.length / 2;
  return { ok: true, channel: found.channel, text: `LNAV out by the ${fix.handback} channel at ${OUT_KT} knots, ${Math.round(buoys)} pairs of buoys. I hand the helm back to you at the sea buoy` };
}
export { allChannels };
