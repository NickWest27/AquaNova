// Commissioning lessons, Act 1 (docs/STORY.md "Commissioning arc"): the parts of Helm Lesson, Listening and Something in the Plant that need the ship's state.
// The missions are data (data/missions/); this file only watches the ship and sets the lesson flags they wait for, and places the one vessel Listening needs.
//   - Listening: a freighter without AIS is placed ahead of the ship, crossing the course. Alex teaches the listening steps on her.
//   - Something in the Plant: Heating/cooling is hurt a little (a harmless fault). The Captain sees it on SYS, then in Engineering with Doyle.
import { sim } from './sim.js';
import { traffic } from './traffic.js';
import { gameState } from './persist.js';
import { view as tacView } from './tacView.js';
import { sweepAt } from './esmView.js';
import { eng, repair } from './engineering.js';

export const LISTEN_ID = 's:listening';
const NM = 60;
const FAULT = { id: 'hvac', hp: 35 };
const get = (k) => gameState.getProperty(k);
const put = (k, v) => gameState.updateProperty(k, v);
const nmToLat = (nm) => nm / NM;
const nmToLon = (nm, lat) => nm / (NM * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

/** The freighter (a loud one, so she is heard well before she is close): 6 nm ahead of the ship and 4 nm to starboard, crossing the course to port at 8 knots. No AIS, so she is found by ear (a listener must hear her first). */
export function lessonVessel(s = sim.s, now = s.clock) {
  const k = traffic.cfg.kinds.cargo, fac = (sim.world.factions || {})[k.faction] || {};
  const h = (s.heading * Math.PI) / 180, fwd = { x: Math.sin(h), y: Math.cos(h) }, stbd = { x: Math.cos(h), y: -Math.sin(h) };   // unit vectors (east, north) in nm
  const at = (a, b) => ({ lat: s.lat + nmToLat(fwd.y * a + stbd.y * b), lon: s.lon + nmToLon(fwd.x * a + stbd.x * b, s.lat) });
  const A = at(6, 4), B = at(6, -4);
  return { id: LISTEN_ID, scripted: true, lesson: true, mission: 'listening', kind: 'cargo', faction: k.faction, factionName: fac.name || k.faction, stance: 'neutral', label: k.label, size: k.size,
    kt: 8, A, B, L: 8, phase: 0, boldness: 0, ais: false, quiet: 5, bias: 0.4, name: 'MV Harbor Star', mhz: 156.8, reply: 1, ident: false, alerted: false, dyn: null, hitAt: -1e9, placedAt: now };
}
const vessel = () => traffic.lesson.find((v) => v.id === LISTEN_ID) || null;
const shownVessel = () => traffic.active.find((a) => a.v.id === LISTEN_ID && a.shown) || null;
const place = () => { traffic.lesson = [lessonVessel()]; traffic.candKey = ''; sim.touch(); };

/** One look at the ship. `st(id)` is an objective's status, `flag(name)` sets a lesson flag (both from app.js). Called about once a second. */
export function tick(st, flag) {
  const s = sim.s; if (!s || !traffic.ready) return;
  // ---- Listening ----
  const lsn = ['hear', 'waterfall', 'esm', 'tac', 'identify'].some((o) => st('listening_' + o) === 'active');
  if (lsn && !get('tutorial.identified_contact')) {
    let v = vessel();
    const far = v && Math.hypot((v.A.lat + v.B.lat) / 2 - s.lat, ((v.A.lon + v.B.lon) / 2 - s.lon) * 0.8) * NM > 14;   // the ship has left her behind: place her again, ahead
    if (!v || (far && !shownVessel())) place();
    v = vessel();
    if (st('listening_hear') === 'active' && shownVessel()) flag('heard_contact');
    if (st('listening_tac') === 'active' && tacView.byTac && String(tacView.sel || '').includes(LISTEN_ID)) flag('tac_picked');
    if (st('listening_esm') === 'active' && sweepAt() != null && v && sweepAt() >= v.placedAt) flag('esm_swept');
    if (v && v.ident && st('listening_identify') === 'active') flag('identified_contact');
  }
  // ---- Something in the Plant ----
  if (get('progress.plantFault') && !get('progress.faultPlanted')) {
    const e = eng(); if (e.health[FAULT.id] > FAULT.hp) e.health[FAULT.id] = FAULT.hp;
    put('progress.faultPlanted', true); sim.touch();
  }
  if (get('progress.faultPlanted') && get('tutorial.fault_eng') && !get('progress.faultRepairStarted')) {
    put('progress.faultRepairStarted', true);
    const e = eng(); if (e.health[FAULT.id] < 100) repair(FAULT.id);   // Doyle puts a team on it himself: the full repair lesson comes after the speed trial
  }
}
