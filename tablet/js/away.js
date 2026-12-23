// "Crew has the con": the Captain goes to sleep and may close the app. The ship cannot run while the app is closed, so on
// return the game works out what happened. It runs the same simulation forward for the real time that passed (1 game second per
// real second, whatever the time compression), with standing orders for the crew:
//   keep the course and speed; hold at the Area of Operations limit; stop on arrival, on a shoal, when supplies run low or a craft is lost;
//   stand down after the Captain's limit (4 to 24 hours). Then ARIA gives a briefing.
// Remora out on her tether (2026-11-25): the XO holds the ship, brings her home and takes her aboard before carrying on, so the tether
//   never parts under way. If it parts anyway (she could not get home), the crew stop and wait, as for any lost craft.
// Standing orders for a long sleep (owner, 2026-11-20): once the ship has stopped, if the Captain is still asleep an hour later,
//   at a point of interest the science team take samples; and if a port is close by and supplies are below 60%, an away team goes in the Tern for supplies.
// Nothing random happens: only things the game can compute (sea floor, the limit, battery, air, hull, craft already launched).
// The plan is saved in navigation.away, so a reload or a closed app still wakes up properly, and it goes to the iPhone PED with a forecast.
import { resupply, money, supplies } from './economy.js';
import { LEVELS } from './levels.js';
import { sim, toward, clockText, auraName, TIMESCALE, PERISCOPE_M } from './sim.js';
import { enemyDock } from './reputation.js';
import { seafloor } from './seafloor.js';
import { gameState, checkpoint, snapshotSim } from './persist.js';
import { requestSync } from './sync.js';
import { SHUTTLE_NAME, SHUTTLE_KT, shuttle, shuttleRangeNm, shuttleHours, bay, dockList, REMORA_REARM_S, REMORA_UNLOAD_S, recoverRemora, busy } from './bayops.js';
import { addSample, pickKind, SAMPLE_KINDS } from './science.js';
import { REMORA_STORE } from './rov.js';
import * as E from './engineering.js';
import { eng, setBulkhead, repair, discharge, TEAMS } from './engineering.js';

export const AWAY_CAPS = [4, 8, 12, 24];
export const AWAY_MIN_S = 90;            // away for less than this: no briefing
export const AWAY_MAX_SIM_S = 96 * 3600; // never simulate more than this (skip time can be until arrival, up to 96 h)
const KEEL = 8, LOOK_NM = 6, NM_LAT = 60;
const LOW = { oxygen: LEVELS.oxygen.stop, battery: LEVELS.battery.stop, hull: LEVELS.hull.stop, scrubbers: 15 };
const REMORA_DELAY_S = 300, REMORA_S = 1500;   // Remora goes 5 minutes after the away team; a dive, with launch and recovery, takes under 20 minutes
const WAIT_S = 3600, SAMPLE_S = 1800, TRIP_LOAD_S = 2700, TRIP_MAX_NM = 40, TRIP_BELOW_PCT = 60;   // TRIP_BELOW_PCT: a supply run only when the stores are below this   // wait an hour; sampling takes half an hour; loading at the dock three quarters of an hour

const wake = new Set();
/** Called with the briefing when the Captain comes back. */
export const onWake = (fn) => { wake.add(fn); return () => wake.delete(fn); };


// ---------- the forecast (also sent to the phone) ----------
const near = (s) => { const p = s.pois.map((q) => ({ q, nm: toward(s, q).nm })).sort((a, b) => a.nm - b.nm)[0]; return p && p.nm < 3 ? p.q.name : null; };
export const where = (s) => near(s) || `${s.lat.toFixed(2)}°N ${Math.abs(s.lon).toFixed(2)}°${s.lon < 0 ? 'W' : 'E'}`;

/** The path the ship will follow and the first place the crew would have to stop: [{lat,lon}], total nm, stop nm and why. */
export function forecast(s = sim.s) {
  const kt = Math.max(s.speed, s.throttle * sim.maxKt());
  const pts = [{ lat: s.lat, lon: s.lon }];
  if (s.wpt) { for (const q of s.route || []) pts.push({ lat: q.lat, lon: q.lon }); pts.push({ lat: s.wpt.lat, lon: s.wpt.lon }); }
  else if (kt > 0.5) { const r = (s.heading * Math.PI) / 180; for (let d = 100; d <= 800; d += 100) pts.push({ lat: s.lat + (Math.cos(r) * d) / NM_LAT, lon: s.lon + (Math.sin(r) * d) / (NM_LAT * Math.cos((s.lat * Math.PI) / 180)) }); }
  // thin the points to at most 24 so the status stays small
  const keep = pts.length <= 24 ? pts : pts.filter((_, i) => i === 0 || i === pts.length - 1 || i % Math.ceil(pts.length / 22) === 0);
  let total = 0, stopNm = null, why = null;
  if (kt > 0.5 && seafloor.ready) {
    for (let i = 1; i < pts.length && stopNm == null; i++) {
      const a = pts[i - 1], b = pts[i], leg = toward(a, b).nm, n = Math.max(1, Math.ceil(leg / 0.5));
      for (let k = 1; k <= n; k++) {
        const lat = a.lat + ((b.lat - a.lat) * k) / n, lon = a.lon + ((b.lon - a.lon) * k) / n, d = total + (leg * k) / n;
        if (!seafloor.inside(lat, lon)) { stopNm = Math.max(0, d - Math.max(LOOK_NM, (kt * 2) / 60)); why = 'limit'; break; }
        const fl = seafloor.depthAt(lat, lon); if (fl != null && fl < KEEL + 2) { stopNm = Math.max(0, d - 1); why = 'floor'; break; }
      }
      total += leg;
    }
  } else for (let i = 1; i < pts.length; i++) total += toward(pts[i - 1], pts[i]).nm;
  return { pts: keep.map((p) => [+p.lat.toFixed(4), +p.lon.toFixed(4)]), kt: +kt.toFixed(1), nm: +total.toFixed(1), stopNm: stopNm == null ? null : +stopNm.toFixed(1), why, dest: s.wpt ? s.wpt.name : null };
}

// ---------- going to sleep ----------
/** Skip time (owner, 2026-11-28): the same as the crew having the con, but the time passes at once. The XO runs the passage under the
 *  standing orders (and the science team work an arrival after an hour), then briefs the Captain. Returns the briefing report. */
export function skipTime(hours) {
  armAway(hours + 0.05); sim.away.skip = true;   // the crew's stand-down limit just past the skip: a ship still under way when you wake keeps going
  sim.away.real = Date.now() - hours * 3600 * 1000;   // as if the app had been closed that long
  return catchUp();
}
export function armAway(maxH) {
  const s = sim.s;
  sim.away = { maxH, armClock: s.clock, real: Date.now(), clock: s.clock, throttle: s.throttle, speed: s.speed, cruise: !!s.cruise,
    from: { lat: +s.lat.toFixed(4), lon: +s.lon.toFixed(4), name: where(s) }, nm: 0, last: { lat: s.lat, lon: s.lon }, log: [], stop: null, plan: forecast(s), fromBat: Math.round(s.battery), fromOxy: Math.round(s.oxygen), fromHull: Math.round(s.hull) };
  // Depth (owner, B-078): the XO holds the last ordered depth. From the surface she keeps periscope depth for the watch, if the water is deep enough
  // (the floor avoidance and the ship watch below still apply). The text goes in the briefing.
  if (!s.docked && s.depth <= 2 && s.targetDepth <= 2 && s.floor != null && s.floor >= PERISCOPE_M + KEEL + 6) { s.targetDepth = PERISCOPE_M; note(`The XO took us to periscope depth, ${PERISCOPE_M} m, to keep the watch.`); }
  sim.dirty = true; snapshotSim(); checkpoint(); requestSync(200); sim.emit('sleep-start', { maxH });   // Sea Trials' rest step (app.js)
}

/** The app is leaving the screen: stamp the real time and the ship's state, save, and tell the phone. */
function stamp() {
  const a = sim.away, s = sim.s; if (!a) return;
  a.real = Date.now(); a.clock = s.clock; a.throttle = s.throttle; a.speed = s.speed; a.cruise = !!s.cruise; a.plan = forecast(s);
  snapshotSim(); checkpoint(); requestSync(50);
}

// ---------- the crew's standing orders ----------
function hold(kind, surface = false) {
  const s = sim.s, a = sim.away; if (!a || a.stop) return;
  a.stop = { kind, c: s.clock };
  s.throttle = 0; s.cruise = false; sim.cancelCourse();
  if (surface && !s.docked) s.targetDepth = 0;
}
export const note = (text) => { const a = sim.away; if (a && a.log.length < 40) a.log.push({ c: sim.s.clock, t: text }); };

const listener = (type, data) => {
  const a = sim.away; if (!a) return;
  if (type === 'bump') {
    if (data.kind === 'ao-near' || data.kind === 'edge') hold('limit');
    else if (data.kind === 'shoal') hold('floor');
  } else if (type === 'arrived') { hold('arrived'); if (a.stop) a.stop.name = a.plan && a.plan.dest; }
  else if (type === 'aura-low') note(`${auraName(data)} ran low on charge and was recalled.`);
  else if (type === 'bay-slowing') note(`Marcus slowed the ship to ${data.kt} knots for the launch bay.`);
  else if (type === 'aura-relaunch') note(`${auraName(data)} was fully charged and went back out.`);
  else if (type === 'aura-comms' && data.kind === 'lost') note(`Lost telemetry with ${auraName(data.aura)}.`);   // what the ship knows, not the AURA's own steps (owner, 2026-11-30)
  else if (type === 'aura-comms' && data.kind === 'relinked') note(`${auraName(data.aura)} re-established telemetry (${{ link: 'control link', lpi: 'LPI', surface: 'surface link' }[data.via] || 'link'}).`);
  else if (type === 'aura-ping' && data.pingHeard) note(`Heard a ping from ${auraName(data)}.`);
  else if (type === 'aura-dead') { note(`${auraName(data)} lost power and is adrift.`); hold('craft'); if (a.stop) a.stop.name = auraName(data); }
  else if (type === 'shuttle-dead' || type === 'shuttle-o2-out') { note(`${SHUTTLE_NAME} is adrift.`); hold('craft'); if (a.stop) a.stop.name = SHUTTLE_NAME; }
  else if (type === 'mission-offer') { note(`A mission offer arrived: ${data.name}. The XO held the ship for your decision.`); hold('offer'); }
  else if (type === 'mission-contact') note(data.stage === 'reached' ? `We reached ${data.name || 'the contact'} (${String(data.label || 'vessel').toLowerCase()}) for "${data.mission}". The crew held there.` : `The crew identified ${data.name || 'the contact'} for "${data.mission}".`);
  else if (type === 'eng-repaired') (a.fixes ||= []).push({ name: data.name, to: data.partial == null ? 100 : data.partial, capped: data.partial != null });   // the briefing says what was repaired, and where the crew stopped
  else if (type === 'bay-door-damage') note('The bay doors took damage.');
  else if (type === 'rov-snapped') { note('Remora\'s tether parted. She is out of contact.'); hold('craft'); if (a.stop) a.stop.name = 'Remora'; }
  else if (type === 'rov-blocked' && a.rovHold) note('Remora stopped at shoal water on her way back. The crew held the ship for you.');
  else if (type === 'tether-repaired') note('Engineering finished fitting Remora\'s new tether.');
  else if (type === 'xo-avoid') note(data.deep ? `${data.name} closed on us near the surface. The XO took us down to ${data.depth} m, under her keel.` : `${data.name} closed on us near the surface. The floor was too close to dive, so the XO turned away.`);
  else if (type === 'xo-avoid-clear') note(`${data.name} passed clear. The XO brought us back to our depth.`);
  else if (type === 'collision') { note(`We struck ${data.name}${data.sunk ? '. She sank' : ''}.`); hold('collision'); if (a.stop) a.stop.name = data.name; }
  else if (type === 'xo-sar') note(data.ok ? `The XO sent ${SHUTTLE_NAME} to search for survivors.` : `The XO could not send ${SHUTTLE_NAME} to search for survivors: ${data.text}`);
  else if (type === 'crew-distress') note(`The crew of ${data.name} called for help (${data.n} aboard).${data.deep ? ' She is too deep for the Tern.' : ''}`);
  else if (type === 'crew-landed') note(`${data.k} survivor${data.k === 1 ? '' : 's'} from ${data.name} landed (${data.saved} of ${data.n}).`);
  else if (type === 'crew-lost') note(`The survival window on ${data.name} closed with ${data.lost} still aboard.`);
  else if (type === 'sar-found') note(`${SHUTTLE_NAME} found ${data.found} survivor${data.found === 1 ? '' : 's'} where ${data.name} went down.`);
  else if (type === 'survivors-aboard') note(`${data.n} survivor${data.n === 1 ? ' is' : 's are'} aboard, in Dr. Patel's care.`);
};
listener.keep = true;
sim.on(listener);


/** What the crew do once the ship has stopped and the Captain is still asleep an hour later. Only while catching up (the end of the sleep is known). */
function rules(a, s) {
  const st = a.stop; if (!st || st.kind === 'cap' || !a.endClock || s.clock - st.c < WAIT_S) return;
  a.did = a.did || {};
  if (!a.did.trip) {      // a port is close by: an away team takes the Tern for supplies (she leaves first: Remora's tether holds the bay doors open)
    a.did.trip = true;
    const sh = shuttle(), docks = dockList().filter((d) => !enemyDock(d)).map((d) => ({ d, nm: toward(s, d).nm })).sort((x, y) => x.nm - y.nm), near = docks[0];
    // only when supplies are getting low (owner, 2026-12-02: the Tern went, and money was spent, with the stores near full)
    if (near && !s.docked && sh.state === 'bay' && !bay().ops.shuttle && supplies() < TRIP_BELOW_PCT && near.nm > 0.5 && near.nm <= TRIP_MAX_NM && shuttleRangeNm() >= near.nm * 2) {
      const secs = (near.nm / SHUTTLE_KT) * 3600 * 2 + TRIP_LOAD_S + 2 * 60;
      if (a.endClock - s.clock >= secs) { a.trip = { dock: near.d.name, nm: +near.nm.toFixed(1), done: s.clock + secs }; note(`An away team left in ${SHUTTLE_NAME} for ${near.d.name}, ${Math.round(near.nm)} mile${Math.round(near.nm) === 1 ? '' : 's'} away, to fetch supplies: food, science equipment, mail and CO2 scrubbers.`); }
    }
  }
  if (!a.did.samples && s.clock - st.c >= WAIT_S + REMORA_DELAY_S) {   // five minutes after the away team: the science team send Remora down at the point of interest we stopped at
    a.did.samples = true;
    // the site we stopped at: the one we are at, or the nearest within half a mile (owner, 2026-12-02: an arrival at a waypoint by the reef did not count)
    const poi = (s.at && s.at.type !== 'dock' && s.at) || s.pois.filter((p) => p.type !== 'dock').map((p) => ({ p, nm: toward(s, p).nm })).filter((x) => x.nm <= 0.5).sort((a2, b2) => a2.nm - b2.nm).map((x) => x.p)[0], b = bay();
    if (poi && poi.type !== 'dock' && !s.docked && a.endClock - s.clock >= REMORA_S) {
      const free = !s.rov && !b.ops.rov && !b.rearm && !b.tetherFix && !b.tetherBroken, tools = ['collector', 'drill'], got = [];
      for (const tool of (free ? tools : ['spectrometer', 'laser', ...(poi.type === 'wreck' ? ['magnetometer'] : [])]).slice(0, free ? REMORA_STORE : 9)) { const k = pickKind(tool, poi); if (k && !got.includes(k)) { addSample(k, poi, tool); got.push(k); } }
      if (got.length) {
        const what = `${got.length === 1 ? 'a' : got.length} ${got.map((k) => SAMPLE_KINDS[k].label.toLowerCase()).join(' and ')} sample${got.length > 1 ? 's' : ''}`;
        if (free) { b.rearm = { t: 0, dur: REMORA_REARM_S + got.length * REMORA_UNLOAD_S, load: got.length }; note(`The science team sent Remora down at ${poi.name} and brought back ${what}. They are in the lab, waiting for analysis.`); }
        else note(`The bay was busy, so the science team took ${what} at ${poi.name} with the ship's own gear. They are in the lab, waiting for analysis.`);
      }
    }
  }
  if (a.trip && !a.trip.fin && s.clock >= a.trip.done) {
    a.trip.fin = true; s.scrubbers = 100;   // fresh scrubber canisters
    const sh = shuttle(); sh.bat = Math.max(20, (sh.bat == null ? 100 : sh.bat) - (a.trip.nm / SHUTTLE_KT / shuttleHours()) * 100);
    { const rs = resupply(a.trip.dock); note(`The away team is back from ${a.trip.dock} with supplies: food, science equipment, mail and fresh CO2 scrubbers${rs.pct ? ` (${Math.round(rs.pct)}% for ${money(rs.cost)})` : rs.broke ? ' (we could not pay for more)' : ''}. ${SHUTTLE_NAME} is on charge.`); }
  }
}

let lastCheck = 0;
/** Remora out on her tether while the crew have the con: hold the ship (speed 0) and bring her home, take her aboard, then carry on. */
function tendRemora(a, s) {
  const r = s.rov;
  if (!r || r.lost) { if (a.rovHold) { a.rovHold = false; if (!r) note('Remora is aboard. The ship carried on.'); } return; }
  if (!a.rovHold) { a.rovHold = true; note('Remora was out on her tether. The XO held the ship and brought her home before getting under way.'); }
  s.cruise = false;
  if (!r.auto && !r.home && !r.job) sim.rovAuto();            // drive home (a tool job finishes first)
  if (r.home && !busy('rov')) recoverRemora();                   // alongside: take her aboard
}
sim.speedCaps.push(Object.assign(() => (sim.away && sim.away.rovHold ? 0 : null), { why: 'rov' }));
/** Damage control while the crew have the con: close a flooding compartment, send a team to seal the leak, put out a fire by hand if the
 *  automatic suppression is off, and A.R.I.A sends the free repair teams to the damaged systems, worst first (B-088; awake, the Captain assigns). */
function damageControl(a) {
  const e = eng();
  for (const c of ['fwd', 'aft']) if (e.leak[c] && e.bulk[c]) { setBulkhead(c, false); note(`Flooding ${c === 'fwd' ? 'forward' : 'aft'}: the crew closed the bulkhead.`); }
  if ((e.leak.fwd || e.leak.aft) && !e.repairs.some((r) => r.id === 'bulkheads')) { if (e.repairs.length >= TEAMS) e.repairs.shift(); repair('bulkheads'); }
  if (e.fire && !e.armed && discharge().ok) note('The crew put out a fire by hand.');
  // B-088 (owner, 2026-12-20): awake, no team goes to a repair job by itself; while the XO has the con (this function runs only then) A.R.I.A puts each free team on the
  // most urgent damaged system, in the order of the damage-control board (engineering issues(): the worst first). Leaks are handled above. The briefing lists what she assigned.
  for (const it of E.issues()) {
    if (it.kind !== 'sys' || e.repairs.length >= TEAMS) continue;
    if (e.repairs.some((r) => r.id === it.id) || e.health[it.id] >= E.repairCap(it.id)) continue;
    const r = repair(it.id);
    if (r.ok) note(`A.R.I.A put a repair team on the ${E.SYSTEMS.find((x) => x.id === it.id).name}.`);
  }
  for (const it of E.issues()) {   // a team still free: the second one goes to the worst system that has one (B-109)
    if (it.kind !== 'sys' || e.repairs.length >= TEAMS || E.teamsOn(it.id) !== 1 || e.health[it.id] >= E.repairCap(it.id)) continue;
    if (repair(it.id).ok) note(`A.R.I.A put the second team on the ${E.SYSTEMS.find((x) => x.id === it.id).name}.`);
  }
  // no supplies and nothing being mended: the crew stop and say so once (owner, 2026-12-13); the cap is reported by the repair itself
  const hurt = E.SYSTEMS.filter((x) => e.health[x.id] < 99.5 && e.health[x.id] < E.repairCap(x.id));
  const a2 = sim.away; if (a2 && hurt.length && !e.repairs.length && !sim.s.docked && supplies() <= 0 && !a2.noSupplies) { a2.noSupplies = true; (a2.fixes ||= []).push({ stop: 'supplies' }); }
}   // the ship holds still while Remora comes home
sim.hooks.push(() => {
  const a = sim.away, s = sim.s; if (!a) return;
  tendRemora(a, s); damageControl(a);
  const d = toward(a.last, s).nm; if (d > 0 && d < 5) a.nm += d; a.last = { lat: s.lat, lon: s.lon };   // distance covered
  if (s.clock - lastCheck < 60 && s.clock >= lastCheck) return;
  lastCheck = s.clock;
  if (a.stop) { rules(a, s); return; }
  if (!s.docked) {
    if (s.scrubbers != null && s.scrubbers < LOW.scrubbers && s.depth >= 3) { note(`The CO2 scrubbers are down to ${Math.round(s.scrubbers)}%.`); hold('scrubbers', true); }
    else if (s.oxygen < LOW.oxygen) { note(`Oxygen fell to ${Math.round(s.oxygen)}%.`); hold('oxygen', true); }
    else if (s.battery < LOW.battery) { note(`Battery fell to ${Math.round(s.battery)}%.`); hold('battery', true); }
    else if (s.hull < LOW.hull && ((a.lastHull != null && s.hull < a.lastHull - 0.05) || s.hull < 15)) { note(`Hull integrity fell to ${Math.round(s.hull)}%.`); hold('hull'); }   // the hull is still being damaged (owner, 2026-12-09: ARIA stopped the ship over damage taken earlier, with the hull steady at 49%); very low is always a stop
    a.lastHull = s.hull;
  }
  if (s.clock - a.armClock >= a.maxH * 3600) hold('cap');
});

// ---------- coming back ----------
/** Work out what happened while the app was closed. Returns the briefing, or null when there was nothing to report. */
// Catch the ship up to now: run the sim for the real time since the last stamp, under the crew's standing orders.
function runCatchUp() {
  const a = sim.away, s = sim.s, elapsed = Math.min(AWAY_MAX_SIM_S, Math.max(0, (Date.now() - a.real) / 1000));
  if (elapsed < AWAY_MIN_S) return;
  s.throttle = a.throttle; s.speed = a.speed; s.cruise = !!a.cruise;   // a reload holds the ship still: put the standing orders back
  a.last = a.last || { lat: s.lat, lon: s.lon }; lastCheck = s.clock; a.endClock = s.clock + elapsed;
  sim.muted = true;
  let done = 0;
  try {
    while (done < elapsed) {
      const g = a.stop ? 60 : s.cruise ? 6 : 15;
      sim.step(g / TIMESCALE); done += g;
      if (a.stop && a.stop.kind === 'offer') break;   // a mission offer pauses the game until the Captain is back
    }
  } finally { sim.muted = false; }
  sim.dirty = true; sim.emit('tick');
}
/** Back after the app was closed: catch up, then end the sleep with the XO's report. */
export function catchUp() {
  const a = sim.away; if (!a) return null;
  runCatchUp();
  return finish(Math.max(0, sim.s.clock - a.armClock));
}
/** Back after the app was closed, but still asleep (owner, 2026-11-28: ask before waking). The ship is caught up to now, saved, and the
 *  phone gets the new position; the crew keep the con. Returns a report of the passage so far (the sleep is not ended). */
export function peekAway() {
  const a = sim.away; if (!a) return null;
  runCatchUp(); stamp();
  return report(Math.max(0, sim.s.clock - a.armClock));
}
function report(elapsedS) {
  const a = sim.away, s = sim.s;
  return { elapsedS, away: a, now: { lat: s.lat, lon: s.lon, name: where(s), battery: Math.round(s.battery), oxygen: Math.round(s.oxygen), hull: Math.round(s.hull), moving: s.speed > 0.5 || s.throttle > 0.02, docked: !!s.docked, clock: clockText() } };
}

function finish(elapsedS) {
  const a = sim.away;
  const rep = report(elapsedS);
  sim.away = null; lastCheck = 0;
  snapshotSim(); checkpoint(); requestSync(50);
  return elapsedS < AWAY_MIN_S && !(a && a.log && a.log.length) && !(a && a.stop) ? null : rep;
}

/** Wake up without leaving: report what the crew did while the screen was open. */
export function wakeNow() { const a = sim.away; if (!a) return null; return finish(Math.max(0, sim.s.clock - a.armClock)); }

// ---------- ARIA's briefing ----------
const dur = (sec) => { const m = Math.round(sec / 60); return m < 90 ? `${m} minutes` : `${Math.round(m / 6) / 10} hours`; };
const clk = (c) => clockText(c);   // the date and time (game time), so a sleep across midnight reads right
export function briefing(rep) {
  const a = rep.away, n = rep.now, lines = [];
  const slept = rep.elapsedS || 0;
  lines.push(a.skip ? `You slept ${dur(Math.max(slept, 60))}. The XO had the con.` : `You were away ${dur(Math.max(slept, 60))}. The crew had the con.`);
  const nm = Math.round(a.nm * 10) / 10;
  if (nm < 0.2) lines.push(`We held position at ${a.from.name}.`);
  else lines.push(`We left ${a.from.name} and are now at ${n.name}. We covered ${nm} nautical miles.`);
  const st = a.stop, t = st ? clk(st.c) : null, events = [];   // the stop goes in its place in the timeline (owner, 2026-11-28)
  for (const e of a.log.slice(0, 8)) events.push({ c: e.c, t: `${clk(e.c)}: ${e.t}` });
  let stopLine = null;
  if (st && st.kind === 'arrived') stopLine = (`${t}: we arrived at ${st.name || n.name}. Helm brought her to a stop and the crew held there.`);
  else if (st && st.kind === 'limit') stopLine = (`${t}: Helm stopped us short of the Area of Operations limit. We are not cleared to go further, so we held position.`);
  else if (st && st.kind === 'floor') stopLine = (`${t}: Helm stopped the ship. The sea floor ahead was too shallow for us.`);
  else if (st && st.kind === 'scrubbers') stopLine = (`${t}: the CO2 scrubbers were nearly used up, so the crew brought her to the surface and held. Nothing is used up on the surface.`);
  else if (st && st.kind === 'oxygen') stopLine = (`${t}: air reserves were low, so the crew brought her up and held.`);
  else if (st && st.kind === 'battery') stopLine = (`${t}: the battery was low, so the crew brought her up and held.`);
  else if (st && st.kind === 'hull') stopLine = (`${t}: the hull was weakened, so the crew held the ship.`);
  else if (st && st.kind === 'craft') stopLine = (`${t}: we lost ${st.name || 'a craft'}. The crew held the ship and waited for you.`);
  else if (st && st.kind === 'cap') stopLine = (`${t}: your limit of ${a.maxH} hours was reached, so the crew held position.`);
  if (stopLine) events.push({ c: st.c, t: stopLine });
  const fixes = a.fixes || [];
  events.sort((x, y) => x.c - y.c); for (const e of events) lines.push(e.t);
  if (fixes.length) lines.push(`Repairs: ${fixes.map((f) => f.stop === 'supplies' ? 'the crew stopped, with no supplies left to mend with' : f.capped ? `${f.name} brought up to ${f.to} percent at sea, the most the crew can do out here (the rest needs the dry dock)` : `${f.name} repaired to ${f.to} percent`).join('. ')}.`);
  if (!st && n.moving) lines.push('We are still under way on your course.');
  const bits = [`battery ${n.battery}%`, `oxygen ${n.oxygen}%`, `hull ${n.hull}%`];
  { const waiting = E.SYSTEMS.filter((x) => E.eng().health[x.id] < 99.5 && !E.eng().repairs.some((r) => r.id === x.id) && E.eng().health[x.id] < E.repairCap(x.id)).map((x) => `${x.name} (${Math.round(E.eng().health[x.id])}%)`); if (waiting.length) lines.push(`Damage is still waiting for a repair team, Captain: ${waiting.join(', ')}. Assign a team at the engineering computer, or tell Chief Doyle.`); }   // B-088
  lines.push(`Status: ${bits.join(', ')}.${n.hull < a.fromHull ? ` Hull is down ${a.fromHull - n.hull} points.` : ''}`);
  lines.push(st ? 'Your orders, Captain?' : n.moving ? 'The ship is yours again, Captain.' : 'Quiet watch, Captain. The ship is yours again.');
  return { title: st && st.kind !== 'cap' && st.kind !== 'arrived' ? 'ARIA: we stopped' : 'ARIA: while you were away', lines };
}

// ---------- hooks into the page ----------
document.addEventListener('visibilitychange', () => {
  if (!sim.away) return;
  if (document.hidden) { stamp(); return; }
  if (!sim.away.real) return;
  const wasRunning = !!sim.timer; sim.pause();
  const rep = peekAway();   // still asleep: the Captain is asked (app.js)
  if (sim.wanted || wasRunning) sim.start();
  if (rep) for (const fn of wake) { try { fn(rep); } catch (e) { console.error(e); } }
});
window.addEventListener('pagehide', () => { if (sim.away) stamp(); });
