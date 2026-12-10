// The sea's environment for sound: layer depth, weather, shipping noise (mapping session, 2026-12-10; asked for by the tracking session, T-06).
// Plausible climatology, not measured data (see data/world/ocean.json for the sources of the shapes). Pure functions, so a Node test can use them:
//   const ocean = makeOcean(oceanJson, trafficJson, placesJson)      or, in the game, const ocean = await loadOcean()
// Time `t` is absolute milliseconds (timeBase.epoch + sim.s.clock * 1000, or any Date.getTime()); `seed` is world.seed, so each world has its own weather.
//   ocean.layer(lat, lon, t, floorM?)  -> { depth, strength, lossDb, shadow }
//        depth: metres to the bottom of the surface mixed layer (the thermocline starts there). strength 0..1 (summer 1, winter weak). lossDb: loss in dB
//        for sound crossing the layer (a contact above it heard from below, or the reverse). shadow: true where depth is shallower than the layer: use it as
//        "below the layer". floorM (seafloor.depthAt) lets the shelf behave: shallow water is well mixed in winter and layered shallow in summer.
//   ocean.layerDepth(lat, lon, t, floorM?) -> metres
//   ocean.channelAxis(lat) -> metres, depth of the deep sound channel axis (sound speed minimum)
//   ocean.seaState(lat, lon, t) -> { windKt, beaufort, waveM, douglas, rainMmH }
//   ocean.shipping(lat, lon, floorM?) -> 0..1 density of shipping
//   ocean.noiseDb(lat, lon, t, freqHz = 1000, floorM?) -> ambient noise level, dB re 1 uPa^2/Hz (wind, rain and shipping added as powers)
import { dlog } from '../../utils/log.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerpBands = (bands, lat, k) => {   // bands: [[lat, a, b, ...], ...] sorted by lat; k = which column
  if (lat <= bands[0][0]) return bands[0][k];
  for (let i = 1; i < bands.length; i++) if (lat <= bands[i][0]) { const [l0] = bands[i - 1], [l1] = bands[i], f = (lat - l0) / (l1 - l0); return bands[i - 1][k] * (1 - f) + bands[i][k] * f; }
  return bands[bands.length - 1][k];
};
const hash = (a, b, c, d) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647 + d * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const smooth = (x) => x * x * (3 - 2 * x);
/** Smooth value noise in (x, y, time): 0..1, deterministic. Space in nm, time in hours; the period of the features is the scale. */
function vnoise(seed, xnm, ynm, hours, scaleNm, scaleH, salt) {
  const x = xnm / scaleNm, y = ynm / scaleNm, z = hours / scaleH, x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z), fx = smooth(x - x0), fy = smooth(y - y0), fz = smooth(z - z0);
  const s = seed + salt * 7919, h = (i, j, k) => hash(x0 + i, y0 + j, z0 + k, s), mix = (a, b, f) => a + (b - a) * f;
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), fx), mix(h(0, 1, 0), h(1, 1, 0), fx), fy), mix(mix(h(0, 0, 1), h(1, 0, 1), fx), mix(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
}
const BEAUFORT = [1, 4, 7, 11, 17, 22, 28, 34, 41, 48, 56, 64];   // upper edges in knots of force 0..11
const DOUGLAS = [0.1, 0.5, 1.25, 2.5, 4, 6, 9, 14];                // upper edges in metres of Douglas sea state 0..7 (8 and 9 above)
const distNm = (lat, lon, la, lo) => Math.hypot((lat - la) * 60, (lon - lo) * 60 * Math.cos((lat * Math.PI) / 180));
function distToLine(lat, lon, pts) {   // nm from a point to a polyline of [lat, lon]
  let best = 1e9; const kx = Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [la0, lo0] = pts[i], [la1, lo1] = pts[i + 1], ax = (lo0 - lon) * kx * 60, ay = (la0 - lat) * 60, bx = (lo1 - lon) * kx * 60, by = (la1 - lat) * 60, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? clamp(-(ax * dx + ay * dy) / L, 0, 1) : 0; best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t));
  }
  return best;
}

export function makeOcean(data, traffic = null, places = null, seed = 1) {
  const L = data.layer, W = data.wind, SH = data.shipping, lanes = (traffic && traffic.lanes) || [], ports = (places || []).filter((p) => p.type === 'dock' && (p.kind === 'port' || p.kind === 'base'));
  const dayOf = (t) => { const d = new Date(t), y0 = Date.UTC(d.getUTCFullYear(), 0, 1); return (t - y0) / 86400000; };
  const winterness = (t) => (1 + Math.cos((2 * Math.PI * (dayOf(t) - L.peakWinterDay)) / 365.25)) / 2;   // 1 at the winter maximum (about 1 March), 0 six months on
  const o = { seed, data };
  o.channelAxis = (lat) => lerpBands(data.channel.axis, lat, 1);
  o.layer = (lat, lon, t, floorM = null) => {
    const w = winterness(t); let wMld = lerpBands(L.bands, lat, 1), sMld = lerpBands(L.bands, lat, 2);
    for (const r of L.regions || []) { const [bW, bE, bS, bN] = r.box; if (lon >= bW && lon <= bE && lat >= bS && lat <= bN) { wMld *= r.winter_x; sMld *= r.summer_x; } }
    let depth = sMld + (wMld - sMld) * w, strength = clamp(1 - 0.85 * w, 0, 1);
    if (floorM != null && floorM > 0 && floorM < L.shelf_m) {   // the shelf: mixed to the bottom in winter, a shallow layer in summer
      const shelfSummer = Math.min(L.shelf_summer_m, floorM * 0.6); depth = Math.min(floorM, shelfSummer + (floorM - shelfSummer) * w * w);
      strength = clamp(strength * (1 - w * w), 0, 1);
    }
    const [lo, hi] = L.crossing_loss_db, lossDb = lo + (hi - lo) * strength;
    return { depth, strength, lossDb, shadow: false };
  };
  o.layerDepth = (lat, lon, t, floorM = null) => o.layer(lat, lon, t, floorM).depth;
  /** Does a path from a source at depth srcM to a listener at depth lisM cross the layer? Then it loses layer.lossDb. */
  o.crossesLayer = (lat, lon, t, srcM, lisM, floorM = null) => { const d = o.layerDepth(lat, lon, t, floorM); return (srcM < d) !== (lisM < d); };
  o.seaState = (lat, lon, t) => {
    const w = winterness(t), nm = [lon * 60 * Math.cos((lat * Math.PI) / 180), lat * 60], hrs = t / 3600000;
    const mean = lerpBands(W.bands, lat, 2) + (lerpBands(W.bands, lat, 1) - lerpBands(W.bands, lat, 2)) * w;
    const synoptic = (h) => clamp(0.5 + (vnoise(seed, nm[0], nm[1], h, W.storm_nm, W.storm_days * 24, 1) - 0.5) * 1.5, 0, 1),   // value noise sits near the middle: stretched so calms and gales both happen
       gust = vnoise(seed, nm[0], nm[1], hrs, W.gust_nm, W.gust_hours, 2);
    const wind = (h) => Math.max(0, mean * (1 + W.spread * 2 * (synoptic(h) - 0.5) * 1.6) + mean * 0.12 * 2 * (gust - 0.5));
    const windKt = wind(hrs), lagKt = 0.5 * windKt + 0.5 * wind(hrs - W.wave_lag_hours), ms = lagKt * 0.5144;
    const waveM = 0.0213 * ms * ms;   // Pierson-Moskowitz significant wave height
    const [r0, r1] = W.rain_threshold, rn = vnoise(seed, nm[0], nm[1], hrs, W.storm_nm * 0.5, W.storm_days * 24 * 0.6, 3), th = r0 + (r1 - r0) * (1 - w);   // more rain in winter
    const rainMmH = rn > th ? clamp(((rn - th) / (1 - th)) * 12, 0, 12) : 0;
    return { windKt, beaufort: BEAUFORT.findIndex((e) => windKt < e), waveM, douglas: (i => (i < 0 ? 9 : i))(DOUGLAS.findIndex((e) => waveM < e)), rainMmH };
  };
  o.shipping = (lat, lon, floorM = null) => {
    let s = SH.background;
    for (const ln of lanes) { const d = distToLine(lat, lon, ln.pts); s += SH.lane * Math.exp(-((d / SH.lane_width_nm) ** 2)); }
    for (const p of ports) { const d = distNm(lat, lon, p.lat, p.lon); s += SH.port * Math.exp(-((d / SH.port_radius_nm) ** 2)); }
    if (floorM != null && floorM > 0 && floorM < L.shelf_m) s += SH.shelf_extra;
    return clamp(1 - Math.exp(-s), 0, 1);
  };
  o.noiseDb = (lat, lon, t, freqHz = 1000, floorM = null) => {
    const sea = o.seaState(lat, lon, t), f = Math.max(10, freqHz), ship = o.shipping(lat, lon, floorM), [n0, n1] = SH.noise_100hz_db;
    const wind = 42 + 3.2 * Math.min(sea.douglas, 7) - 17 * Math.log10(f / 1000);                       // Knudsen-like: louder with sea state, falls 17 dB a decade
    const shipDb = n0 + (n1 - n0) * ship - 15 * Math.log10(f / 100);                                       // Wenz: shipping rules the low frequencies, falls with frequency
    const rain = sea.rainMmH > 0 && f >= 500 ? 50 + 10 * Math.log10(1 + sea.rainMmH) - 4 * Math.log10(f / 5000) ** 2 * 3 : -99;   // rain: a hiss at 1 to 10 kHz
    const p = (db) => 10 ** (db / 10); return 10 * Math.log10(p(wind) + p(shipDb) + p(rain));
  };
  return o;
}

let cached = null;
/** The game's ocean: loads the data files once. Pass world.seed to get this world's weather. */
export async function loadOcean(seed = 1) {
  if (cached && cached.seed === seed) return cached;
  const get = (rel) => fetch(new URL(rel, import.meta.url)).then((r) => r.json());
  const [data, traffic, places] = await Promise.all([get('../../data/world/ocean.json'), get('../../data/world/traffic.json'), get('../../data/world/places.json')]);
  cached = makeOcean(data, traffic, places, seed | 0); dlog('ocean: loaded'); return cached;
}
