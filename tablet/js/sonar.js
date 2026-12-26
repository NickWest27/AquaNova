// Passive sonar model for the bridge SNR page.
// A listener (the Aqua Nova, or a deployed AURA) hears anything noisy enough: a bearing line from the listener. Powered sonar needs no scan: every listener hears all the time,
// and the page shows what ALL of them hear, whichever one is the source (the map centre). A fix (two bearings that cross, AIS, a scan, or sight)
// puts the contact on the map. The ship traffic comes from traffic.js (it owns who hears whom). This file adds noisy installations (mines, platforms, colonies),
// remembers contacts for a while after they fade, and runs the two things the Captain can do:
//   Full sweep: a 360 degree sweep at 10 degrees a second. Sensitivity of the sweeping listener doubles. It stops for 2 s on every contact it passes.
//   Scan: a contact the Captain picked. Sensitivity doubles on it for a few seconds; in range, the scan gives a fix, and names it.
// State is in sim.s.snr and is not saved: a new session starts with the ship as the source and nothing selected.
import { haveAuras } from './unlocks.js';
import { sim, toward, auraName, MAP_SWEEP_NM, auraDepthFor } from './sim.js';
import { traffic, sonarNm, snrGain, triangulate, onFile, probName, stalePos, deliverReport, declaredAs, flowFactor, gates, eyeHeightM, lightFactor, allVessels, posAt, envInfo, acrossLayer, layerLossDb, staleHoldS } from './traffic.js';
import { descOf } from './sound.js';
import { seafloor } from './seafloor.js';
import { affiliation, placeAffiliation } from './contactIcons.js';
import { tell, say } from './notify.js';
import { sourcesOf, letterOf, classOf, vectorOf, recordOf } from './contactRecord.js';
import { sampleBtr, tracksRaw, bearingAt } from './btr.js';
import { gameState } from './persist.js';   // tell: the reply to a tap; say: a report that comes later (it opens the dialogue)

const sonarLastBrg = new Map();   // contact id -> its last bearing, for the 'contact lost' notice
export const SWEEP_DPS = 10, SWEEP_PAUSE_S = 2, SCAN_S = 10, SCAN_NM = 6, LOST_S = 300;   // owner, 2026-12-10: 5 minutes (data: sensing.stale_hold_s)
const SIZE_CLASS = ['small craft', 'small vessel', 'medium vessel', 'large vessel'];
const SIZE_NOISE = ['Light, high-pitched outboard whine', 'Small diesel, single screw', 'Medium diesel, steady three-blade beat', 'Heavy slow-turning screws, deep throb'];
const KIND_NOISE = { round: 'Very loud: a MAKO under way, a high whine and cavitation', decoy: 'Very loud noise maker: a rasping siren', cargo: 'Slow single screw, heavy thrum', tanker: 'Very slow single screw, deep low throb', trawler: 'Diesel engine with winch and net noise', yacht: 'Light screws, smooth engine', patrol: 'Twin high-speed screws', navy: 'Quiet twin screws, well silenced', research: 'Steady thrusters holding position', tender: 'Diesel with crane and pump noise', rig: 'Thrusters holding station', raider: 'Fast engines, high shaft rate', poacher: 'Diesel engine with winch and net noise' };
const INST = {   // noisy installations: how loud (like a ship's size factor), what they are, what they sound like
  mine: { loud: 1.2, label: 'Mining colony', noise: 'Heavy pumps and drilling, continuous' },
  platform: { loud: 1.0, label: 'Oil platform', noise: 'Compressors and a steady pump hum' },
  colony: { loud: 0.8, label: 'Seabed colony', noise: 'Machinery hum and the clank of hatches' },
};

/** The page's state. */
export const snr = () => (sim.s.snr = sim.s.snr || { src: 'ship', sel: null, sweep: null, scan: null });
const instState = new Map();   // poi id -> { scanUntil, scanFixUntil, named }
const mem = {};                // listener id -> Map(contact id -> contact), including contacts that have just faded
const since = new Map();       // contact id -> game time it was first heard (until it fades)
const iconOf = (aff, type) => ({ type, aff });

/** The listeners: the ship, then every AURA that is out and in contact. */
export function sources() {
  const s = sim.s, list = [{ id: 'ship', name: 'AQUA NOVA', lat: s.lat, lon: s.lon, heading: s.heading, ok: true }];
  for (const w of s.auras) if (!w.dead && !w.arrived && w.lat != null) list.push({ id: w.n, name: auraName(w).toUpperCase(), lat: w.lat, lon: w.lon, heading: w.heading == null ? s.heading : w.heading, ok: sim.auraLink(w).raw, w });
  return list;
}
export function source() { const st = snr(), l = sources(); const f = l.find((x) => x.id === st.src); if (f) return f; st.src = 'ship'; return l[0]; }
export function setSource(id) { const st = snr(); if (st.src === id) return; st.src = id; st.sweep = null; st.sel = null; st.scan = null; sim.touch(); }

// ---- track designations (owner, 2026-11-29; how real crews do it: docs/CONTACT_TRACKING.md section 6) ----
// Every new sonar contact gets the lowest Sierra number (S1, S2, ...) that no contact on the screen holds: a number comes free when its
// contact is dropped (owner, 2026-11-30: they had climbed past S170). A contact regained while its identity holds (identified, or a probable
// match) keeps its number if nobody else has taken it; one that comes back as a stranger is a new track. The track log keeps the last 40
// tracks; a reused number replaces the old track's entry.
// ONE track file for everyone (owner, 2026-12-03): the ship and every AURA share it, so a contact keeps its number whoever holds it. The letter
// says how we hold it now: S sonar only, O optical only (an AURA's camera, or our own eyes near the surface), M more than one kind of sensor
// (sonar and optical, or either with AIS). The number stays when the letter changes (S4 seen by Lantern's camera becomes M4).
// Inside, the file keys tracks by 'S' + number; the letter shown is worked out each time.
const TRACK_LOG = 40;
const tracks = () => { let t = gameState.getProperty('progress.tracks'); if (!t || !t.log) { t = { n: 0, cur: {}, log: {} }; gameState.updateProperty('progress.tracks', t); } return t; };
const lastLetter = new Map();   // contact id -> its letter when last held
/** S, O or M for a contact now (its last letter when nobody holds it). */
// The letter (owner, 2026-12-03; V and C split 2026-12-10, B-012): S sonar, V visual (the Aqua Nova's eyes), C camera (an AURA's), A AIS, E ESM (a radio carrier found by a comms scan: `v.esmUntil`), R radar
// (not built yet: `a.radar`), M two or more of them. The number stays the same when the letter changes.
const ESM_HOLD_S = 600;   // a found carrier counts as ESM held for 10 game minutes
export const esmHeld = (v) => (v.esmUntil || 0) > sim.s.clock;
export const sensorsOf = sourcesOf;   // (contactRecord.js: S sonar, V visual, C camera, A AIS, E ESM, R radar)
export function sensorLetter(id) {
  const a = String(id).startsWith('ship:') && traffic.active.find((x) => 'ship:' + x.v.id === id);
  const k = a ? sensorsOf(a) : [];
  if (k.length) { const L = letterOf(k); lastLetter.set(id, L); return L; }
  return lastLetter.get(id) || 'S';   // an installation is heard only: S
}
/** A comms scan found these ships' carriers (ESM): each counts as held for ESM_HOLD_S, with the bearing of the carrier. */
export function esmFound(vessels) { for (const v of vessels) v.esmUntil = sim.s.clock + ESM_HOLD_S; }
const shown = (id, d) => (d ? sensorLetter(id) + d.slice(1) : null);
export const desigOf = (id) => { const T = tracks(); return shown(id, (T.alias && T.alias[id]) || T.cur[id]); };   // a player's link (T-13) shows the older number
export const trackLog = () => Object.entries(tracks().log).map(([d, r]) => ({ d: tracks().cur[r.id] === d ? shown(r.id, d) : (r.L || 'S') + d.slice(1), ...r })).sort((a, b) => b.last - a.last);
// ---- the player's hands on the track file (owner backlog T-13) ----
// The player can LINK a current track to an older lost one ("S7 is S3 again"), SPLIT it back (or give a contact a fresh number), and MARK a contact hostile, friendly, unfriendly or neutral.
// The labels are the player's own: they can be wrong. A mark is drawn as the player's until an identification by a real source (sight, a camera, a screw, a scan, a sweep, AIS) says what she is:
// then the truth is shown, and Alex says so if the mark was wrong. A link between two tracks of different ships is shown until both are identified and found to differ, and is then undone.
const SIDES = ['hostile', 'friendly', 'unfriendly', 'neutral'];
const marks = () => { let m = gameState.getProperty('progress.marks'); if (!m) { m = {}; gameState.updateProperty('progress.marks', m); } return m; };
export const markOf = (id) => marks()[id] || null;
/** Mark a contact (id 'ship:...') hostile, friendly, unfriendly or neutral; null clears it. */
export function markContact(id, side) {
  const m = marks(); if (!side) delete m[id]; else if (SIDES.includes(side)) m[id] = { side, at: sim.s.clock, told: false }; else return false;
  gameState.updateProperty('progress.marks', m); sim.touch(); return true;
}
/** Link the live track `id` to an older track `oldDesig` that nothing holds now ('S3'). Returns { ok, same } (same: it really was the same ship, so the tracks are merged) or { ok: false, why }. */
export function linkTracks(id, oldDesig) {
  const T = tracks(), cur = T.cur[id], r = T.log[oldDesig]; if (!cur || !r) return { ok: false, why: 'unknown track' };
  const held = new Set(contactsFor('ship').filter((c) => c.id !== id).map((c) => T.cur[c.id]).filter(Boolean));
  if (held.has(oldDesig)) return { ok: false, why: 'that track is on the screen' };
  if (r.id === id) { T.cur[id] = oldDesig; const c = T.log[cur]; if (c && cur !== oldDesig) { r.last = Math.max(r.last, c.last); r.hist = (r.hist || []).concat(c.hist || []).slice(-12); delete T.log[cur]; } delete (T.alias || {})[id]; gameState.updateProperty('progress.tracks', T); sim.touch(); return { ok: true, same: true }; }
  (T.alias || (T.alias = {}))[id] = oldDesig; T.aliasOf = T.aliasOf || {}; T.aliasOf[id] = r.id; gameState.updateProperty('progress.tracks', T); sim.touch(); return { ok: true, same: false };
}
/** Undo a link, or give the contact a fresh track number. */
export function splitTrack(id) {
  const T = tracks(); if (T.alias && T.alias[id]) { delete T.alias[id]; if (T.aliasOf) delete T.aliasOf[id]; gameState.updateProperty('progress.tracks', T); sim.touch(); return { ok: true, undone: true }; }
  if (!T.cur[id]) return { ok: false };
  const taken = new Set(contactsFor('ship').filter((c) => c.id !== id).map((c) => T.cur[c.id]).filter(Boolean)); let n = 1; while (taken.has('S' + n) || (T.log['S' + n] && T.log['S' + n].id !== id)) n += 1;
  const old = T.cur[id], d = 'S' + n; T.n = Math.max(T.n || 0, n); T.cur[id] = d; T.log[d] = { id, first: sim.s.clock, last: sim.s.clock, brg: T.log[old] ? T.log[old].brg : 0, name: T.log[old] ? T.log[old].name : '', fix: false, tma: null, hist: [] };
  gameState.updateProperty('progress.tracks', T); sim.touch(); return { ok: true, undone: false, desig: d };
}
/** Each step: a mark meets the truth, and a link between different ships is found out. */
function checkPlayerLabels() {
  const m = marks(), T = tracks(), vs = allVessels();
  for (const [id, mk] of Object.entries(m)) {
    const v = vs.find((x) => 'ship:' + x.id === id); if (!v || !v.ident || !(v.identReal || !v.aisFake) || mk.told) continue;
    const truth = (declaredAs(v) || v).stance, side = truth === 'wary' ? 'unfriendly' : truth; mk.told = true; mk.truth = side; gameState.updateProperty('progress.marks', m);
    if (side !== mk.side) say('sensors', `Captain, ${desigOf(id)} is identified: ${(declaredAs(v) || v).name}, ${side}. You had her marked ${mk.side}.`, '', { notice: 'MARK CORRECTED' });
  }
  for (const [id, old] of Object.entries(T.alias || {})) {
    const v = vs.find((x) => 'ship:' + x.id === id), o = vs.find((x) => 'ship:' + x.id === (T.aliasOf || {})[id]); if (!v || !o) continue;
    if (v.ident && o.ident && v.id !== o.id) { delete T.alias[id]; delete T.aliasOf[id]; gameState.updateProperty('progress.tracks', T); say('sensors', `Captain, ${shown(id, T.cur[id])} is not ${old} after all: they are different ships. I have split them.`, '', { notice: 'TRACKS SPLIT' }); }
  }
}
/** What AURAs with no link hold on this contact, not yet sent: [{ by, name, kinds: ['cam', 'brg'], at }] (the newest time each was gathered). */
function storedFor(cid) {
  const vid = cid.slice(5), out = [];   // (returns null when nothing is held)
  for (const w of sim.s.auras) if (w.store) { const ks = Object.values(w.store).filter((r) => String(r.id) === vid); if (ks.length) out.push({ by: w.n, name: auraName(w), kinds: ks.map((r) => r.kind || 'cam'), at: Math.max(...ks.map((r) => r.at)) }); }
  return out.length ? out : null;
}
/** For the AURA no-link display: every AURA holding unsent data: [{ n, name, count, oldest, kinds }]. */
export const auraStores = () => sim.s.auras.filter((w) => w.store && Object.keys(w.store).length).map((w) => { const rs = Object.values(w.store); return { n: w.n, name: auraName(w), count: rs.length, oldest: Math.min(...rs.map((r) => r.at)), kinds: [...new Set(rs.map((r) => r.kind || 'cam'))] }; });
/** Facts only (owner B-083, 2026-12-20): how far off the track's last place is (from the record, never the true range) and how far our ears reach. Nothing about what she sounded like. */
const beyondText = (c, reachNm) => `BEYOND EAR RANGE: ${c.pos ? `LAST PLACE ${toward(sim.s, c.pos).nm.toFixed(0)} NM OFF, ` : ''}OUR EARS REACH ${reachNm.toFixed(0)} NM`;
/** Why a lost contact is lost: the crew know their own noise, their mast, their ear and the light. */
export function whyLost(c) {
  const s = sim.s; if (c.kind !== 'ship') return 'OUT OF RANGE';
  const src = (c.rec && c.rec.src) || [], a = traffic.active.find((x) => 'ship:' + x.v.id === c.id), by = c.by, aura = by !== 'ship' ? s.auras.find((w) => String(w.n) === String(by)) : null;
  if (aura && !sim.auraLink(aura).raw) return `${auraName(aura).toUpperCase()} OUT OF TOUCH`;
  if (src.includes('A') && !gates.ais()) return 'MAST DOWN: AIS LOST';
  if (src.includes('S') && !s.sonar) return 'OUR SONAR IS OFF';
  if (src.includes('S') && by === 'ship' && flowFactor(s.speed) < 0.8) return `OUR OWN NOISE: ${Math.round(s.speed)} KT`;
  if (src.includes('V') && eyeHeightM() <= 0) return 'NO VISUAL: MAST DOWN';
  if (src.includes('V') && lightFactor(s.clock) < 0.5) return 'TOO DARK TO SEE';
  { const e = envInfo(by), dd = a && a.v.det && a.v.det[by];   // the sea (T-06): the layer, the weather, the shipping
    if (e && dd && dd.d > dd.R) {
      const lis = by === 'ship' ? s.depth : aura ? auraDepthFor(aura) : s.depth, srcM = (a.v.depth || 0) > 1 ? a.v.depth : 5;
      if (acrossLayer(e, srcM, lis) && layerLossDb(e) >= 3) return lis > e.layerDepth ? `BELOW THE LAYER: ${e.layerDepth.toFixed(0)} M` : 'SHE IS BELOW THE LAYER';
      if (e.rain >= 2) return 'RAIN NOISE';
      if (e.douglas >= 4) return 'ROUGH SEA: NOISY';
      if (e.ship >= 0.7) return 'SHIPPING NOISE';
    } }
  const d = a && a.v.det && a.v.det[by]; if (d && d.d > d.R) return beyondText(c, d.R);
  if (!a) { const v = allVessels().find((x) => 'ship:' + x.id === c.id); if (v) { const nm = toward(s, posAt(v, s.clock)).nm, ear = sonarNm(s) * 1.2; if (nm > ear) return beyondText(c, ear); } }   // out of the bubble altogether
  return 'FADED: SIGNAL TOO WEAK';
}
function assignTrack(id, c, held = []) {
  const T = tracks(), had = T.cur[id];
  const taken = new Set(held.filter((x) => x !== id).map((x) => T.cur[x]).filter(Boolean));
  if (had && !taken.has(had) && (c.kind === 'inst' || (c.ref && (c.ref.ident || c.ref.prob)))) return { d: had, regained: true };
  let n = 1; while (taken.has('S' + n)) n += 1;
  T.n = Math.max(T.n || 0, n); const d = 'S' + n; T.cur[id] = d;
  for (const k of Object.keys(T.cur)) if (k !== id && T.cur[k] === d) delete T.cur[k];   // the old holder of a reused number lets go of it
  T.log[d] = { id, first: sim.s.clock, last: sim.s.clock, brg: c.bearing, name: c.name, fix: !!(c.pos && !c.pos.tma), tma: null, hist: [] };
  const keys = Object.keys(T.log); if (keys.length > TRACK_LOG) { keys.sort((a, b) => T.log[a].last - T.log[b].last); for (const k of keys.slice(0, keys.length - TRACK_LOG)) delete T.log[k]; }
  gameState.updateProperty('progress.tracks', T); return { d, regained: false };
}
let trackSaved = 0;
function noteTrack(id, c) {   // keep a heard track's file up to date (a bearing every minute for its history)
  const T = tracks(), d = T.cur[id], r = d && T.log[d]; if (!r) return;
  r.last = sim.s.clock; r.brg = Math.round(c.bearing); r.name = c.name; r.L = sensorLetter(id); r.fix = r.fix || !!(c.pos && !c.pos.tma); if (c.pos && c.pos.tma) r.tma = Math.round(c.pos.tma * 100);
  if (!r.hist.length || sim.s.clock - r.hist[r.hist.length - 1][0] >= 60) { r.hist.push([Math.round(sim.s.clock), Math.round(c.bearing)]); if (r.hist.length > 12) r.hist.shift(); }
  if (Date.now() - trackSaved > 3000) { trackSaved = Date.now(); gameState.updateProperty('progress.tracks', T); }
}

// ---- a vector from successive fixes (owner, 2026-12-10, B-012: "does a contact have a vector line? when?") ----
// A fix from bearings gives a place, not a course. Fixes a few minutes apart do: the average of the first few and of the last few, once the contact has moved a good deal more than the fixes' error.
const fixHist = new Map();   // contact id -> [[t, lat, lon, err], ...] (a fix every 10 s, the last 15 minutes)
const FIX_MIN_SPAN_S = 180, FIX_MIN_MOVE = 2.5;   // at least 3 minutes of fixes, and the move at least 2.5 x the mean error
function noteFix(id, pos, now) {
  let h = fixHist.get(id); if (!h || now - h[h.length - 1][0] > 300 || now < h[h.length - 1][0]) { h = []; fixHist.set(id, h); }
  if (h.length && now - h[h.length - 1][0] < 10) return; h.push([now, pos.lat, pos.lon, pos.err]); while (h.length && now - h[0][0] > 900) h.shift();
}
/** { hdg, kt } from the track of fixes, or null. */
function trackOf(id) {
  const h = fixHist.get(id); if (!h || h.length < 4 || h[h.length - 1][0] - h[0][0] < FIX_MIN_SPAN_S) return null;
  const avg = (r) => r.reduce((m, q) => [m[0] + q[0] / r.length, m[1] + q[1] / r.length, m[2] + q[2] / r.length, m[3] + q[3] / r.length], [0, 0, 0, 0]);
  const n = Math.min(3, h.length >> 1), a = avg(h.slice(0, n)), b = avg(h.slice(-n)), k = Math.cos((b[1] * Math.PI) / 180), dy = (b[1] - a[1]) * 60, dx = (b[2] - a[2]) * 60 * k, move = Math.hypot(dx, dy), dt = b[0] - a[0];
  if (dt < FIX_MIN_SPAN_S / 2 || move < FIX_MIN_MOVE * ((a[3] + b[3]) / 2)) return null;
  return { hdg: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360, kt: (move / dt) * 3600 };
}

// ---- Target Motion Analysis (owner, 2026-11-29) ----
// A bearing-only contact heard by the ship gains a range estimate. Bearings alone cannot give a range while both ships hold course; it comes from
// the ship's own movement ACROSS the line of bearing (a manoeuvre, or a long steady leg) and from time. The solution quality q (0 to 0.95) grows with
// that cross-bearing baseline compared with the range, and with time held. From q 0.5 a position is shown along the bearing at the estimated range,
// with an error ring; the estimate's error (a fixed bias per contact, shrinking as q grows) narrows to the truth. Course and speed follow from q 0.8.
// A game model of the real thing: the geometry (time and cross-bearing movement) drives it, not a full least-squares fit.
const tmaS = new Map();   // contact id -> { t0, base, lat, lon, seed, seed2, said, q, nm }
const hashSeed = (id, k) => { let h = 2166136261 ^ k; for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h >>> 0) % 2001) / 1000 - 1; };   // -1..1, fixed per contact
export const TMA_SHOW = 0.5, TMA_COURSE = 0.8, TMA_TURN_DEG = 20, TMA_SPEED_FRAC = 0.3;   // the solution breaks when the target turns more than 20 degrees or changes speed by 30 percent
function tmaFix(id, brg, trueNm, trueHdg, trueKt, src = null, sig = 1, key = id) {
  const s = sim.s, now = s.clock, at = src || s; let st = tmaS.get(key);
  if (!st || now - st.lastT > 300) { st = { t0: now, base: 0, lat: at.lat, lon: at.lon, lastT: now, seed: hashSeed(id, 1), seed2: hashSeed(id, 2), said: false, q: 0, nm: null, hdg0: trueHdg, kt0: trueKt, turns: 0 }; tmaS.set(key, st); }   // lost for 5 minutes: start again
  // T-03 (owner backlog): TMA assumes a steady course and speed. When the target turns or changes speed the solution breaks: most of what was built is lost and it starts to build again.
  if (trueHdg != null && st.hdg0 != null && (Math.abs(((trueHdg - st.hdg0 + 540) % 360) - 180) > TMA_TURN_DEG || Math.abs(trueKt - st.kt0) > TMA_SPEED_FRAC * Math.max(st.kt0, 1))) {
    st.base *= 0.25; st.t0 = now - (now - st.t0) * 0.25; st.hdg0 = trueHdg; st.kt0 = trueKt; st.turns += 1; st.said = false; st.brokenAt = now; sim.emit('tma-broken', { id, desig: desigOf(id) });
  }
  const k = Math.cos((at.lat * Math.PI) / 180), dy = (at.lat - st.lat) * 60, dx = (at.lon - st.lon) * 60 * k, b = (brg * Math.PI) / 180;
  st.base += Math.abs(dx * Math.cos(b) - dy * Math.sin(b)); st.lat = at.lat; st.lon = at.lon; st.lastT = now;   // the listener's own movement across the line of bearing
  const geo = 1 - Math.exp(-st.base / Math.max(0.5, 0.25 * trueNm)), time = Math.min(1, (now - st.t0) / 600);   // a manoeuvre of a quarter of the range does most of it; ten minutes on one leg helps a little
  st.q = Math.min(0.95, Math.max(geo, 0.35 * time) * (0.5 + 0.5 * Math.min(1, (now - st.t0) / 120)) * (0.5 + 0.5 * Math.max(0, Math.min(1, sig))));   // a weak signal slows it
  if (st.q < TMA_SHOW) { st.nm = null; st.last = null; return null; }
  const nm = Math.max(0.2, trueNm * (1 + 0.6 * st.seed * (1 - st.q) * (2 - Math.max(0, Math.min(1, sig))) / (1 - TMA_SHOW)));
  st.nm = nm;
  if (!st.said) { st.said = true; sim.emit('tma-solution', { id, desig: desigOf(id), nm, brg }); }
  return st.last = { at: now, pos: { lat: at.lat + (nm * Math.cos(b)) / 60, lon: at.lon + (nm * Math.sin(b)) / (60 * k), err: Math.max(0.15, nm * 0.5 * (1 - st.q)), tma: st.q,
    hdg: st.q >= TMA_COURSE && trueHdg != null ? (trueHdg + st.seed2 * 90 * (1 - st.q) + 360) % 360 : null, kt: st.q >= TMA_COURSE ? trueKt * (1 + 0.4 * st.seed2 * (1 - st.q)) : null } }.pos;   // (remembered in st.last, for the shared record)
}
/** The TMA solution for a contact: { q, nm } (nm null until there is one), or null if none started. */
/** The page-independent pieces of the shared record (B-012): the TMA estimate and the track from fixes, for the NAV chart (traffic.js chartShips). */
const installHooks = () => { if (traffic.tmaOf) return; traffic.tmaOf = (id) => { let best = null; for (const [k, st] of tmaS) if (k.startsWith(id + '|') && st.last && sim.s.clock - st.last.at <= 2 && (!best || st.q > best.q)) best = st; return best ? best.last.pos : null; }; traffic.trackOf = (id) => trackOf(id); traffic.anchorOf = (v, pos, lost) => anchored('ship:' + v.id, { kind: 'ship', ref: v, man: false }, lost, pos); traffic.storedOf = (id) => storedFor(id); traffic.shipBearingAt = (vid, t) => bearingAt('ship', vid, t); };   // (in step(), not at load: sonar.js and traffic.js import each other)
export const tmaFor = (id) => { let best = null; for (const [k, st] of tmaS) if ((k === id || k.startsWith(id + '|')) && (!best || st.q > best.q)) best = st; return best ? { q: best.q, nm: best.nm } : null; };

// ---- the contacts ----
/** What the ship knows about a contact's depth (owner, 2026-12-03). Not the true depth: a class and how well it is known.
 *  surface: a ship known to be one (identified, or AIS); sub: an identified submarine, its depth to about 30 m; seabed: a structure on the floor; unknown: a contact that has not been classified (surface ship, submarine or structure: 300 m). */
export const DEPTH_ERR = { surface: 0, seabed: 0, sub: 30, unknown: 300 };
export function depthText(c) {
  const k = c.dclass; if (k === 'surface') return 'SURFACE'; if (k === 'seabed') return 'SEABED'; if (k === 'sub') return `~${Math.round(c.ref.depth / 10) * 10} M`; return 'UNKNOWN';
}

/** What the sound is, in ONE line that agrees with everything else the record says (owner B-045, 2026-12-13): a natural sound is described as that sound (never as a screw or a winch), a ship taken for another sort of ship is
 *  described as the sort she is taken for, an identified one as her own kind (or the kind her AIS declares while that is all we have), and a contact nobody has classed by its size class. */
export function soundNote(v) {
  const d = declaredAs(v), kind = d ? d.kind : v.kind;
  if (v.falseContact) return v.ident || (v.natureP || 0) >= 0.25 ? descOf(v) || 'A natural sound: no screw, no engine' : 'An unclear low sound: no screw, no engine';
  if (!v.ident && v.misAs && KIND_NOISE[v.misAs]) return KIND_NOISE[v.misAs];
  if (v.ident) return KIND_NOISE[kind] || descOf({ kind }) || SIZE_NOISE[v.size];
  return SIZE_NOISE[v.size];
}
function shipContact(a, src, line) {
  const v = a.v, s = sim.s, ident = v.ident, prob = !ident && v.prob, kt = traffic.disabled.has(v.id) ? 0 : v.dyn ? (v.vNow != null ? v.vNow : v.kt * 1.2) : v.kt, D = (ident && declaredAs(v)) || v;   // D: who she says she is (T-10: a spoofed AIS), else who she is
  const pos = a.pos || (!a.ais ? tmaFix('ship:' + v.id, line.brg, toward(src, a).nm, a.hdg, kt, src, line.sig != null ? line.sig : 1, 'ship:' + v.id + '|' + src.id) : null), range = pos ? toward(src, pos).nm : null;   // no fix: the ship's TMA estimate, once it has one
  const cls = classOf(v), id = 'ship:' + v.id;
  const cand = a.cand || pos;   // an unconfirmed crossing still builds the track of fixes (movement over time resolves it)
  if (cand && !cand.tma && !a.ais && cand.err > 0.05 && src.id === 'ship') noteFix(id, cand, s.clock);   // successive fixes make a track (a vector from fixes)
  return {
    id: 'ship:' + v.id, kind: 'ship', ref: v, from: { lat: src.lat, lon: src.lon }, by: String(src.id), byName: src.name, icon: iconOf(cls.aff, cls.type), rec: recordOf({ ...a, pos }, trackOf(id), lastLetter.get(id)), bearing: line.brg, sig: line.sig != null ? line.sig : a.sig != null ? a.sig : 1, range, pos, ident,
    name: ident ? D.name : v.probText ? v.probText : prob ? probName(v) : 'Unidentified contact', prob: prob || 0, onFile: onFile(v), mismatch: !!v.aisMismatch && !v.identReal, type: ident ? (v.falseContact ? 'Natural sound' : D.label) : `Unclassified contact (${SIZE_CLASS[v.size]})`, side: ident ? (D.stance === 'hostile' ? 'Hostile' : D.stance === 'wary' ? 'Unfriendly' : D.stance === 'friendly' ? 'Friendly' : 'Neutral') + ' · ' + D.factionName : 'Unknown',
    depth: ident ? (v.sub ? `~${Math.round(v.depth / 10) * 10} m` : 'Surface') : 'Unknown', dclass: ident ? (v.sub ? 'sub' : 'surface') : 'unknown', derr: DEPTH_ERR[ident ? (v.sub ? 'sub' : 'surface') : 'unknown'], speed: ident ? `${kt.toFixed(1)} kt` : `~${Math.round(kt / 2) * 2} kt`, course: pos && pos.hdg != null ? Math.round(pos.hdg) : null,
    notes: [soundNote(v), ...(onFile(v) && !ident ? ['Signature on file: a sweep reaches 12 nm'] : [])], hostile: ident && v.stance === 'hostile', scanned: v.scanFixUntil > s.clock, size: v.size, man: !!a.man,
  };
}
function instContact(e, src, line) {
  const p = e.p, k = INST[p.kind], st = instState.get(p.id) || {}, named = !!e.pos || st.named, depth = e.pos ? seafloor.depthAt(e.pos.lat, e.pos.lon) : null;
  return {
    id: 'inst:' + p.id, kind: 'inst', ref: p, from: { lat: src.lat, lon: src.lon }, by: String(src.id), byName: src.name, icon: iconOf(named ? placeAffiliation(p) : 'unknown', 'installation'), bearing: line.brg, range: e.pos ? toward(src, e.pos).nm : null, pos: e.pos, ident: named,
    name: named ? p.name : 'Unidentified machinery', type: named ? k.label : 'Fixed noise source', side: named ? (p.stance ? p.stance[0].toUpperCase() + p.stance.slice(1) : 'Neutral') : 'Unknown',
    depth: !named ? 'Unknown' : p.kind === 'platform' ? 'Surface' : depth == null ? 'Seabed' : `${Math.round(depth)} m · seabed`, dclass: !named ? 'unknown' : p.kind === 'platform' ? 'surface' : 'seabed', derr: !named ? DEPTH_ERR.unknown : 0, speed: '0 kt', course: null, notes: [k.noise], hostile: false, scanned: st.scanFixUntil > sim.s.clock, size: 3,
  };
}


/** Owner B-044 (2026-12-13): a track that had a real fix (AIS, a camera, a scan, sight) and then falls to a bearing or a rough TMA estimate does not jump to the estimate. Its last fix is carried forward on its course and speed
 *  (dead reckoning, the most probable place); the error ring grows with time (and `worst` is the outer limit if she turned to flank at once). The estimate is used only when it is better than that. The identity stays with the track. */
const anchors = new Map();
function anchored(cid, c, lost, pos) {
  if (c.kind !== 'ship' || !c.ref) return pos;
  const now = sim.s.clock, an = anchors.get(cid);
  if (pos && !lost && pos.tma == null && !pos.stale && (pos.err == null || pos.err <= 0.1)) { anchors.set(cid, { lat: pos.lat, lon: pos.lon, hdg: pos.hdg != null ? pos.hdg : null, err: pos.err || 0, at: now, man: !!c.man }); return pos; }
  if (!an) return pos;
  if (now - an.at > staleHoldS(c.ref)) { anchors.delete(cid); return pos; }
  if (lost || (pos && pos.tma == null && pos.err <= 0.1)) return pos;   // (a lost track already carries forward its own last place)
  const dr = stalePos({ lat: an.lat, lon: an.lon, err: an.err, hdg: an.hdg }, c.ref, now - an.at, an.man);
  return !pos || dr.err <= pos.err ? dr : pos;
}
/** Everything the page shows with listener 'id' as the map centre: what ANY listener hears or just heard (the ship and every AURA in contact), nearest first
 *  (range where it is known, else the newest). A contact with a fix is placed from the centre. One with only bearings keeps the bearing of the listener that heard it
 *  (`remote`, from `from`), the centre's own if it hears it too. */
export function contactsFor(id) {
  const s = sim.s, list = sources(), src = list.find((x) => String(x.id) === String(id)) || list[0], mine = String(src.id), best = new Map(), heardBy = new Map();
  for (const [lid, m] of Object.entries(mem)) for (const [cid, c] of m) {
    const live = s.clock - c.last <= 1;
    if (live) { if (!heardBy.has(cid)) heardBy.set(cid, []); heardBy.get(cid).push(c.byName); }
    const rank = (live ? 8 : 0) + (c.pos ? 4 : 0) + (lid === mine ? 2 : 0), cur = best.get(cid);   // a place beats a bearing among entries that are not live (a late AURA fix over the ship's old bearing)
    if (!cur || rank > cur.rank || (rank === cur.rank && c.last > cur.c.last)) best.set(cid, { c, rank, lid, live: rank >= 8 });
  }
  const out = [], act = new Map(traffic.active.map((x) => ['ship:' + x.v.id, x]));
  for (const [cid, { c, rank, lid, live: liveNow }] of best) {
    const lost = !liveNow, tr = !lost && c.kind === 'ship' ? act.get(cid) : null, pos = anchored(cid, c, lost, lost && c.kind === 'ship' ? stalePos(c.pos, c.ref, s.clock - c.last, c.man) : tr && tr.pos ? tr.pos : c.pos), t = pos ? toward(src, pos) : null;   // a lost ship keeps its last place and the error grows (B-007)   // a live contact's place is the traffic entry's: one place on every page
    const live2 = c.kind === 'ship' ? classOf(c.ref) : null, icon = live2 ? iconOf(live2.aff, live2.type) : c.icon;   // the identity is the track's, as it is now (not as it was when the contact was last heard): one icon on every page
    const rec = c.rec ? { ...c.rec, ident: live2 ? live2.ident : c.rec.ident, icon: { type: icon.type, aff: icon.aff, faint: lost || (!!pos && !c.ais && pos.err > 0.05 && !(c.rec.src || []).includes('A')) }, pos: pos ? { lat: pos.lat, lon: pos.lon, err: pos.err } : null, fix: !pos ? 'bearing' : pos.tma != null ? 'tma' : 'fix', stale: lost, ageS: lost ? s.clock - c.last : 0, vec: pos && pos.hdg != null ? vectorOf({ v: c.ref }, pos) : c.rec.vec } : undefined;
    const mk = c.kind === 'ship' ? markOf(cid) : null, marked = mk && !(live2 && live2.ident && (c.ref.identReal || !c.ref.aisFake)), why = lost ? whyLost(c) : null;
    if (marked && icon.type === 'unknown') { icon.aff = mk.side; icon.marked = true; if (rec) { rec.icon = { ...rec.icon, aff: mk.side, marked: true }; } }   // the player's own label, until a real source says what she is
    const stored = (c.kind === 'ship' && storedFor(cid)) || null, delivered = c.report ? { by: c.report.by, at: c.report.at, delayS: c.report.delayS } : null;
    if (rec) { const hi = c.kind === 'ship' && sim.helperInfo ? sim.helperInfo() : null; rec.assist = hi && String(hi.id) === String(c.ref.id) ? { phase: hi.phase, etaS: hi.etaS, until: hi.until } : null; }   // our helper ship (a distress call): NAV tags it
    if (rec) { rec.alive = c.kind !== 'ship' || !(traffic.sunk && traffic.sunk.has(c.ref.id)); rec.disabled = c.kind === 'ship' && traffic.disabled.has(c.ref.id); rec.sound = c.kind === 'ship' ? soundNote(c.ref) : null; rec.stored = stored; rec.delivered = delivered; rec.late = delivered ? delivered.delayS : 0; }
    if (rec) { rec.mark = mk ? { side: mk.side, player: !!marked, truth: !marked && mk.truth ? mk.truth : null, right: !marked && mk.truth ? mk.truth === mk.side : null } : null; rec.why = why; }
    const beyondEar = !!why && why.startsWith('BEYOND EAR RANGE'); if (beyondEar) { if (rec) rec.sound = null; }   // beyond the acoustic range there is no sound or type description at all (B-083)
    out.push({ ...c, notes: beyondEar ? [] : c.notes, icon, mark: rec && rec.mark, why, stored, delivered, late: delivered ? delivered.delayS : 0, rec, letter: c.kind === 'ship' ? sensorLetter(cid) : 'S', pos, desig: desigOf(cid), bearing: t ? t.brg : c.bearing, range: t ? t.nm : null, remote: !c.pos && lid !== mine, lost, heardBy: heardBy.get(cid) || [], age: s.clock - (since.get(cid) || c.last), inv: sim.trailing(c.kind, c.ref.id).map(auraName) });
  }
  out.sort((a, b) => (a.range != null && b.range != null ? a.range - b.range : a.range != null ? -1 : b.range != null ? 1 : a.age - b.age));
  return out;
}
/** What the SNR page lists (owner, B-012): contacts the sonar hears (S), or that several sources have when sonar is one of them (M). AIS-only, sight-only and ESM-only contacts are not on it (they are on NAV and TAC). */
export const sonarContacts = (id) => contactsFor(id).filter((c) => (c.rec ? c.rec.hasSonar : c.sonar));   // the record's `hasSonar` (contactRecord.js); installations have no record and count as sonar
export const selected = () => { const st = snr(); return st.sel ? sonarContacts(st.src).find((c) => c.id === st.sel) || null : null; };
/** The unconfirmed fixes (owner, 2026-12-10, ghost fixes): crossings of lines from different listeners that could be a contact or a false intersection. The game never says which; each is drawn faint
 *  and unconfirmed, and is not a contact (it cannot be picked or sent to). Records like a contact's `rec`: { id, kind: 'unconfirmed', unconfirmed: true, icon: { type: 'unknown', aff: 'unknown', faint: true }, fix: 'unconfirmed', pos, vec: null, src: ['S'], letter: 'S', hasSonar: true, sig, by: [listener ids] }. */
export const ghostsFor = () => (traffic.ghosts || []).map((g) => ({ id: g.id, kind: 'unconfirmed', unconfirmed: true, icon: { type: 'unknown', aff: 'unknown', faint: true }, fix: 'unconfirmed', pos: { lat: g.lat, lon: g.lon, err: g.err }, vec: null, src: ['S'], letter: 'S', hasSonar: true, ident: false, prob: 0, sig: g.sig, by: g.by, stale: false, ageS: 0 }));
/** Bearing history per track for the waterfall overlay: [{ id, desig, letter, samples: [[t, brg, sig], ...] }] for the listener (one sample every BTR.dt game seconds, the last BTR.histN). */
export const btrTracks = (listenerId) => tracksRaw(listenerId).map((x) => ({ id: 'ship:' + x.vid, desig: desigOf('ship:' + x.vid), letter: sensorLetter('ship:' + x.vid), samples: x.samples }));
export { btrRows, lofarRow, lofarRows, tonalsHeard, BTR } from './btr.js';
/** ONE selection for the Sensors pages (owner B-101): the sonar display, the waterfall, the scope target (sim.s.selContact) and TAC follow it. Selecting the picked contact again clears it. */
export function select(id) { const st = snr(), was = st.sel; st.sel = was === id ? null : id; if (st.sel) sim.s.selContact = st.sel; else if (sim.s.selContact === was) sim.s.selContact = null; if (sim.tacFollow) sim.tacFollow(st.sel, was); sim.touch(); return st.sel; }
/** TAC picked (or cleared) a contact: the Sensors pages and the scope target follow. */
export function selectFromTac(id, was) { const st = snr(); if (id) { st.sel = id; sim.s.selContact = id; } else { if (st.sel === was) st.sel = null; if (sim.s.selContact === was) sim.s.selContact = null; } }

// ---- sending an AURA ----
/** Is there an AURA that can be sent (the chosen source if it is an AURA, else a free one in formation), or one already on this contact? */
export function canInvestigate() {
  const c = selected(); if (!c || c.lost) return false;
  if (c.inv.length) return true;
  const st = snr(), w = sim.s.auras.filter((q) => !q.dead && !q.arrived);
  return st.src !== 'ship' ? w.some((q) => q.n === st.src && q.mode !== 'recall') : w.some((q) => q.mode === 'escort');
}
/** The Investigate button: send an AURA to the picked contact, or, if one is on it, release it back to formation. */
export function toggleInvestigate() {
  const st = snr(), c = selected(); if (!c) return;
  const on = sim.trailing(c.kind, c.ref.id);
  if (on.length) { for (const w of on) sim.orderAura(w.n, 'escort'); tell('sensors', `${on.map(auraName).join(' and ')} released from the contact and back in formation, Captain.`); return; }
  const w = sim.trailAura({ kind: c.kind, id: c.ref.id }, st.src === 'ship' ? 0 : st.src);
  tell('sensors', w ? `${auraName(w)} is going to investigate, Captain. It will close to a mile and stay with the contact until you release it.` : 'No AURA is free to send, Captain.', w ? '' : 'error');
}

// ---- the sweep and the scan ----
export function sweeping() { return !!snr().sweep; }
// A full sweep (owner, 2026-11-27: a mapping sweep with the ship's survey sensors, not the sonar) turns once round (360 / SWEEP_DPS = 36 s).
// While it runs it draws a lot of power (sim.js) and the chart is filled in out to MAP_SWEEP_NM as one pulse radiates out (owner, 2026-11-30), as the beam turns (seafloor.markWedge). Hearing ships is the sonar's job.
export function startMapSweep() { const st = snr(), src = source(); if (!src.ok) return false; if (src.id === 'ship') { if (!sim.s.sonar) return false; sim.emit('map-sweep', {}); }   // the full map sweep is loud: everyone near hears it (traffic.js)
  seafloor.forget('sweep'); st.sweep = { src: src.id, az: 0, t: sim.s.clock, pause: 0, seen: new Set(), found: 0 }; sim.s.sweepUntil = sim.s.clock + 360 / SWEEP_DPS + 60; sim.emit('sonar-sweep', {}); sim.touch(); return true; }
export function stopSweep() { snr().sweep = null; sim.s.sweepUntil = sim.s.clock; sim.touch(); }
export function canScan() { const c = selected(); return !!c && !c.lost && !snr().scan; }
export function startScan() {
  const st = snr(), c = selected(); if (!c || c.lost || st.scan) return false;
  const until = sim.s.clock + SCAN_S; st.scan = { id: c.id, src: st.src, until };
  if (c.kind === 'ship') c.ref.scanUntil = until; else instState.set(c.ref.id, { ...(instState.get(c.ref.id) || {}), scanUntil: until });
  sim.touch(); return true;
}
function finishScan(sc, now) {
  const st = snr(); st.scan = null;
  const c = contactsFor(sc.src).find((x) => x.id === sc.id), ls = listener(sc.src); if (!c || !ls) return;
  const real = c.kind === 'ship' ? traffic.active.find((a) => a.v === c.ref) : { lat: c.ref.lat, lon: c.ref.lon };
  const nm = real ? toward(ls, real).nm : 99;
  if (nm <= (c.onFile ? traffic.cfg.sensing.sweep_nm_known : SCAN_NM)) {   // a signature on file is recognised further out
    if (c.kind === 'ship') { c.ref.scanFixUntil = now + 180; c.ref.ident = true; } else instState.set(c.ref.id, { ...(instState.get(c.ref.id) || {}), scanFixUntil: now + 180, named: true });
    say('sensors', `Scan complete, Captain. Contact bearing ${String(Math.round(c.bearing)).padStart(3, '0')}, range ${nm.toFixed(1)} miles. Fix and identity updated.`);
  } else say('sensors', `Scan complete, Captain. That contact is too far for more detail. Closer than ${SCAN_NM} miles${haveAuras() ? ', or from an AURA that is nearer' : ''}.`);
}
const listener = (id) => sources().find((x) => x.id === id);
/** Is bearing b inside the sweep step from a0 up to a1 (a1 may pass 360)? */
const inArc = (b, a0, a1) => { const x = (((b - a0) % 360) + 360) % 360; return x > 0 && x <= a1 - a0; };

// ---- what an AURA kept while it had no link (owner, 2026-12-10, B-010) ----
// The link used is the game's AURA link (`sim.auraLink(w).ok`: the control link inside AURA_LINK_NM or through a relay, or LPI, or the AURA surfaced and the ship at periscope depth).
// Without it the AURA keeps everything it collects (camera sightings, sonar bearings) with the time it was made (traffic.js `w.store`). When the link is back the reports arrive: the identity carries over, the position
// is a fix from THEN, carried forward by dead reckoning, and is dropped if the track has newer data or the report is older than the stale memory. Each contact carries `report`
// ({ by, at, delayS }) so the page can say how old it is.
function deliverStores(list, now) {
  for (const w of sim.s.auras) {
    if (!w.store || w.dead || w.arrived || !sim.auraLink(w).ok) continue;
    const recs = Object.values(w.store).sort((a, b) => a.at - b.at); w.store = null; const src = list.find((x) => String(x.id) === String(w.n));  // (oldest first, so an older report of a ship does not override a newer one)
    for (const rec of recs) {
      const res = deliverReport(w, rec); if (!res) continue;
      const id = 'ship:' + rec.id; let desig = desigOf(id);
      if (res.a && src) {
        const line = res.kind === 'brg' ? { src: w.n, from: rec.from, brg: rec.brg, sig: rec.sig } : { src: w.n, from: { lat: w.lat, lon: w.lon }, brg: res.a.brg, sig: 1 };
        if (!mem[w.n]) mem[w.n] = new Map();
        const c = { ...shipContact(res.a, src, line), last: rec.at, report: res.a.report };
        const had = Object.values(mem).some((m) => m.has(id));
        mem[w.n].set(id, c);
        if (!desig) { const t = assignTrack(id, c, [...Object.values(mem).flatMap((m) => [...m.keys()])]); desig = shown(id, t.d); }
        if (!had) sim.emit('sonar-contact', { id, brg: c.bearing, desig, regained: false, delayS: res.delayS });
      }
      sim.emit('aura-report', { aura: w, id, desig, name: rec.name, delayS: res.delayS, applied: res.applied, kind: rec.kind || 'cam' });
    }
  }
}

// ---- every step ----
function step() {
  const s = sim.s, st = snr(), now = s.clock, sn = traffic.cfg && traffic.cfg.sensing; if (!sn || !traffic.ready) return;
  installHooks();
  const list = sources(), heard = new Set();
  deliverStores(list, now); checkPlayerLabels();
  // noisy installations: ears from each listener, and a fix when two bearings cross
  const insts = [], instSamples = new Map();
  for (const p of s.pois) {
    const k = INST[p.kind]; if (!k) continue;
    const ss = instState.get(p.id) || {}, ears = [];
    for (const L of list) {
      if (!L.ok) continue;
      const t = toward(L, p), reach = (L.id === 'ship' ? sonarNm(s) : sn.aura_sonar_nm) * k.loud * snrGain(L.id, ss.scanUntil) * (traffic.mask ? traffic.mask(L) : 1);
      (instSamples.get(String(L.id)) || instSamples.set(String(L.id), []).get(String(L.id))).push({ brg: (t.brg + 0.6 * Math.sin(now / 41 + p.id) + 360) % 360, snr: reach > 0 && t.nm > 0 ? 30 * Math.log10(reach / t.nm) : -99, kind: p.kind });   // for the waterfall (btr.js)
      if (t.nm <= reach) ears.push({ src: L.id, from: { lat: L.lat, lon: L.lon }, brg: (t.brg + 0.6 * Math.sin(now / 41 + p.id)) % 360 });
    }
    if (ears.length) { const fix = ss.scanFixUntil > now ? { lat: p.lat, lon: p.lon, err: 0.1 } : triangulate(ears); insts.push({ p, ears, pos: fix }); }
  }
  const lastBrg = sonarLastBrg;
  sampleBtr(now, list.filter((x) => x.ok), traffic.active, instSamples);   // the waterfall's rows (btr.js)
  const before = new Set(Object.values(mem).flatMap((m) => [...m.keys()]));   // for the new-contact and contact-lost blips (app.js)
  for (const L of list) {
    if (!mem[L.id]) mem[L.id] = new Map();
    const m = mem[L.id];
    if (L.ok) {
      for (const a of traffic.active) { const line = a.lines.find((l) => l.src === L.id) || (String(a.opt) === String(L.id) || String(a.aisBy) === String(L.id) || (L.id === 'ship' && (a.ais || esmHeld(a.v) || a.radar)) ? { src: L.id, from: { lat: L.lat, lon: L.lon }, brg: toward(L, a).brg } : null); if (line) {   /* heard, or seen by this listener's camera or eyes, or held by the ship's AIS, ESM or radar */ m.set('ship:' + a.v.id, { ...shipContact(a, L, line), sonar: a.lines.some((l) => l.src === L.id), ais: !!a.ais, last: now }); heard.add('ship:' + a.v.id); } }
      for (const e of insts) { const line = e.ears.find((l) => l.src === L.id); if (line) { m.set('inst:' + e.p.id, { ...instContact(e, L, line), sonar: true, last: now }); heard.add('inst:' + e.p.id); } }
    }
    for (const [id, c] of m) if (now - c.last > staleHoldS(c.ref)) m.delete(id);
  }
  for (const id of [...since.keys()]) if (!heard.has(id)) since.delete(id);
  for (const id of heard) if (!since.has(id)) since.set(id, now);
  for (const id of Object.keys(mem)) if (!list.some((x) => String(x.id) === id)) delete mem[id];   // an AURA that is gone
  const after = new Set(Object.values(mem).flatMap((m) => [...m.keys()]));
  const brgOf = (id) => { for (const m of Object.values(mem)) { const c = m.get(id), b = c && (c.bearing ?? c.brg); if (b != null) return b; } return lastBrg.get(id); };
  const cOf = (id) => { for (const m of Object.values(mem)) { const c = m.get(id); if (c) return c; } return null; };
  for (const id of after) if (!before.has(id)) { const c = cOf(id), t = c ? assignTrack(id, c, [...after]) : { d: null }; sim.emit('sonar-contact', { id, brg: brgOf(id), desig: shown(id, t.d), regained: t.regained }); }
  for (const id of heard) { const c = cOf(id); if (c) noteTrack(id, c); }
  for (const id of before) if (!after.has(id)) sim.emit('sonar-lost', { id, brg: lastBrg.get(id), desig: desigOf(id) });
  lastBrg.clear(); for (const m of Object.values(mem)) for (const [id, c] of m) { const b = c.bearing ?? c.brg; if (b != null) lastBrg.set(id, b); }   // a lost contact's last bearing
  const cur = list.find((x) => x.id === st.src);
  if (!cur || !cur.ok) { if (!cur) st.src = 'ship'; if (st.sweep) st.sweep = null; }
  if (st.sel && !contactsFor(st.src).some((c) => c.id === st.sel)) st.sel = null;
  // the sweep
  let sw = st.sweep;
  if (sw) {
    let t = now - sw.t; sw.t = now;
    const done = () => { tell('sensors', `Full sweep complete. Chart filled in to ${MAP_SWEEP_NM} miles.`); st.sweep = sw = null; s.sweepUntil = now + 5; };
    while (t > 0 && sw) {
      if (sw.pause > 0) { const u = Math.min(t, sw.pause); sw.pause -= u; t -= u; if (sw.pause <= 0 && sw.az >= 360) done(); continue; }
      const a = Math.min(t, 1); sw.az += a * SWEEP_DPS; t -= a;
      if (cur) seafloor.mark('sweep', cur.lat, cur.lon, (Math.min(360, sw.az) / 360) * MAP_SWEEP_NM);   // the pulse radiates out to MAP_SWEEP_NM (sw.az is its progress, 0..360) and charts as it goes (owner, 2026-11-30)
      if (sw.az >= 360 && sw.pause <= 0) done();
    }
  }
  for (const w of s.auras) {   // an AURA on a contact reports when it has identified it
    const tr = w.mode === 'trail' && w.trail; if (!tr || tr.said || tr.kind !== 'ship') continue;
    const a = traffic.active.find((x) => String(x.v.id) === tr.id);
    if (a && a.v.ident) { tr.said = true; say('sensors', `${auraName(w)} has identified the contact, Captain: ${a.v.name}, ${a.v.label.toLowerCase()}, ${a.v.factionName}.`, a.v.stance === 'hostile' ? 'mission' : '', { key: 'aura-contact-' + w.n }); }   // key: a newer line about this AURA's contact replaces an older one waiting to be read (owner, 2026-12-01)
  }
  if (st.scan && now >= st.scan.until) finishScan(st.scan, now);
}
sim.afterStep = sim.afterStep || []; sim.afterStep.push(step);

// ---- the screen intercepts what it has not identified ----
// Every 5 game seconds: an AURA in formation is sent to close on any unidentified ship the sonar has a fix on, nearest AURA first, one at a time, and at least one
// AURA stays in the screen. When the contact is identified the AURA is released back to its station. Off with sim.setAuraAuto(false). A contact is only chased once.
let autoAt = 0;   // the chased list is sim.s.auraChased (saved), so a reload does not send an AURA after the same contact again
/** Leash: the screen only starts a chase when the contact is within AUTO_START_NM of the ship, and breaks off if the AURA gets beyond AUTO_LEASH_NM. Sent by hand (Investigate) there is no limit. */
export const AUTO_START_NM = 6, AUTO_LEASH_NM = 8;
sim.hooks.push(() => {
  const s = sim.s; if (s.clock - autoAt < 5) return; autoAt = s.clock;
  if (s.auraAuto === false || !s.auras.length) return;
  const list = contactsFor('ship');
  for (const w of s.auras) if (w.mode === 'trail' && w.auto && w.trail) {
    const c = list.find((x) => x.id === w.trail.kind + ':' + w.trail.id);
    if (toward(s, w).nm > AUTO_LEASH_NM) { w.auto = false; sim.orderAura(w.n, 'escort'); say('sensors', `${auraName(w)} is breaking off the chase at ${AUTO_LEASH_NM} miles, Captain, and returning to the screen. Send it to investigate if you want it to go further.`); continue; }
    if (c && c.ident) { w.auto = false; sim.orderAura(w.n, 'escort'); say('sensors', `${auraName(w)} has identified it as ${c.name}, Captain, and is back on the screen.`, '', { key: 'aura-contact-' + w.n }); }
  }
  const free = s.auras.filter((w) => w.mode === 'escort' && !w.dead && !w.arrived);
  if (free.length < 2) return;
  const c = list.find((x) => x.kind === 'ship' && !x.ident && !x.lost && x.pos && toward(s, x.pos).nm <= AUTO_START_NM && !x.inv.length && !x.onFile && !(s.auraChased || []).includes(x.id));   // a ship on file is swept, not chased
  if (!c) return;
  const near = free.sort((a, b) => toward(a, c.pos).nm - toward(b, c.pos).nm)[0];
  const w = sim.trailAura({ kind: 'ship', id: c.ref.id }, near.n); if (!w) return;
  w.auto = true; s.auraChased = [...(s.auraChased || []), c.id].slice(-200);
  say('sensors', `${auraName(w)} is closing on an unidentified contact, bearing ${String(Math.round(c.bearing)).padStart(3, '0')}, Captain.`, '', { key: 'aura-contact-' + w.n });
});

/** The place of a ship's track in the shared contact record (the same one every page draws), for an AURA sent to investigate it when nobody hears it now (owner B-014). Null when there is no place. */
sim.recordPos = (id) => { const c = contactsFor('ship').find((x) => x.kind === 'ship' && x.ref && String(x.ref.id) === String(id)); return c && c.pos && Number.isFinite(c.pos.lat) ? { lat: c.pos.lat, lon: c.pos.lon } : null; };
