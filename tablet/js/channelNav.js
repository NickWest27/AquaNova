// The buoyed entry and exit channels of the docks (owner, 2026-12-14): a centre line from each dock out to deep water and the red and green buoys either side of it, just until deeper water.
// An adapter over Mapping's channels (channels.js, data/channels.json): the game's synchronous view of them, with the centre lines resampled for the autopilot. The lateral system (IALA A or B per region) is Mapping's.
import { dlog } from '../../utils/log.js';
import { loadChannels } from './channels.js';   // Mapping's module and data (data/channels.json)

const NM = 1852, STEP_NM = 0.07;   // centre-line points every 0.07 nm
let channels = [], loaded = false;
const cosd = (lat) => Math.cos((lat * Math.PI) / 180);
const dist = (a, b) => Math.hypot((a.lat - b.lat) * 60, (a.lon - b.lon) * 60 * cosd((a.lat + b.lat) / 2));
const lerp = (a, b, t) => ({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });
/** nearest point of a polyline to p: { d (nm), i (segment), t, at } */
function nearest(pts, p) {
  let best = { d: Infinity, i: 0, t: 0, at: pts[0] };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], k = cosd(a.lat), ax = (b.lon - a.lon) * 60 * k, ay = (b.lat - a.lat) * 60, px = (p.lon - a.lon) * 60 * k, py = (p.lat - a.lat) * 60, L = ax * ax + ay * ay;
    const t = L ? Math.max(0, Math.min(1, (px * ax + py * ay) / L)) : 0, at = lerp(a, b, t), d = dist(at, p);
    if (d < best.d) best = { d, i, t, at };
  }
  return best;
}
function build(c) {   // c: one of Mapping's channels (channels.js): the centre line dock to sea, and the buoys
  const raw = c.line.map(([lat, lon]) => ({ lat, lon })), halfNm = (c.half_width_m || 120) / NM;
  const pts = [{ ...raw[0], ch: true }];   // the centre line resampled to a point every STEP_NM (the autopilot steers point to point)
  for (let i = 0; i + 1 < raw.length; i++) { const a = raw[i], b = raw[i + 1], n = Math.max(1, Math.ceil(dist(a, b) / STEP_NM)); for (let k = 1; k <= n; k++) pts.push({ ...lerp(a, b, k / n), ch: true }); }
  return { id: c.id, port: c.name, dock: { lat: c.dock[0], lon: c.dock[1] }, widthNm: halfNm * 2, pts, buoys: c.buoys.map((b) => ({ id: b.id, lat: b.lat, lon: b.lon, side: b.c })), seaEnd: pts[pts.length - 1] };
}
export async function loadChannelNav() {
  if (loaded) return channels;
  try { const M = await loadChannels(); channels = M.list().map(build); loaded = true; dlog('channelNav', channels.length); } catch (e) { console.warn('channels not loaded', e); }
  return channels;
}
loadChannelNav();
export const channelsReady = () => loaded;
export const allChannels = () => channels;
/** the channels with any part within nm of (lat, lon) */
export const channelsNear = (lat, lon, nm) => channels.filter((c) => nearest(c.pts, { lat, lon }).d <= nm || dist(c.dock, { lat, lon }) <= nm);
/** every buoy within nm of (lat, lon): { id, lat, lon, side: 'red' | 'green' } */
export const buoysNear = (lat, lon, nm) => channelsNear(lat, lon, nm + 0.5).flatMap((c) => c.buoys).filter((b) => dist(b, { lat, lon }) <= nm);
/** a channel's centre line from the dock out to deep water: [{ lat, lon }] */
export const centerLine = (c) => (typeof c === 'string' ? (channels.find((x) => x.id === c) || {}).pts : c.pts);
/** the channel whose dock or centre line p is on (within nm, default 0.25): { channel, d, i } or null */
export function channelAt(p, nm = 0.25) {
  let best = null;
  for (const c of channels) { const r = nearest(c.pts, p), d = Math.min(r.d, dist(c.dock, p)); if (d <= nm && (!best || d < best.d)) best = { channel: c, d, i: r.i, t: r.t, at: r.at }; }
  return best;
}
/** the steering points along a channel: out (dock to sea) from where p is on it, or in (sea to dock) */
export function legsOut(c, p) { const r = nearest(c.pts, p); return c.pts.slice(r.i + 1).map((q) => ({ lat: q.lat, lon: q.lon, tp: true, ch: true })); }
export function legsIn(c) { return [...c.pts].reverse().map((q) => ({ lat: q.lat, lon: q.lon, tp: true, ch: true })); }
export const crossTrackNm = (c, p) => nearest(c.pts, p).d;
