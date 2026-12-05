// Guard watch, monitoring and direction finding (owner, 2026-12-04: "monitor channels and emergency frequencies like 121.5 and 243").
//
// Three emergency channels are kept in a standing guard watch whenever the right antenna is up:
//   MARINE CH 16, VHF 156.800 (ships)   AIR GUARD, VHF 121.500 (aircraft)   MIL GUARD, UHF 243.000 (naval and aircraft)
// The Captain may also put any other channel on a monitor list. A call on a watched channel is heard (the log on the Comms page, and
// Nicole for a distress call); a call on a channel nobody watches is missed. Each call gives a bearing (direction finding). Two bearings
// from places far enough apart cross in a fix. The mast carries VHF, the comm buoy UHF (commsModel BANDS): with them down, nothing is heard.
// Sources: the crews of ships put out of action (crewRescue.js; civil ships call on 16, naval on 243) and ditched aircraft (here): their
// ELT sends a tone, no voice, on 121.5 and 243.0 both. A crew that nobody hears is relayed by UOA Operations after 15 minutes (crewRescue.js).
import { sim } from './sim.js';
import { traffic } from './traffic.js';
import { gameState } from './persist.js';
import { say } from './notify.js';
import { sfx } from './audio.js';
import { seafloor } from './seafloor.js';
import { isEnemy, groupOf } from './reputation.js';
import { WINDOW_H } from './crewRescue.js';
import { cm, bandOpen, bandWhy, distNm, bearing, allContacts, isActive, rangeOf, loadContacts } from './commsModel.js';

export const GUARD = [
  { id: 'ch16', band: 'VHF', mhz: 156.8, name: 'MARINE CH 16', range: 45 },
  { id: 'air', band: 'VHF', mhz: 121.5, name: 'AIR GUARD 121.5', range: 70 },
  { id: 'mil', band: 'UHF', mhz: 243.0, name: 'MIL GUARD 243.0', range: 70 },
];
export const DF_NOISE_DEG = 3, DF_EVERY_S = 240, DF_MIN_MOVE_NM = 0.5, FIX_MIN_BASE_NM = 1, FIX_MIN_ANGLE = 12, CHATTER_S = 480, ELT_RANGE_NM = 70;
const same = (a, b) => Math.abs(a - b) < 0.01;
const hash = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 100003; return h; };

// ---- what is being watched (saved) ----
const WK = 'comms.watch';
const wstate = () => { const w = gameState.getProperty(WK) || {}; return { off: w.off || [], list: w.list || [] }; };
const wsave = (w) => gameState.updateProperty(WK, w);
export const guardOn = (id) => !wstate().off.includes(id);
export function toggleGuard(id) { const w = wstate(); w.off = w.off.includes(id) ? w.off.filter((x) => x !== id) : [...w.off, id]; wsave(w); }
export const watchList = () => wstate().list;
export function addWatch(band, mhz) {
  const w = wstate(); mhz = +(+mhz).toFixed(3);
  if (GUARD.some((g) => g.band === band && same(g.mhz, mhz)) || w.list.some((x) => x.band === band && same(x.mhz, mhz))) return false;
  w.list = [...w.list, { band, mhz }].slice(-8); wsave(w); return true;
}
export function removeWatch(band, mhz) { const w = wstate(); w.list = w.list.filter((x) => !(x.band === band && same(x.mhz, mhz))); wsave(w); }
/** Is this channel being listened to, and is the antenna for it up? */
export const watching = (band, mhz) => { const w = wstate(); return (GUARD.some((g) => g.band === band && same(g.mhz, mhz) && !w.off.includes(g.id)) || w.list.some((x) => x.band === band && same(x.mhz, mhz))); };
/** Why the guard cannot hear (antenna down) or null. */
export const guardWhy = (band) => (bandOpen(band) ? null : bandWhy(band));

// ---- ditched aircraft (ELT) ----
const ELT_KEY = 'world.eltNext';
export const ELT_FIRST_DAYS = [4, 8], ELT_EVERY_DAYS = [10, 20];   // a downed aircraft is very rare (owner, 2026-12-04): the first after 4-8 game days, then one every 10-20
const days = ([a, b]) => (a + Math.random() * (b - a)) * 86400;
const TYPES = [['Cessna', 2, 3], ['Beechcraft', 3, 5], ['Sikorsky helicopter', 2, 5], ['Piper', 2, 3], ['air ambulance', 3, 5]];
/** A ditched aircraft with an ELT, 25 to 70 nm from the ship in charted water. Returns the id, or null if no spot was found. */
export function spawnElt(rand = Math.random) {
  const s = sim.s; if (!seafloor.ready) return null;
  for (let t = 0; t < 40; t++) {
    const d = 25 + rand() * 45, a = rand() * Math.PI * 2;
    const lat = s.lat + (Math.cos(a) * d) / 60, lon = s.lon + (Math.sin(a) * d) / (60 * Math.cos((s.lat * Math.PI) / 180));
    const fl = seafloor.depthAt(lat, lon); if (fl == null || fl < 30 || !seafloor.inside(lat, lon)) continue;
    const [kind, lo, hi] = TYPES[Math.floor(rand() * TYPES.length)], n = lo + Math.floor(rand() * (hi - lo + 1));
    const id = 'elt-' + Math.round(s.clock), tail = 'N' + (100 + Math.floor(rand() * 899)) + String.fromCharCode(65 + Math.floor(rand() * 26)) + String.fromCharCode(65 + Math.floor(rand() * 26));
    traffic.disabled.set(id, { lat: +lat.toFixed(5), lon: +lon.toFixed(5), hdg: 0, name: `${kind} ${tail}`, label: tail, faction: 'Civil', size: 1, stance: 'friendly', at: s.clock, crew: n, fkey: 'cargo', sub: false, depth: 0, byUs: false, kind: 'aircraft', elt: true });
    gameState.updateProperty('world.disabled', Object.fromEntries(traffic.disabled));
    sim.emit('elt-activated', { id, n });
    return id;
  }
  return null;
}
function eltTick() {
  let next = gameState.getProperty(ELT_KEY);
  const s = sim.s;
  if (next == null) { next = s.clock + days(ELT_FIRST_DAYS); gameState.updateProperty(ELT_KEY, next); return; }
  if (s.clock < next || s.docked) return;
  const live = [...traffic.disabled.values()].some((e) => e.elt && !(e.rs && e.rs.done) && s.clock < e.at + WINDOW_H.surface * 3600);
  if (live) { gameState.updateProperty(ELT_KEY, s.clock + 3600); return; }
  if (spawnElt()) gameState.updateProperty(ELT_KEY, s.clock + days(ELT_EVERY_DAYS));
}

// ---- who is calling ----
/** Every emergency transmission on the air now: { key, id, name, band, mhz, lat, lon, range, elt, text }. */
export function emergencies() {
  const out = [], now = sim.s.clock;
  for (const [id, e] of traffic.disabled) {
    if (!e.crew || e.sub || (e.rs && (e.rs.done || e.rs.silent)) || now >= (e.at || now) + WINDOW_H.surface * 3600 || (now - (e.at || now)) < 12) continue;
    const nm = e.name || e.label || 'a ship', base = { id, name: nm, lat: e.lat, lon: e.lon, elt: !!e.elt };
    if (e.elt) { for (const [band, mhz] of [['VHF', 121.5], ['UHF', 243.0]]) out.push({ ...base, key: id + ':' + mhz, band, mhz, range: ELT_RANGE_NM, text: 'A rising and falling tone: an emergency locator beacon. No voice.' }); continue; }
    const mil = e.stance === 'hostile' || isEnemy(groupOf(e.fkey || ''));
    out.push({ ...base, key: id + ':c', band: mil ? 'UHF' : 'VHF', mhz: mil ? 243.0 : 156.8, range: mil ? 70 : 45, text: `Mayday, mayday, mayday. This is ${nm}. ${e.crew} persons aboard, no power. Any station, any station, request assistance.` });
  }
  return out;
}

// ---- hearing, direction finding, fixes ----
const heard = new Map();   // key -> { df: [{lat, lon, brg, at}], fix }
export const dfOf = (id) => [...heard.entries()].filter(([k]) => k.startsWith(id + ':')).flatMap(([, h]) => h.df);
export const fixOf = (id) => { for (const [k, h] of heard) if (k.startsWith(id + ':') && h.fix) return h.fix; return null; };
const noise = (key, at) => (((hash(key + Math.floor(at / DF_EVERY_S)) % 1000) / 1000) * 2 - 1) * DF_NOISE_DEG;
/** The intersection of two bearing lines in nautical miles from the first ship position, or null. */
export function cross(a, b) {
  const k = Math.cos((a.lat * Math.PI) / 180), P = (q) => ({ x: (q.lon - a.lon) * 60 * k, y: (q.lat - a.lat) * 60 });
  const p1 = P(a), p2 = P(b), r = Math.PI / 180, d1 = { x: Math.sin(a.brg * r), y: Math.cos(a.brg * r) }, d2 = { x: Math.sin(b.brg * r), y: Math.cos(b.brg * r) };
  const den = d1.x * d2.y - d1.y * d2.x; if (Math.abs(den) < 1e-6) return null;
  const t1 = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den, t2 = ((p2.x - p1.x) * d1.y - (p2.y - p1.y) * d1.x) / den;
  if (t1 <= 0 || t2 <= 0) return null;
  const ang = Math.abs(((a.brg - b.brg + 540) % 360) - 180);
  return { lat: a.lat + (p1.y + d1.y * t1) / 60, lon: a.lon + (p1.x + d1.x * t1) / (60 * k), nm: t1, ang, err: Math.max(0.3, ((DF_NOISE_DEG * Math.PI) / 180) * Math.max(t1, t2) * 1.5 / Math.max(0.3, Math.sin((ang * Math.PI) / 180))) };
}
const note = (e) => { cm.heard = [e, ...cm.heard].slice(0, 14); };
const rsHeard = (id) => { const e = traffic.disabled.get(id); if (e && !e.heard) { e.heard = true; gameState.updateProperty('world.disabled', Object.fromEntries(traffic.disabled)); } };
let lastListen = -1e9;
export function listen() {
  const s = sim.s; if (s.docked) return;
  for (const src of emergencies()) {
    if (!watching(src.band, src.mhz) || !bandOpen(src.band)) continue;
    if (distNm(s, src) > src.range) continue;
    const h = heard.get(src.key) || { df: [], fix: null, said: false }; heard.set(src.key, h);
    const last = h.df[h.df.length - 1], moved = last ? distNm(s, last) : 99;
    if (last && (s.clock - last.at < DF_EVERY_S || moved < DF_MIN_MOVE_NM)) continue;
    const brg = Math.round((bearing(s, src) + noise(src.key, s.clock) + 360) % 360), d = distNm(s, src);
    h.df.push({ lat: s.lat, lon: s.lon, brg, at: s.clock });
    note({ at: s.clock, band: src.band, mhz: src.mhz, name: src.elt ? `ELT (${src.name})` : src.name, text: src.text, brg, emergency: true, id: src.id });
    if (!h.said) { h.said = true; sfx('radioSquelch', 0.7); rsHeard(src.id); sim.emit('guard-call', { id: src.id, mhz: src.mhz, brg, elt: src.elt }); }
    if (!h.fix && h.df.length >= 2) {   // two bearings from places far enough apart cross in a fix
      for (let i = 0; i < h.df.length - 1 && !h.fix; i++) {
        const a = h.df[i], b = h.df[h.df.length - 1], base = distNm(a, b); if (base < FIX_MIN_BASE_NM) continue;
        const f = cross(a, b); if (!f || f.ang < FIX_MIN_ANGLE) continue;
        h.fix = { lat: f.lat, lon: f.lon, err: +f.err.toFixed(1), at: s.clock };
        const fd = distNm(s, h.fix), fb = Math.round(bearing(s, h.fix));
        say('sensors', `Captain, two ESM bearings on ${src.name} cross: a fix, ${fd.toFixed(0)} miles at ${String(fb).padStart(3, '0')}, give or take ${h.fix.err} miles. I can plot it as a course.`, 'mission', { notice: 'DF FIX' });
        sim.emit('guard-fix', { id: src.id, ...h.fix });
      }
    }
  }
  chatter();
}
// ---- a monitored channel that is not an emergency: the traffic on it ----
const CHAT = {
  base: ['Port control to all vessels: tides are on the make, mind the channel markers.', 'Weather advisory: wind backing south-west, seas two metres by evening.', 'Radio check, radio check. Loud and clear.'],
  org: ['All stations, this is a routine traffic notice. Nothing for the Aqua Nova.', 'Securite, securite: a survey vessel is working in the area. Keep a good lookout.', 'Net control: roll call, all stations report.'],
  ship: ['Nets coming in, nothing much to report. Out.', 'Calling the harbour office: expect us alongside in two hours.', 'Heading is steady, sea is calm. Over.'],
  sub: ['...survey line holding. Nothing to report...'],
};
const chatAt = new Map();
function chatter() {
  const s = sim.s, w = wstate().list; if (!w.length) return; if (!cm.contacts) { loadContacts(); return; }
  for (const c of allContacts()) {
    const sub = w.find((x) => x.band === c.band && same(x.mhz, c.mhz)); if (!sub || !isActive(c) || c.distress || c.hidden || !bandOpen(c.band)) continue;
    if (distNm(s, c) > rangeOf(c) || s.clock - (chatAt.get(c.id) ?? -1e9) < CHATTER_S) continue;
    chatAt.set(c.id, s.clock - (hash(c.id) % 200));
    const pool = CHAT[c.kind] || CHAT.org;
    note({ at: s.clock, band: c.band, mhz: c.mhz, name: c.name, text: pool[hash(c.id + Math.floor(s.clock / CHATTER_S)) % pool.length], brg: Math.round(bearing(s, c)), emergency: false, id: c.id });
  }
}
export function startGuard() {
  if (startGuard.on) return; startGuard.on = true;
  if (sim.afterStep) sim.afterStep.push(() => { if (sim.s.clock - lastListen >= 5) { lastListen = sim.s.clock; try { listen(); eltTick(); } catch (err) { console.warn('guard watch', err); } } });
}
startGuard();

// Hail on an emergency channel: a crew answers, a beacon does not.
cm.hailHook = (band, mhz) => {
  const src = emergencies().find((x) => x.band === band && same(x.mhz, mhz) && distNm(sim.s, x) <= x.range); if (!src) return null;
  if (src.elt) return { ok: false, msg: 'Only the beacon tone. Nobody to talk to: take bearings and find her.' };
  const e = traffic.disabled.get(src.id), text = `...Aqua Nova, thank God. ${src.name}: ${e.crew} of us, no power, no way to get off. How long?`;
  rsHeard(src.id);
  const entry = { at: sim.s.clock, id: src.id, name: src.name, text, secure: cm.secure, band, mhz, route: `${band} DIRECT`, dist: Math.round(distNm(sim.s, src)), distress: true };
  cm.log = [entry, ...cm.log].slice(0, 6);
  return { ok: true, msg: `${src.name} answers.`, entry };
};
