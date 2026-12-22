// Commissioning lessons, Act 1 (docs/STORY.md "Commissioning arc"): the parts of Helm Lesson, Listening and Something in the Plant that need the ship's state.
// The missions are data (data/missions/); this file only watches the ship and sets the lesson flags they wait for, and places the one vessel Listening needs.
//   - Listening: a freighter without AIS is placed ahead of the ship, crossing the course. Alex teaches the listening steps on her.
//   - Something in the Plant: Heating/cooling is hurt a little (a harmless fault). The Captain sees it on SYS, then in Engineering with Doyle.
import { sim } from './sim.js';
import { traffic, posAt } from './traffic.js';
import { seafloor } from './seafloor.js';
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

// Land blocks sound (B-100): she must be in water, inside the chart, with a clear line from the Aqua Nova. The first 0.3 nm at either end is forgiven, as in traffic.js (a pier sits on the coast).
const MIN_WATER_M = 10, BLOCKED_TICKS = 4;
const water = (p) => seafloor.inside(p.lat, p.lon) && (seafloor.depthAt(p.lat, p.lon) ?? 0) >= MIN_WATER_M;
export const clearFrom = (s, p) => water(p) && !(seafloor.crossesCoast(s, p, 0.3) && seafloor.crossesCoast(p, s, 0.3));
// where to try her, best first: [degrees off the bow, nm away, half the length of her leg in nm]. The first is the lesson's own (ahead and to starboard, crossing to port).
const TRIES = [[34, 7.2, 4]];
for (const half of [4, 2, 1]) for (const nm of [7.2, 5, 3, 1.5]) for (const off of [34, -34, 0, 70, -70, 110, -110, 150, -150, 180]) TRIES.push([off, nm, half]);

/** The freighter (a loud one, so she is heard well before she is close): ahead of the ship and to starboard, crossing to port at 8 knots; elsewhere if land is in the way.
 *  No AIS, so she is found by ear. Null when no open water can be seen from the ship (tried again at the next look). */
export function lessonVessel(s = sim.s, now = s.clock) {
  if (!seafloor.ready) return null;
  const k = traffic.cfg.kinds.cargo, fac = (sim.world.factions || {})[k.faction] || {};
  const from = (p, deg, nm) => { const r = (deg * Math.PI) / 180; return { lat: p.lat + nmToLat(Math.cos(r) * nm), lon: p.lon + nmToLon(Math.sin(r) * nm, p.lat) }; };
  for (const [off, nm, half] of TRIES) {
    const brg = s.heading + off, mid = from(s, brg, nm), side = off < 0 ? 90 : -90;   // across the line of sight, toward the other bow
    const A = from(mid, brg - side, half), B = from(mid, brg + side, half);
    const ok = [0, 0.25, 0.5, 0.75, 1].every((u) => clearFrom(s, { lat: A.lat + (B.lat - A.lat) * u, lon: A.lon + (B.lon - A.lon) * u })) && !seafloor.crossesCoast(A, B);
    if (!ok) continue;
    const L = half * 2, kt = 8, phase = ((0.5 - ((now / 3600) * kt) / L) % 2 + 2) % 2;   // she starts in the middle of the leg just checked, heading for B
    return { id: LISTEN_ID, scripted: true, lesson: true, mission: 'listening', kind: 'cargo', faction: k.faction, factionName: fac.name || k.faction, stance: 'neutral', label: k.label, size: k.size,
      kt, A, B, L, phase, boldness: 0, ais: false, quiet: 5, bias: 0.4, name: 'MV Harbor Star', mhz: 156.8, reply: 1, ident: false, alerted: false, dyn: null, hitAt: -1e9, placedAt: now };
  }
  return null;
}
const vessel = () => traffic.lesson.find((v) => v.id === LISTEN_ID) || null;
const shownVessel = () => traffic.active.find((a) => a.v.id === LISTEN_ID && a.shown) || null;
let blocked = 0;
const place = () => { const v = lessonVessel(); if (!v) return; blocked = 0; traffic.lesson = [v]; traffic.candKey = ''; sim.touch(); };

/** One look at the ship. `st(id)` is an objective's status, `flag(name)` sets a lesson flag (both from app.js). Called about once a second. */
export function tick(st, flag) {
  const s = sim.s; if (!s || !traffic.ready) return;
  // ---- Listening ----
  const lsn = ['hear', 'waterfall', 'esm', 'tac', 'identify'].some((o) => st('listening_' + o) === 'active');
  if (lsn && !get('tutorial.identified_contact')) {
    let v = vessel();
    const far = v && Math.hypot((v.A.lat + v.B.lat) / 2 - s.lat, ((v.A.lon + v.B.lon) / 2 - s.lon) * 0.8) * NM > 14;   // the ship has left her behind: place her again, ahead
    blocked = v && !clearFrom(s, posAt(v, s.clock)) ? blocked + 1 : 0;   // she, or we, have moved behind land
    if (!v || (far && !shownVessel()) || blocked >= BLOCKED_TICKS) place();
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
