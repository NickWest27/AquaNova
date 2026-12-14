// Charted port channels with buoys (mapping session, 2026-12-14; data/channels.json made by tools/make_channels.py).
// A channel runs from the dock out to the first natural water 20 m deep, along a dredged centre line, with pairs of red and green buoys 120 m either side.
// Lateral system: IALA B (red on the right/starboard when RETURNING from sea) for the US and Bermuda; IALA A (red on the left/port returning) for the Azores and Madeira.
// Buoys are numbered from the sea: green odd, red even. All positions are { lat, lon }. Pure functions (makeChannels) so a Node test can use them.
//   const ch = await loadChannels();                       // the game's channels (loaded once)
//   ch.list()                          -> every channel { id, code, name, region, dock, half_width_m, depth_m, length_nm, line, buoys }
//   ch.channelOf(idOrNamePart)         -> one channel, or null. ids: woodshole boston newyork newport bermuda horta funchal
//   ch.centerLine(id, { inbound })     -> [{ lat, lon }] from the dock out to sea; inbound: true -> from the sea in to the dock (what LNAV follows when entering)
//   ch.entryPoint(id)                  -> the sea end of the line (where an inbound ship joins it)
//   ch.channelsNear(lat, lon, nm)      -> channels with any part of the line within nm of the point, nearest first: [{ channel, nm }]
//   ch.buoysNear(lat, lon, nm)         -> buoys within nm, nearest first: [{ id, c: 'red' | 'green', side, lat, lon, port, nm, brg }]  (brg: degrees true from the point)
//   ch.crossTrack(lat, lon, id)        -> { offsetM, alongM, lat, lon, seg } for LNAV: offsetM > 0 means the point is to the RIGHT of the inbound direction, < 0 to the left;
//                                         alongM = metres from the dock along the line; lat/lon = the nearest point on the centre line; seg = index of the line segment
//   ch.aim(lat, lon, id, aheadM = 150, inbound = true) -> { lat, lon } a point aheadM further along the centre line than the ship's nearest point: steer at it to keep to the middle
import { dlog } from '../../utils/log.js';

const M_PER_DEG = 1852 * 60;
const toXY = (p, o, kx) => [(p.lon - o.lon) * M_PER_DEG * kx, (p.lat - o.lat) * M_PER_DEG];
const fromXY = (x, y, o, kx) => ({ lat: o.lat + y / M_PER_DEG, lon: o.lon + x / (M_PER_DEG * kx) });

export function makeChannels(data) {
  const chans = data.channels.map((c) => {
    const line = c.line.map(([lat, lon]) => ({ lat, lon })), kx = Math.cos((line[0].lat * Math.PI) / 180);
    const xy = line.map((p) => toXY(p, line[0], kx)), cum = [0]; for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
    return { ...c, _line: line, _xy: xy, _cum: cum, _kx: kx };
  });
  const o = {};
  o.list = () => chans;
  o.channelOf = (key) => { const k = String(key).toLowerCase(); return chans.find((c) => c.id === k || c.code.toLowerCase() === k) || chans.find((c) => c.name.toLowerCase().includes(k)) || null; };
  o.centerLine = (key, { inbound = false } = {}) => { const c = o.channelOf(key); if (!c) return []; const l = c._line.map((p) => ({ ...p })); return inbound ? l.reverse() : l; };
  o.entryPoint = (key) => { const c = o.channelOf(key); return c ? { ...c._line[c._line.length - 1] } : null; };
  const nmTo = (lat, lon, p) => Math.hypot((p.lat - lat) * 60, (p.lon - lon) * 60 * Math.cos((lat * Math.PI) / 180));
  o.crossTrack = (lat, lon, key) => {
    const c = o.channelOf(key); if (!c) return null; const q = toXY({ lat, lon }, c._line[0], c._kx); let best = null;
    for (let i = 0; i + 1 < c._xy.length; i++) {
      const [ax, ay] = c._xy[i], [bx, by] = c._xy[i + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - ay) * dy) / L2)) : 0;
      const px = ax + dx * t, py = ay + dy * t, d = Math.hypot(q[0] - px, q[1] - py);
      if (!best || d < best.d) { // inbound direction is (-dx, -dy); its right-hand normal is (-dy, dx)... right of (hx, hy) is (hy, -hx) -> (-dy, dx)
        const side = (q[0] - px) * -dy + (q[1] - py) * dx; best = { d, side, px, py, seg: i, along: c._cum[i] + Math.sqrt(L2) * t };
      }
    }
    const p = fromXY(best.px, best.py, c._line[0], c._kx); return { offsetM: Math.sign(best.side) * best.d, alongM: best.along, lat: p.lat, lon: p.lon, seg: best.seg };
  };
  o.aim = (lat, lon, key, aheadM = 150, inbound = true) => {
    const c = o.channelOf(key), ct = c && o.crossTrack(lat, lon, key); if (!ct) return null;
    const total = c._cum[c._cum.length - 1], s = Math.max(0, Math.min(total, ct.alongM + (inbound ? -aheadM : aheadM)));
    let i = 0; while (i + 1 < c._cum.length - 1 && c._cum[i + 1] < s) i++;
    const f = (s - c._cum[i]) / ((c._cum[i + 1] - c._cum[i]) || 1), a = c._line[i], b = c._line[i + 1]; return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
  };
  o.channelsNear = (lat, lon, nm) => chans.map((c) => ({ channel: c, nm: Math.min(...c._line.map((p) => nmTo(lat, lon, p))) })).filter((x) => x.nm <= nm).sort((a, b) => a.nm - b.nm);
  o.buoysNear = (lat, lon, nm) => {
    const out = [], kx = Math.cos((lat * Math.PI) / 180);
    for (const c of chans) { if (Math.min(...c._line.map((p) => nmTo(lat, lon, p))) > nm + 0.3) continue;
      for (const b of c.buoys) { const d = nmTo(lat, lon, b); if (d <= nm) out.push({ id: b.id, c: b.c, side: b.side, lat: b.lat, lon: b.lon, port: c.id, nm: d, brg: (Math.atan2((b.lon - lon) * kx, b.lat - lat) * 180 / Math.PI + 360) % 360 }); } }
    return out.sort((a, b) => a.nm - b.nm);
  };
  return o;
}

let cached = null;
export async function loadChannels() {
  if (cached) return cached;
  const data = await fetch(new URL('../../data/channels.json', import.meta.url)).then((r) => r.json());
  cached = makeChannels(data); dlog('channels: loaded', cached.list().length); return cached;
}
