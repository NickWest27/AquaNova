// The launch bay: how AURAs and the away boat (the shuttle, Tern) leave and return, and what the bay costs the ship.
//  - A launch takes 1 minute with the doors open; so does taking a craft aboard (+10 s to cycle the shuttle's airlock).
//  - Doors open above 8 kt: the ship takes damage, faster the faster she goes (owner, 2026-12-09).
//    Above 15 kt the doors are damaged (dry dock only): speed is held to normal full power or 15 kt, and super cruise is off. Old note: Above 10 kt: the doors themselves are permanently damaged
//    (dry dock repair only, no dry dock built yet; `repairDoors()` is the hook) and slower to work.
//  - Remora uses the bay too: one minute out, then its tether keeps the doors open (speed rules apply the whole time) and blocks every other
//    launch and recovery until it is back. It needs no charge, but the science team unload its samples and re-equip it (5 min + 2 min a sample).
//  - AURAs and the shuttle recharge while racked (2 h for a full charge, in proportion to what was used).
//  - Shuttle: 20 kt, 6 h on a full charge, airlocks 10 s. It carries crew and supplies between the ship and a dock, and away teams:
//    2 cockpit seats and 6 passenger seats. Two pilots is usual; one pilot and a radio link (ship or shore within 20 nm) is enough.
//    It has navigation and radio but no scanning gear.
import { sim, toward, auraName, MAX_KT, TIMESCALE, SURFACE_M, SURFACE_KT, AURA_CHARGE_H, AURA_LOW_PCT } from './sim.js';
import { enemyDock } from './reputation.js';
import { seafloor } from './seafloor.js';
import { planRoute } from './route.js';
import { SHUTTLE_NAME } from './topics.js';
import { research, samples } from './science.js';
import { TETHER_REPAIR_S } from './rov.js';
import { retire, say } from './notify.js';
import { gameState } from './persist.js';

export { SHUTTLE_NAME };
export const BAY_SAFE_KT = 8, DOOR_DAMAGE_KT = 15, LAUNCH_S = 60, AIRLOCK_S = 10;
export const FETCH_RECOVER_S = 300;   // minutes on scene bringing a craft aboard the Tern
export const SHUTTLE_SEATS = 6, SHUTTLE_COCKPIT = 2, SHUTTLE_LINK_NM = 20, SHUTTLE_KT = 20, SHUTTLE_CHARGE_H = 2, MIN_LAUNCH_PCT = 20, LOW_PCT = 15;
export const TERN_SAFE_M = 800, TERN_CRUSH_M = 1000, TERN_HOLD_M = 600, TERN_STANDOFF_NM = 0.25, TERN_CRUISE_M = 20;   // the Tern is a shuttle, not a deep sea vehicle
export const O2_CREW = 8, O2_CHARGE_H = 1, REMORA_REARM_S = 300, REMORA_UNLOAD_S = 120;   // air lasts O2 hours with 8 aboard; Remora: 5 min to re-equip plus 2 min per sample unloaded
/** Shuttle battery life on a full charge: 1 h to start, research makes it 3 h then 6 h. */
export const shuttleHours = () => (research.has('shuttle-battery-6') ? 6 : research.has('shuttle-battery-3') ? 3 : 1);
/** Air supply in hours with all 8 seats taken (fewer aboard lasts longer): 8 h, 10 h after research. */
export const shuttleO2Hours = () => (research.has('shuttle-o2') ? 9 : 7);
export const aboard = (sh) => (sh.pilots == null ? SHUTTLE_COCKPIT : sh.pilots) + (sh.pax || 0);
/** Hours of air left at the present load. */
export const o2HoursLeft = (sh) => (Math.max(0, (sh.o2 == null ? 100 : sh.o2)) / 100) * shuttleO2Hours() * (O2_CREW / Math.max(1, aboard(sh)));
export const DOOR_CREW_PH = 30, BROKEN_FLOOR = 40;   // a repair crew mends 30% of door damage an hour; once the doors are broken (over 15 kt) the crew can only get them down to 40%
const HULL_PER_KT_S = 0.015, DOOR_PER_KT_S = 0.01;   // % per knot over the limit per game second

export const TERN_SEARCH_KT = 10;
export const passable = (lat, lon) => { const d = seafloor.depthAt(lat, lon) ?? 0; return d >= 3 || (d > 0.5 && !!(sim.harborAt && sim.harborAt({ lat, lon }))); };   // a harbour is narrower than the grid: near a dock any water will do (the ship's harbour rule, sim.js)
// Six docking ports (owner, 2026-12-03; the room is the launch bay): ports 1, 3, 4, 6 for the AURAs (b.tubes[n]), port 2 for the Tern and port 5 for Remora (b.ops.shuttle,
// b.ops.rov). All six cycle on their own: the Tern and Remora can launch or recover at the same time, and Remora's tether holds only her own doors.
// b.op is kept as a read-only view for older code and saves: the Tern's op, else Remora's (setting it to null clears both).
function withOps(b) {
  if (!b.ops) { const old = Object.getOwnPropertyDescriptor(b, 'op'); b.ops = {}; if (old && old.value) b.ops[old.value.craft] = old.value; delete b.op; }
  if (!Object.getOwnPropertyDescriptor(b, 'op')) Object.defineProperty(b, 'op', { configurable: true, enumerable: false, get() { return b.ops.shuttle || b.ops.rov || null; }, set(v) { if (!v) b.ops = {}; else b.ops[v.craft] = v; } });
  return b;
}
export const bay = () => { const b = sim.s.bay || (sim.s.bay = { doorDmg: 0, base: 0, rearm: null, relaunch: {}, launchAll: false }); if (!b.tubes) b.tubes = {}; return withOps(b); };
export const rack = () => sim.s.rack || (sim.s.rack = {});
/** Who is away on a mission (owner, 2026-12-12, B-021): the Tern carries crew as numbers, not names, so the away team is taken in a fixed order:
 *  Lt. Washington first, then Chief Doyle, then Dr. Patel. Counted: the Tern's pilots and passengers while she is out, the people ashore,
 *  and the team of an away trip while the Captain sleeps. Sprites for those crew are hidden in their rooms (scene.js) until they are back. */
export function awayCrew() {
  const sh = sim.s.shuttle, out = sh && sh.state !== 'bay' ? (sh.pilots == null ? SHUTTLE_COCKPIT : sh.pilots) + (sh.pax || 0) : 0;
  const trip = sim.away && sim.away.trip && !sim.away.trip.fin ? 2 : 0;
  return new Set(['security', 'engineering', 'science'].slice(0, Math.min(3, out + ((sh && sh.ashore) || 0) + trip)));
}
export const shuttle = () => sim.s.shuttle || (sim.s.shuttle = { state: 'bay', bat: 100, mode: 'follow' });
const mannedDefaults = (sh) => { if (sh.depth == null) sh.depth = 0; if (sh.o2 == null) sh.o2 = 100; if (sh.pilots == null) sh.pilots = SHUTTLE_COCKPIT; if (sh.pax == null) sh.pax = 0; if (sh.ashore == null) sh.ashore = 0; return sh; };
/** Who rides: pilots 0 to 2, passengers 0 to 6. Only while the shuttle is in the bay. */
export function setManning(pilots, pax, byCaptain = true) { const sh = mannedDefaults(shuttle()); if (sh.state !== 'bay') return { ok: false, why: 'out' }; if (byCaptain) sh.manSet = true; sh.pilots = Math.max(0, Math.min(SHUTTLE_COCKPIT, pilots)); sh.pax = Math.max(0, Math.min(SHUTTLE_SEATS, pax)); sim.touch(); return { ok: true, pilots: sh.pilots, pax: sh.pax }; }
/** Radio link for a single pilot: within range of the ship, or of a shore station at a dock. */
export const shuttleLink = (sh) => toward(sim.s, sh).nm <= SHUTTLE_LINK_NM || docks().some((p) => toward(sh, p).nm <= SHUTTLE_LINK_NM);
export const rackBat = (n) => (rack()[n] == null ? 100 : rack()[n]);
/** Game seconds a launch or recovery takes now: a damaged door is slower. */
export const opSeconds = () => LAUNCH_S * (1 + bay().doorDmg / 50);
export const busy = (craft) => (craft ? !!bay().ops[craft] : !!(bay().ops.rov || bay().ops.shuttle));   // that craft's docking port is cycling (no craft: either)
/** AURA n's own docking port is cycling. */
export const tubeBusy = (n) => !!bay().tubes[n];
const docks = () => sim.s.pois.filter((p) => p.type === 'dock');
export const dockList = docks;
/** Range of the shuttle on its present charge, in nm, keeping the 15% reserve. */
export const shuttleRangeNm = () => { const sh = mannedDefaults(shuttle()); return SHUTTLE_KT * Math.min(shuttleHours() * Math.max(0, sh.bat - LOW_PCT) / 100, shuttleO2Hours() * (O2_CREW / Math.max(1, aboard(sh))) * Math.max(0, sh.o2 - LOW_PCT) / 100); };

/** An AURA's own docking port: the same safe-speed rule, no outer door (no door damage, no tether in the way). */
function startTube(op) { const b = bay(); if (b.tubes[op.n]) return { ok: false, why: 'busy' }; if (sim.s.speed > BAY_SAFE_KT && !b.override) return { ok: false, why: 'fast' }; b.tubes[op.n] = { t: 0, dur: LAUNCH_S, air: 0, ...op }; sim.touch(); sim.emit('bay-op', b.tubes[op.n]); return { ok: true, secs: LAUNCH_S }; }
function startOp(op) { const b = bay(); if (op.craft === 'aura') return startTube(op); if (b.ops[op.craft]) return { ok: false, why: 'busy' }; if (sim.s.speed > BAY_SAFE_KT && !b.override) return { ok: false, why: 'fast' }; if (b.doorDmg >= 100) return { ok: false, why: 'doors' }; const o = b.ops[op.craft] = { t: 0, dur: opSeconds(), air: 0, ...op }; sim.touch(); sim.emit('bay-op', o); return { ok: true, secs: o.dur + o.air }; }

/** Start a one-minute AURA launch. Picks the racked AURA with the most charge. */
export function launchAura(want) {
  const s = sim.s; if (s.docked) return { ok: false, why: 'docked' };
  const used = new Set(s.auras.map((w) => w.n)); const free = [1, 2, 3, 4].filter((n) => !used.has(n) && !tubeBusy(n));   // not out, and its docking port not already cycling
  if (!free.length) return { ok: false, why: s.auras.length >= 4 ? 'full' : 'busy' };
  const pick = want && free.includes(want) ? want : free.sort((a, b) => rackBat(b) - rackBat(a))[0];
  if (rackBat(pick) < MIN_LAUNCH_PCT) return { ok: false, why: 'charge', n: pick, bat: rackBat(pick) };
  const r = startOp({ kind: 'launch', craft: 'aura', n: pick }); return r.ok ? { ...r, n: pick } : r;
}
/** Too fast to open a launch bay (owner, 2026-12-01: the Launch buttons grey out; a tap says why). */
export const tooFastToLaunch = () => sim.s.speed > BAY_SAFE_KT && !bay().override;
/** Take the AURA waiting alongside aboard even though the ship is over the safe speed (the doors will cost us). */
export function receiveAuraNow(n) { const w = sim.s.auras.find((q) => q.n === n && q.arrived); if (!w) return { ok: false, why: 'none' }; return startOp({ kind: 'recover', craft: 'aura', n }); }
/** The Captain sends every AURA out. The bay launches them one at a time (one minute each), as each has the charge. */
export function launchAllAuras() {
  const s = sim.s, b = bay(); if (s.docked) return { ok: false, why: 'docked' };
  if (s.speed > BAY_SAFE_KT && !sim.away) return { ok: false, why: 'fast' };
  const free = [1, 2, 3, 4].filter((n) => !s.auras.some((w) => w.n === n));
  if (!free.length) return { ok: false, why: 'full' };
  if (free.every((n) => rackBat(n) < MIN_LAUNCH_PCT)) return { ok: false, why: 'charge' };
  b.launchAll = true; sim.touch(); return { ok: true, count: free.length };
}
/** Remora leaves through the bay: one minute, then the doors stay open for its tether until it is recovered. */
export function launchRemora() {
  const s = sim.s, b = bay(); if (s.rov) return { ok: false, why: s.rov.lost ? 'lost' : 'out' }; if (s.docked) return { ok: false, why: 'docked' };
  if (b.tetherFix) return { ok: false, why: 'tetherfix', mins: Math.ceil((b.tetherFix.dur - b.tetherFix.t) / 60) };   // a new tether is being fitted
  if (b.tetherBroken) return { ok: false, why: 'tetherfix', mins: Math.ceil(TETHER_REPAIR_S / 60) };
  if (b.rearm) return { ok: false, why: 'rearm', mins: Math.ceil((b.rearm.dur - b.rearm.t) / 60) };
  return startOp({ kind: 'launch', craft: 'rov' });
}
// only close alongside (owner, 2026-12-02): within about 55 m and 6 m of our depth; Auto return brings her there
export const ROV_ALONGSIDE_NM = 0.03;
export function recoverRemora() { const s = sim.s; if (!s.rov) return { ok: false, why: 'aboard' }; if (s.rov.lost) return { ok: false, why: 'lost' }; if (toward(s, s.rov).nm > ROV_ALONGSIDE_NM || Math.abs((s.rov.depth || 0) - s.depth) > 6) return { ok: false, why: 'far' }; return startOp({ kind: 'recover', craft: 'rov' }); }
/** The steps of a main bay launch or recovery (owner, 2026-12-02: status updates; the sounds match the steps; the Tern's airlock takes as long as
 *  Remora's). Each step: [what the bay computer says, its share of the cycle, the sounds at its start]. The flood and the pump are the long part
 *  and have the same share for both craft, so the airlock time is the same. app.js plays the sounds from opPlan(). */
const FLOOD = 4, PUMP = 4;
const BAY_STEPS = {
  rov: {
    launch: [['Attaching the tether', 1], ['Hoisting into position', 1], ['Booting up', 1, ['powerUp']], ['Calibrating', 1], ['Closing the inner doors', 0.5, ['hatchClose']],
      ['Flooding the docking port', FLOOD, ['airlockFlood', 'loop:bayFlood']], ['Opening the outer doors', 0.6, ['stop', 'hatchOpen']], ['Away', 0.4]],
    recover: [['Guiding her into the docking port', 1], ['Closing the outer doors', 0.6, ['hatchClose']], ['Pumping the docking port dry', PUMP, ['airlockDrain', 'loop:bayPump']],
      ['Opening the inner doors', 0.5, ['stop', 'hatchOpen']], ['Hoisting onto the cradle', 1], ['Detaching the tether', 0.8], ['Powering down', 0.6, ['powerDown']]] },
  shuttle: {
    launch: [['Safety checks', 1], ['Crew buckling in', 0.8], ['Sealing the hatch', 0.5, ['hatchClose']], ['Powering up', 0.7, ['powerUp']], ['Aligning the INS', 0.6],
      ['Flooding the docking port', FLOOD, ['airlockFlood', 'loop:bayFlood']], ['Opening the outer doors', 0.6, ['stop', 'hatchOpen']], ['Away', 0.4]],
    recover: [['Guiding her into the docking port', 1], ['Closing the outer doors', 0.6, ['hatchClose']], ['Pumping the docking port dry', PUMP, ['airlockDrain', 'loop:bayPump']],
      ['Opening the inner doors', 0.5, ['stop', 'hatchOpen']], ['Securing her on the cradle', 1], ['Opening her hatch', 0.5, ['hatchOpen']], ['Crew disembarking', 1.2]] } };
const stepsOf = (op) => op && BAY_STEPS[op.craft] && BAY_STEPS[op.craft][op.kind];
/** [[fraction of the cycle, sound], ...] for app.js. */
export function opPlan(op) { const L = stepsOf(op); if (!L) return null; const tot = L.reduce((a, x) => a + x[1], 0); let at = 0; const out = []; for (const [, w, cues] of L) { for (const c of cues || []) out.push([at / tot, c]); at += w; } return out; }
/** The step a main bay launch or recovery is at, from how far along it is. */
/** The step names of a main-bay op, in order. */
export const stepNames = (op) => (stepsOf(op) || []).map((x) => x[0]);
export function opStep(op) { const L = stepsOf(op); if (!L) return null; const tot = L.reduce((a, x) => a + x[1], 0), f = Math.min(0.999, op.t / ((op.dur + (op.air || 0)) || 1)) * tot; let at = 0; for (const [name, w] of L) { at += w; if (f < at) return name; } return L[L.length - 1][0]; }
// An AURA's own bay (owner, 2026-12-02: the AURA status should show launching and recovering)
const AURA_STEPS = { launch: ['Running up its systems', 'Flooding the docking port', 'Opening the outer doors', 'Launching'],   // owner, 2026-12-03: six launch bays, each with an inner door and outer doors (no hatches, no main bay)
  recover: ['Guiding it into the docking port', 'Closing the outer doors', 'Pumping the docking port dry', 'On the charger'] };
/** What an AURA's bay is doing: { kind: 'launch' | 'recover', step, left (s) } or null. */
export function tubeStatus(n) { const op = bay().tubes[n]; if (!op) return null; const L = AURA_STEPS[op.kind] || AURA_STEPS.launch, f = Math.min(0.999, op.t / (op.dur || 1)); return { kind: op.kind, step: L[Math.floor(f * L.length)], left: Math.max(0, Math.ceil(op.dur - op.t)) }; }
export const remoraRearm = () => bay().rearm;
/** Re-equipping Remora (owner, 2026-12-02): unloading the samples takes the first half of the time, re-equipping her the rest. With no samples it is all re-equipping. */
export const rearmUnloadS = (rr) => (rr && rr.load ? rr.dur / 2 : 0);
export const rearmStep = (rr) => (!rr ? null : rr.t < rearmUnloadS(rr) ? 'Unloading samples' : 'Re-equipping');
export function launchShuttle() {
  const s = sim.s, sh = mannedDefaults(shuttle()); if (sh.state !== 'bay') return { ok: false, why: 'out' }; if (s.docked) return { ok: false, why: 'docked' };
  if (sh.pilots < 1) return { ok: false, why: 'pilot' };
  if (sh.bat < MIN_LAUNCH_PCT) return { ok: false, why: 'charge', bat: sh.bat };
  if (sh.o2 < MIN_LAUNCH_PCT) return { ok: false, why: 'o2', o2: sh.o2 };
  if (sim.s.depth > TERN_SAFE_M) return { ok: false, why: 'deep' };
  return startOp({ kind: 'launch', craft: 'shuttle' });
}
export function recoverShuttle() {
  const sh = shuttle(); if (sh.state !== 'out' || sh.mode !== 'follow') return { ok: false, why: 'away' };
  if (sh.standoff) return { ok: false, why: 'standoff' };
  if (toward(sim.s, sh).nm > 0.2) return { ok: false, why: 'far' };
  return startOp({ kind: 'recover', craft: 'shuttle' });   // the airlock is a step of the cycle, as long as Remora's (owner, 2026-12-02)
}
/** Send the shuttle to a dock with crew and supplies: out, a 10 s airlock cycle, and home. */
export function sendShuttle(poi, stay = false) {
  if (enemyDock(poi)) return { ok: false, why: 'enemy' };   // no supplies from an enemy base, colony or port
  const sh = mannedDefaults(shuttle()); if (sh.state !== 'out' || sh.mode !== 'follow' || sh.dead) return { ok: false, why: 'away' };
  const trip = toward(sh, poi).nm + toward(poi, sim.s).nm, range = shuttleRangeNm();
  if (trip > range) return { ok: false, why: 'range', trip, range };
  Object.assign(sh, { stay: !!stay && sh.pax > 0, mode: 'going', dest: { id: poi.id, name: poi.name, lat: poi.lat, lon: poi.lon }, route: null, air: 0 }); sh.depth = Math.max(sh.depth || 0, sh.holdDepth == null ? TERN_CRUISE_M : sh.holdDepth); sh.mission = { kind: sh.supply ? 'supply' : 'dock', dest: sh.dest }; sim.touch();
  return { ok: true, nm: toward(sh, poi).nm, hours: toward(sh, poi).nm / SHUTTLE_KT };
}
/** Send the Tern to pick up Remora after her tether parted: she goes to where Remora was lost, takes her aboard and comes home.
 *  Remora comes into the ship with the Tern (and her samples go through the usual unloading). */
export function fetchRemora() {
  const s = sim.s, r = s.rov, sh = mannedDefaults(shuttle());
  if (!r || !r.lost) return { ok: false, why: 'none' };
  if (sh.state !== 'out' || sh.dead) return { ok: false, why: 'away' };
  if (sh.carry) return { ok: false, why: 'full' };
  const trip = toward(sh, r).nm + toward(r, s).nm, range = shuttleRangeNm();
  if (trip > range) return { ok: false, why: 'range', trip, range };
  Object.assign(sh, { mode: 'fetch', dest: { name: 'Remora', lat: r.lat, lon: r.lon }, route: null, stay: false }); sh.mission = { kind: 'fetch', dest: sh.dest }; sim.touch();
  return { ok: true, nm: toward(sh, r).nm, hours: toward(sh, r).nm / SHUTTLE_KT };
}
/** Send the Tern to pick up an AURA that is adrift (flat battery) or stuck (owner, 2026-12-01: "send the Tern before the battery runs out").
 *  Any AURA that is out can be fetched; she flies it home in her cradle and it goes back on the rack. */
export function fetchAura(n) {
  const s = sim.s, w = s.auras.find((q) => q.n === n), sh = mannedDefaults(shuttle());
  if (!w) return { ok: false, why: 'none' };
  if (sh.state !== 'out' || sh.dead) return { ok: false, why: 'away' };
  if (sh.carry) return { ok: false, why: 'full' };
  const trip = toward(sh, w).nm + toward(w, s).nm, range = shuttleRangeNm();
  if (trip > range) return { ok: false, why: 'range', trip, range };
  w.mode = 'recall'; w.route = null; w.thr = 0; w.fetch = true;   // it holds where it is and waits for her
  Object.assign(sh, { mode: 'fetch', dest: { name: `AURA ${n}`, aura: n, lat: w.lat, lon: w.lon }, route: null, stay: false }); sh.mission = { kind: 'fetch', dest: sh.dest }; sim.touch();
  return { ok: true, nm: toward(sh, w).nm, hours: toward(sh, w).nm / SHUTTLE_KT };
}
export function recallShuttle() { const sh = mannedDefaults(shuttle()); if (sh.state !== 'out' || sh.mode === 'follow') return { ok: false, why: 'none' }; if (sh.mode === 'moored') { Object.assign(sh, { mode: 'exchange', boarding: true, air: 0 }); sim.touch(); return { ok: true, boarding: true }; } sh.mode = 'returning'; sh.route = null; sim.touch(); return { ok: true }; }
/** Dry dock repair (no dry dock exists yet): the doors are as new. */
export const repairDoors = () => { const b = bay(); b.doorDmg = 0; b.broken = false; b.crew = false; sim.touch(); };

function finishOp(op) {
  const s = sim.s, b = bay(); if (op.craft === 'aura') delete b.tubes[op.n]; else delete b.ops[op.craft]; sim.touch();
  retire(op.craft === 'aura' ? 'tube' + op.n : op.craft === 'rov' ? 'bay' : 'bay-tern');   // "being readied, about 60 seconds" no longer applies
  if (op.craft === 'rov') {
    if (op.kind === 'launch') { const r = sim.launchRov(); b.base = samples().length; if (r.ok) sim.emit('bay-launched', { craft: 'rov' }); }
    else { const r = sim.recoverRov(false), cargo = (r.ok && r.cargo) || [], load = cargo.length; if (!r.ok) return; b.rearm = { t: 0, dur: REMORA_REARM_S + load * REMORA_UNLOAD_S, load, cargo }; sim.emit('remora-aboard', b.rearm); }
    return;
  }
  if (op.craft === 'aura' && op.kind === 'launch') { const r = sim.deployAura(op.n); if (r.ok) sim.emit('bay-launched', { craft: 'aura', n: r.n }); }
  else if (op.craft === 'aura') { const i = s.auras.findIndex((w) => w.n === op.n); if (i >= 0) { const w = s.auras[i]; s.auras.splice(i, 1); rack()[w.n] = w.bat == null ? 100 : w.bat; sim.emit('aura-recovered', w); } }
  else if (op.kind === 'launch') { const sh = shuttle(); Object.assign(sh, { depth: s.depth, mission: null, holdDepth: undefined, ordKt: undefined, ordHdg: undefined, queue: [], lost: false, missed: 0, nextCheck: s.clock + 3600, lastContact: s.clock, state: 'out', mode: 'follow', lat: s.lat, lon: s.lon, dest: null, route: null, dead: false, manSet: false }); sim.emit('bay-launched', { craft: 'shuttle' }); }   // the Captain's crew and passenger counts are used by this flight only
  else {
    const sh = shuttle(); Object.assign(sh, { state: 'bay', mode: 'follow', dest: null, route: null }); sim.emit('shuttle-aboard', sh);
    if (sh.carry && sh.carry.aura) { rack()[sh.carry.aura] = sh.carry.bat; sim.emit('aura-recovered', { n: sh.carry.aura, bat: sh.carry.bat }); sh.carry = null; }   // a fetched AURA goes back on the rack
    if (sh.carry) {   // Remora comes in with her: the usual unloading and re-equipping
      const cargo = sh.carry.cargo || [], load = cargo.length; sh.carry = null;
      b.rearm = { t: 0, dur: REMORA_REARM_S + load * REMORA_UNLOAD_S, load, cargo }; sim.emit('remora-aboard', b.rearm);
      if (b.tetherBroken) { b.tetherBroken = false; b.tetherFix = { t: 0, dur: TETHER_REPAIR_S }; sim.emit('tether-repair-start', b.tetherFix); }   // Engineering fit a new tether: 2 h
    }
  }
}

/** The Captain overrides (or restores) the speed limit while the outer doors are open. It lapses when the doors close. */
/** What has the outer doors open, for Washington's warning: { what, why } or null. */
export function bayWhy() {
  const b = bay(), sh = b.ops.shuttle, rv = b.ops.rov;
  if (sh) return `the ${SHUTTLE_NAME} is being ${sh.kind === 'recover' ? 'brought aboard' : 'launched'}`;
  if (rv) return `Remora is being ${rv.kind === 'recover' ? 'brought aboard' : 'launched'}`;
  if (sim.s.rov && !sim.s.rov.lost) return 'Remora is out and her tether holds the outer doors open';
  return null;
}
/** Doyle sends a repair crew to the doors (owner, 2026-12-09): they mend the damage at sea, to 100%, but only while no craft has the doors open (they start when the doors are closed). Doors broken by speed over 15 kt only come down to BROKEN_FLOOR: the rest is the dry dock's. */
export function crewDoors() { const b = bay(); if (!(b.doorDmg > 0) || (b.broken && b.doorDmg <= BROKEN_FLOOR) || b.crew) return false; b.crew = true; sim.touch(); return true; }
export const bayDoorsOpen = () => !!(bay().ops.rov || bay().ops.shuttle || (sim.s.rov && !sim.s.rov.lost));
export function setBayOverride(on) { const b = bay(); if (!bayDoorsOpen()) return false; b.override = !!on; sim.touch(); if (on) sim.emit('speed-override', {}); return true; }
// two separate reasons, so Marcus tells the truth about the doors (owner, 2026-12-09: he said they were open; they were shut): a docking port cycling, and Remora out on her tether (it holds port 5's outer doors open)
sim.speedCaps.push(Object.assign((s) => ((bay().ops.rov || bay().ops.shuttle || Object.keys(bay().tubes).length) && !bay().override ? BAY_SAFE_KT : null), { why: 'baycycle' }));
sim.speedCaps.push(Object.assign((s) => ((s.rov && !s.rov.lost) && !bay().override ? BAY_SAFE_KT : null), { why: 'rovtether' }));

/** The doors are open for a launch or recovery, and the whole time Remora is out on its tether. */
function stepOp(g) {
  const b = bay(), ops = Object.values(b.ops), s = sim.s, kt = s.speed;
  if (b.rearm) {
    b.rearm.t += g;
    while (b.rearm.cargo && b.rearm.cargo.length && b.rearm.t >= ((b.rearm.load - b.rearm.cargo.length + 1) / b.rearm.load) * rearmUnloadS(b.rearm)) {   // the samples reach the lab one by one through the first half
      const c = b.rearm.cargo.shift(); sim.deliverSample(c); sim.emit('remora-unloaded', { kind: c.kind, left: b.rearm.cargo.length });
    }
    if (b.rearm.t >= b.rearm.dur) { b.rearm = null; sim.emit('remora-ready'); } }
  if (b.tetherFix) { b.tetherFix.t += g; if (b.tetherFix.t >= b.tetherFix.dur) { b.tetherFix = null; sim.emit('tether-repaired'); } }
  if (b.crew && !bayDoorsOpen()) {   // the repair crew at work on the doors (only while they are not in use)
    const floor = b.broken ? BROKEN_FLOOR : 0; b.doorDmg = Math.max(floor, b.doorDmg - DOOR_CREW_PH * g / 3600);
    if (b.doorDmg <= floor) { b.crew = false; sim.emit('bay-doors-mended', { broken: !!b.broken, pct: b.doorDmg }); }
  }
  if (!ops.length && !(s.rov && !s.rov.lost)) { b.warned = b.doorSaid = false; if (!Object.keys(b.tubes).length) b.override = false; return; }
  if (kt <= BAY_SAFE_KT) b.warned = b.doorSaid = false;
  if (kt > BAY_SAFE_KT) {
    if (!b.warned) { b.warned = true; sim.emit('bay-warn', { kt }); }
    const ex = kt - BAY_SAFE_KT, k = ex * (1 + ex / 6);   // the rate climbs with speed
    s.damage = Math.min(100, s.damage + k * HULL_PER_KT_S * g);
    b.doorDmg = Math.min(100, b.doorDmg + k * DOOR_PER_KT_S * g);   // the doors take a beating too: a crew can mend this
  }
  if (kt > DOOR_DAMAGE_KT) {   // over 15 kt the doors are broken: they cannot close, speed is limited and only the dry dock mends them fully
    if (!b.broken) { b.broken = true; b.doorDmg = Math.max(b.doorDmg, 60); b.crew = false; }
    if (s.cruise) sim.setCruise(false);
    if (!b.doorSaid) { b.doorSaid = true; sim.emit('bay-door-damage', { kt, pct: b.doorDmg }); }
  }
  for (const op of ops) { op.t += g; if (op.t >= op.dur + (op.air || 0)) finishOp(op); }
}
/** The AURA docking ports cycle on their own. */
function stepTubes(g) { for (const t of Object.values(bay().tubes)) { t.t += g; if (t.t >= t.dur) finishOp(t); } }

/** AURAs that have come alongside are taken aboard once the bay is free and the ship is slow enough. */
function receive() {
  const s = sim.s;
  if (!s.auras.some((w) => w.arrived)) bay().slowOrder = false;   // nothing waits any more: the Captain's "slow for the recovery" is over, the ordered speed returns
  for (const w of s.auras) {
    if (!w.arrived || tubeBusy(w.n)) continue;   // each AURA comes in through its own docking port
    if (s.speed <= BAY_SAFE_KT) { startOp({ kind: 'recover', craft: 'aura', n: w.n }); return; }
    if (sim.away || bay().slowOrder) { crewSlows(); return; }   // the crew have the con, or the Captain said "slow for the recovery": Marcus brings the ship down to bay speed
    if (!w.hinted) { w.hinted = true; sim.emit('bay-wait', w); }
  }
}

/** While the crew have the con a bay job waits on speed, Marcus holds the ship at bay speed until it is done. The standing speed comes back after. */
/** B-006: an AURA is alongside and the ship is too fast. The Captain's answer to Marcus; the throttle is not touched, so the old speed comes back by itself. */
export const aurasWaiting = () => sim.s.auras.some((w) => w.arrived && !tubeBusy(w.n)) && sim.s.speed > BAY_SAFE_KT;
export function slowForRecovery() { if (!aurasWaiting()) return false; bay().slowOrder = true; sim.touch(); return true; }
const crewSlows = () => { bay().slow = true; };
sim.speedCaps.push(Object.assign(() => (bay().broken ? Math.min(MAX_KT, DOOR_DAMAGE_KT) : null), { why: 'doordmg' }));   // broken doors: no super cruise, 15 kt at most, until the dry dock mends them
(sim.cruiseGate ||= []).push(() => (bay().broken ? 'doors' : null));
sim.speedCaps.push(Object.assign(() => (bay().slow ? BAY_SAFE_KT : null), { why: 'slow' }));
/** AURAs that go out by themselves: the ones recalled for low charge, once they are full again, and all of them after "launch all". */
function pumpLaunches() {
  const s = sim.s, b = bay(); b.relaunch = b.relaunch || {};
  for (const w of s.auras) if (w.low) { b.relaunch[w.n] = true; delete w.low; }   // recalled for low charge: remember it for when it is aboard
  const free = [1, 2, 3, 4].filter((n) => !s.auras.some((w) => w.n === n));
  for (const n of Object.keys(b.relaunch)) if (s.auras.some((w) => w.n === +n && w.mode !== 'recall')) delete b.relaunch[n];   // the Captain sent it out again by hand
  if (b.launchAll && !free.length) b.launchAll = false;
  const ready = b.launchAll ? free : free.filter((n) => b.relaunch[n] && rackBat(n) >= 99.9);
  if (!ready.length || s.docked) return;
  if (s.speed > BAY_SAFE_KT) { if (sim.away) crewSlows(); else if (!b.waitSaid) { b.waitSaid = true; sim.emit('aura-relaunch-wait', { n: ready[0] }); } return; }
  b.waitSaid = false;
  const r = launchAura(b.launchAll ? ready.find((n) => !tubeBusy(n) && rackBat(n) >= MIN_LAUNCH_PCT) : ready.find((n) => !tubeBusy(n)));
  if (r.why === 'busy') return;
  if (!r.ok) { if (b.launchAll) { b.launchAll = false; sim.emit('aura-launchall-stop', { why: r.why }); } return; }
  if (b.relaunch[r.n]) { delete b.relaunch[r.n]; sim.emit('aura-relaunch', { n: r.n }); }
}

// Charging craft in the bay: from the plant (or shore power) it costs nothing that shows. With the plant off line it comes out of the ship's
// battery (owner, 2026-12-01: "just enough to recharge 4 AURAs alone"): a full AURA charge takes a quarter of it, a full Tern charge half.
export const BATTERY_PER_CRAFT = { aura: 0.25, tern: 0.5 };   // % of the ship's battery per % of the craft's charge
function fromBattery(inc, kind) {
  if (sim.onShipPower()) return inc;
  const s = sim.s, need = inc * BATTERY_PER_CRAFT[kind]; if (s.battery <= 0) return 0;
  const f = Math.min(1, s.battery / need); s.battery = Math.max(0, s.battery - need * f); return inc * f;
}
function chargeRack(g) { const r = rack(); for (const k of Object.keys(r)) if (r[k] < 100) r[k] = Math.min(100, r[k] + fromBattery((100 / (AURA_CHARGE_H * 3600)) * g, 'aura')); }

const atDock = (sh) => docks().some((p) => toward(sh, p).nm < 0.15);
function aim(sh, goal) {
  if (!sh.route || (sh.routeGoal && toward(sh.routeGoal, goal).nm > 0.6)) {
    const r = seafloor.ready ? planRoute(sh, goal, passable, { harbor: sim.harborAt ? (p) => !!sim.harborAt(p) : null }) : [];
    if (!r) return null;   // no way round the land (owner, 2026-12-01: never straight over it)
    sh.route = [...r]; sh.routeSnapped = !!(r && r.snapped); sh.routeGoal = { lat: goal.lat, lon: goal.lon };
  }
  while (sh.route.length > 1 && toward(sh, sh.route[0]).nm < 0.12) sh.route.shift();
  return sh.route[0] || goal;
}
/** Her speed: what the Captain ordered, never more than 7 knots while she is on the surface. */
const spd = (sh) => Math.min(sh.ordKt == null ? (sh.mode === 'search' ? TERN_SEARCH_KT : SHUTTLE_KT) : sh.ordKt, (sh.depth || 0) < SURFACE_M ? SURFACE_KT : SHUTTLE_KT) * ternHullFactor(sh);
/** Where she wants to be: ordered depth, the surface for a relay, the dock, or a check-in. 3 m a second. */
function tickDepth(sh, g) {
  if (sh.mode === 'follow' && !sh.standoff) { sh.depth = sim.s.depth; return; }
  if (sh.standoff) return;
  const s = sim.s;
  const want = sh.surfUntil && s.clock < sh.surfUntil ? 0 : (sh.mode === 'moored' || sh.mode === 'exchange' || sh.mode === 'relay') ? 0 : sh.mode === 'station' ? (sh.holdDepth || 0) : (sh.holdDepth == null ? TERN_CRUISE_M : sh.holdDepth);
  const d = want - sh.depth; sh.depth += Math.max(-3 * g, Math.min(3 * g, d));
}
/** Free steering: she holds a heading and speed until blocked by land or the edge of the Area of Operations. */
function steer(sh, g) {
  const kt = spd(sh); if (kt <= 0) { sh.mode = 'station'; return; }
  const nm = (kt * g) / 3600, r = ((sh.ordHdg == null ? sh.heading : sh.ordHdg) * Math.PI) / 180;
  const lat = sh.lat + (nm * Math.cos(r)) / 60, lon = sh.lon + (nm * Math.sin(r)) / (60 * Math.cos((sh.lat * Math.PI) / 180));
  if (!passable(lat, lon) || !seafloor.inside(lat, lon)) { sh.mode = 'station'; sim.emit('shuttle-blocked', sh); if (!sh.dead) hitTern(TERN_KNOCK_PCT); return; }   // she knocks the shallows: a hit to her hull (damage step 6)
  sh.heading = sh.ordHdg == null ? sh.heading : sh.ordHdg; sh.lat = lat; sh.lon = lon; sh.moving = true;
}
// Back alongside from a trip, Washington brings her in (owner, 2026-12-01: he asked to slow below 8 kt with the ship stopped): at once if
// we are slow enough and the bay is free, else as soon as we are. Sent out again, or the ship too deep, and he lets it go.
function bringIn(sh) {
  const s = sim.s;
  if (!sh.bringIn) return;
  if (sh.state !== 'out' || sh.mode !== 'follow' || sh.dead) { sh.bringIn = false; sh.awaitClear = false; return; }
  if (sh.awaitClear || s.speed > BAY_SAFE_KT || sh.standoff || bay().ops.shuttle) return;
  const r = recoverShuttle(); if (r.ok) { sh.bringIn = false; sim.emit('shuttle-bringing-in', sh); }
}
/** The Captain clears the Tern to dock (answer to her request through Comms). Returns false when nothing is waiting. */
export function clearToDock() { const sh = shuttle(); if (!sh.awaitClear) return false; sh.awaitClear = false; sim.touch(); return true; }
function stepShuttle(g) {
  const s = sim.s, sh = shuttle();
  if (sh.state === 'bay') { mannedDefaults(sh); if (sh.bat < 100) sh.bat = Math.min(100, sh.bat + fromBattery((100 / (SHUTTLE_CHARGE_H * 3600)) * g, 'tern')); if (sh.o2 < 100) sh.o2 = Math.min(100, sh.o2 + (100 / (O2_CHARGE_H * 3600)) * g); return; }
  sh.moving = false;
  for (const w of s.auras) if (w.fetch && (sh.dead || !((sh.mode === 'fetch' || sh.mode === 'recovering') && sh.dest && sh.dest.aura === w.n))) { delete w.fetch; w.route = null; }   // the Tern was sent elsewhere: the AURA carries on coming home
  if (sh.dead) { if (toward(s, sh).nm < 0.15) { sh.lat = s.lat; sh.lon = s.lon; sh.mode = 'follow'; } return; }   // adrift: the ship must come to it
  mannedDefaults(sh);
  if (sh.pilots < 2 && sh.mode === 'going' && !shuttleLink(sh)) { sh.mode = 'returning'; sh.route = null; sim.emit('shuttle-nolink', sh); }   // one pilot needs a radio link
  let goal = null;
  if (sh.mode === 'search') { goal = sh.pat && sh.pat.wps[sh.pat.k]; if (!goal) { sh.mode = 'station'; sh.pat = null; sh.route = null; sim.emit('shuttle-search-done', sh); } }
  else if (sh.mode === 'going' || sh.mode === 'goto' || sh.mode === 'fetch') goal = sh.dest; else if (sh.mode === 'returning' || sh.mode === 'follow' || sh.mode === 'relay') goal = s;
  tickDepth(sh, g);
  // The ship is below the Tern's safe depth (800 m): she formates at a safe distance and depth, and hails the ship, until it is safe to dock.
  if (!sh.dead && (sh.mode === 'follow' || sh.mode === 'returning')) {
    if (s.depth > TERN_SAFE_M && !sh.standoff) { sh.standoff = true; sh.mode = 'follow'; sim.emit('shuttle-standoff', sh); }
    else if (s.depth <= TERN_SAFE_M && sh.standoff) { sh.standoff = false; sim.emit('shuttle-clear', sh); }
  }
  if (sh.standoff) { sh.mode = 'follow'; goal = null; sh.lat = s.lat + TERN_STANDOFF_NM / 60; sh.lon = s.lon; sh.depth = Math.min(TERN_HOLD_M, s.depth); }
  else if (sh.mode === 'follow' && toward(sh, s).nm < 0.3) { sh.lat = s.lat; sh.lon = s.lon; goal = null; sh.depth = s.depth; }   // alongside: rides with the ship
  else if (sh.mode === 'relay' && toward(sh, s).nm < 0.3) { sh.lat = s.lat; sh.lon = s.lon; goal = null; }   // a relay rides at the surface with the ship
  else if (sh.mode === 'follow') sh.mode = 'returning';
  if (sh.mode === 'station' || sh.mode === 'recovering') goal = null;
  if (sh.mode === 'recovering' && (sh.recT = (sh.recT || 0) + g) >= FETCH_RECOVER_S) {
    const eta = toward(sh, s).nm / SHUTTLE_KT;
    if (sh.dest && sh.dest.aura) { const i = s.auras.findIndex((w) => w.n === sh.dest.aura); if (i >= 0) { const w = s.auras[i]; s.auras.splice(i, 1); sh.carry = { aura: w.n, bat: Math.max(0, w.bat == null ? 100 : w.bat) }; sim.emit('shuttle-fetched-aura', { n: w.n, bat: sh.carry.bat, eta }); } }
    else { const r = s.rov; if (r && r.lost) { sh.carry = { cargo: r.cargo || [] }; s.rov = null; sim.emit('shuttle-fetched', { eta }); } }
    sh.mode = 'returning'; sh.route = null; sh.dest = null; sh.recT = 0;
  }
  if (sh.mode === 'steer') { goal = null; steer(sh, g); }
  if (sh.mode === 'exchange') {
    sh.air = (sh.air || 0) + g;
    if (sh.air >= AIRLOCK_S) {
      if (sh.stay && !sh.boarding) { sh.ashore += sh.pax; sh.pax = 0; sh.stay = false; sh.mode = 'moored'; sim.emit('shuttle-landed', sh); }   // the away team steps off and the shuttle waits at the dock on charge
      else { if (sh.boarding) { sh.pax += sh.ashore; sh.ashore = 0; sh.boarding = false; } sh.mode = 'returning'; sh.route = null; sim.emit('shuttle-exchanged', sh); }
    }
  } else if (sh.mode === 'moored') { /* waiting at the dock for the team; charging below */ } else if (goal) {
    const t = toward(sh, goal), end = sh.route && sh.route.length ? sh.route[sh.route.length - 1] : goal;
    const arrived = t.nm < (sh.mode === 'going' || sh.mode === 'fetch' ? 0.1 : sh.mode === 'search' ? 0.05 : 0.15) || (sh.routeSnapped && toward(sh, end).nm < 0.12);
    if (arrived) {
      if (sh.mode === 'going') { sh.mode = 'exchange'; sh.air = 0; sim.emit('shuttle-arrived', sh); }
      // on scene (owner, 2026-12-02): she reports in, works for a few minutes to bring the craft aboard, then reports it and her ETA (Nicole, by radio)
      else if (sh.mode === 'fetch') { sh.mode = 'recovering'; sh.recT = 0; sim.emit('shuttle-onscene', { what: sh.dest && sh.dest.aura ? `AURA ${sh.dest.aura}` : 'Remora', aura: sh.dest && sh.dest.aura }); }
      else if (sh.mode === 'goto') { sh.mode = 'station'; sh.route = null; sim.emit('shuttle-onstation', sh); }
      else if (sh.mode === 'search') { sh.pat.k++; sh.route = null; if (sh.pat.k >= sh.pat.wps.length) { sh.mode = 'station'; sh.holdDepth = Math.round(sh.depth || 0); sim.emit('shuttle-search-done', sh); sh.pat = null; } }
      else if (sh.mode === 'relay') { /* stays up with the ship */ }
      // she asks to dock and waits to be cleared (B-019); with the Captain away the crew clear her
      else { sh.mode = 'follow'; sh.lat = s.lat; sh.lon = s.lon; sh.route = null; if (s.depth <= TERN_SAFE_M) { sh.bringIn = true; sh.awaitClear = !sim.away; sim.emit('shuttle-alongside', { ...sh, slow: s.speed <= BAY_SAFE_KT, ask: !sim.away }); } }
    } else {
      const a = aim(sh, goal);
      if (!a) { sh.mode = 'station'; sh.route = null; sim.emit('shuttle-noroute', sh); }
      else {
        const ta = toward(sh, a), f = Math.min(1, ((spd(sh) * g) / 3600) / Math.max(0.001, ta.nm));
        const lat = sh.lat + (a.lat - sh.lat) * f, lon = sh.lon + (a.lon - sh.lon) * f;
        // never step from water onto land: plan again, and after a few tries hold position and say so
        if (seafloor.ready && ta.nm > 0.01 && passable(sh.lat, sh.lon) && !passable(lat, lon)) { sh.route = null; if ((sh.landHits = (sh.landHits || 0) + 1) > 6) { sh.landHits = 0; sh.mode = 'station'; sim.emit('shuttle-noroute', sh); } }
        else if (ta.nm > 0.01) { sh.heading = ta.brg; sh.lat = lat; sh.lon = lon; sh.moving = true; sh.landHits = 0; }
      }
    }
  }
  // battery: 1 h at 20 kt to start (research: 3 h, 6 h); light draw at rest; topped up when it is at a dock (so is the air, in 1 h)
  if (!sh.moving && atDock(sh)) { sh.bat = Math.min(100, sh.bat + (100 / (SHUTTLE_CHARGE_H * 3600)) * g); sh.o2 = Math.min(100, sh.o2 + (100 / (O2_CHARGE_H * 3600)) * g); }
  else {
    sh.bat = Math.max(0, sh.bat - (100 / (shuttleHours() * 3600)) * (sh.moving ? 1 : 0.3) * g);
    // the Tern's air is her single-use scrubber stock: it is only used while she is submerged (not riding on the surface alongside a surfaced ship), and by whoever is aboard
    const surfaced = (sh.mode === 'follow' ? sim.s.depth : sh.depth) < SURFACE_M;
    if (!surfaced) sh.o2 = Math.max(0, sh.o2 - (100 / (shuttleO2Hours() * 3600)) * (aboard(sh) / O2_CREW) * g);
  }
  if (sh.bat <= 0) { sh.dead = true; sim.emit('shuttle-dead', sh); }
  else if (sh.o2 <= 0) { sh.dead = true; sim.emit('shuttle-o2-out', sh); }
  else if ((sh.bat <= LOW_PCT || sh.o2 <= LOW_PCT) && (sh.mode === 'going' || sh.mode === 'search' || sh.mode === 'fetch')) { sh.mode = 'returning'; sh.route = null; sim.emit(sh.o2 <= LOW_PCT ? 'shuttle-o2-low' : 'shuttle-low', sh); }
}

/** "Remora: come home now" (owner, 2026-12-09: she came home but was not taken aboard): once she is alongside the bay takes her in, as soon as the ship is slow enough. */
function takeHomeRemora() {
  const r = sim.s.rov; if (!r || !r.recoverOnHome) return;
  if (r.lost) { r.recoverOnHome = false; return; }
  if (!r.home || busy('rov')) return;
  const x = recoverRemora();
  if (x.ok) { r.recoverOnHome = false; say('science', `Remora is alongside. Bringing her aboard, Captain. About ${Math.round(x.secs)} seconds.`); }
  else if (x.why === 'fast' && !r.fastSaid) { r.fastSaid = true; say('science', 'Remora is alongside, Captain, but the ship is too fast to take her in. Slow to 8 knots and I will bring her aboard.'); }
}
sim.hooks.push((dt) => {
  takeHomeRemora();
  const g = dt * TIMESCALE, b = bay(), held = b.slow;
  b.slow = false; stepOp(g); stepTubes(g); receive(); pumpLaunches(); chargeRack(g); stepShuttle(g); bringIn(shuttle());
  if (b.slow && !held) sim.emit('bay-slowing', { kt: BAY_SAFE_KT });   // Marcus slows us for the bay
});

/** What to tell the Captain about the result of launchAura(). */
/** The crew say "being readied" only the first time for each kind of craft (owner, 2026-12-09); a refusal is always told. Returns true when this launch result should be spoken. */
export function bayToldOk(kind, r) {
  if (!r || !r.ok) return true;
  const l = gameState.getProperty('progress.bayTold') || []; if (l.includes(kind)) return false;
  gameState.updateProperty('progress.bayTold', [...l, kind]); return true;
}
export const launchText = (r) => r.ok ? `${auraName({ n: r.n })} is cycling out of its docking port. About ${Math.round(r.secs)} seconds.` : ({ docked: 'Undock first', fast: `We are at ${Math.round(sim.s.speed)} knots, Captain: too fast to open a launch bay. ${BAY_SAFE_KT} knots or less. Ask Marcus to slow us if you want it out`, full: 'All four AURAs are out', busy: 'Its launch bay is still cycling', doors: 'The outer doors are too damaged to open: dry dock needed', charge: `${auraName({ n: r.n })} is only at ${Math.round(r.bat || 0)} percent charge. It needs 20 percent` })[r.why] || 'Cannot launch now';

// ---- the Tern's hull (damage step 6, docs/DAMAGE_MODEL.md): a knock on the shallows or the shore; under 60% she is slower; at 0% she is disabled
// and drifts until she is fetched; in the bay Doyle's crew mend her at 20% an hour (the supplies charge as for any repair, on completion).
export const TERN_KNOCK_PCT = 5, TERN_REPAIR_PH = 20;
export const ternHullFactor = (sh) => (sh.hull == null || sh.hull >= 60 ? 1 : 0.6);
export function hitTern(pct) {
  const sh = shuttle(), before = sh.hull == null ? 100 : sh.hull;
  sh.hull = Math.max(0, before - pct); sim.touch();
  if (sh.hull <= 0) { if (!sh.dead) { sh.dead = true; sh.deadHull = true; sim.emit('shuttle-dead', sh); } sim.emit('tern-hull', { kind: 'failed', hull: 0 }); return; }
  sim.emit('tern-hull', { kind: before >= 60 && sh.hull < 60 ? 'degraded' : 'knock', hull: Math.round(sh.hull) });
}
sim.hooks.push((dt) => {   // the bay mends her
  const sh = shuttle(); if (!sh || sh.state !== 'bay' || sh.hull == null || sh.hull >= 100) return;
  sh.hull = Math.min(100, sh.hull + TERN_REPAIR_PH * dt / 3600);
  if (sh.deadHull && sh.hull > 0) { sh.deadHull = false; sh.dead = false; }
  if (sh.hull >= 100) { sim.emit('eng-repaired', { id: 'tern', name: 'The Tern', partial: null }); sim.emit('tern-hull', { kind: 'repaired', hull: 100 }); }
  sim.touch();
});

