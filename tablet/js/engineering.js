// The engineering model (docs/ENGINEERING.md): ten systems on four power relays, damage, fire, flooding and repairs.
// Rule: with every system healthy and on, the ship behaves exactly as before. State: sim.s.eng (saved as navigation.eng).
import { supplies, installs, atDryDock } from './economy.js';
import { sim, MAX_KT, TIMESCALE } from './sim.js';

// comp: where the system sits (engShip.js COMP_X): aft = stern to the midship bulkhead (launch bay, hub, Engineering), mid = Science, Medical,
// Quarters and the corridor, fwd = the bridge
export const SYSTEMS = [
  { id: 'relays', name: 'Power relays', comp: 'aft', relay: null },
  { id: 'propulsion', name: 'Propulsion', comp: 'aft', relay: 'A' },
  { id: 'scrubbers', name: 'CO2 scrubbers', comp: 'mid', relay: 'B' },
  { id: 'o2', name: 'O2', comp: 'mid', relay: 'B' },
  { id: 'water', name: 'Water', comp: 'mid', relay: 'D' },
  { id: 'hvac', name: 'Heating/cooling', comp: 'mid', relay: 'D' },
  { id: 'fire', name: 'Fire suppression', comp: 'mid', relay: 'C' },
  { id: 'bulkheads', name: 'Bulkheads', comp: 'mid', relay: 'C' },
  { id: 'ballast', name: 'Ballast', comp: 'aft', relay: 'A' },
  { id: 'air', name: 'Air charge', comp: 'aft', relay: 'A' },
];
export const RELAYS = { A: 'Propulsion', B: 'Life support', C: 'Sensors and comms', D: 'Hotel' };
export const COMPS = { fwd: 'Forward', mid: 'Midships', aft: 'Aft' };
// What a damage-control team can do at sea (owner, 2026-11-30): some systems can only be patched to a point and need a dock for the rest.
// The hull is the yard's work alone (sim.js: only in the dry dock at the UOA base).
export const SEA_CAP = { propulsion: 70, relays: 85, ballast: 80, bulkheads: 85, air: 90 };
export const repairCap = (id) => (sim.s.docked ? 100 : SEA_CAP[id] ?? 100);
export const AUTO_CLOSE_S = 60, TEAMS = 2, REPAIR_PER_H = 25, DOCK_REPAIR_PER_H = 100, FIRE_AUTO_S = 20, FIRE_AGENT = 25, BLOW_AIR = 60, FIRE_CO2_PER_H = 6;   // %CO2 an hour; both scrubber banks remove 1
// General alarm: a crew already at emergency stations when a fire or leak starts answer it much faster.
export const READY_FIRE_S = 8, READY_CLOSE_S = 15;
// Patching a leak (owner, 2026-12-08: two teams could not stop the flooding): a team on the Bulkheads plugs the leak in 4 minutes of game time (two teams, 2); the structural repair of the Bulkheads is slower and comes after.
export const PATCH_S = 240, SEALED_IN = 2, PUMP_OUT = 10;   // flooding per minute: through a sealed bulkhead, and what a bilge pump clears

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** The components drawn on each system's flow diagram (true = running / open). A system works only when its chain is complete. */
export const PARTS = {
  'prop.coolant': true, 'prop.intake': true, 'prop.port': true, 'prop.stbd': true,
  'scrub.fan': true, 'scrub.a': true, 'scrub.b': true,   // both banks run in the normal position (owner, B-123)
  'o2.feed': true, 'o2.cell': true, 'o2.tank': true,
  'water.intake': true, 'water.hp': true, 'water.dist': true,
  'hvac.sea': true, 'hvac.comp': true, 'hvac.fan': true,
  'fire.main': true,
  'bulk.pump.fwd': true, 'bulk.pump.aft': true,
  'air.intake': true, 'air.comp': true, 'air.bank': true,
};
export const part = (k) => !!eng().parts[k];
export function setPart(k, v) { if (!(k in PARTS)) return { ok: false }; eng().parts[k] = !!v; syncScrub(); sim.touch(); sim.emit('eng-part', { k, v: !!v }); return { ok: true }; }
export const togglePart = (k) => setPart(k, !part(k));
// what each chain gives
const scrubFromParts = () => (!part('scrub.fan') ? 'off' : part('scrub.a') && part('scrub.b') ? 'normal' : part('scrub.a') || part('scrub.b') ? 'half' : 'off');   // one bank clears at half the rate
function syncScrub() { eng().scrubMode = scrubFromParts(); }
export const o2Making = () => working('o2') && part('o2.feed') && part('o2.cell');
export const desalMaking = () => working('water') && part('water.intake') && part('water.hp');
export const hvacRunning = () => working('hvac') && part('hvac.sea') && part('hvac.comp') && part('hvac.fan');
export const airCharging = () => working('air') && part('air.intake') && part('air.comp') && sim.s.depth < 20;
export function eng() {
  const s = sim.s;
  if (!s.eng) s.eng = {};
  const e = s.eng;
  e.health ||= Object.fromEntries(SYSTEMS.map((x) => [x.id, 100]));
  for (const x of SYSTEMS) if (e.health[x.id] == null) e.health[x.id] = 100;
  e.relays ||= { A: true, B: true, C: true, D: true };
  e.on ||= { o2: true, water: true, hvac: true, fusion: true, compressor: true };
  e.scrubMode ||= 'normal';
  if (!e.banksNormal) { e.banksNormal = true; if (e.parts) e.parts['scrub.b'] = true; if (e.scrubMode === 'boost') e.scrubMode = 'normal'; }   // saves from before B-123 had bank B off
  e.parts ||= {}; for (const [k, v] of Object.entries(PARTS)) if (e.parts[k] == null) e.parts[k] = v;   // pumps, valves, fans: all on/open in a healthy ship
  if (e.water == null) e.water = 100; if (e.o2tank == null) e.o2tank = 100; if (e.air == null) e.air = 100; if (e.agent == null) e.agent = 100;
  if (e.cabin == null) e.cabin = 21; if (e.set == null) e.set = 21; if (e.co2x == null) e.co2x = 0;
  if (e.armed == null) e.armed = true;
  e.bulk ||= { fwd: true, aft: true };   // true = open
  e.flood ||= { fwd: 0, aft: 0 };        // 0-100 in each compartment
  e.leak ||= { fwd: false, aft: false };
  e.patch ||= { fwd: 0, aft: 0 };         // seconds of patching done on each leak
  e.repairs ||= [];                      // [{ id }]: a team on a system
  if (e.next == null) e.next = 0;        // whose turn it is to take damage
  if (e.general == null) e.general = false;   // the general alarm is sounding (red lighting throughout the ship)
  return e;
}
export const alarmOn = () => !!eng().general;
/** Sound the general alarm. by: 'captain' or 'auto' (the crew sound it themselves when a casualty starts). */
export function soundAlarm(by = 'captain') { const e = eng(); if (e.general) return { ok: false, why: 'on' }; e.general = true; sim.emit('general-alarm', { on: true, by }); return { ok: true }; }
/** Secure from general alarm (owner, 2026-12-08: it can always be cancelled): the klaxon and the flashing stop, the crew stay at damage control. While a fire or leak lasts the
 *  casualty stays on record (body class and the overhead panel keep saying so): result.casualty is true. */
export function secureAlarm() { const e = eng(); if (!e.general) return { ok: false, why: 'off' }; e.general = false; const cas = !!(e.fire || e.leak.fwd || e.leak.aft); if (!cas) e.casualty = false; sim.emit('general-alarm', { on: false, casualty: cas }); return { ok: true, casualty: cas }; }
/** How fierce the fire is, 1 down to about 0.15 as the suppression works on it (it stays 1 with no suppression to act). The compartment stays the same size. */
export function fireIntensity() { const e = eng(); if (!e.fire) return 0; const lim = e.fire.ready ? READY_FIRE_S : FIRE_AUTO_S; return e.armed && working('fire') && part('fire.main') && e.agent >= FIRE_AGENT ? clamp(1 - e.fire.t / lim, 0.15, 1) : 1; }
export const hp = (id) => eng().health[id];
/** A system works when its relay is closed, the relay system itself is alive, and it has health left. */
export const powered = (id) => { const e = eng(), x = SYSTEMS.find((q) => q.id === id); return !x.relay || (e.relays[x.relay] && e.health.relays > 0); };
export const working = (id) => powered(id) && eng().health[id] > 0;
export const status = (id) => { const e = eng(), h = e.health[id], x = SYSTEMS.find((q) => q.id === id); if (e.fire && e.fire.comp === x.comp) return 'fire'; if (!powered(id) || h <= 0) return 'offline'; if (id === 'hvac' && !(part('hvac.sea') && part('hvac.comp') && part('hvac.fan'))) return 'degraded';   // switched off somewhere in the chain (B-108)
  return h < 50 ? 'degraded' : 'ok'; };
export const fusionOk = () => working('propulsion') && eng().on.fusion && eng().health.propulsion >= 25 && part('prop.coolant');   // the coolant pump keeps the drive alive
/** Top speed from the hydro-jets: full at 50 health or more, falling to half as they are hurt; nothing without relay A. */
export const jetFactor = () => (!working('propulsion') || !part('prop.intake') ? 0 : clamp(0.5 + eng().health.propulsion / 100, 0.5, 1) * ((part('prop.port') ? 0.5 : 0) + (part('prop.stbd') ? 0.5 : 0)));   // each hydro-jet is half the thrust
/** A helper ship alongside (owner, 2026-12-20, B-092): one more team, for REPAIRS only, so the ship's own teams stay free for floods (distress.js sets sim.helperTeams). */
export const helperTeams = () => (sim.helperTeams ? sim.helperTeams() : 0);
export const teamCount = () => TEAMS + helperTeams();
/** The helper leaves: its repairs go to a free team of ours, or stop. */
export function dropHelperRepairs() { const e = eng(); let own = e.repairs.filter((r) => !r.helper).length; e.repairs = e.repairs.filter((r) => { if (!r.helper) return true; if (own < TEAMS) { own++; delete r.helper; return true; } return false; }); sim.touch(); }
sim.onHelperLeft = dropHelperRepairs;
export const busyTeams = () => eng().repairs.length;   // teams on repairs (a repair can always take a team from fitting work)
/** Teams working one system (B-109, owner): one entry in e.repairs for each team, at most MAX_ON_ONE. */
export const MAX_ON_ONE = 2;
export const teamsOn = (id) => eng().repairs.filter((r) => r.id === id).length;
/** Who does what (owner, 2026-11-30; B-109, 2026-12-23): two teams. Each assignment puts exactly one team on a system, a second assignment adds the second (twice as fast); a fitting job at sea
 *  (economy.js) gets a team left over. No team joins a job by itself, except at a leak: a free team goes to the flooding, as before. repair[i] is the number of teams on entry i. */
export function teamPlan() {
  const e = eng(), r = e.repairs.filter((x) => !x.helper).length, fitJob = installs().some((j) => j.where === 'sea' && !j.stalled);
  let free = Math.max(0, TEAMS - r); const fit = fitJob ? free : 0; free -= fit;
  const join = e.leak.fwd || e.leak.aft ? e.repairs.findIndex((x) => x.id === 'bulkheads' && !x.helper) : -1;
  return { repair: e.repairs.map((x, i) => 1 + (i === join ? free : 0)), fit };
}
/** How many teams are working this system now (a leak's extra team included). */
export const teamsAt = (plan, id) => eng().repairs.reduce((n, r, i) => n + (r.id === id ? plan.repair[i] : 0), 0);
sim.engFitTeams = () => teamPlan().fit;

/** Captain's controls. Each returns { ok, why }. */
export function setRelay(r, on) { const e = eng(); e.relays[r] = !!on; sim.touch(); sim.emit('eng-relay', { r, on: !!on }); return { ok: true }; }
const ON_PART = { o2: 'o2.cell', water: 'water.hp', hvac: 'hvac.comp', compressor: 'air.comp' };
export function setOn(k, on) { if (ON_PART[k]) return setPart(ON_PART[k], on); eng().on[k] = !!on; sim.touch(); return { ok: true }; }
export function setScrub(mode) { if (!['normal', 'half', 'off'].includes(mode)) return { ok: false }; const p = eng().parts; p['scrub.fan'] = mode !== 'off'; if (mode !== 'off') { p['scrub.a'] = true; p['scrub.b'] = mode === 'normal'; } syncScrub(); sim.touch(); return { ok: true }; }
export function setCabin(t) { eng().set = clamp(Math.round(t), 18, 24); sim.touch(); return { ok: true }; }
export function setArmed(on) { eng().armed = !!on; sim.touch(); return { ok: true }; }
export function setBulkhead(c, open) { eng().bulk[c] = !!open; sim.touch(); sim.emit('eng-bulkhead', { c, open: !!open }); return { ok: true }; }
export function discharge() {
  const e = eng(); if (!e.fire) return { ok: false, why: 'nofire' }; if (e.agent < FIRE_AGENT) return { ok: false, why: 'agent' }; if (!working('fire')) return { ok: false, why: 'offline' }; if (!part('fire.main')) return { ok: false, why: 'valve' };
  e.agent -= FIRE_AGENT; const comp = e.fire.comp; e.fire = null; sim.touch(); sim.emit('eng-fire-out', { comp }); return { ok: true };
}
export function blow() {
  const e = eng(), s = sim.s; if (s.depth < 1) return { ok: false, why: 'surface' }; if (e.air < BLOW_AIR) return { ok: false, why: 'air' }; if (!working('ballast')) return { ok: false, why: 'offline' }; if (!part('air.bank')) return { ok: false, why: 'valve' };
  e.air -= BLOW_AIR; e.blowing = true; s.targetDepth = 0; sim.touch(); sim.emit('eng-blow', {}); return { ok: true };
}
export function repair(id) {
  const e = eng(); if (e.health[id] >= 100) return { ok: false, why: 'full' }; const on = teamsOn(id); if (on >= MAX_ON_ONE) return { ok: false, why: 'already' };
  if (e.health[id] >= repairCap(id)) return { ok: false, why: 'cap', cap: repairCap(id) };   // as far as it goes at sea
  const own = e.repairs.filter((r) => !r.helper).length, onHelper = e.repairs.length - own, leak = id === 'bulkheads' && (e.leak.fwd || e.leak.aft), toHelper = id !== 'bulkheads' && onHelper < helperTeams();   // a repair goes to the helper's team first, so ours stay free for floods
  if (!toHelper && own >= TEAMS) return { ok: false, why: 'teams' };
  if (!sim.s.docked && supplies() <= 0) return { ok: false, why: 'supplies' };   // no spares left (owner, 2026-11-30)
  if (leak) e.repairs.unshift({ id }); else e.repairs.push(toHelper ? { id, helper: true } : { id });   // a leak comes first: it gets the spare team
  sim.touch(); sim.emit('eng-repair-start', { id, name: SYSTEMS.find((x) => x.id === id).name, cap: repairCap(id), away: !!sim.away, n: on + 1 }); return { ok: true, n: on + 1 };   // the crew say they have started (app.js)
}
/** Take ONE team off a system (ours first, the helper's last). */
export function standDown(id) { const e = eng(); let k = -1; e.repairs.forEach((r, i) => { if (r.id === id && (k < 0 || !r.helper || e.repairs[k].helper)) k = i; }); if (k >= 0) e.repairs.splice(k, 1); sim.touch(); }

/** The damage-control crew go to the leak at once: a team on the Bulkheads (taken from other repairs if both teams are busy). Returns what happened. */
function teamToLeak() {
  const e = eng(); let took = null;
  if (!sim.s.docked && supplies() <= 0 && !e.repairs.some((r) => r.id === 'bulkheads')) return { team: false, why: 'supplies' };
  const have = e.repairs.findIndex((r) => r.id === 'bulkheads');
  if (have > 0) e.repairs.unshift(e.repairs.splice(have, 1)[0]);
  else if (have < 0) { if (e.repairs.filter((r) => !r.helper).length >= TEAMS) { let k = e.repairs.length - 1; while (k >= 0 && e.repairs[k].helper) k--; if (k >= 0) took = e.repairs.splice(k, 1)[0].id; } e.repairs.unshift({ id: 'bulkheads' }); }   // the leak takes one of OUR teams, never the helper's
  return { team: true, took };
}
/** Damage a system (in turn round the list): twice the hull damage. Big hits start a fire; bigger ones open a leak. One report, 'eng-report', says what happened and what the crew are doing. */
function onHit(d, kind) {
  const e = eng(), x = SYSTEMS[e.next % SYSTEMS.length]; e.next++;
  e.health[x.id] = clamp(e.health[x.id] - d * 2, 0, 100);
  sim.emit('eng-damage', { id: x.id, name: x.name, hp: Math.round(e.health[x.id]) });
  const ready = !!e.general;   // sounded before the casualty: the crew are already at their stations
  const rep = { kind, damage: d, system: x.name, hp: Math.round(e.health[x.id]), fire: null, leak: null, team: false, took: null };
  if (d >= 15 && !e.fire) { e.fire = { comp: x.comp, t: 0, ready }; rep.fire = x.comp; sim.emit('eng-fire', { comp: x.comp }); }
  if (d >= 20) { const c = x.comp === 'aft' ? 'aft' : 'fwd';   /* the ends flood: aft of the midship bulkhead, or the bow (owner, 2026-12-06: compartments follow the room plan) */ if (!e.leak[c]) { e.leak[c] = true; e.patch[c] = 0; (e.leakReady ||= {})[c] = ready; e.health.bulkheads = Math.min(e.health.bulkheads, 60); rep.leak = c; const t = teamToLeak(); rep.team = t.team; rep.took = t.took; sim.emit('eng-leak', { comp: c }); } }   // a leak damages Bulkheads: a team patches it
  if (e.fire || e.leak.fwd || e.leak.aft) { e.casualty = true; if (!e.general) soundAlarm('auto'); }
  sim.emit('eng-report', rep);
}
sim.on((type, data) => { if (type === 'bump' && data && data.damage) onHit(data.damage, data.kind); });

// speed and super cruise follow the hydro-jets and the fusion drive
sim.speedCaps.push(Object.assign(() => { const f = jetFactor(); return f >= 1 ? null : MAX_KT * f; }, { why: 'jets' }));
/** Why the jets are short of thrust, for Marcus (owner, 2026-12-02: a pump switched off had him talking about the bay doors). */
export function jetWhy() {
  if (!working('propulsion')) return 'the propulsion system is down';
  if (!part('prop.intake')) return 'the jet intake is shut';
  const p = part('prop.port'), st = part('prop.stbd');
  if (!p && !st) return 'both hydro-jets are off'; if (!p) return 'the port jet is off'; if (!st) return 'the starboard jet is off';
  return 'the jets are damaged';
}
sim.cruiseGate = sim.cruiseGate || [];
sim.cruiseGate.push(() => (fusionOk() ? null : 'fusion'));
sim.plantOk = () => fusionOk();   // the battery charges from the plant while it runs (sim.js)

// The yard mends the systems (owner, 2026-12-09: the first dry dock visit, paid by the UOA, sets right all the damage of the sea trials): every damaged system at once, at the dock's repair rate.
export const YARD_SYS_PH = DOCK_REPAIR_PER_H;
const sysLeft = () => SYSTEMS.filter((x) => eng().health[x.id] < 99.5);
sim.damagedSystems = sysLeft;
sim.yardSysJobs = () => (sim.s.yardSystems ? sysLeft().map((x) => ({ name: `${x.name} (${Math.round(eng().health[x.id])}%)`, left: ((100 - eng().health[x.id]) / YARD_SYS_PH) * 3600 })) : []);
sim.hooks.push((dt) => {
  const s = sim.s; if (!s.yardSystems) return;
  if (!atDryDock()) return;   // the yard works only alongside
  const e = eng(), step = (YARD_SYS_PH * dt * TIMESCALE) / 3600;
  for (const x of SYSTEMS) if (e.health[x.id] < 100) e.health[x.id] = Math.min(100, e.health[x.id] + step);
  if (!sysLeft().length) { s.yardSystems = false; for (const x of SYSTEMS) e.health[x.id] = 100; }   // economy.js says the yard is done when the whole work order is
});
sim.hooks.push((dt) => {
  const s = sim.s, e = eng(), g = dt * TIMESCALE, h = g / 3600, sub = s.depth >= 3 && !s.docked;
  // relays: what loses power stops
  if (!working('fire') && e.armed && !powered('fire')) { /* stays armed, but cannot act */ }
  if (!e.relays.C || e.health.relays <= 0) s.sonar = false;
  if (!e.relays.D || e.health.relays <= 0) s.lights = false;
  if (s.cruise && !fusionOk()) { s.cruise = false; sim.emit('eng-cruise-lost', {}); }
  // CO2: scrubbers off or out (submerged) and it climbs; on, it settles back. Boost uses the canisters twice as fast and clears it quickly.
  syncScrub(); const scrub = working('scrubbers') && e.scrubMode !== 'off';
  if (sub && !scrub) e.co2x = clamp(e.co2x + 0.5 * h, 0, 4);
  else e.co2x = clamp(e.co2x - (e.scrubMode === 'half' ? 0.5 : 1) * h, 0, 4);
  // an active fire fouls the air faster than both banks can clean it (owner, 2026-12-26): put it out, or surface and vent
  if (sub && e.fire) e.co2x = clamp(e.co2x + FIRE_CO2_PER_H * fireIntensity() * h, 0, 4);
  // O2: the generator keeps the air; without it (submerged) the tank goes first, then the air
  if (sub && !o2Making()) { if (e.o2tank > 0 && part('o2.tank')) e.o2tank = clamp(e.o2tank - 8 * h, 0, 100); else s.oxygen = clamp(s.oxygen - 8 * h, 0, 100); }   // the tank only helps with its valve open
  else if (e.o2tank < 100 && o2Making() && part('o2.tank')) e.o2tank = clamp(e.o2tank + 5 * h, 0, 100);
  if (s.docked) e.o2tank = clamp(e.o2tank + 50 * h, 0, 100);
  // water
  if (desalMaking()) e.water = clamp(e.water + 1 * h, 0, 100); else if (part('water.dist')) e.water = clamp(e.water - 2 * h, 0, 100);   // distribution pump off: nobody draws water
  if (s.docked) e.water = clamp(e.water + 50 * h, 0, 100);
  // cabin temperature: held at the set point, or drifting toward the sea
  const want = hvacRunning() ? e.set : s.temp;
  e.cabin = e.cabin + (want - e.cabin) * clamp(h * (want === e.set ? 4 : 0.5), 0, 1);
  // air charge: the compressor recharges near the surface
  if (airCharging()) e.air = clamp(e.air + 30 * h, 0, 100);
  if (e.blowing && s.depth < 1) e.blowing = false;
  // fire
  if (e.fire) {
    e.fire.t += g;
    for (const x of SYSTEMS) if (x.comp === e.fire.comp) e.health[x.id] = clamp(e.health[x.id] - 2 * g / 60, 0, 100);
    if (e.armed && working('fire') && part('fire.main') && e.fire.t >= (e.fire.ready ? READY_FIRE_S : FIRE_AUTO_S) && e.agent >= FIRE_AGENT) { e.agent -= FIRE_AGENT; const comp = e.fire.comp; e.fire = null; sim.emit('eng-fire-out', { comp, auto: true }); }
  }
  // flooding: a leak floods its compartment. Open, the water spreads and costs hull. Closed, it is contained: only a trickle comes through and the bilge pump
  // beats it, so the level falls while the team patches the leak (owner, 2026-12-08). Once the leak is plugged the pump clears the rest.
  for (const c of ['fwd', 'aft']) {
    const pump = part('bulk.pump.' + c);
    if (e.leak[c] && !s.docked) {
      if (e.bulk[c]) { e.flood[c] = clamp(e.flood[c] + 10 * g / 60, 0, 100); s.damage = Math.min(100, s.damage + 1 * g / 60); }
      else e.flood[c] = clamp(e.flood[c] + (SEALED_IN - (pump ? PUMP_OUT : 0)) * g / 60, 0, 100);
      e.leakT ||= {}; e.leakT[c] = (e.leakT[c] || 0) + g;   // the damage-control crew close a flooding compartment themselves after a minute
      if (e.bulk[c] && e.leakT[c] >= (e.leakReady?.[c] ? READY_CLOSE_S : AUTO_CLOSE_S) && !e.autoClosed?.[c]) { e.bulk[c] = false; (e.autoClosed ||= {})[c] = true; sim.emit('eng-bulkhead-auto', { c }); }
    } else {
      if (e.leakT) { e.leakT[c] = 0; if (e.autoClosed) e.autoClosed[c] = false; }
      if (e.flood[c] > 0 && pump) e.flood[c] = clamp(e.flood[c] - (PUMP_OUT) * g / 60, 0, 100);   // sealed: its bilge pump clears it in 10 minutes
    }
    if (e.leak[c] && !e.bulk[c] && e.flood[c] >= 100) e.flood[c] = 100;
  }
  if (s.docked) { e.leak.fwd = e.leak.aft = false; }
  // repairs
  const rate = (s.docked ? DOCK_REPAIR_PER_H : REPAIR_PER_H) * h;
  const plan = teamPlan();
  for (const [i, r] of e.repairs.entries()) {
    e.health[r.id] = clamp(e.health[r.id] + rate * (plan.repair[i] || 1), 0, Math.max(e.health[r.id], repairCap(r.id)));   // two teams: twice as fast
    if (r.id === 'bulkheads' && e.health.bulkheads >= repairCap('bulkheads')) { e.leak.fwd = e.leak.aft = false; }   // patched at sea seals the leak
  }
  const bi = e.repairs.findIndex((r) => r.id === 'bulkheads');   // a team on the Bulkheads plugs the leaks one at a time, the worse flooded first
  if (bi >= 0 && (e.leak.fwd || e.leak.aft)) {
    const c = e.leak.fwd && e.leak.aft ? (e.flood.fwd > e.flood.aft ? 'fwd' : 'aft') : e.leak.fwd ? 'fwd' : 'aft';
    e.patch[c] += g * teamsAt(plan, 'bulkheads');
    if (e.patch[c] >= PATCH_S) { e.leak[c] = false; e.patch[c] = 0; sim.emit('eng-sealed', { c, rest: e.leak.fwd || e.leak.aft }); }
  }
  if (e.casualty && !e.fire && !e.leak.fwd && !e.leak.aft) { e.casualty = false; if (e.general) sim.emit('general-alarm-clear', {}); else sim.emit('casualty-over', {}); }   // the XO suggests securing
  const done = e.repairs.filter((r) => e.health[r.id] >= repairCap(r.id)); if (done.length) { e.repairs = e.repairs.filter((r) => e.health[r.id] < repairCap(r.id)); [...new Map(done.map((r) => [r.id, r])).values()].forEach((r) => sim.emit('eng-repaired', { id: r.id, name: SYSTEMS.find((x) => x.id === r.id).name, partial: e.health[r.id] < 99.5 ? Math.floor(e.health[r.id]) : null })); }
});

// ---- what is not as it should be (owner, B-123, B-124, B-129): the SYS page and Chief Doyle's report read these ----
const PART_NAMES = { 'prop.coolant': 'coolant pump', 'prop.intake': 'jet intake', 'prop.port': 'port jet', 'prop.stbd': 'starboard jet', 'scrub.fan': 'scrubber fan', 'scrub.a': 'scrubber bank A', 'scrub.b': 'scrubber bank B',
  'o2.feed': 'O2 water feed', 'o2.cell': 'O2 cell', 'o2.tank': 'O2 tank valve', 'water.intake': 'water intake', 'water.hp': 'water pump', 'water.dist': 'water distribution', 'hvac.sea': 'sea water loop',
  'hvac.comp': 'HVAC compressor', 'hvac.fan': 'cabin fan', 'fire.main': 'suppression valve', 'bulk.pump.fwd': 'bow bilge pump', 'bulk.pump.aft': 'aft bilge pump', 'air.intake': 'air intake', 'air.comp': 'air compressor', 'air.bank': 'air bank valve' };
/** Every system below full health, worst first: { id, name, pct, dock (only the dry dock can do more) }. */
export function damaged() { const e = eng(); return SYSTEMS.filter((x) => e.health[x.id] < 99.5).map((x) => ({ id: x.id, name: x.name, pct: Math.floor(e.health[x.id]), dock: e.health[x.id] >= repairCap(x.id) })).sort((a, b) => a.pct - b.pct); }
/** Everything switched off, shut or set away from the normal position: { id, name, word: 'off' | 'shut' | 'standby' | 'manual' }. */
export function offNormal() {
  const e = eng(), out = [];
  for (const [r, on] of Object.entries(e.relays)) if (!on) out.push({ id: 'relay.' + r, name: `relay ${r}`, word: 'off' });
  if (e.on.fusion === false) out.push({ id: 'fusion', name: 'fusion drive', word: 'standby' });
  for (const [k, v] of Object.entries(e.parts)) if (!v && PARTS[k]) out.push({ id: k, name: PART_NAMES[k] || k, word: /valve|feed|intake|tank|sea|dist/.test(k + PART_NAMES[k]) ? 'shut' : 'off' });
  for (const [c, open] of Object.entries(e.bulk)) if (!open) out.push({ id: 'bulk.' + c, name: `${c === 'fwd' ? 'bow' : c === 'aft' ? 'aft' : c} bulkhead`, word: 'shut' });
  if (e.armed === false) out.push({ id: 'armed', name: 'fire suppression', word: 'manual' });
  return out;
}

// ---- the damage-control board (owner, 2026-12-08): what is wrong, most urgent first, and how long the repair takes ----
/** Game seconds a repair of this system takes with n teams (null: at sea it cannot go further) */
export function repairEta(id, n = 1) { const e = eng(), cap = repairCap(id), h = e.health[id]; if (h >= cap) return null; return Math.ceil((cap - h) / ((sim.s.docked ? DOCK_REPAIR_PER_H : REPAIR_PER_H) * Math.max(1, n)) * 3600); }
/** Everything wrong, most urgent first: { kind: 'fire' | 'flood' | 'sys', sev: 'crit' | 'high' | 'med' | 'low', title, state, frac, teams, eta (game s or null), note } */
export function issues() {
  const e = eng(), pl = teamPlan(), out = [], bi = e.repairs.findIndex((r) => r.id === 'bulkheads'), bt = bi >= 0 ? teamsAt(pl, 'bulkheads') : 0;
  if (e.fire) {
    const left = e.armed && working('fire') && part('fire.main') && e.agent >= FIRE_AGENT ? Math.max(1, Math.ceil((e.fire.ready ? READY_FIRE_S : FIRE_AUTO_S) - e.fire.t)) : null;
    out.push({ kind: 'fire', sev: 'crit', title: `FIRE ${COMPS[e.fire.comp].toUpperCase()}`, state: 'BURNING', frac: null, teams: 0, eta: left, note: left ? 'SUPPRESSION AUTO' : 'DISCHARGE BY HAND' });
  }
  for (const c of ['aft', 'fwd']) {
    if (!e.leak[c] && !(e.flood[c] > 0)) continue;
    const name = c === 'aft' ? 'AFT' : 'BOW', pump = part('bulk.pump.' + c), lvl = Math.round(e.flood[c]);
    if (e.leak[c]) out.push({ kind: 'flood', sev: 'crit', title: `LEAK ${name}`, state: e.bulk[c] ? 'BULKHEAD OPEN' : 'SEALED OFF', frac: e.flood[c] / 100, teams: bt, eta: bt ? Math.ceil((PATCH_S - e.patch[c]) / bt) : null,
      note: `WATER ${lvl}% · ${e.bulk[c] ? 'SPREADING' : pump ? 'PUMP HOLDING' : 'PUMP OFF'}${bt ? '' : ' · NO TEAM'}` });
    else out.push({ kind: 'flood', sev: 'high', title: `FLOODED ${name}`, state: 'PLUGGED', frac: e.flood[c] / 100, teams: 0, eta: pump ? Math.ceil(e.flood[c] / PUMP_OUT * 60) : null, note: pump ? `PUMPING OUT, ${lvl}%` : 'PUMP OFF' });
  }
  for (const x of SYSTEMS) {
    const h = e.health[x.id]; if (h >= 99.5) continue;
    const st = status(x.id), t = teamsAt(pl, x.id), cap = repairCap(x.id);
    out.push({ kind: 'sys', id: x.id, sev: st === 'offline' || st === 'fire' ? 'high' : h < 50 ? 'med' : 'low', title: x.name.toUpperCase(), state: st === 'ok' ? 'MINOR DAMAGE' : st.toUpperCase(), frac: h / 100, teams: t, eta: repairEta(x.id, t || 1), cap, health: Math.floor(h), note: h >= cap ? `AT SEA TOP: ${cap}%. DOCK TO FINISH` : '' });
  }
  const R = { crit: 0, high: 1, med: 2, low: 3 };
  return out.sort((a, b) => R[a.sev] - R[b.sev] || (a.frac ?? 0) - (b.frac ?? 0));
}

// ---- the hull under 60% and deep water (B-step 1 of docs/DAMAGE_MODEL.md, the owner's decisions 2026-12-13) ----
// Below 100 m with the hull under 60%: water comes in (the hull takes more damage, faster the lower it is), she climbs more slowly, and she
// can start to sink (a chance each hour: 10% at 60% hull, 40% at 0%). A sinking ignores the helm and goes down at SINK_MPS until the Captain
// orders the Emergency blow, which takes her up at BLOW_MPS to the surface. Hull at or above 60%, or shallower than 100 m: no change.
export const HULL_DEEP_HULL = 60, HULL_DEEP_M = 100, CLIMB_FACTOR = 0.5, SINK_MPS = 0.5, BLOW_MPS = 2;
export const floodPerH = (hull) => 2 + (HULL_DEEP_HULL - hull) / 10;   // % of hull damage an hour
export const sinkChancePerH = (hull) => 0.1 + (HULL_DEEP_HULL - hull) / 60 * 0.3;
export const deepDanger = (s = sim.s) => s.hull < HULL_DEEP_HULL && s.depth > HULL_DEEP_M;
sim.depthMods.push((s, mv, dt) => {
  const e = eng();
  if (e.blowing) { e.sinking = false; return -Math.min(BLOW_MPS * dt, s.depth); }   // the emergency blow: up at the blow rate, and it stops a sinking
  if (!deepDanger(s) && !e.sinking) e.hullWater = false;
  if (s.docked || !deepDanger(s)) { if (e.sinking) return SINK_MPS * dt; return mv; }
  const h = dt / 3600;
  if (!e.hullWater) { e.hullWater = true; sim.emit('eng-hull', { kind: 'flood', hull: Math.round(s.hull), depth: Math.round(s.depth) }); }
  s.damage = Math.min(100, s.damage + floodPerH(s.hull) * h);   // the water gets in
  if (!e.sinking && sim.rand() < sinkChancePerH(s.hull) * h) { e.sinking = true; sim.emit('eng-hull', { kind: 'sinking', hull: Math.round(s.hull), depth: Math.round(s.depth) }); }
  if (e.sinking) return SINK_MPS * dt;   // she goes down whatever the helm orders
  return mv < 0 ? mv * CLIMB_FACTOR : mv;   // a slower climb
});

// ---- the states on the bridge strip (damage step 2): the hull and the systems in a few words ----
/** One line for the bridge's status strip: the hull, how many systems are not OK, and what the hull rule is doing. */
export function stateLine(s = sim.s) {
  const e = eng(), bad = SYSTEMS.filter((x) => status(x.id) !== 'ok').length;
  const hull = s.hull < HULL_DEEP_HULL ? `HULL ${Math.round(s.hull)}% DAMAGED` : `HULL ${Math.round(s.hull)}%`;
  const sys = bad ? `${bad} SYSTEM${bad > 1 ? 'S' : ''} NOT OK` : 'SYSTEMS OK';
  return `${hull} · ${sys}${e.sinking ? ' · SINKING' : deepDanger(s) ? ' · WATER GETTING IN' : ''}`;
}
/** The most a system can be repaired to at sea (100 in the dry dock). Shown on the board under the health bar. */
export const seaCapOf = (id) => (sim.s.docked ? 100 : SEA_CAP[id] ?? 100);

// ---- relay C (damage step 3, owner's decisions 2026-12-13) ----
// Relay C carries the sensors and the comms. Until each relay has its own health, its health is the power relays' (one relay board).
// Degraded (under 50%): the ship's own sonar range is half, the radio range is half, the AURA control link is half. Failed (off, or the relays
// are out): the ship's sonar is out, there is no radio carrier and no AURA control link; the AURAs fall back on the lost-link rules.
export const relayCState = () => { const e = eng(); if (!e.relays.C || e.health.relays <= 0) return 'failed'; return e.health.relays < 50 ? 'degraded' : 'ok'; };
export const relayCFactor = () => { const st = relayCState(); return st === 'failed' ? 0 : st === 'degraded' ? 0.5 : 1; };
sim.commFactor = relayCFactor;
sim.hooks.push(() => {   // tell the Captain, once, when relay C changes state
  const st = relayCState(), e = eng();
  if (e.relayCSaid === undefined) { e.relayCSaid = st; return; }
  if (st !== e.relayCSaid) { e.relayCSaid = st; sim.emit('eng-relayc', { state: st, hull: Math.round(sim.s.hull) }); }
});

