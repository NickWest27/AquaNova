// Commissioning lessons, Act 1 (docs/STORY.md "Commissioning arc"): the parts of Helm Lesson, Listening and Something in the Plant that need the ship's state.
// The missions are data (data/missions/); this file only watches the ship and sets the lesson flags they wait for, and places the one vessel Listening needs.
//   - Listening: a freighter without AIS is placed ahead of the ship, crossing the course. Alex teaches the listening steps on her.
//   - Something in the Plant: the cabin fan is off, then Water is a little damaged. SYS shows it; the Captain mends both at the engineering computer.
import { sim } from './sim.js';
import { traffic, posAt } from './traffic.js';
import { seafloor } from './seafloor.js';
import { gameState } from './persist.js';
import { view as tacView } from './tacView.js';
import { sweepAt } from './esmView.js';
import { eng, part, setPart } from './engineering.js';

export const LISTEN_ID = 's:listening';
const NM = 60;
const FAN = 'hvac.fan';   // the misconfiguration: the cabin fan is switched off
const DAMAGED = { id: 'water', hp: 45 };   // the small damage the Captain sends a team to
const WOODS_HOLE = { lat: 41.5223, lon: -70.6709 }, CLEAR_NM = 1.1;   // the buoyed channel ends about 1.2 nm from the berth
const get = (k) => gameState.getProperty(k);
const put = (k, v) => gameState.updateProperty(k, v);
const nmToLat = (nm) => nm / NM;
const nmToLon = (nm, lat) => nm / (NM * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

// Land blocks sound (B-100): she must be in water, inside the chart, with a clear line from the Aqua Nova. The first 0.3 nm at either end is forgiven, as in traffic.js (a pier sits on the coast).
const MIN_WATER_M = 10, BLOCKED_TICKS = 4;
const water = (p) => seafloor.inside(p.lat, p.lon) && (seafloor.depthAt(p.lat, p.lon) ?? 0) >= MIN_WATER_M;
export const clearFrom = (s, p) => water(p) && !(seafloor.crossesCoast(s, p, 0.3) && seafloor.crossesCoast(p, s, 0.3));
// where to try her, best first: [degrees off the bow, nm away, half the length of her leg in nm]. The first is the lesson's own (ahead and to starboard, crossing to port).
const TRIES = [[34, 11, 4]];
for (const half of [4, 2, 1]) for (const nm of [11, 7.2, 5, 3, 1.5]) for (const off of [34, -34, 0, 70, -70, 110, -110, 150, -150, 180]) TRIES.push([off, nm, half]);

/** The freighter (a loud one, so she is heard well before she is close): ahead of the ship and to starboard, crossing to port at 8 knots; elsewhere if land is in the way.
 *  No AIS, so she is found by ear. Null when no open water can be seen from the ship (tried again at the next look). */
export function lessonVessel(s = sim.s, now = s.clock, ease = 0) {   // ease: how many times she has gone unheard; each one brings her nearer and makes her louder
  if (!seafloor.ready) return null;
  const k = traffic.cfg.kinds.cargo, fac = (sim.world.factions || {})[k.faction] || {};
  const from = (p, deg, nm) => { const r = (deg * Math.PI) / 180; return { lat: p.lat + nmToLat(Math.cos(r) * nm), lon: p.lon + nmToLon(Math.sin(r) * nm, p.lat) }; };
  for (const [off, far, half] of TRIES) {
    const nm = Math.max(1.5, far - 2 * ease);
    const brg = s.heading + off, mid = from(s, brg, nm), side = off < 0 ? 90 : -90;   // across the line of sight, toward the other bow
    const A = from(mid, brg - side, half), B = from(mid, brg + side, half);
    const ok = [0, 0.25, 0.5, 0.75, 1].every((u) => clearFrom(s, { lat: A.lat + (B.lat - A.lat) * u, lon: A.lon + (B.lon - A.lon) * u })) && !seafloor.crossesCoast(A, B);
    if (!ok) continue;
    const L = half * 2, kt = 8, phase = ((0.5 - ((now / 3600) * kt) / L) % 2 + 2) % 2;   // she starts in the middle of the leg just checked, heading for B
    return { id: LISTEN_ID, scripted: true, lesson: true, mission: 'listening', kind: 'cargo', faction: k.faction, factionName: fac.name || k.faction, stance: 'neutral', label: k.label, size: k.size,
      kt, A, B, L, phase, boldness: 0, ais: false, quiet: 4 + 2 * ease, noIdent: true, bias: 0.4, name: 'MV Harbor Star', mhz: 156.8, reply: 1, ident: false, alerted: false, dyn: null, hitAt: -1e9, placedAt: now };
  }
  return null;
}
const vessel = () => traffic.lesson.find((v) => v.id === LISTEN_ID) || null;
const shownVessel = () => traffic.active.find((a) => a.v.id === LISTEN_ID && a.shown) || null;
let blocked = 0, ease = 0;
const UNHEARD_S = 900, MAX_EASE = 3;   // a quarter of an hour of game time with nothing heard: the sea is noisy today, so she comes nearer
// a revert or an eject drops the lesson's vessel: what she had learned about her (identified) belongs to the dropped moment
for (const ev of ['game-reverted', 'game-held']) document.addEventListener(ev, () => { traffic.lesson = []; traffic.candKey = ''; blocked = 0; ease = 0; });
const place = () => { const v = lessonVessel(sim.s, sim.s.clock, ease); if (!v) return; blocked = 0; traffic.lesson = [v]; traffic.candKey = ''; sim.touch(); };

/** One look at the ship. `st(id)` is an objective's status, `flag(name)` sets a lesson flag (both from app.js). Called about once a second. */
export function tick(st, flag) {
  const s = sim.s; if (!s || !traffic.ready) return;
  // ---- Helm Lesson: clear of the Woods Hole passage ----
  if (st('helmLesson_passage') === 'active' && !s.docked && Math.hypot((s.lat - WOODS_HOLE.lat) * NM, (s.lon - WOODS_HOLE.lon) * NM * 0.75) >= CLEAR_NM) flag('cleared_passage');
  // ---- Listening ----
  const lsn = ['hear', 'waterfall', 'esm', 'tac', 'identify'].some((o) => st('listening_' + o) === 'active');
  if (lsn && !get('tutorial.identified_contact')) {
    let v = vessel();
    const far = v && Math.hypot((v.A.lat + v.B.lat) / 2 - s.lat, ((v.A.lon + v.B.lon) / 2 - s.lon) * 0.8) * NM > 14;   // the ship has left her behind: place her again, ahead
    blocked = v && !clearFrom(s, posAt(v, s.clock)) ? blocked + 1 : 0;   // she, or we, have moved behind land
    const unheard = v && !shownVessel() && s.clock - v.placedAt >= UNHEARD_S && ease < MAX_EASE;
    if (unheard) ease++;
    if (!v || unheard || (far && !shownVessel()) || blocked >= BLOCKED_TICKS) place();
    v = vessel();
    if (v) v.noIdent = st('listening_identify') !== 'active';   // she stays a stranger until the identify step (B-113)
    if (st('listening_hear') === 'active' && shownVessel()) flag('heard_contact');
    if (st('listening_tac') === 'active' && tacView.byTac && String(tacView.sel || '').includes(LISTEN_ID)) flag('tac_picked');
    if (st('listening_esm') === 'active' && sweepAt() != null && v && sweepAt() >= v.placedAt) flag('esm_swept');
    if (v && v.ident && st('listening_identify') === 'active') flag('identified_contact');
  }
  // ---- Something in the Plant ----: first a switch the Captain puts back, then a small damaged system for which the Captain sends a team. Nothing starts by itself.
  if (get('progress.plantFault') && !get('progress.faultPlanted')) {
    setPart(FAN, false); put('progress.faultPlanted', true); sim.touch();
  }
  if (st('plant_fan') === 'active' && part(FAN)) flag('fan_on');
  if (st('plant_team') === 'active') {
    const e = eng();
    if (!get('progress.waterPlanted')) { if (e.health[DAMAGED.id] > DAMAGED.hp) e.health[DAMAGED.id] = DAMAGED.hp; put('progress.waterPlanted', true); sim.touch(); }
    if (e.repairs.some((r) => r.id === DAMAGED.id) || e.health[DAMAGED.id] >= 100) flag('team_sent');
  }
}
