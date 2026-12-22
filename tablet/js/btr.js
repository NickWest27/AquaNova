// The waterfall data layer (owner backlog T-11 and T-12; the displays are the `ui` session's).
//   BTR  (bearing-time record): per listener, a ring of rows every `dt` game seconds; a row is `bins` energies 0..1 over true bearing (north up), the ambient floor plus a lump at the
//        bearing of every vessel in range, heard or not, with height from its signal-to-noise. A track shows as a line, a weak one as a faint line below the threshold.
//   LOFAR (frequency-time): `lofarRow(listener, bearing, width)` returns the spectrum of one beam now: the ambient floor, the broadband hump and the tonals of each vessel inside it, and the own ship's flow noise.
// Fed from sonar.js step() (`sampleBtr`), from the per-listener `v.det[src] = { P, d, R, snr, brg }` that traffic.js keeps for every vessel in the bubble. Not saved. Bin counts and the cadence are settings
// (`BTR`) so the display can tune them. Installations (mines, platforms) are not in the waterfall yet.
import { sim, seaState } from './sim.js';
import { traffic, flowFactor, envInfo } from './traffic.js';
import { sound, tonalsOf, broadbandOf, shaftHz, speedFromShaft, specOf } from './sound.js';

export const BTR = { bins: 180, rows: 120, dt: 5, shipSigma: 2.5, auraSigma: 4, histN: 120 };   // 2 degrees a bin, 10 minutes of rows, a row every 5 game seconds
const store = new Map();   // listener id -> { rows: [Float32Array], times: [], gaps: [], hdgs: [], last, lofar: null }
const instNow = new Map();   // listener id -> [{ brg, snr, kind }]: the installations now (set by sonar.js each step)
const hist = new Map();    // listener id -> Map(vessel id -> [[t, brg, sig], ...])
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
/** Signal-to-noise in dB (0 at the listener's 50% range) to a bin energy 0..1: 0 dB is a third, 30 dB is full. */
export const energyOf = (snr) => clamp((snr + 15) / 45);
const hashU = (a, b) => { let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663)) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15; return (h >>> 0) / 4294967296; };

/** How bright a listener's record of a vessel is (owner B-100: a loud line on the waterfall with nothing on the sonar display). Nothing through land; a vessel the sonar holds as a contact at her own strength;
 *  one it does not hold never brighter than a faint trace. */
const FAINT_SNR = -9;
const lineEnergy = (d) => (d.land ? 0 : d.heard ? energyOf(d.snr) : Math.min(energyOf(d.snr), energyOf(FAINT_SNR)));
/** The noise floor of a listener now, 0..1: the sea (its state), the shipping, and the listener's own flow noise (the ship at speed, an AURA in super cruise). */
export function ambientFloor(id, now = sim.s.clock) {
  const s = sim.s, own = String(id) === 'ship' ? 1 - flowFactor(s.speed) : (s.auras || []).some((w) => String(w.n) === String(id) && w.super) ? 0.5 : 0;
  const e = envInfo(id) || envInfo('ship');   // the sea's ambient noise at the listener (mapping's ocean.js: wind, rain, shipping); the old stand-in if the data is not loaded
  const sea = e && e.noiseDb != null ? clamp(0.04 + (e.noiseDb - 60) / 80, 0.04, 0.6) : 0.08 + 0.12 * seaState(now);
  return clamp(sea + 0.3 * own, 0, 0.9);
}
const rowOf = (id, now) => {
  const row = new Float32Array(BTR.bins), floor = ambientFloor(id, now), slot = Math.floor(now / BTR.dt);
  for (let i = 0; i < BTR.bins; i++) row[i] = floor + 0.05 * (hashU(slot, i) - 0.5);
  return row;
};
const bump = (row, brg, e, sigma) => {   // a Gaussian lump over the bins around a bearing
  const c = ((brg % 360) + 360) % 360 / (360 / BTR.bins), w = Math.ceil(3 * sigma);
  for (let k = -w; k <= w; k++) { const i = (((Math.round(c) + k) % BTR.bins) + BTR.bins) % BTR.bins; row[i] = Math.min(1, row[i] + e * Math.exp(-((k + (Math.round(c) - c)) ** 2) / (2 * sigma * sigma))); }
};
/** Called every step from sonar.js: adds a row for each listener every BTR.dt game seconds. `listeners`: [{ id }] (the ship, then each AURA); `active`: traffic.active. */
export function sampleBtr(now, listeners, active, insts = null) {
  for (const L of listeners) {
    const id = String(L.id); let st = store.get(id); if (!st) { st = { rows: [], times: [], gaps: [], hdgs: [], last: -1e12, lofar: null }; store.set(id, st); }
    if (now < st.last) { st.rows.length = st.times.length = st.gaps.length = st.hdgs.length = 0; st.last = -1e12; st.lofar = null; }   // the clock went back (a load)
    if (now - st.last < BTR.dt) continue;
    const gap = st.last > -1e11 && now - st.last > 3 * BTR.dt;   // a time skip: the row is flagged, not interpolated
    const row = rowOf(id, now), sigma = id === 'ship' ? BTR.shipSigma : BTR.auraSigma;
    let h = hist.get(id); if (!h) { h = new Map(); hist.set(id, h); }
    for (const a of active) {
      const d = a.v.det && a.v.det[id]; if (!d || d.brg == null || d.snr == null || d.snr < -25) continue;
      const le = lineEnergy(d); if (!le) continue;
      bump(row, d.brg, 0.9 * le, sigma);
      if (d.heard) { let t = h.get(a.v.id); if (!t) { t = []; h.set(a.v.id, t); } if (t.length && now - t[t.length - 1][0] > 120) t.length = 0; t.push([now, d.brg, d.P, L.lat, L.lon]); if (t.length > BTR.histN) t.shift(); }
    }
    const il = insts && insts.get(id) || []; instNow.set(id, il);
    for (const q of il) if (q.snr > -25) bump(row, q.brg, 0.9 * energyOf(q.snr), sigma);   // installations (mines, platforms, colonies) show too
    st.rows.push(row); st.times.push(now); st.gaps.push(gap); st.hdgs.push(L.heading == null ? 0 : L.heading); st.last = now;
    if (st.lofar) { if (now - st.lofar.asked > 600) st.lofar = null; else { st.lofar.rows.push(lofarRow(id, st.lofar.brg, st.lofar.width, now).row); st.lofar.times.push(now); } }
    while (st.rows.length > BTR.rows) { st.rows.shift(); st.times.shift(); st.gaps.shift(); st.hdgs.shift(); }
    if (st.lofar) while (st.lofar.rows.length > BTR.rows) { st.lofar.rows.shift(); st.lofar.times.shift(); }
    for (const [vid, t] of h) if (t.length && now - t[t.length - 1][0] > 600) h.delete(vid);
  }
}
/** The last n rows of a listener's BTR, oldest first: { bins, dt, rows: [Float32Array], times, gaps, hdgs } (read only). `hdgs` is the listener's heading when each row was taken, so a row can be drawn
 *  relative to its own heading (a turn then shifts the picture). `step` > 1 gives a coarser picture for long spans: each group of `step` rows becomes one (the strongest energy per bin; its last time and heading; a gap if any was). */
export function btrRows(id, n = BTR.rows, step = 1) {
  const st = store.get(String(id)); if (!st) return { bins: BTR.bins, dt: BTR.dt * step, rows: [], times: [], gaps: [], hdgs: [] };
  const take = Math.min(st.rows.length, n * step), from = st.rows.length - take;
  if (step <= 1) return { bins: BTR.bins, dt: BTR.dt, rows: st.rows.slice(from), times: st.times.slice(from), gaps: st.gaps.slice(from), hdgs: st.hdgs.slice(from) };
  const out = { bins: BTR.bins, dt: BTR.dt * step, rows: [], times: [], gaps: [], hdgs: [] };
  for (let i = from; i < st.rows.length; i += step) { const end = Math.min(st.rows.length, i + step), r = new Float32Array(BTR.bins); let gap = false; for (let k = i; k < end; k++) { for (let b = 0; b < BTR.bins; b++) if (st.rows[k][b] > r[b]) r[b] = st.rows[k][b]; gap = gap || st.gaps[k]; } out.rows.push(r); out.times.push(st.times[end - 1]); out.gaps.push(gap); out.hdgs.push(st.hdgs[end - 1]); }
  return out;
}
/** The LOFAR history of a listener's watched beam: { bins, fmax, dt, rows: [Float32Array], times }. Asking for a beam (bearing, width) starts keeping its spectrum every dt (the ring is reset when the beam changes);
 *  history from before the page asked is not kept. A beam nobody has asked about for ten minutes is dropped. */
export function lofarRows(id, brg, n = BTR.rows, width = 10, now = sim.s.clock) {
  const sid = String(id); let st = store.get(sid); if (!st) { st = { rows: [], times: [], gaps: [], hdgs: [], last: -1e12, lofar: null }; store.set(sid, st); }
  if (!st.lofar || angDiff(st.lofar.brg, brg) > 2 || st.lofar.width !== width) st.lofar = { brg, width, rows: [lofarRow(sid, brg, width, now).row], times: [now], asked: now };
  st.lofar.asked = now; const cfg = sound.cfg;
  return { bins: cfg ? cfg.bins : 256, fmax: cfg ? cfg.freq_max_hz : 500, dt: BTR.dt, rows: st.lofar.rows.slice(-n), times: st.lofar.times.slice(-n) };
}/** Raw bearing history of the vessels a listener has heard: [{ vid, samples: [[t, brg, sig], ...] }] (sonar.js adds the track number and letter). */
export const tracksRaw = (id) => { const h = hist.get(String(id)); return h ? [...h].map(([vid, samples]) => ({ vid, samples: samples.slice() })) : []; };
/** The nearest bearing sample of a listener on a vessel to time t (within tol seconds): { t, brg, sig, from: { lat, lon } }, or null. (Backlog T-19: a late bearing from an AURA can make a fix with the ship's bearing from the same moment.) */
export function bearingAt(id, vid, t, tol = 10) {
  const h = hist.get(String(id)), tr = h && h.get(vid); if (!tr || !tr.length) return null;
  let best = null; for (const q of tr) if (q[3] != null && (!best || Math.abs(q[0] - t) < Math.abs(best[0] - t))) best = q;
  return best && Math.abs(best[0] - t) <= tol ? { t: best[0], brg: best[1], sig: best[2], from: { lat: best[3], lon: best[4] } } : null;
}
export function resetBtr() { store.clear(); hist.clear(); }

/** One LOFAR row for the beam at `brg` (degrees true) and `width` wide, now: { row: Float32Array(bins) over 0..fmax Hz, fmax, tonals: [{ hz, lvl, kind, vid }] }.
 *  Each vessel in the beam adds its broadband hump and its tonals (shifted a little by its radial speed), scaled by its signal-to-noise; the floor is the ambient noise; the own ship adds her flow noise. */
export function lofarRow(id, brg, width = 10, now = sim.s.clock) {
  const cfg = sound.cfg, s = sim.s, n = cfg ? cfg.bins : 256, fmax = cfg ? cfg.freq_max_hz : 500, row = new Float32Array(n), tonals = [], sid = String(id);
  if (!cfg) return { row, fmax, tonals };
  const floor = ambientFloor(id, now) * 0.6, slot = Math.floor(now / BTR.dt), binOf = (hz) => (hz / fmax) * (n - 1);
  for (let i = 0; i < n; i++) row[i] = floor + 0.04 * (hashU(slot, i + 1000) - 0.5);
  const addLine = (hz, lvl) => { const c = binOf(hz); for (let k = -1; k <= 1; k++) { const i = Math.round(c) + k; if (i >= 0 && i < n) row[i] = Math.min(1, row[i] + lvl * (k === 0 ? 1 : 0.35)); } };
  const addHump = (hz, wd, lvl) => { const c = binOf(hz), w = Math.max(1, binOf(wd)); for (let i = 0; i < n; i++) { const x = (i - c) / w; if (Math.abs(x) < 3) row[i] = Math.min(1, row[i] + lvl * Math.exp(-0.5 * x * x)); } };
  const lis = sid === 'ship' ? s : (s.auras || []).find((w) => String(w.n) === sid);
  for (const a of traffic.active) {
    const d = a.v.det && a.v.det[sid]; if (!d || d.brg == null || d.snr == null || angDiff(d.brg, brg) > width / 2) continue;
    const e = lineEnergy(d); if (e < 0.02) continue;
    const kt = a.v.dyn ? a.v.kt * 1.2 : a.v.kt, vr = lis && a.hdg != null ? kt * Math.cos(((a.hdg - d.brg) * Math.PI) / 180) : 0, shift = 1 - (vr * 0.514) / 1500;   // opening speed lowers the pitch
    for (const t of tonalsOf(a.v, kt)) { const hz = t.hz * shift, lvl = t.lvl * e; if (hz < fmax) { addLine(hz, lvl); tonals.push({ hz, lvl, kind: t.kind, vid: a.v.id }); } }
    const b = broadbandOf(a.v, kt); if (b) addHump(b.hz, b.width, b.lvl * e * 0.6);
  }
  for (const q of instNow.get(sid) || []) {   // installations: steady machinery
    if (angDiff(q.brg, brg) > width / 2 || q.snr < -25) continue; const e = energyOf(q.snr), sp = sound.cfg.kinds[q.kind]; if (!sp) continue;
    for (const [hz, l] of sp.mach) if (hz < fmax) { addLine(hz, l * e); tonals.push({ hz, lvl: l * e, kind: 'mach', vid: 'inst:' + q.kind }); }
    addHump(sp.broad[0], sp.broad[1], sp.broad[2] * e * 0.6);
  }
  if (sid === 'ship') { const fl = 1 - flowFactor(s.speed); if (fl > 0) addHump(220, 160, 0.7 * fl); addLine(60, 0.12); }   // her own flow noise in super cruise, and her own mains hum
  return { row, fmax, tonals };
}
/** The lines the crew have picked out in a beam, strongest first, with a speed estimate from a shaft line (by the vessel's sound type, about 10 percent off). */
export function tonalsHeard(id, brg, width = 10, now = sim.s.clock) {
  const { tonals } = lofarRow(id, brg, width, now), out = [];
  for (const t of tonals.filter((x) => x.lvl >= 0.15).sort((a, b) => b.lvl - a.lvl)) {
    const a = traffic.active.find((x) => x.v.id === t.vid), est = t.kind === 'shaft' && a ? speedFromShaft(a.v, t.hz) * (1 + (0.1 * a.v.bias) / 1.5) : null;
    out.push({ hz: +t.hz.toFixed(2), lvl: +t.lvl.toFixed(2), kind: t.kind, kt: est == null ? null : +est.toFixed(1), vid: t.vid });
  }
  return out;
}
