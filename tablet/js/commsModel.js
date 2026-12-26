// Comms model: antennas, links, aim, contacts, tuning and the EMF detector.
// The Comms station (stations/comms*.js) draws it; the sim hook below moves the antennas even when it is closed.
import { haveAuras } from './unlocks.js';
import { tell, say } from './notify.js';
import { sim, TIMESCALE } from './sim.js';
import { toast } from './util.js';
import { sfx, sfxLoop } from './audio.js';
import { gameState } from './persist.js';
import { hailContacts, gates, allVessels, posAt, vhfNm } from './traffic.js';
import { contactsFor } from './sonar.js';
import { esmFound } from './sonar.js';

const RE = 6371, rad = Math.PI / 180;
export const HOME = { name: 'NAVSTA WOODS HOLE', lat: 41.5223, lon: -70.6709 };
export const CUTLER = { name: 'NAA CUTLER ME', lat: 44.645, lon: -67.281 };

// ---- antennas: ext = metres of antenna above the hull, set = where it is being sent ----
export const ANTS = {
  mast: { label: 'Mast', note: 'HF, VHF, AM, laser head', max: 12, rate: 2.5, kt: 8 },   // ext: metres above the keel line (depth is measured at the keel): at periscope depth, 10 m, the raised mast clears the surface (owner, 2026-11-29)
  buoy: { label: 'Comm buoy', note: 'UHF, VHF and satellite, on a 1,100 m tether (no mast: short terrestrial range)', max: 1100, rate: 4, kt: 10, tether: true },   // a towed float on a tether (owner, 2026-12-01): see the buoy section below
  wire: { label: 'VLF wire', note: 'VLF, ELF', max: 100, rate: 5, kt: 6 },
};
sim.s.ants = sim.s.ants || { mast: { set: 0, ext: 0 }, buoy: { set: 0, ext: 0 }, wire: { set: 0, ext: 0 } };
export const ant = (k) => sim.s.ants[k];
/** Send an antenna out or in. Out is refused above its speed limit (owner, 2026-11-29: it looked as if the buttons did nothing). */
export const setAnt = (k, m) => {
  if (ANTS[k].tether) return m > 0 ? deployBuoy() : stowBuoy();
  const D = ANTS[k], a = ant(k), want = Math.max(0, Math.min(D.max, m));
  if (want > a.set && sim.s.speed > D.kt) { tell('comms', `Too fast for the ${D.label.toLowerCase()}, Captain. Slow below ${D.kt} knots and I can send it out.`, 'warn'); return false; }
  a.set = want; return true;
};
/** Why a band cannot be used here, or null. */
/** the depth of the best antenna for a band: its own, or one it can use instead (VHF: the mast, or the comm buoy at the surface) */
export const bandDepth = (b, s = sim.s) => Math.min(antDepth(b.ant, s), ...(b.alt || []).map((a) => antDepth(a, s)));
export const bandWhy = (id) => { const b = BANDS.find((x) => x.id === id); if (!b || bandDepth(b) <= b.max) return null;
  if (b.ant === 'buoy') { const st = buoyState(); return st === 'fixing' || st === 'broken' ? `${id} needs the comm buoy, and it is lost: the spare is being fitted.` : st === 'stowed' || st === 'reeling' ? `${id} needs the comm buoy at the surface: float it (Comms, Controls).` : `${id} needs the comm buoy at the surface, and 300 m of tether is not enough here: it is at ${Math.round(buoyDepth())} m. Slow down or come shallower.`; }
  const D = ANTS[b.ant], room = Math.max(0, sim.s.depth - D.max); return `${id} needs the ${D.label.toLowerCase()} at ${b.max} m or shallower. It is at ${Math.round(antDepth(b.ant))} m${room > b.max ? `: come up to ${b.max + D.max} m or shallower and raise it` : sim.s.speed > D.kt ? `: slow below ${D.kt} knots and raise it` : ': raise it'}.`; };
export const antDepth = (k, s = sim.s) => (k === 'hull' ? 0 : s === sim.s && sim.relayUp && sim.relayUp() ? 0 : k === 'buoy' ? buoyDepth(s) : Math.max(0, s.depth - ant(k).ext));   // a relay AURA at the surface stands in for the antenna
// ---- the comm buoy (owner, 2026-12-01; 1,100 m and 10 kt on 2026-12-03: it must reach the surface from 300 m at 10 kt, and at 10 kt the
// tether lies 73 degrees back, so 300 m of height takes about 1,045 m of tether): a float on a long tether, like Remora's. Deploy it and the winch sends it to the surface and
// keeps it there, paying out or taking in as the ship changes depth. The tether streams back with speed (at 3 kt it lies at 45 degrees,
// at 8 kt at about 70), so speed takes more tether; when the tether is not long enough the buoy is pulled under. Over 10 kt the tether parts and the
// buoy is lost; Engineering fit the spare in BUOY_FIX_S. Its UHF link works while the buoy is near the surface (BANDS).
export const BUOY_KT = 10, BUOY_FIX_S = 3600;
const lean = (kt) => Math.atan(Math.max(0, kt) / 3);                       // the tether's angle from straight up
export const buoyNeed = (s = sim.s) => s.depth / Math.cos(lean(s.speed)) + 3;   // tether to reach the surface, with a little slack
export function buoyDepth(s = sim.s) { const a = ant('buoy'); if (!a.ext) return s.depth; return Math.max(0, s.depth - a.ext * Math.cos(lean(s.speed))); }
export const buoyState = () => { const a = ant('buoy'); return a.fix ? 'fixing' : a.broken ? 'broken' : !a.on && a.ext < 0.5 ? 'stowed' : !a.on ? 'reeling' : buoyDepth() <= 0.5 ? 'surface' : 'under'; };
export function deployBuoy() {
  const a = ant('buoy'), s = sim.s;
  if (a.broken || a.fix) { tell('comms', `The buoy is gone, Captain. Engineering are fitting the spare: ${Math.ceil(((a.fix ? a.fix.dur - a.fix.t : BUOY_FIX_S)) / 60)} minutes.`, 'warn'); return false; }
  if (s.speed > BUOY_KT) { a.pending = true; sim.touch(); tell('comms', `Too fast for the buoy, Captain. Slow to ${BUOY_KT} knots or less and I will float it.`, 'warn'); return false; }   // she floats it herself once we slow (owner, 2026-12-02)
  if (s.docked) { tell('comms', 'We are docked, Captain. Shore lines carry our traffic.', 'warn'); return false; }
  a.on = true; a.warned = false; sim.touch(); return true;
}
export function stowBuoy() { const a = ant('buoy'); a.on = false; a.pending = false; sim.touch(); return true; }
let motor = null;   // the hydraulics running while any antenna moves
sim.hooks.push((dt) => {
  const moving = Object.keys(ANTS).some((k) => Math.abs(ant(k).set - ant(k).ext) > 0.05);
  if (moving && !motor) motor = sfxLoop('mastMotor', 0.5);
  else if (!moving && motor) { motor.stop(); motor = null; sfx('mastStop', 0.6); }
  { // the buoy's winch: out to the surface (up to 1,100 m), or in; over 10 kt the tether parts
    const a = ant('buoy'), D = ANTS.buoy, s = sim.s;
    if (a.fix) { a.fix.t += dt * TIMESCALE; if (a.fix.t >= a.fix.dur) { a.fix = null; a.broken = false; say('engineering', 'The spare comm buoy is fitted, Captain. Nicole can float it when you want it.', ''); } }
    if (s.docked && (a.on || a.ext > 0 || a.pending)) { a.on = false; a.ext = 0; a.pending = false; }
    if (a.pending && !a.on && !a.broken && !a.fix && s.speed <= BUOY_KT) { a.pending = false; a.on = true; a.warned = false; say('comms', `We are at ${Math.round(s.speed)} knots, Captain. Floating the comm buoy now. Keep us at ${BUOY_KT} knots or less while it is out.`, ''); }
    if (a.ext > 5 && s.speed > BUOY_KT + 0.3) {   // parted
      a.on = false; a.ext = 0; a.broken = true; a.fix = { t: 0, dur: BUOY_FIX_S }; sim.emit('buoy-snapped', { kt: s.speed });
      say('comms', `Captain, the buoy tether has parted: we went over ${BUOY_KT} knots with it out. The buoy is gone. Chief Doyle is fitting the spare, about an hour.`, 'error');
    } else if (a.on && s.speed > BUOY_KT - 1 && !a.warned) { a.warned = true; say('comms', `The buoy tether is streaming hard, Captain. Over ${BUOY_KT} knots it will part.`, 'warn'); }
    else if (s.speed < BUOY_KT - 2) a.warned = false;
    const want = a.on ? Math.min(D.max, buoyNeed(s)) : 0, d = want - a.ext;
    a.set = want; a.ext += Math.sign(d) * Math.min(Math.abs(d), D.rate * dt * (a.on ? 1 : 1.5));
  }
  for (const k in ANTS) {
    if (ANTS[k].tether) continue;
    const a = ant(k), D = ANTS[k];
    if ((a.ext > 0.2 || a.set > 0) && sim.s.speed > D.kt) { if (a.set > 0 || a.ext > 0.5) toast(`${D.label.toUpperCase()} PULLED IN: OVER ${D.kt} KT`, 'warn'); /* a ship message, not Nicole talking */ a.set = 0; }
    const d = a.set - a.ext; a.ext += Math.sign(d) * Math.min(Math.abs(d), D.rate * dt);
  }
});

// ---- links ----
// max = deepest antenna depth (m) where the link works at full strength; strength falls off to 1.5 x max.
export const LINKS = [
  { n: 1, label: 'SAT-COM', band: 'UHF', fr: '243-318 MHz', max: 15, base: 46, tx: true, ant: 'buoy', mcell: 2318, code: '46-9976', rate: '128 kbps', relay: { name: 'NORPAC-3', lat: 0, lon: -100, alt: 35786 } },
  { n: 2, label: 'LASER', band: 'BLUE-GREEN', fr: '470-540 nm', max: 15, base: 50, tx: true, ant: 'mast', mcell: 7713, code: 'LC-4537', rate: '2.4 Mbps', relay: { name: 'NORPAC-L2', lat: 0, lon: -85, alt: 35786 }, tol: 4 },
  { n: 3, label: 'HF', band: 'HF', fr: '4.0-12.0 MHz', max: 5, base: 42, tx: true, ant: 'mast', mcell: 4537, code: 'HF-1102', rate: '2.4 kbps', station: HOME },
  { n: 4, label: 'VLF', band: 'VLF', fr: '17.8-24.0 kHz', max: 40, base: 38, tx: false, ant: 'wire', mcell: 9102, code: 'VL-0021', rate: '50 bps', station: CUTLER },
];
export const BANDS = [
  { id: 'ELF', fr: '3-30 Hz', max: 300, mode: 'RX', ant: 'wire' },
  { id: 'VLF', fr: '3-30 kHz', max: 40, mode: 'RX', ant: 'wire' },
  { id: 'AM', fr: '530-1700 kHz', max: 5, mode: 'RX', ant: 'mast' },
  { id: 'HF', fr: '3-30 MHz', max: 5, mode: 'TX/RX', ant: 'mast' },
  { id: 'VHF', fr: '118-162 MHz', max: 5, mode: 'TX/RX', ant: 'mast', alt: ['buoy'] },   // the comm buoy carries a VHF set too (owner, 2026-12-20, B-081), without a mast's height
  { id: 'UHF', fr: '243-318 MHz', max: 15, mode: 'TX/RX', ant: 'buoy' },
  { id: 'LPI', fr: '8-40 kHz', max: 99999, mode: 'TX/RX', ant: 'hull' },   // the quiet acoustic link (below): any depth, no antenna
  { id: 'LASER', fr: '470-540 nm', max: 15, mode: 'TX/RX', ant: 'mast' },
];

// ---- user settings of the console ----
export const SOURCES = [{ id: 'sat', label: 'Satellite', link: 1 }, { id: 'laser', label: 'Laser', link: 2 }, { id: 'radio', label: 'Radio (HF)', link: 3 }];
export const cm = { source: 'sat', auto: true, aim: { 1: 0, 2: 0 }, band: 'HF', mhz: 8.145, secure: false, log: [], found: [], emf: true, contacts: null, heard: [] };
/** Nicole picks the link and keeps the dish on target (owner, 2026-12-08): the best link that can send, or the last one used when none is up. */
export const activeLink = () => { const b = bestSource(); return LINKS[SOURCES.find((x) => x.id === (b ? b.id : cm.source)).link - 1]; };

// ---- geometry ----
export const central = (a, b) => { const p1 = a.lat * rad, p2 = b.lat * rad, dl = (b.lon - a.lon) * rad; return Math.acos(Math.min(1, Math.max(-1, Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(dl)))); };
export const bearing = (a, b) => { const p1 = a.lat * rad, p2 = b.lat * rad, dl = (b.lon - a.lon) * rad; return ((Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / rad) + 360) % 360; };
export const distNm = (a, b) => central(a, b) * RE / 1.852;
const angDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

export function linkState(L, s = sim.s) {
  const cf = sim.commFactor(), eff = antDepth(L.ant, s), far = cf > 0 ? eff / L.max / cf : Infinity;   // relay C: a degraded relay halves the reach; failed: no carrier
  const tgt = L.relay || L.station, g = central(s, tgt), brg = bearing(s, tgt);
  let dist, elev = null;
  if (L.relay) { const r = RE + L.relay.alt; dist = Math.sqrt(RE * RE + r * r - 2 * RE * r * Math.cos(g)); elev = Math.atan2(Math.cos(g) - RE / r, Math.sin(g)) / rad; } else dist = g * RE;
  const aim = L.relay ? (cm.auto ? brg : cm.aim[L.n]) : null, off = L.relay ? angDiff(aim, brg) : 0, tol = L.tol || 15;
  const pen = L.relay && off > tol ? Math.min(40, (off - tol) * 0.8) : 0;
  const wob = Math.sin(s.clock / 37 + L.n * 2.1) * 1.6;
  const dB = far > 1.5 ? null : Math.round(L.base - 24 * far + wob - pen);
  const status = far > 1.5 ? 'NO CARRIER' : pen > 20 ? 'NO LOCK' : far > 1 || pen > 8 ? 'FADING' : L.tx ? 'OPERATIVE' : 'RX ONLY';
  const up = status === 'OPERATIVE' || status === 'RX ONLY';
  return { up, fading: status === 'FADING', dB, status, tgt, brg, dist, elev, g, eff, aim, off, tol };
}
// Nicole reports when the ship loses its last link to the surface, and when one comes back (owner, 2026-11-27). The links that can send are
// SAT-COM, LASER and HF (VLF only receives). A relay (an AURA or the Tern at the surface) or the comm buoy floated up keeps the link (antDepth), so no message then. A change must hold for 10 game seconds, so a link fading at the edge of range does not chatter.
// Lost opens her dialogue (it matters: no mail, no reports); back is a short line (owner, 2026-11-27).
let surf = null, surfSince = 0;
sim.hooks.push(() => {
  const s = sim.s; if (s.docked) { surf = null; return; }
  const up = LINKS.filter((L) => L.tx && linkState(L).up);
  const now = up.length > 0;
  if (surf === null) { surf = { up: now, said: now }; surfSince = s.clock; return; }   // the first look after loading or undocking: no message
  if (now !== surf.up) { surf.up = now; surfSince = s.clock; }
  if (surf.up !== surf.said && s.clock - surfSince >= 10) {
    surf.said = surf.up;
    if (surf.up) say('comms', `Surface link back${sim.relayUp && sim.relayUp() ? ' through the relay' : ''}: ${up.map((L) => L.label).join(', ')}.`, '', { feedback: true });   // short: a notice on the bridge, the pin elsewhere
    else say('comms', `Captain, we have lost our link to the surface. No mail and no reports until we get it back. Float the comm buoy, ${haveAuras() ? 'put an AURA up as a relay, ' : ''}or bring us shallower.`,
      'warn', { key: 'surface-link', valid: () => !!surf && !surf.up });   // her dialogue opens; if the link is back before it is read, it is dropped
  }
});
export const canTransmit = () => { const L = activeLink(), st = linkState(L); return { L, st, ok: st.up && L.tx }; };
export const bestSource = () => {
  let best = null;
  for (const x of SOURCES) { const st = linkState(LINKS[x.link - 1]); if (st.dB != null && st.up && (!best || st.dB > best.dB)) best = { id: x.id, dB: st.dB }; }
  return best;
};

// ---- contacts and tuning ----
export const DIAL = {   // per band: tuning range, coarse and fine steps (MHz)
  HF: { min: 3, max: 30, coarse: 0.5, fine: 0.005 },
  VHF: { min: 118, max: 162, coarse: 0.5, fine: 0.025 },   // the air band (118-137, 121.5 is its guard) and the marine band (156-162, channel 16 is 156.800)
  UHF: { min: 243, max: 318, coarse: 5, fine: 0.1 },
  LPI: { min: 8, max: 40, coarse: 1, fine: 0.1, unit: 'kHz' },
};
// LPI: the quiet acoustic link (owner, 2026-11-27). A hull transducer whispers a spread-spectrum signal below the ocean's own noise: it works at
// any depth with no antenna, nobody can hear it as a ping (it does not give the ship away, unlike active sonar), and it reaches the undersea
// colonies and mines. Range LPI_NM, or LPI_SOFAR_NM when the ship is in the deep sound channel (SOFAR, SOFAR_M), where sound carries for miles.
export const LPI_NM = 25, LPI_SOFAR_NM = 120, SOFAR_M = [600, 1200];
export const lpiRange = (s = sim.s) => Math.round((s.depth >= SOFAR_M[0] && s.depth <= SOFAR_M[1] ? LPI_SOFAR_NM : LPI_NM) * (s === sim.s && sim.lpiFactor ? sim.lpiFactor(null) : 1));   // super cruise drowns it (sim.lpiFactor)
const UNDERSEA = new Set(['colony', 'mine']);   // places that live on the sea floor answer on LPI as well as VHF
export const BUOY_TERR = 0.35;   // the comm buoy has no mast: terrestrial radio (VHF, UHF) reaches about a third as far
export const rangeOf = (c) => (c.band === 'LPI' ? lpiRange() : c.range * sim.commFactor() * ((c.band === 'VHF' || c.band === 'UHF') && c.range < 9999 && noMast() ? BUOY_TERR : 1));   // relay C halves the radio range; failed: none
export async function loadContacts() {
  if (cm.contacts) return cm.contacts;
  try {
    cm.contacts = await (await fetch(new URL('../../data/commsContacts.json', import.meta.url))).json();
    // every inhabited place answers on its own VHF channel; the reply comes from the place or, failing that, its faction
    for (const p of sim.s.pois) {
      if (!p.mhz) continue;
      const f = (sim.world.factions || {})[p.faction] || {};
      cm.contacts.push({ id: 'place-' + p.id, kind: p.kind === 'port' || p.kind === 'base' ? 'base' : 'org', place: true, name: p.name, band: 'VHF', mhz: p.mhz, lat: p.lat, lon: p.lon, range: 60, faction: p.faction,
        reply: p.reply || `${p.name}. ${f.name ? f.name + ' here. ' : ''}We read you, Aqua Nova.` });
      if (UNDERSEA.has(p.kind)) cm.contacts.push({ id: 'lpi-' + p.id, kind: 'org', place: true, name: p.name, band: 'LPI', mhz: +(10 + Math.round((p.mhz - 156) * 40) / 10).toFixed(1), lat: p.lat, lon: p.lon, range: LPI_NM, faction: p.faction,
        reply: (p.reply || `${p.name}. ${f.name ? f.name + ' here. ' : ''}We read you, Aqua Nova.`) + ' Good to hear a quiet voice down here.' });
    }
    if (!cm.followHook && sim.afterStep) { cm.followHook = true; let at = -1e9; sim.afterStep.push(() => { if (sim.s.clock - at >= 5) { at = sim.s.clock; syncFollow(); } }); }   // the directory and the chat see the moving contact where she is
  } catch (e) { console.warn('comms contacts not loaded', e); cm.contacts = []; }
  return cm.contacts;
}
export const activated = () => gameState.getProperty('mission.comms.active') || [];
export const hailed = () => gameState.getProperty('mission.comms.hailed') || [];
export const isActive = (c) => !c.hidden || activated().includes(c.id);
export const authCode = (id) => { let h = 7; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 9000; return `${String(h + 1000).slice(0, 2)}-${String(h + 1000).slice(2)}`; };
export const tune = (band, mhz) => { const d = DIAL[band]; cm.band = band; cm.mhz = +Math.max(d.min, Math.min(d.max, mhz)).toFixed(3); };
export const bandOpen = (id) => { const b = BANDS.find((x) => x.id === id); return bandDepth(b) <= b.max; };
/** terrestrial radio (VHF, UHF, not satellite) on the comm buoy alone has no mast: a short reach */
export const noMast = () => antDepth('mast') > 5;
gates.ais = () => bandOpen('VHF');   // AIS is heard on the VHF mast
const sig = (c, s = sim.s) => Math.max(1, Math.round(44 - 16 * Math.log10(1 + distNm(s, c) / 5)));

/** Every contact, with the ones that follow a moving vessel (follow: its id) moved to where it is now (the DSV Meridian). */
const syncFollow = () => { for (const c of cm.contacts || []) if (c.follow) { const v = allVessels().find((x) => x.id === c.follow); if (v) { const p = posAt(v, sim.s.clock); c.lat = p.lat; c.lon = p.lon; } } };
export const allContacts = () => { syncFollow(); return [...(cm.contacts || []), ...hailContacts()]; };
export function scan() {
  const s = sim.s;
  if (!bandOpen(cm.band)) { cm.found = []; return { ok: false, msg: bandWhy(cm.band) }; }
  cm.found = allContacts().filter((c) => isActive(c) && c.band === cm.band && distNm(s, c) <= rangeOf(c))
    .map((c) => ({ id: c.id, mhz: c.mhz, dB: sig(c, s), brg: Math.round(bearing(s, c)), name: hailed().includes(c.id) || (c.vessel && c.vessel.ident) ? c.name : null, distress: !!c.distress }));
  esmFound(cm.found.map((f) => hailContacts().find((c) => c.id === f.id)).filter((c) => c && c.vessel).map((c) => c.vessel));   // ESM: a ship whose carrier is found becomes a track (letter E), or adds E to one
  return { ok: true, msg: cm.found.length ? `${cm.found.length} carrier${cm.found.length === 1 ? '' : 's'} found on ${cm.band}.` : `No carriers on ${cm.band}.` };
}
/** ESM sweep (Sensors station, ESM page): every radio band the antennas can hear, all at once. Finds vessels, bases, beacons and anything else
 * that is transmitting. Gives a bearing and a signal level, not a range. A ship found becomes a track (letter E), as scan() did on the Comms page. */
export const ESM_BANDS = ['HF', 'VHF', 'UHF'];
/** What a sweep over these bands would find now (nothing is filed): { found, closed }. Each finding has `at` set to now; the caller stamps it when it is shown. */
export function esmScan(bands = ESM_BANDS) {
  const s = sim.s, found = [], closed = [];
  for (const b of ESM_BANDS) {
    if (!bands.includes(b)) continue;
    if (!bandOpen(b)) { closed.push(b); continue; }
    for (const c of allContacts()) {
      if (!isActive(c) || c.band !== b || distNm(s, c) > (b === 'VHF' ? Math.min(rangeOf(c), vhfNm(s)) : rangeOf(c))) continue;   // VHF is line of sight: the mast's height above the water limits it (HF skywave and UHF are not)
      found.push({ at: s.clock, id: c.id, band: b, mhz: c.mhz, dB: sig(c, s), brg: Math.round(bearing(s, c)), kind: c.kind || (c.vessel ? 'ship' : 'other'), name: hailed().includes(c.id) || (c.vessel && c.vessel.ident) ? c.name : null, distress: !!c.distress, vessel: c.vessel || null });
    }
  }
  return { found, closed };
}
/** File some findings of a sweep on the scope (owner, 2026-12-10: contacts appear as the sweep passes their band and bearing, B-003). `entries` replace the same emitter; `final`
 *  ends the sweep: what these bands held before and was not found again is dropped, and the closed bands are recorded. Other bands keep what they found, and age. */
export function esmFile(bands, entries, closed = [], final = false, all = entries) {
  const s = sim.s, ids = new Set(entries.map((e) => e.id)), keep = new Set(all.map((e) => e.id));   // all: everything this sweep found, so the end keeps what was filed on the way
  const old = ((cm.esm && cm.esm.list) || []).filter((r) => (ids.has(r.id) ? false : !bands.includes(r.band) || !final || keep.has(r.id)));
  const list = [...entries.map((e) => ({ ...e, at: s.clock })), ...old];
  list.sort((a, b) => (b.distress - a.distress) || b.dB - a.dB);
  cm.esm = { at: s.clock, list, closed: final ? closed : (cm.esm ? cm.esm.closed : closed) };
  esmFound(list.filter((f) => f.vessel && entries.some((e) => e.id === f.id)).map((f) => f.vessel));
  return cm.esm;
}
/** The whole sweep at once (the old behaviour; the Sensors page now files it piece by piece as the arm turns). */
export function esmSweep(bands = ESM_BANDS) { const { found, closed } = esmScan(bands); return esmFile(bands, found, closed, true); }
function hailRaw() {
  const s = sim.s;
  if (!bandOpen(cm.band)) return { ok: false, closed: true, msg: bandWhy(cm.band) };   // closed: the antenna is under water, nothing to hear
  const step = DIAL[cm.band].fine;
  const c = stationAt(cm.band, cm.mhz);
  if (!c) { const x = cm.hailHook && cm.hailHook(cm.band, cm.mhz); return x || { ok: false, msg: 'Only static. Nobody answers on this frequency.' }; }
  if (distNm(s, c) > (c.band === 'VHF' ? Math.min(rangeOf(c), vhfNm(s)) : rangeOf(c))) return { ok: false, msg: c.band === 'LPI' ? `Too far for LPI${knownRange(c, s) == null ? '' : ` (${Math.round(knownRange(c, s))} nm)`}: its range is ${lpiRange()} nm. In the deep sound channel, ${SOFAR_M[0]} to ${SOFAR_M[1]} m, it carries ${LPI_SOFAR_NM} nm.` : `A faint carrier, but too far to answer${knownRange(c, s) == null ? '' : ` (${Math.round(knownRange(c, s))} nm)`}.` };
  const entry = { at: s.clock, id: c.id, name: c.name, text: c.reply, secure: cm.secure, band: c.band, mhz: c.mhz, route: c.band === 'UHF' ? 'NORPAC CH 26-H' : c.band === 'LPI' ? 'LPI ACOUSTIC (QUIET)' : `${c.band} DIRECT`, dist: knownRange(c, s) == null ? null : Math.round(knownRange(c, s)), distress: !!c.distress };
  cm.log = [entry, ...cm.log].slice(0, 6);
  if (c.vessel) c.vessel.ident = true;   // a ship that answers a hail gives its name
  if (!c.vessel && !hailed().includes(c.id)) gameState.updateProperty('mission.comms.hailed', [...hailed(), c.id]);
  document.dispatchEvent(new CustomEvent('comms-hail', { detail: { id: c.id, name: c.name, secure: cm.secure } }));
  return { ok: true, msg: `${c.name} answers.`, entry };
}

// ---- who can be called (owner, 2026-12-19, B-070) ----
// A SHIP has no frequency of her own: ships talk on the common channels and are hailed by NAME. A STATION (a port, a base, an organisation) has its own frequency.
// The lists show only what the Captain has MET: a ship that has answered or been identified (and is still afloat), a station that has answered a hail.
export const COMMON_VHF = [['CH 16', 156.8], ['CH 13', 156.65], ['CH 6', 156.3], ['CH 67', 156.375]];
export const onCommon = (mhz) => COMMON_VHF.some(([, m]) => Math.abs(m - mhz) < 0.0125);
export const isShip = (c) => !!c && (c.kind === 'ship' || String(c.id).startsWith('ship-'));
const HOME_STATIONS = ['oera-woodshole', 'oera-ops'];   // the Captain's own people are known from the start
/** What the ship knows of a traffic ship: her record in the shared contact file (docs/TRACKING.md, "Contacts page facts"), or null. Never her true place. `cm.facts` lets a test supply one. */
export function shipFacts(c) {
  if (cm.facts) return cm.facts(c);
  const id = c.vessel ? String(c.vessel.id) : c.follow ? String(c.follow) : String(c.id).replace(/^ship-/, '');
  const e = contactsFor('ship').find((x) => x.ref && String(x.ref.id) === id);
  return e && e.rec ? e.rec : null;
}
export const met = (c) => {
  if (c.vessel) { const r = shipFacts(c); return !!(r && r.ident && r.alive && !r.disabled); }   // a traffic ship: identified, afloat and on the ship's file (owner, B-070)
  if (isShip(c) || c.kind === 'sub') return true;                      // the scripted vessels of the story are known by name
  return hailed().includes(c.id) || HOME_STATIONS.includes(c.id) || (c.hidden && activated().includes(c.id));   // a station: once it has answered a hail (SCAN BAND finds it), or the Captain's own
};
// a ship or a submarine (traffic or the story's): she moves, so only her record can say where she is (B-119)
const isCraft = (c) => !!c.vessel || isShip(c) || c.kind === 'sub' || !!c.follow;
/** The range to a contact, only where the ship has a way to know it (owner, B-067): a charted station, or a ship whose record holds a place (rec.pos; a bearing alone gives none).
 *  Returns { nm, approx, ageS } or null. */
export function rangeFacts(c, s = sim.s) {
  if (!c) return null;
  if (!isCraft(c)) return { nm: distNm(s, c), approx: false, ageS: 0 };   // a charted station
  const r = shipFacts(c); if (!r || !r.pos) return null;
  return { nm: distNm(s, r.pos), approx: r.fix === 'tma' || (r.pos.err || 0) > 0.3, ageS: r.stale ? r.ageS || 0 : 0 };
}
export const knownRange = (c, s = sim.s) => { const f = rangeFacts(c, s); return f ? f.nm : null; };
/** A bearing the ship holds on a ship she cannot range: from her record's lines (sonar, ESM). */
export function knownBearing(c) { const r = c && isCraft(c) ? shipFacts(c) : null; const L = r && [...(r.lines || []), ...(r.esmLines || [])]; return L && L.length ? L[L.length - 1].brg : null; }
/** Call a ship by name: the Captain picks her from the list; the radio goes to a common channel if it is not on one. */
export function setTarget(id) { cm.target = id; if (cm.band !== 'VHF' || !onCommon(cm.mhz)) tune('VHF', COMMON_VHF[0][1]); }

// ---- the radio head (owner, 2026-12-14, B-056): any frequency can be hailed; what was said is kept per station ----
/** the station on a frequency, if one is there (the same test hail() uses) */
export const stationAt = (band, mhz) => {
  const step = DIAL[band].fine, t = cm.target && allContacts().find((x) => x.id === cm.target);
  if (t && band === 'VHF' && onCommon(mhz)) return t;   // a ship called by name, on a common channel
  return allContacts().find((x) => !isShip(x) && isActive(x) && x.band === band && Math.abs(x.mhz - mhz) < step * 0.6) || null;
};
const TALK = 'mission.comms.talk';
/** the key a frequency's talk is kept under: the station's id, or the band and frequency when nobody is there */
export const talkKey = (band, mhz) => { const c = stationAt(band, mhz); return c ? c.id : `${band}:${(+mhz).toFixed(3)}`; };
/** what was said on one key, oldest first: [{ at, who: 'out' | 'in', text }] (the last 12 lines, saved with the game) */
export const talkLog = (key) => (gameState.getProperty(TALK) || {})[key] || [];
function talkNote(key, who, text) { const all = { ...(gameState.getProperty(TALK) || {}) }; all[key] = [...(all[key] || []), { at: sim.s.clock, who, text }].slice(-12); gameState.updateProperty(TALK, all); }
/** the calling channels every radio has: [band, mhz, label] */
export const GUARDS = [['VHF', 156.8, 'CH 16 CALLING'], ['VHF', 121.5, 'AIR GUARD'], ['HF', 2.182, 'DISTRESS WATCH'], ['HF', 4.125, 'DISTRESS WATCH']];
export function hail() {
  const band = cm.band, mhz = cm.mhz, key = talkKey(band, mhz), r = hailRaw();
  if (!r.closed) { talkNote(key, 'out', `AQUA NOVA CALLING ON ${band} ${band === 'LPI' ? mhz.toFixed(1) + ' KHZ' : mhz.toFixed(3) + ' MHZ'}.`); talkNote(key, 'in', r.ok && r.entry ? r.entry.text : r.msg || 'Only static.'); }
  return r;
}

// ---- EMF detector: ferrous masses and power cables disturb the field (wrecks, docks) ----
export function emf(s = sim.s) {
  const t = Date.now() / 700;
  let uT = 38 + 2 * Math.sin(t) + 1.5 * Math.sin(t * 2.3), best = null;
  for (const p of s.pois || []) {
    const amp = p.type === 'wreck' ? 900 : p.type === 'dock' ? 400 : 0;
    if (!amp) continue;
    const d = distNm(s, p); if (d > 4) continue;
    const add = amp / (1 + (d / 0.35) ** 2); uT += add;
    if (!best || add > best.add) best = { add, d, p };
  }
  return { uT: Math.round(uT), brg: best ? Math.round(bearing(s, best.p)) : null, d: best ? best.d : null,
    what: best ? (best.p.type === 'wreck' ? 'Large metal mass' : 'Power cable') : null, name: best && best.d < 0.4 ? best.p.name : null };
}

/** Nicole hails the nearest station that can hear us now, on whichever band reaches it (owner, 2026-11-29). */
export function hailNearest() {
  const s = sim.s, all = allContacts().filter((c) => isActive(c) && c.band in DIAL).sort((a, b) => distNm(s, a) - distNm(s, b));
  const ok = all.find((c) => bandOpen(c.band) && distNm(s, c) <= (c.band === 'VHF' ? Math.min(rangeOf(c), vhfNm(s)) : rangeOf(c)));   // VHF is line of sight: the mast's height limits it, as in hail()
  if (!ok) {
    const near = all[0];
    if (!near) return { ok: false, text: 'There is nobody on the directory to call, Captain.' };
    return { ok: false, text: `Nobody can hear us right now, Captain. The nearest is ${near.name}, ${Math.round(distNm(s, near))} miles off on ${near.band}. ${bandOpen(near.band) ? 'Out of range.' : bandWhy(near.band)}` };
  }
  tune(ok.band, ok.mhz);
  const r = hail();
  return r.ok ? { ok: true, text: `I called ${ok.name} on ${ok.band}, ${Math.round(distNm(s, ok))} miles off. They answer: "${r.entry.text}" It is on the Comms screen.` } : { ok: false, text: r.msg };
}
