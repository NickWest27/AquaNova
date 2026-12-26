// Commissioning lessons, Act 1 (docs/STORY.md "Commissioning arc"): the parts of Helm Lesson, Listening and Something in the Plant that need the ship's state.
// The missions are data (data/missions/); this file only watches the ship and sets the lesson flags they wait for, and places the one vessel Listening needs.
//   - Listening: a U.O.A. escort without AIS keeps station on the ship all the way south. Alex teaches the listening steps on her.
//   - Something in the Plant: the cabin fan is off, then Water is a little damaged. SYS shows it; the Captain mends both at the engineering computer.
import { sim } from './sim.js';
import { traffic, posAt } from './traffic.js';
import { seafloor } from './seafloor.js';
import { gameState } from './persist.js';
import { view as tacView } from './tacView.js';
import { sweepAt } from './esmView.js';
import { eng, part, setPart } from './engineering.js';
import { wtrAct } from './pxWtrfl.js';
import { setFlag } from './lessonFlag.js';
import { desigOf } from './sonar.js';

/** The lesson contact's track number as the pages show it (S4, E2, M1): lines say {lesson} (B-118). */
export const lessonDesig = () => desigOf('ship:' + LISTEN_ID) || 'the new contact';
// only while the step is open: an earlier tap does not count
wtrAct.tapped = (cid) => { if (cid === 'ship:' + LISTEN_ID && (gameState.getProperty('mission.objectives') || []).some((o) => o.id === 'listening_waterfall' && o.status === 'active')) setFlag('tapped_line'); };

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
// The escort (B-121): a U.O.A. ship sails south with us, keeping station off our beam, running without AIS. Where to try her, best first: degrees off the bow, nm away.
const TRIES = [];
for (const nm of [6, 5, 4, 3, 2]) for (const off of [60, -60, 40, -40, 80, -80, 20, -20, 110, -110, 150, -150, 180]) TRIES.push([off, nm]);

/** A station for the escort: in open water with a clear line from the ship. Null when there is none (tried again at the next look). */
export function stationFor(s = sim.s, ease = 0) {
  if (!seafloor.ready) return null;
  for (const [off, far] of TRIES) {
    const nm = Math.max(2, far - ease), r = ((s.heading + off) * Math.PI) / 180;
    const p = { lat: s.lat + nmToLat(Math.cos(r) * nm), lon: s.lon + nmToLon(Math.sin(r) * nm, s.lat) };
    if (clearFrom(s, p)) return { off, nm, p };
  }
  return null;
}
/** The escort herself. She is a loud one (so she is heard from her station) and is found by ear and radio first: no AIS until identified. */
export function lessonVessel(s = sim.s, ease = 0) {
  const at = stationFor(s, ease); if (!at) return null;
  const k = traffic.cfg.kinds.research;
  return { id: LISTEN_ID, scripted: true, lesson: true, station: at, mission: 'listening', kind: 'research', faction: 'oera', factionName: 'U.O.A.', stance: 'friendly', label: 'Support ship', size: k.size,
    kt: 8, A: { ...at.p }, B: { ...at.p }, L: 1, phase: 0, boldness: 0, ais: false, quiet: 6 + 2 * ease, noIdent: true, bias: 0.4, name: NAME, mhz: 156.8, reply: 1, ident: false, alerted: false, dyn: { ...at.p, hdg: s.heading }, vNow: s.speed, hitAt: -1e9, placedAt: s.clock };
}
const NAME = 'UOA Shearwater';
/** Every step of the game clock she moves with us. */
sim.hooks.push(() => {
  const v = traffic.lesson.find((x) => x.id === LISTEN_ID); if (!v || !v.station) return;
  const s = sim.s, r = ((s.heading + v.station.off) * Math.PI) / 180, nm = v.station.nm;
  v.dyn = { lat: s.lat + nmToLat(Math.cos(r) * nm), lon: s.lon + nmToLon(Math.sin(r) * nm, s.lat), hdg: s.heading }; v.vNow = s.speed; v.kt = Math.max(5, Math.min(16, s.speed));
});
const vessel = () => traffic.lesson.find((v) => v.id === LISTEN_ID) || null;
const shownVessel = () => traffic.active.find((a) => a.v.id === LISTEN_ID && a.shown) || null;
let blocked = 0, ease = 0, heardAt = null;   // heardAt: when she was last on the sonar (or was placed)
const UNHEARD_S = 900, MAX_EASE = 3;   // a quarter of an hour of game time with nothing heard: the sea is noisy today, so she comes nearer
// a revert or an eject drops the lesson's vessel: what she had learned about her (identified) belongs to the dropped moment
for (const ev of ['game-reverted', 'game-held']) document.addEventListener(ev, () => { traffic.lesson = []; traffic.candKey = ''; blocked = 0; ease = 0; heardAt = null; });
const place = () => { const v = lessonVessel(sim.s, ease); if (!v) return; blocked = 0; heardAt = v.placedAt; traffic.lesson = [v]; traffic.candKey = ''; sim.touch(); };

// ---- Making Contact (B-132): what the Captain does at Nicole's station, counted only while its step is open ----
const open_ = (id) => (gameState.getProperty('mission.objectives') || []).some((o) => o.id === 'commsLesson_' + id && o.status === 'active');
document.addEventListener('antenna-set', () => { if (open_('antenna')) setFlag('antenna_set'); });
document.addEventListener('comms-hail', (e) => { const d = e.detail || {}; if (open_('ship') && d.name === NAME) setFlag('hailed_escort'); if (open_('base') && String(d.id || '').startsWith('oera-')) setFlag('hailed_base'); });
document.addEventListener('report-sent', (e) => { if (open_('report') && e.detail && e.detail.kind === 'position') setFlag('sent_position'); });

/** One look at the ship. `st(id)` is an objective's status, `flag(name)` sets a lesson flag (both from app.js). Called about once a second. */
export function tick(st, flag) {
  const s = sim.s; if (!s || !traffic.ready) return;
  // ---- Helm Lesson: clear of the Woods Hole passage ----
  if (st('helmLesson_passage') === 'active' && !s.docked && Math.hypot((s.lat - WOODS_HOLE.lat) * NM, (s.lon - WOODS_HOLE.lon) * NM * 0.75) >= CLEAR_NM) flag('cleared_passage');
  // ---- Listening ----
  const lsn = ['hear', 'waterfall', 'esm', 'tac', 'identify'].some((o) => st('listening_' + o) === 'active');
  const known = get('tutorial.identified_contact');
  if (lsn && !known) {
    let v = vessel();
    blocked = v && !clearFrom(s, posAt(v, s.clock)) ? blocked + 1 : 0;   // land has come between us: another station
    if (v && (shownVessel() || heardAt == null || s.clock < heardAt)) heardAt = s.clock;
    const unheard = v && s.clock - heardAt >= UNHEARD_S && ease < MAX_EASE;   // a quarter hour without a sound, not one missed look
    if (unheard) ease++;
    if (!v || unheard || blocked >= BLOCKED_TICKS) place();
    v = vessel();
    if (v) v.noIdent = st('listening_identify') !== 'active';   // she stays a stranger until the identify step (B-113)
    if (st('listening_hear') === 'active' && shownVessel()) flag('heard_contact');
    if (st('listening_tac') === 'active' && tacView.byTac && String(tacView.sel || '').includes(LISTEN_ID)) flag('tac_picked');
    if (st('listening_esm') === 'active' && sweepAt() != null && v && sweepAt() >= v.placedAt) flag('esm_swept');
    if (v && v.ident && st('listening_identify') === 'active') flag('identified_contact');
  }
  // identified: she stays with us, on AIS now, until we reach the trials area (also after a reload)
  const talking = ['active', 'waiting'].includes(st('commsLesson_ship'));   // Making Contact hails her: she stays until then
  if (known && (st('seaTrials_arrive') === 'active' || talking)) { if (!vessel()) { place(); } const v = vessel(); if (v && !v.ais) { v.ais = true; v.ident = true; v.identReal = true; v.noIdent = false; } }
  else if (known && vessel() && st('seaTrials_arrive') === 'completed' && !talking) { traffic.lesson = []; traffic.candKey = ''; }
  // the drive check in the Tests is done for a Captain who has already worked the engineering computer with Doyle (B-125)
  if (st('seaTrialsAO_eng') === 'active' && get('tutorial.team_sent')) flag('left_eng');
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
