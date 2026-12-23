// Ship simulation. Pure data, no DOM. Runs at 5 Hz and only while the page is visible.
import { clamp, norm360, angDiff } from './util.js';
import { LEVELS } from './levels.js';
import { dlog } from '../../utils/log.js';
import { channelAt, legsOut, legsIn } from './channelNav.js';
import { planRoute } from './route.js';
import { seafloor } from './seafloor.js';
import { build as buildPattern, normalize as normPattern, clip as clipPattern, lengthNm as lengthPattern } from './searchPattern.js';

const TICK_MS = 200;
export let TIMESCALE = 1;         // 1 real second = 1 game second. There is no time compression for the player (owner, 2026-12-17): Sleep and Time warp jump ahead (sim.warp, away.js), and neither reads this.
/** TESTS ONLY: speeds the sim up inside a test. No screen offers it, it is never saved, and a game starts at 1 whatever an old save says. */
export const setTimeScale = (n) => { if (n > 0) TIMESCALE = n; return TIMESCALE; };
/** Turns, speed changes and dives happen in real seconds, so the boat answers the helm at once at any time compression. */
/** Turn rate in degrees per second: 6 when slow, 3 at full speed (14 kt), 1.5 in super cruise. */
const turnDps = (kt) => (kt <= MAX_KT ? 6 - 3 * Math.max(0, kt) / MAX_KT : 3 - 1.5 * Math.min(1, (kt - MAX_KT) / (SUPER_KT - MAX_KT)));
// Vertical speed depends on forward speed: the planes can pitch the boat about 20 degrees, so it climbs or dives at forward speed x tan(20 deg).
// Stopped, only ballast and thrusters move it, slowly. Capped at 3 m/s (10 m/s in super cruise).
const PITCH_TAN = Math.tan((20 * Math.PI) / 180), HOVER_MPS = 0.5, MAX_DIVE_MPS = 3, MAX_DIVE_CRUISE_MPS = 10, KT_MPS = 0.5144;
export const diveRate = (kt, cruise = false) => Math.min(cruise ? MAX_DIVE_CRUISE_MPS : MAX_DIVE_MPS, HOVER_MPS + Math.abs(kt) * KT_MPS * PITCH_TAN);   // ballast plus the planes at 20 degrees
/** Vertical speed wanted for a depth change of dd metres (owner, 2026-11-30: "a few metres should be ballast, or a gentle climb").
 *  Ballast alone moves her up to HOVER_MPS, with no pitch; beyond that the planes pitch her, in proportion to how far she has to go
 *  (about 30 s to close the gap; when the helm is clearing the floor, at once: safety first), up to the limit the speed allows. Returns m/s (unsigned). */
export const vzWanted = (dd, kt, cruise = false, fast = false) => { const a = Math.abs(dd); return Math.min(diveRate(kt, cruise), Math.max(Math.min(HOVER_MPS, a), a / (fast ? 2 : 30))); };
export const BALLAST_MPS = HOVER_MPS;
/** Sea state 0 (calm) to 1 (rough): it changes slowly over the day (no weather model yet). */
export const seaState = (clock = sim.s.clock) => 0.5 + 0.3 * Math.sin(clock / 15000 + 1.1) + 0.2 * Math.sin(clock / 4100 + 0.4);
const pace = () => 1;   // handling is per real second, so turns, speed changes and dives feel the same at any time compression
export const MAX_KT = 14;
export const SCRUB_DAYS = 90;   // the Aqua Nova carries scrubbers for about three months submerged
export const CRUSH_M = 11000, DEEPEST_KNOWN_M = 10935, PERISCOPE_M = 10;   // crush depth: a little more than the Challenger Deep
export const SURFACE_M = 3, SURFACE_KT = 7;   // above 3 m the ship is on the surface, where she is limited to 7 knots (built for sub-sea movement)
/** Super cruise: Aqua Nova can run at 100 kt in deep water. It drops out on its own when the water ahead is shallow. AURAs have one too (120 kt). */
export const SPOOL_S = 8;   // seconds for super cruise to spool up
export const CRUISE_MIN_DEPTH = 10;   // super cruise needs 10 m of water over her (owner, 2026-12-02): the gas envelope breaks the surface above that
export const SUPER_KT = 100, SUPER_MIN_FLOOR = 120, SUPER_LOOK_NM = [3, 6, 9], AURA_SUPER_KT = 120, AURA_SUPER_MIN_KT = 90, AURA_FAR_NM = 6;   // AURA super cruise: 90 kt manoeuvring, up to 120 kt on a long run (owner, 2026-11-30)
const NM_PER_DEG_LAT = 60;
const POI_RADIUS_NM = 0.3;
const KEEL = 8;             // metres the ship needs under it (hull height plus a margin)
const AO_WARN_NM = 6;       // Area of Operations: how far ahead Helm looks for the limit
const HARBOR_NM = 2;        // the dredged channel round the home dock: no grounding checks inside it
const PORT_NM = 1.5;        // the same round any other dock (harbour rule, owner 2026-12-09: the depth grid cannot show a narrow harbour)
const DREDGED_NM = 1.0;     // off the detail map the last mile to a dock is passable whatever the coarse grid says (stopgap until Bermuda has finer data)
const DOCK_RADIUS_NM = 0.5; // arriving at a dock counts from this far (other places: POI_RADIUS_NM)

export const sim = {
  s: {
    lat: 41.5223, lon: -70.6709, heading: 0, targetHeading: 0,
    throttle: 0, speed: 0, depth: 0, targetDepth: 0,
    battery: 100, oxygen: 100, hull: 100, co2: 0.04, temp: 4.1, power: 0,
    ballast: 100, comms: true, sonar: true, sonarActive: false, pingAt: -1e9, activeSince: 0, lights: true, pois: [], beam: null, mapping: true, listen: null, wpt: null, fixes: [], wpN: 0, route: [], routeSnapped: false, _routeFor: null, at: null,
    clock: 6 * 3600, docked: false, damage: 0, floor: null, auras: [], cruise: false, hug: false, auraForm: 'loose', auraShape: 'screen', auraAuto: true, auraChased: [], auraDepth: 'auto', sweepUntil: 0,     // clock = game seconds since Day 1 00:00
  },
  listeners: new Set(),
  dirty: true,
  timer: null,
  last: 0,
};

sim.on = (fn) => { sim.listeners.add(fn); return () => sim.listeners.delete(fn); };
sim.touch = () => { sim.dirty = true; };

sim.world = { factions: {} };
sim.loadPois = async () => {
  try {
    const res = await fetch(new URL('../../data/locations.json', import.meta.url));
    const gj = await res.json();
    sim.s.pois = gj.features.map((f, i) => ({
      id: i, name: f.properties.name, type: f.properties.type, text: f.properties.description || '',
      lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    }));
    try {   // the tablet map is real, so a few sites move to real places (the desktop game keeps locations.json as it is)
      const ov = await (await fetch(new URL('../../data/seafloor/pois.json', import.meta.url))).json();
      for (const o of ov) {
        const p = sim.s.pois.find((q) => q.name === o.name);
        if (p) Object.assign(p, o); else sim.s.pois.push({ id: sim.s.pois.length, text: '', ...o });
      }
    } catch (e) { dlog('sim: no POI overrides'); }
    try {   // the wider world: factions and places (appended last so the older ids stay put)
      const [fj, pj] = await Promise.all(['factions', 'places'].map((n) => fetch(new URL(`../../data/world/${n}.json`, import.meta.url)).then((r) => r.json())));
      sim.world.factions = fj.factions;
      for (const w of pj) if (!sim.s.pois.some((q) => q.name === w.name)) sim.s.pois.push({ id: sim.s.pois.length, ...w, stance: (fj.factions[w.faction] || {}).stance });
    } catch (e) { dlog('sim: no world data'); }
    dlog('sim: loaded', sim.s.pois.length, 'POIs');
  } catch (e) { console.error('Could not load locations.json', e); }
};

/** Distance in nm and bearing in degrees from a to b. */
export function toward(a, b) {
  const dy = (b.lat - a.lat) * NM_PER_DEG_LAT;
  const dx = (b.lon - a.lon) * NM_PER_DEG_LAT * Math.cos((a.lat * Math.PI) / 180);
  return { nm: Math.hypot(dx, dy), brg: norm360((Math.atan2(dx, dy) * 180) / Math.PI), dx, dy };
}

sim.speedCaps = [];   // functions (s) => fastest allowed speed (kt) or null; f.why names the limit for the helm's report ('bay', 'jets', ...)
sim.depthMods = [];   // functions (s, mv, dt) => the depth change this step (m), after the ordered change; engineering.js: hull below 60% under 100 m (flooding, a slower climb, sinking), the emergency blow
sim.rand = sim.rand || Math.random;   // every chance roll in the game (a test sets it)
sim.commFactor = () => 1;   // relay C (engineering.js): 1 working, 0.5 degraded (the ship's sonar and the AURA control link at half range), 0 failed or off
sim.depthCaps = [];   // functions (s) => deepest allowed depth or null (the Tern's limit while she is out)
sim.jetTop = sim.jetTop || (() => MAX_KT);   // the jets' top speed found in the Sea Trials (trials.js replaces this)
/** Super cruise is a speed you can choose (B-029): 40 kt up to the full 100. */
export const CRUISE_MIN_KT = 40;
sim.maxKt = () => { const od = sim.s.overdrive; return sim.s.cruise ? (sim.s.cruiseKt || SUPER_KT) : od && od.kind === 'speed' ? MAX_KT * od.f : sim.jetTop(); };   // overdrive: a trials push past the top speed (trials.js)
/** Engage or drop super cruise. Needs deep water under and ahead of the ship, and not docked. */
/** Why super cruise was refused, as the helm says it. */
export const cruiseWhy = (why) => ({ docked: 'We are docked, Captain.', power: 'We have no power for super cruise, Captain.', fusion: 'The fusion drive is down, Captain. Engineering can bring it back.', commission: 'Super cruise has not been commissioned yet, Captain. UOA wants it tested in the trials area first.', doors: 'The outer doors are damaged, Captain. No super cruise until the dry dock mends them.', surface: `She needs ${CRUISE_MIN_DEPTH} metres of water over her for super cruise, Captain. Take her down first.` })[why] || 'Not enough deep water ahead, Captain. Super cruise needs 120 m under us for the next 9 miles.';
sim.setCruise = (on, kt = null) => {
  const s = sim.s;
  if (!on) { if (s.cruise) { s.cruise = false; sim.touch(); } return { ok: true }; }
  if (s.docked) return { ok: false, why: 'docked' };
  if (s.cruise && kt != null) { s.cruiseKt = clamp(kt, CRUISE_MIN_KT, SUPER_KT); sim.touch(); return { ok: true, kt: s.cruiseKt }; }   // already in super cruise: just the speed changes, no new spool-up
  s.cruiseKt = clamp(kt == null ? SUPER_KT : kt, CRUISE_MIN_KT, SUPER_KT);
  if (s.battery <= 0) return { ok: false, why: 'power' };
  for (const f of sim.cruiseGate || []) { const why = f(); if (why) return { ok: false, why }; }   // e.g. the fusion drive offline (engineering.js)
  if (s.depth < CRUISE_MIN_DEPTH - 1) return { ok: false, why: 'surface' };
  if (!superWaterAhead()) return { ok: false, why: 'shallow' };
  s.cruise = true; s.spool = 0; s.cruiseAt = s.clock; s.throttle = 1; sim.touch(); sim.emit('cruise-on', {}); return { ok: true };   // super cruise is a power setting of its own: full, after the spool-up
};
/** Is there deep water under the ship and along the heading (3, 6 and 9 nm ahead)? */
function superWaterAhead() {
  const s = sim.s; if (!seafloor.ready) return false;
  const pts = [[0, 0], ...SUPER_LOOK_NM.map((d) => [d, 0])];
  for (const [d] of pts) {
    const r = (s.heading * Math.PI) / 180, lat = s.lat + (Math.cos(r) * d) / NM_PER_DEG_LAT, lon = s.lon + (Math.sin(r) * d) / (NM_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180));
    if (!seafloor.inside(lat, lon)) return d === 0;
    const fl = seafloor.depthAt(lat, lon); if (fl == null || fl < SUPER_MIN_FLOOR) return false;
  }
  return true;
}
/** The Captain orders a speed (v, 0..1 of the top speed). On the last leg of a course, while the approach is easing her down to stop at the
 *  waypoint, a faster order is not simply obeyed (owner, 2026-12-05): the helm asks whether to keep slowing or to hold the ordered speed
 *  ('speed-ask'). Returns true when it asked (nothing changed yet). sim.holdSpeed(v) is the answer "hold my speed". */
/** What Marcus asks when a faster order meets the approach (no colons: it is speech). */
sim.approachQuestion = (d) => `Captain, we are coming up on ${sim.s.wpt ? sim.s.wpt.name : 'the waypoint'} and I am easing her down to stop on it. Shall I keep slowing, or hold the ${Math.round(d.kt * 10) / 10} knots you ordered?`;
sim.orderSpeed = (v, over = null, quiet = false) => {
  const s = sim.s;
  if (s.wpt && !s.speedFree && (s.route || []).length <= 1 && !s.docked) {
    const nm = toward(s, s.route && s.route.length ? s.route[0] : s.wpt).nm, cap = autopilotCap(0, nm), kt = v * sim.maxKt();
    if (cap < sim.maxKt() && kt > cap + 0.3 && kt > s.speed - 0.5 && s.speed <= cap + 1.5) { s.speedAsk = { v, over }; sim.emit('speed-ask', { v, kt, cap, nm, quiet }); return true; }
  }
  sim.setThrottle(v, over); return false;
};
sim.holdSpeed = (v = null, over = null) => { const s = sim.s, a = s.speedAsk; s.speedAsk = null; const w = v == null ? (a ? a.v : null) : v; if (w == null) return false; s.speedFree = true; sim.setThrottle(w, a ? a.over : over); return true; };
sim.setThrottle = (v, over = null) => { if (sim.s.docked) return; sim.s.overdrive = over; if (sim.s.cruise) { sim.s.cruise = false; sim.emit('cruise-off', { why: 'throttle' }); } sim.s.throttle = clamp(v, 0, 1); sim.touch(); };   // any other power setting drops super cruise
sim.setHeading = (h) => { sim.s.targetHeading = norm360(h); sim.touch(); };
sim.setDepth = (d) => { if (sim.s.docked) return; sim.s.hug = false; sim.s.avoiding = false; sim.s.targetDepth = clamp(d, 0, 6000); sim.touch(); };   // a depth order ends "hug the floor"
/** "Hug the floor": the helm keeps the ship HUG_ALT metres above the sea floor, looking ahead along the course so it climbs before a rise. */
export const HUG_ALT = 10, HUG_MIN_FLOOR = KEEL + HUG_ALT + 2;
sim.setHug = (on) => {
  const s = sim.s;
  if (!on) { if (s.hug) { s.hug = false; s.targetDepth = Math.round(s.depth); sim.touch(); } return { ok: true }; }
  if (s.docked) return { ok: false, why: 'docked' };
  if (!seafloor.ready || s.floor == null || s.floor < HUG_MIN_FLOOR) return { ok: false, why: 'shallow' };
  s.hug = true; sim.touch(); return { ok: true };
};
const HARBOR_CLEAR = 3;     // metres under the ship the dredged channel guarantees
/** Hug mode: hold HUG_ALT above the floor under the ship. The ship only looks ahead as far as it needs to: it may wait to climb until the rise is
 *  within what it can still climb before reaching it. Also returns the steepest floor gradient (m per m) just ahead, to cap speed on slopes the helm cannot follow. */
// gap: metres from the ship's depth to the floor that the helm holds. The hull needs KEEL under it, so "10 m off the bottom" is KEEL + 10
// (owner, 2026-11-30: the old hold of 10 left 2 m under the keel, and in the harbour none at all, so a rise or a bump put her on the bottom).
const HOLD_GAP = KEEL + HUG_ALT, HARBOR_GAP = HARBOR_CLEAR + 3;
const hugHold = (gap = HOLD_GAP) => {
  const s = sim.s, r = (s.heading * Math.PI) / 180, v = Math.max(s.speed, 0.5) * KT_MPS, climb = 0.9 * diveRate(s.speed, s.cruise);
  const cr = Math.cos(r) / NM_PER_DEG_LAT, sr = Math.sin(r) / (NM_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180));
  const at = (d) => seafloor.depthAt(s.lat + d * cr, s.lon + d * sr);
  // The floor is read as a smoothed profile (owner, 2026-12-05: with the fine lines the depth has small slope jumps at its cell edges, and the
  // ship snapped her pitch and planes at each one). Under the ship: the average of three points 30 m apart along the track. Ahead: 1-2-1 over neighbours.
  const h0 = at(0), hm = at(-0.016), hp = at(0.016); if (h0 == null) return null;
  const here = hm == null || hp == null ? h0 : (hm + 2 * h0 + hp) / 4;
  const ds = [], fs = [];
  for (let d = 0.02; d <= 4 + 1e-6; d += d < 0.2 ? 0.02 : 0.1) { const f = at(d); if (f == null) continue; ds.push(d); fs.push(f); if ((d * 1852) / v > 600) break; }
  let t = here - gap, g = 0;
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i], f = i > 0 && i < ds.length - 1 ? (fs[i - 1] + 2 * fs[i] + fs[i + 1]) / 4 : fs[i], secs = (d * 1852) / v;
    t = Math.min(t, f - gap + climb * secs);   // a rise ahead: start up early enough to clear it at the rate she can climb
    if (d <= 0.6 && d >= 0.1) g = Math.max(g, Math.abs(f - here) / (d * 1852));
  }
  return { t: Math.max(0, t), g };
};
/** Radius (nm) the ship charts in fine detail: 4 nm, from the mapping sensors (not the sonar: owner, 2026-11-27), 12 during a full sweep. */
sim.fineNm = () => MAP_NM;   // the mapping sonar charts 4 nm round the ship at once. A full map sweep charts out to MAP_SWEEP_NM as its pulse radiates out (sonar.js)
export const MAP_NM = 4, MAP_SWEEP_NM = 8, BEAM_HALF = 20, LISTEN_DPS = 10;
// Sonar model (owner, 2026-11-29). Passive listens all round, or FOCUSED on a bearing (s.beam: hears further inside the beam, less outside),
// or runs a LISTEN SWEEP (s.listen: a focused beam turning once round, each bearing heard twice as far once it has passed). Active pings all
// round, or DIRECTED down the beam (much further in that sector, and only ships in that sector hear it). The MAPPING sonar (s.mapping) is a quiet
// high-frequency mode that charts the floor round the ship whenever the sonar is powered; a FULL MAP SWEEP charts 8 nm but is loud.
const angGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
// Each AURA has its own sonar (owner, 2026-12-03: pick an AURA as the Source and run its sonar: active, focused, ping). An "ear" is the ship
// (sim.s) or an AURA's w.son, with the same fields: sonar, sonarActive, beam, pingAt, activeSince, listen. Every function below takes one.
/** The sonar of a listener: 'ship' or an AURA's number. AURAs start passive, all round. */
sim.ear = (id) => { if (id == null || id === 'ship') return sim.s; const w = sim.s.auras.find((q) => q.n === +id); if (!w) return null; return w.son || (w.son = { sonar: true, sonarActive: false, beam: null, pingAt: -1e9, activeSince: 0, listen: null, n: w.n }); };
const where = (e) => (e === sim.s || !e ? sim.s : sim.s.auras.find((q) => q.n === e.n) || sim.s);   // the place the ear is
sim.inBeam = (brg, s = sim.s) => s.beam == null || angGap(brg, s.beam) <= BEAM_HALF;
sim.setBeam = (brg, e = sim.s) => { e.beam = brg == null ? null : ((Math.round(brg) % 360) + 360) % 360; sim.touch(); return e.beam; };
sim.setMapping = (on) => { sim.s.mapping = !!on; sim.touch(); return sim.s.mapping; };
sim.startListen = (e = sim.s) => { if (!e.sonar) return false; e.listen = { t0: sim.s.clock }; sim.touch(); return true; };
/** The passive listen sweep: has its beam passed this bearing yet? (It turns from north, clockwise.) */
sim.listenPassed = (brg, s = sim.s) => !!s.listen && (sim.s.clock - s.listen.t0) * LISTEN_DPS >= ((brg % 360) + 360) % 360;
// Sonar modes (owner, 2026-11-27): OFF (s.sonar false: about 1 nm, contacts are lost), PASSIVE (listening: the normal setting) and ACTIVE.
// Active pings every ACTIVE_PING_S. Each ping is a ripple spreading out at RIPPLE_NMPS; once the first ripple has passed a vessel, it is heard
// ACTIVE_GAIN times further. The cost: everyone hears the ping. Poachers run, hostiles come to look (traffic.js, on 'sonar-ping').
export const ACTIVE_PING_S = 20, RIPPLE_NMPS = 1.5, ACTIVE_GAIN = 2;
export const sonarMode = (s = sim.s) => (!s || !s.sonar ? 'off' : s.sonarActive ? 'active' : 'passive');
const ping = (e) => { const at = where(e); sim.emit('sonar-ping', e === sim.s ? { beam: e.beam } : { beam: e.beam, lat: at.lat, lon: at.lon, n: e.n }); };
/** In the dry dock the ship is out of the water (economy.js sets this): the sonar cannot work. */
sim.outOfWater = () => false;
sim.setSonarMode = (mode, e = sim.s) => {
  if (mode !== 'off' && e === sim.s && sim.outOfWater()) mode = 'off';
  if (mode === 'off') { e.sonar = false; e.sonarActive = false; }
  else { e.sonar = true; const go = mode === 'active'; if (go && !e.sonarActive) { e.activeSince = sim.s.clock; e.pingAt = sim.s.clock; ping(e); } e.sonarActive = go; }
  sim.touch(); return sonarMode(e);
};
/** How far the current ping has spread (nm), or null when not active. */
sim.rippleNm = (s = sim.s) => (s.sonar && s.sonarActive ? (sim.s.clock - s.pingAt) * RIPPLE_NMPS : null);
/** Out to here the active sonar is working (the first ripple's reach since going active). */
sim.activeReach = (s = sim.s) => (s.sonar && s.sonarActive ? (sim.s.clock - (s.activeSince || 0)) * RIPPLE_NMPS : 0);
export const AURA_CHART_NM = 3;
/** Record what the ship and the AURAs can see as charted (the fog of war lifts for good). The mapping sonar charts its whole ring at once;
 *  the full map sweep (sonar.js) charts out to MAP_SWEEP_NM as its pulse radiates out (owner, 2026-11-30). */
function chartSurroundings() {
  const s = sim.s; if (!seafloor.ready) return;
  // the fine lines correct the depth (seafloor.depthAt), so load them round every craft whatever page is open: the ship out to the mapping range
  // (the profile and the helm look that far ahead), each AURA and the Remora 1.5 nm. The keys only change as a craft crosses a tile.
  const srcs = [{ lat: s.lat, lon: s.lon, nm: MAP_NM + 0.2 }, ...s.auras.filter((w) => !w.dead).map((w) => ({ lat: w.lat, lon: w.lon, nm: 1.5 })), ...(s.rov && !s.rov.lost ? [{ lat: s.rov.lat, lon: s.rov.lon, nm: 1.5 }] : [])];
  const tk = [...new Set(srcs.flatMap((q) => seafloor.tilesNear(q.lat, q.lon, q.nm)))].sort().join(',');
  if (tk !== chartSurroundings.tk) { chartSurroundings.tk = tk; seafloor.fineFor(srcs); }
  if (s.sonar && s.mapping !== false) seafloor.mark('ship', s.lat, s.lon, sim.fineNm(s));
  for (const w of s.auras) if (!w.dead && !w.dark) seafloor.mark('w' + w.n, w.lat, w.lon, AURA_CHART_NM + (auraPerk(w).chart || 0));
}

/** Is this point safe water for the ship? (Inside the dredged harbour only land stops us.) */
/** The dock whose harbour holds this point (HARBOR_NM at the home dock, PORT_NM at any other), or null. Inside it 3 m of water is passable, the coast line is not checked and arrival is wider. */
const harborAt = (p) => { const home = sim.dockPoi(); for (const q of sim.s.pois || []) if (q.type === 'dock' && Math.abs(q.lat - p.lat) < 0.04 && toward(p, q).nm < (q === home ? HARBOR_NM : PORT_NM)) return q; return null; };
sim.harborAt = harborAt;
sim.shipPassable = (lat, lon) => {
  const fl = sim.floorAt(lat, lon); if (fl == null) return false;
  return fl >= (harborAt({ lat, lon }) ? 3 : KEEL + 2);
};
/** Water depth under a point, with the dredged last mile to a dock where only the coarse grid (0.02 degree, 1.2 nm) exists: it cannot show a harbour at all (Bermuda today). */
sim.floorAt = (lat, lon) => {
  const fl = seafloor.depthAt(lat, lon); if (fl == null || fl >= 3) return fl;
  const h = harborAt({ lat, lon }); return h && !seafloor.inDetail(lat, lon) && toward({ lat, lon }, h).nm < DREDGED_NM ? 4 : fl;
};
/** The route planner's test for a 0.3 nm cell: the centre and the four points half a cell away must all be passable, so a leg does not clip a shoal the cell centre missed (the fine layer shows 8 m patches in 10 m water). */
const routePassable = (lat, lon) => {
  if (!sim.shipPassable(lat, lon)) return false;
  if (harborAt({ lat, lon })) return true;   // a harbour is narrower than a cell
  const d = 0.0025, k = d / Math.cos((lat * Math.PI) / 180);
  return sim.shipPassable(lat + d, lon) && sim.shipPassable(lat - d, lon) && sim.shipPassable(lat, lon + k) && sim.shipPassable(lat, lon - k);
};
/** Turning points to steer through to reach p without crossing land or shoals: [] = straight line, null = no safe route. */
const ROUTE_OPTS = { clear: (a, b) => !seafloor.crossesCoast(a, b, harborAt(a) ? PORT_NM : 0.3) && !(harborAt(b) && seafloor.crossesCoast(b, a, PORT_NM)), harbor: (p) => !!harborAt(p) };   // and no leg drawn across the coastline (the harbour end of a leg may touch it: piers are drawn on land)
const plan = (from, to) => planRoute(from, to, routePassable, ROUTE_OPTS) || planRoute(from, to, sim.shipPassable, ROUTE_OPTS);   // a narrow channel that the careful test blocks is tried with the plain one
sim.routeTo = (p) => (seafloor.ready ? plan(sim.s, p) : []);
// ---------- the Route ----------
// s.fixes is the Route: an ordered list of fixes from the ship to the destination. A fix is a charted place or a waypoint (WP1, WP2, ...).
// Plotting turns it into s.route, which is what the helm steers through: the fixes themselves, plus turn points (tp) added where the
// straight line between two fixes crosses land or shoals. s.wpt is the destination: the last fix, set only while a course is plotted.
// Taking manual control clears s.wpt but keeps the fixes, so plotting again returns to the route from wherever the ship is.
sim.newFix = ({ lat, lon, depth = null, name = '' }, taken = []) => {   // taken: fixes not yet in the Route (the route editor's working list)
  const used = new Set([...sim.s.fixes, ...taken].map((f) => f && f.name)); let k = 1; while (used.has('WP' + k)) k++;   // the lowest free name: a reached waypoint's name is used again (owner, 2026-11-29)
  const n = ++sim.s.wpN;   // ids stay unique
  return { id: 'wp' + n, type: 'waypoint', text: 'Plotted position', name: name.trim() || 'WP' + k, lat, lon, depth }; };
/** Steering points for s.fixes from the ship: { ok, route, snapped } or { ok: false, why: 'empty' | 'blocked', fix }. */
sim.legsFor = (fixes, from = sim.s) => {
  if (!fixes.length) return { ok: false, why: 'empty' };
  const route = []; let snapped = false;
  // the buoyed channels (owner, 2026-12-14): a ship in a channel, or at its dock, first follows the centre line out to deep water; a fix at a channel's dock is reached along it
  { const here = channelAt(from, harborAt(from) ? 0.6 : 0.25), first = fixes.length ? channelAt(fixes[0], 0.25) : null;   // in the harbour, 0.6 nm of the line counts as in the channel (B-062: near the port she joins the channel, not a straight line across the shallows)
    if (here && !(first && first.channel === here.channel)) { const out = legsOut(here.channel, from); route.push(...out); if (out.length) from = out[out.length - 1]; } }
  for (const f of fixes) {
    const inCh = channelAt(f, 0.25);
    if (inCh) {
      const sea = inCh.channel.seaEnd, cur = channelAt(from, 0.25), same = cur && cur.channel === inCh.channel;
      let inn;
      if (same) inn = legsIn(inCh.channel).slice(-(cur.i + 2)).slice(0);   // already in this channel: the way in from where she is (the points at or inside her position)
      else { const r0 = seafloor.ready ? plan(from, sea) : []; if (r0 === null) return { ok: false, why: 'blocked', fix: f }; for (const q of r0) route.push({ lat: q.lat, lon: q.lon, tp: true }); snapped = snapped || !!(r0 && r0.snapped); inn = legsIn(inCh.channel); }
      inn[inn.length - 1] = { ...inn[inn.length - 1], tp: false, fix: f.id }; route.push(...inn); from = inn[inn.length - 1]; continue;
    }
    const r = seafloor.ready ? plan(from, f) : [];
    if (r === null) return { ok: false, why: 'blocked', fix: f };
    for (const q of r.slice(0, -1)) route.push({ lat: q.lat, lon: q.lon, tp: true });
    const end = r.length ? r[r.length - 1] : f; snapped = snapped || !!r.snapped;
    route.push({ lat: end.lat, lon: end.lon, fix: f.id }); from = end;
  }
  return { ok: true, route, snapped };
};
/** Plot a course along the Route from where the ship is now. */
sim.plotRoute = () => {
  const s = sim.s, r = sim.legsFor(s.fixes); if (!r.ok) return r;
  s.wpt = s.fixes[s.fixes.length - 1]; s.route = r.route; s.routeSnapped = r.snapped; s._routeFor = s.wpt; s.targetHeading = toward(s, s.route[0]).brg;
  sim.touch(); return r;
};
/** Plot only (owner, 2026-11-30): the NAV page's Plot draws the course round the land; the helm does not follow it until NAV is engaged
 *  (the NAV key on the helm display, or "Navigate the route" to Marcus). */
sim.plotOnly = () => {
  const s = sim.s, r = sim.legsFor(s.fixes); if (!r.ok) return r;
  s.wpt = null; s.route = r.route; s.routeSnapped = r.snapped; s.plotted = true; s._routeFor = null; sim.touch(); return r;
};
/** Engage NAV: steer the plotted Route, plotted again from where the ship is now. */
sim.engageNav = () => { const s = sim.s; s.speedFree = false; s.speedAsk = null; if (s.docked) return { ok: false, why: 'docked' }; if (!s.fixes.length) return { ok: false, why: 'empty' }; const r = sim.plotRoute(); if (r.ok) s.plotted = true; return r; };
sim.navOn = () => !!sim.s.wpt;
/** Replace the Route with one destination and plot it (missions, orders and the Navigation station use this). */
sim.setWpt = (p) => { sim.s.speedFree = false; sim.s.speedAsk = null; sim.s.fixes = p ? [p] : []; if (p) sim.plotRoute(); else { sim.s.wpt = null; sim.s.route = []; sim.touch(); } };
/** Plot a search pattern as the ship's Route (fixes SP1, SP2, ...). Points on land or outside the Area of Operations are dropped.
 *  Returns { ok, n, nm } or { ok: false, why: 'empty' | 'blocked' }. */
sim.plotSearch = (spec, datum) => {
  const s = sim.s, wps = clipPattern(buildPattern(spec, datum), (la, lo) => seafloor.inside(la, lo) && sim.shipPassable(la, lo));
  if (wps.length < 2) return { ok: false, why: 'empty' };
  const old = s.fixes; s.fixes = wps.map((p, i) => sim.newFix({ lat: p.lat, lon: p.lon, name: 'SP' + (i + 1) }));
  const r = sim.plotRoute(); if (!r.ok) { s.fixes = old; return { ok: false, why: r.why }; }
  return { ok: true, n: wps.length, nm: lengthPattern(wps, s) };
};
sim.clearRoute = () => { const s = sim.s; s.fixes = []; s.wpt = null; s.route = []; s.plotted = false; sim.touch(); };
sim.stop = () => { if (sim.s.cruise) { sim.s.cruise = false; sim.emit('cruise-off', { why: 'throttle' }); } sim.s.throttle = 0; sim.touch(); };   // speed only: a plotted course stays
sim.cancelCourse = (o = {}) => { const was = !!sim.s.wpt; sim.s.wpt = null; sim.touch(); if (was) sim.emit('lnav-off', { quiet: !!o.quiet }); };   // steering by hand: speed stays and the Route is kept. 'lnav-off': the helm says so (app.js), whatever ended it
/** AURAs: autonomous remote sensors. They hold a ring formation round the ship (better readings, stereoscopic data),
 *  can be sent to investigate a site, and can be recalled. Launched only from the Sensors station. Up to 4.
 *  Each: { n, lat, lon, mode: 'escort' | 'task' | 'recall', target: poi id | null, busy: game seconds spent investigating } */
// AURA speeds (owner, 2026-11-30): base 20 kt (Sprat 24); research 'aura-drive' doubles it. Super cruise is 120 kt for every AURA, so it
// keeps up with the Aqua Nova's 100 kt; it is loud unless 'aura-quiet-cruise' has been researched.
const AURA_KT = 20, AURA_BOOST = 1.25, AURA_RING_NM = 1.5, AURA_INVESTIGATE_S = 90;
export const AURA_LINK_NM = 10, SEARCH_LEG_NM = 0.45, SEARCH_LEGS = 14, AURA_TURN_DPS = 30, AURA_TURN_SUPER_DPS = 12, AURA_ACC_KTS = 3, AURA_ACC_SUPER_KTS = 12;   // turn (deg/s) and acceleration (kt/s) limits of an AURA (owner B-016)
/** Orders: escort (hold formation), manual (touch control, link range 3 nm from the ship or a relay), search (expanding square),
 *  relay (follows the ship just below the surface and carries comms and a GPS fix when Aqua Nova is deep), task, recall.
 *  Depth is one fleet setting, staggered so no two AURAs share a layer: auto (the whole water column in equal layers),
 *  shallow (the surface down to just below Aqua Nova), deep (from just above Aqua Nova to the floor).
 *  Formation is one fleet setting, set by how much each AURA's scan ring overlaps Aqua Nova's: loose 5%, tight 50%; the AURAs space themselves evenly round the ship.
 *  Battery: 6 hours at normal draw (base speed), 12 and 24 with research; a full recharge in the bay takes 2 hours, in proportion to what was used (`AURA_BATTERY_H`; research can change it later). */
/** Battery draw factor for an AURA right now (1 = normal). */
/** An AURA's base speed now (its own, doubled by drive tuning). */
export const auraBaseKt = (w) => ((AURA_PERKS[w.n] && AURA_PERKS[w.n].kt) || AURA_KT) * (sim.researched && sim.researched('aura-drive') ? 2 : 1);
export const auraQuietCruise = () => !!(sim.researched && sim.researched('aura-quiet-cruise'));
export const auraDraw = (w) => {
  const base = auraBaseKt(w), fast = w.moving && !w.super && w.mode !== 'manual' && w.kt ? (w.kt / base) ** 2 : 1;   // draw rises with the square of speed: 20 kt on a 16 kt craft draws 1.56
  return (w.mode === 'relay' ? 0.6 : w.mode === 'manual' ? 0.7 + 0.6 * (w.thr || 0) : w.moving ? 1 : 0.8) * (w.moving && w.super ? 2.2 : 1) * fast;
};
/** Game minutes of battery left at the current draw (to 0%), and to the 15% auto-recall. */
export const auraMinutes = (w) => { const per = (100 / (auraBatteryHours() * 3600)) * auraDraw(w); const b = w.bat == null ? 100 : w.bat; return { empty: Math.max(0, b / per / 60), recall: Math.max(0, (b - AURA_LOW_PCT) / per / 60) }; };
export const AURA_ELT_PCT = 5;   // owner B-046 (2026-12-13): under this charge an AURA surfaces, stops and switches on its ELT
export const AURA_BATTERY_H = 6, AURA_CHARGE_H = 2, AURA_LOW_PCT = 15, AURA_STAGGER_M = 10, AURA_RELAY_DEPTH = 4;
/** 6 hours; research raises it to 12 and then 24 (science.js sets `sim.batteryHours`). */
export const auraBatteryHours = () => (sim.batteryHours ? sim.batteryHours() : AURA_BATTERY_H);
/** The sonar screen. Under way the AURAs sit on bearing lines fanned across the bow (relative to the ship's heading), so anything closing the ship's track meets a
 *  AURA first. Loose is a wide fan, Tight a narrow one. Up to three take the inner line (the lead nearest the centre); more take the outer line, between them.
 *  At rest there is no bow, so they picket all round. Returns { rel: degrees off the bow, ring: times the formation radius, buzz: weaves along its line }. */
export const SCREEN_ARC = { loose: 110, tight: 45 }, SCREEN_BUZZ_DEG = 10;
export function screenSlot(i, n, form, underway = true) {
  if (!underway) return { rel: n > 1 ? (360 / n) * i + 45 : 0, ring: 1, buzz: false };
  const A = SCREEN_ARC[form] ?? SCREEN_ARC.loose, m = Math.min(n, 3);
  const main = m <= 1 ? [0] : m === 2 ? [-A / 2, A / 2] : [-A, 0, A];
  const order = main.map((_, k) => k).sort((x, y) => Math.abs(main[x]) - Math.abs(main[y]));
  if (i < m) return { rel: main[order[i]], ring: 1, buzz: true };
  const mids = main.slice(1).map((a, k) => (a + main[k]) / 2), k = i - m;
  return { rel: k < mids.length ? mids[k] : 0, ring: k < mids.length ? 1.8 : 2.6, buzz: true };
}
export const AURA_OVERLAP = { loose: 0.05, tight: 0.5 };
/** Formation shapes (owner, 2026-12-19, B-068): screen is the arc ahead of the bow (always there); the others are unlocked by the research 'aura-shapes' (Advanced AURA control). */
export const AURA_SHAPES = { screen: 'Screen', abreast: 'Line abreast', trail: 'Trail', arrow: 'Arrow' };
export const SHAPE_RESEARCH = 'aura-shapes';
/** The shape in force: the chosen one only once the research is done (a save from before it, or a lost research, falls back to the screen). */
export const auraShapeNow = () => (sim.researched && sim.researched(SHAPE_RESEARCH) && AURA_SHAPES[sim.s.auraShape] ? sim.s.auraShape : 'screen');
/** The place of member i of n in a shape, in units of the formation radius R: forward f (along the heading) and to starboard s.
 *  Trail: 1: one behind; 2: one in front, one behind; 3: one in front, two behind; 4: one in front, three behind (owner). Abreast: a line across the bow. Arrow: one at the point, the rest on two arms swept back. */
export function shapeOffsets(shape, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (shape === 'abreast') out.push({ f: 0.8, s: (i - (n - 1) / 2) * 0.9 });
    else if (shape === 'trail') out.push(n === 1 ? { f: -1, s: 0 } : i === 0 ? { f: 1, s: 0 } : { f: -(1 + 0.7 * (i - 1)), s: 0 });
    else if (shape === 'arrow') { const k = Math.ceil(i / 2), side = i % 2 ? 1 : -1; out.push(i === 0 ? { f: 1, s: 0 } : { f: 1 - 0.7 * k, s: side * 0.7 * k }); }
    else out.push({ f: 1, s: 0 });
  }
  return out;
}
/** A shape's slot for member i of n as the screen's polar form: { rel: degrees off the heading, ring: x R, buzz }. capR: the farthest allowed from the ship in units of R (the control link): the whole shape is scaled to fit. */
export function shapeSlot(i, n, shape, capR = Infinity) {
  const o = shapeOffsets(shape, n), far = Math.max(...o.map((q) => Math.hypot(q.f, q.s))), k = far > capR ? capR / far : 1, q = o[i] || o[0];
  return { rel: (Math.atan2(q.s, q.f) * 180) / Math.PI, ring: Math.hypot(q.f, q.s) * k, buzz: false };
}
/** Distance between two scan-ring centres (nm) at which the rings overlap by `frac` of the SMALLER ring's area. */
export function ringDistance(r1, r2, frac) {
  const lens = (d) => {
    if (d >= r1 + r2) return 0; if (d <= Math.abs(r1 - r2)) return 1;
    const a = r1 * r1 * Math.acos((d * d + r1 * r1 - r2 * r2) / (2 * d * r1)), b = r2 * r2 * Math.acos((d * d + r2 * r2 - r1 * r1) / (2 * d * r2)), c = 0.5 * Math.sqrt((-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2));
    return (a + b - c) / (Math.PI * Math.min(r1, r2) ** 2);
  };
  let lo = Math.abs(r1 - r2), hi = r1 + r2; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (lens(m) > frac) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
export const auraRingNm = (w) => AURA_CHART_NM + (auraPerk(w).chart || 0);
/** How far from Aqua Nova an AURA holds: its scan ring overlaps the SHIP's scan ring (sonar: 4 nm on, 0.8 off, 8 sweep) by 5% (loose) or 50% (tight).
 *  The AURAs then space themselves evenly round the ship. */
/** The control link in super cruise (ship and escorts both at speed): a quarter of AURA_LINK_NM, half with high-speed hearing on both. */
export const cruiseLinkNm = () => AURA_LINK_NM * (sim.researched && sim.researched('ship-fast-ears') && sim.researched('aura-fast-ears') ? 0.5 : 0.25);
/** Ring distance of the screen. From the moment super cruise is ordered the escorts close in to keep their link (owner, 2026-11-30). */
export const AURA_TIGHT_NM = 1.5;   // owner, 2026-12-10: a tight formation is 1 to 2 nm from the ship (it was 3.4)
export const formationRadius = (form, w) => { let d = ringDistance(sim.fineNm(sim.s), auraRingNm(w), AURA_OVERLAP[form] ?? AURA_OVERLAP.loose); if (form === 'tight') d = Math.min(d, AURA_TIGHT_NM); return sim.s.cruise ? Math.min(d, cruiseLinkNm() * 0.7) : d; };
export const AURA_DEPTHS = { auto: 'Auto', shallow: 'Shallow', deep: 'Deep' };
export const AURA_NAMES = ['Scout', 'Lantern', 'Drifter', 'Sprat'];
export const AURA_CODES = ['Sc', 'La', 'Dr', 'Sp'];   // two-letter labels on the navigation display   // placeholders, our own names
/** Each AURA has a small edge that fits its name. Sizes are small on purpose. */
export const AURA_PERKS = {
  1: { text: 'Scout charts the sea floor further out (+0.6 nm).', chart: 0.6 },
  2: { text: 'Lantern holds the lead, ahead of the ship.', lead: true },
  3: { text: 'Drifter swings wide, drifting in and out of the loose formation.', drift: true },
  4: { text: 'Sprat is quicker (24 kt) and finishes a site in 70 s.', kt: 24, investigate: 70 },
};
/** An AURA as a craft for the craft page: position, heading, depth (about 12 m above the floor, at most 40 m) and speed. */
/** Depth of an AURA: relays sit just under the surface; the rest are staggered through their band. */
export function auraDepthFor(w) {
  if (w.surfaced) return 1;   // up at the surface, trying to get comms back
  const st = sim.s, fl = seafloor.ready ? seafloor.depthAt(w.lat, w.lon) : null; if (fl == null) return 10;
  const bot = Math.max(2, fl - 3);
  if (w.mode === 'relay') return Math.min(AURA_RELAY_DEPTH, bot);
  if (w.mode === 'trail' && w.trail && sim.trailDepth) { const d = sim.trailDepth(w.trail.id); if (d != null) return Math.max(2, Math.min(bot, d)); }   // on a contact it goes to the contact's depth: a camera sees tens of metres (owner, 2026-12-10)
  const list = st.auras.filter((q) => q.mode !== 'relay').sort((a, b) => a.n - b.n), N = list.length || 1, i = Math.max(0, list.indexOf(w));
  let lo = 2, hi = bot;
  if (st.auraDepth === 'shallow') hi = Math.min(bot, Math.max(lo + 4, st.depth + AURA_STAGGER_M));
  else if (st.auraDepth === 'deep') lo = Math.min(bot, Math.max(2, st.depth - AURA_STAGGER_M));
  const base = Math.max(2, Math.min(bot, Math.round(lo + ((hi - lo) * (i + 0.5)) / N)));
  return layerScout(w, base, list);
}
/** The AURAs are meant to cover every layer profile (owner, 2026-12-10): when they hold formation (escort) and the layer is known, at least one is on the other side of it from the ship:
 *  above it if the ship is below, below it if the ship is above (kept above the sea floor and 2 m or more from the surface). If the formation depths already put one across, nothing changes.
 *  The one that moves is the escort whose own depth is nearest the depth it needs. */
function layerScout(w, base, list) {
  if (w.mode !== 'escort' || !sim.layerAt) return base;
  const st = sim.s, L = sim.layerAt(st.lat, st.lon); if (L == null) return base;
  const esc = list.filter((q) => q.mode === 'escort' && !q.dead && !q.surfaced); if (!esc.length) return base;
  const shipAbove = st.depth < L, depthOf = (q) => { const fl = seafloor.ready ? seafloor.depthAt(q.lat, q.lon) : null; return fl == null ? 10 : Math.max(2, fl - 3); };
  const baseOf = (q) => { const N = list.length || 1, i = Math.max(0, list.indexOf(q)), bt = depthOf(q); let lo = 2, hi = bt; if (st.auraDepth === 'shallow') hi = Math.min(bt, Math.max(lo + 4, st.depth + AURA_STAGGER_M)); else if (st.auraDepth === 'deep') lo = Math.min(bt, Math.max(2, st.depth - AURA_STAGGER_M)); return Math.max(2, Math.min(bt, Math.round(lo + ((hi - lo) * (i + 0.5)) / N))); };
  const across = (d) => (shipAbove ? d > L : d < L);
  if (esc.some((q) => across(baseOf(q)))) return base;
  const need = (q) => (shipAbove ? Math.min(depthOf(q), L + 10) : Math.max(2, L - 6)), ok = (q) => (shipAbove ? need(q) > L : need(q) < L);
  const cand = esc.filter(ok).sort((a, b) => Math.abs(baseOf(a) - need(a)) - Math.abs(baseOf(b) - need(b)) || a.n - b.n)[0];
  return cand === w ? Math.round(need(w)) : base;
}
export const auraCraft = (w) => ({ lat: w.lat, lon: w.lon, heading: w.heading == null ? sim.s.heading : w.heading, depth: auraDepthFor(w), kt: w.moving ? (w.super ? w.superKt || AURA_SUPER_KT : w.kt || auraBaseKt(w)) : 0 });
sim.recallAura = (n) => { const w = sim.s.auras.find((q) => q.n === n); if (!w || w.dark) return false; w.mode = 'recall'; w.target = null; w.route = null; sim.touch(); return true; };
/** Give an order to one AURA. order: 'escort' | 'manual' | 'search' | 'relay'. Returns false if there is no such AURA. */
sim.orderAura = (n, order, opts = {}) => {
  const w = sim.s.auras.find((q) => q.n === n); if (!w || w.dark || !['escort', 'manual', 'search', 'relay'].includes(order)) return false;   // no link: it cannot hear the order
  w.mode = order; w.target = null; w.route = null; w.thr = 0; w.turn = 0; w.limited = false; w.cruise = false;
  if (w.heading == null) w.heading = sim.s.heading;
  if (order === 'search') { const d = opts.datum || w; w.pat = { lat: d.lat, lon: d.lon, k: 1, t: 0, spec: normPattern(opts.spec || LEGACY_SEARCH) }; }
  sim.touch(); return true;
};
sim.setAuraDepth = (dep) => { if (!AURA_DEPTHS[dep]) return false; sim.s.auraDepth = dep; sim.touch(); return true; };
sim.setAuraAuto = (on) => { sim.s.auraAuto = !!on; sim.touch(); return sim.s.auraAuto; };
sim.setAuraShape = (k) => {
  if (!AURA_SHAPES[k]) return { ok: false, why: 'unknown' };
  if (k !== 'screen' && !(sim.researched && sim.researched(SHAPE_RESEARCH))) return { ok: false, why: 'locked' };
  sim.s.auraShape = k; sim.s.auras.forEach((w) => { if (w.mode === 'escort') w.route = null; }); sim.touch(); return { ok: true };
};
sim.setAuraForm = (f) => { if (f !== 'loose' && f !== 'tight') return false; sim.s.auraForm = f; sim.s.auras.forEach((w) => { if (w.mode === 'escort') w.route = null; }); sim.touch(); return true; };
/** Manual helm: turn -1/0/1 (held), thr 0..1 (share of top speed). */
sim.auraHelm = (n, { turn, thr } = {}) => { const w = sim.s.auras.find((q) => q.n === n); if (!w || w.mode !== 'manual' || !sim.auraLink(w).raw) return false; if (turn != null) w.turn = turn; if (thr != null) w.thr = Math.max(0, Math.min(1, thr)); return true; };
/** Control link: distance to the nearest of the ship and any relay AURA (not itself). */
/** Control link to an AURA (owner, 2026-11-30: the lost-link protocol; quiet ways first, noisy ones only as a fallback).
 *  raw: within AURA_LINK_NM of the ship or a relay, the normal control link.
 *  lpi: out of the control link but within AURA_LPI_NM of the ship: the quiet acoustic LPI link carries orders and reports (slowly). Manual control needs the raw link.
 *  surface: the AURA has surfaced to call in, and the ship can hear the surface (at periscope depth, or a relay is up).
 *  ok: any of the three. See stepAuras for the protocol and docs/MANUAL.md, AURAs, "Lost link". */
export const AURA_LOST_MIN = 10, AURA_LPI_NM = 25, AURA_PING_NM = 40, LINK_GRACE_S = 30, RELINK_S = 15;
/** Where the ship believes an AURA is: its real position while a link is up, else its last known one ({ known: false, at }). */
/** The ELT (owner B-046, 2026-12-13: one beacon for an AURA under AURA_ELT_PCT percent and for an adrift one). It transmits from the surface: the ship has the exact place at once if it hears the AURA (link, LPI, or its own comms at periscope depth or a relay up);
 *  otherwise UOA has it by satellite and the ship is told, with the place, the first time it can hear (surface or periscope depth, a relay up, or the AURA back in link: a held line from Nicole). The place becomes the AURA's last known place (`w.known`, with `beacon: true`), the recovery marker the maps already draw. */
sim.eltBeacon = (w) => {
  const s = sim.s, lk = sim.auraLink(w), heard = lk.ok || shipHearsSurface();
  if (!heard || !w.elt) return;
  w.known = { lat: w.lat, lon: w.lon, at: s.clock, beacon: true };
  if (!w.elt.told) { w.elt.told = s.clock - w.elt.at > 5 ? 'uoa' : 'ship'; /* heard from the first moment: the ship has it; heard only later: UOA, who had it by satellite, tells us */ sim.emit('aura-elt', { aura: w, via: w.elt.told, lateS: s.clock - w.elt.at }); }
};
sim.auraSeen = (w) => (!w.dark ? { lat: w.lat, lon: w.lon, known: true, at: sim.s.clock } : { ...(w.known || { lat: w.lat, lon: w.lon, at: sim.s.clock }), known: false });
/** LPI, and the AURA control link, are acoustic: the flow noise of super cruise drowns them (owner, 2026-11-30). While either end is in super cruise it reaches a quarter
 *  of its range; high-speed hearing on the noisy craft makes that a half. */
export const shipCruising = (s = sim.s) => !!s.cruise && s.speed > 30;
sim.lpiFactor = (w) => {
  const r = (id) => !!(sim.researched && sim.researched(id)), ship = shipCruising(), aura = !!(w && w.super && w.moving);
  if (!ship && !aura) return 1;
  return (!ship || r('ship-fast-ears')) && (!aura || r('aura-fast-ears')) ? 0.5 : 0.25;
};
const shipHearsSurface = () => sim.s.depth <= PERISCOPE_M || (sim.relayUp ? sim.relayUp() : false);
sim.auraLink = (w, at = w) => { const s = sim.s; let nm = toward(s, at).nm; for (const r of s.auras) if (r !== w && (r.mode === 'relay' || r.mode === 'reach') && !r.dead && !r.dark) nm = Math.min(nm, toward(r, at).nm); const cf = sim.commFactor(), linkMax = AURA_LINK_NM * sim.lpiFactor(w) * cf, raw = cf > 0 && nm <= linkMax, lpi = cf > 0 && !raw && toward(s, at).nm <= AURA_LPI_NM * sim.lpiFactor(w), surf = cf > 0 && !raw && !lpi && !!w.surfaced && shipHearsSurface();   // relay C failed: no control link at all (owner, 2026-12-13)
  return { nm, max: +linkMax.toFixed(1), raw, lpi, ok: raw || lpi || surf, surfaced: !!w.surfaced, via: raw ? 'link' : lpi ? 'lpi' : surf ? 'surface' : null }; };
/** A relay AURA following within link range lets the ship use its antennas as if it were at the surface (comms) and gives a GPS fix. */
sim.relayUp = () => { const s = sim.s, t = s.shuttle; return s.depth <= 2000 && (s.auras.some((w) => w.mode === 'relay' && !w.dead && toward(s, w).nm <= AURA_LINK_NM) || !!(t && t.state === 'out' && t.mode === 'relay' && !t.dead && (t.depth || 0) < 3 && toward(s, t).nm <= AURA_LINK_NM)); };   // a relay AURA, or the Tern up at the surface as a relay
sim.hasGps = () => sim.s.depth <= 15 || sim.relayUp();
/** Set up a relay for the Captain: the nearest AURA holding formation (or none). Returns { ok, why, aura }. */
sim.setupRelay = () => {
  const s = sim.s; if (s.auras.some((w) => w.mode === 'relay' && !w.dead)) return { ok: false, why: 'already' };
  if (!s.auras.length) return { ok: false, why: 'none' };
  const free = s.auras.filter((w) => (w.mode === 'escort' || w.mode === 'search') && !w.dead && !w.dark).sort((a, b) => toward(s, a).nm - toward(s, b).nm)[0];
  if (!free) return { ok: false, why: 'busy' };
  sim.orderAura(free.n, 'relay'); return { ok: true, aura: free };
};
sim.standDownRelay = () => { const w = sim.s.auras.find((q) => q.mode === 'relay'); if (!w) return { ok: false }; sim.orderAura(w.n, 'escort'); return { ok: true, aura: w }; };
/** The old search: an expanding square of 14 legs. Saves from before the pattern generator have no spec, so they get this. */
const LEGACY_SEARCH = { kind: 'square', space: SEARCH_LEG_NM, legs: SEARCH_LEGS, brg: 0 };
/** The waypoints of an AURA's search pattern (built once, kept on the pattern). Points outside the Area of Operations are dropped. */
export const patternPoints = (pat) => pat._w || (pat._w = clipPattern(buildPattern(pat.spec || LEGACY_SEARCH, pat), (la, lo) => !seafloor.ready || seafloor.inside(la, lo)));
export const auraPerk = (w) => AURA_PERKS[w.n] || {};
export const auraName = (w) => w.name || AURA_NAMES[w.n - 1] || `AURA ${w.n}`;
/** Put an AURA in the water at once (the bay's one-minute launch ends here). It takes the charge its rack slot has reached. */
sim.deployAura = (want) => {
  const s = sim.s;
  if (s.docked) return { ok: false, why: 'docked' };
  if (s.auras.length >= 4) return { ok: false, why: 'full' };
  const used = new Set(s.auras.map((w) => w.n)); let n = want && !used.has(want) ? want : 1; while (used.has(n)) n++;
  const rack = s.rack || (s.rack = {}), bat = rack[n] == null ? 100 : rack[n]; delete rack[n];
  s.auras.push({ n, lat: s.lat, lon: s.lon, mode: 'escort', target: null, busy: 0, bat }); sim.touch(); return { ok: true, n };
};
sim.taskAura = (poi, n) => {
  // a Captain's recall can be overridden by a new task; a low-charge recall cannot (it must get home to charge; owner, 2026-12-01)
  const w = sim.s.auras.find((q) => !q.dark && (n ? q.n === n && !q.dead && !(q.mode === 'recall' && q.low) && !q.arrived : q.mode === 'escort'));
  if (!w) return null;
  w.mode = 'task'; w.low = false; w.target = poi.id; w.busy = 0; w.route = null; sim.touch(); return w;
};
/** Send an AURA to investigate a sonar contact (ref { kind: 'ship' | 'inst', id }). It closes to AURA_TRAIL_NM (inside camera range, so it can identify), then stays with the contact
 *  until it is released (sim.orderAura, recall, or another task), or until the contact has been out of sight for 2 minutes. n: a particular AURA, else the nearest free one. */
sim.trailAura = (ref, n) => {
  // the free AURA nearest the contact goes (owner, 2026-12-01: Lantern was sent although Scout was closer; it used to pick the one nearest the ship)
  const s = sim.s, at = ref.kind === 'ship' ? ((sim.traffic && sim.traffic.active) || []).find((a) => String(a.v.id) === String(ref.id)) : s.pois.find((q) => String(q.id) === String(ref.id));
  const from = at && at.lat != null ? at : s;
  const free = s.auras.filter((q) => !q.dead && !q.arrived && !q.dark && (n ? q.n === n && q.mode !== 'recall' : q.mode === 'escort')).sort((a, b) => toward(from, a).nm - toward(from, b).nm);
  const w = free[0]; if (!w) return null;
  w.mode = 'trail'; w.trail = { kind: ref.kind, id: String(ref.id), last: null, seen: s.clock, said: false }; w.target = null; w.route = null; sim.touch(); return w;
};
const AURA_TRAIL_NM = 1.0;   // (the most) how close an AURA stands off a contact it investigates: it closes to within its camera range (traffic.js camNm), never beyond this
const trailNm = (w) => (sim.camStandoff && w.trail ? sim.camStandoff(w, w.trail.id) : AURA_TRAIL_NM);   // how close an AURA stands off a contact it investigates
/** Where the contact an AURA is trailing is now (it hears it, so it knows); the last place for 2 minutes after it is lost, then null. */
function trailPoint(w) {
  const s = sim.s, tr = w.trail; if (!tr) return null;
  const p = tr.kind === 'ship' ? ((sim.traffic && sim.traffic.active) || []).find((a) => String(a.v.id) === tr.id) : s.pois.find((q) => String(q.id) === tr.id);
  if (p && (p.shown || tr.kind !== 'ship')) { tr.last = { lat: p.lat, lon: p.lon }; tr.seen = s.clock; return tr.last; }   // heard now: where it is
  // not heard now (owner B-014, 2026-12-12): it goes where the contact's track is in the shared record (the dead-reckoned or stale place the ship's own lists show), not to where the vessel really is
  const rp = tr.kind === 'ship' && sim.recordPos ? sim.recordPos(tr.id) : null;
  if (rp) { tr.last = { lat: rp.lat, lon: rp.lon }; tr.seen = s.clock; return tr.last; }
  return s.clock - tr.seen < 120 ? tr.last : null;
}
sim.trailing = (kind, id) => sim.s.auras.filter((w) => w.mode === 'trail' && w.trail && w.trail.kind === kind && w.trail.id === String(id));
sim.recallAuras = () => { const hear = sim.s.auras.filter((w) => !w.dark); hear.forEach((w) => { w.mode = 'recall'; w.target = null; w.route = null; }); sim.touch(); return hear.length; };   // an AURA with no link does not hear the recall
/** Where a relay AURA sits (owner B-015, 2026-12-12). With an AURA investigating a contact it goes on the line from the ship to that AURA (the one farthest out), halfway, but never further from the ship than 80 percent
 *  of the control link, so it always stays in the ship's link range and the investigator is nearer to it than to the ship. With nothing investigating it keeps close to the ship. */
function relayGoal(w) {
  const s = sim.s, far = s.auras.filter((q) => q !== w && q.mode === 'trail' && !q.dead && !q.arrived).sort((a, b) => toward(s, b).nm - toward(s, a).nm)[0];
  if (!far) return s;
  const t = toward(s, far), d = Math.min(t.nm * 0.5, AURA_LINK_NM * sim.lpiFactor(w) * 0.8), a = (t.brg * Math.PI) / 180;
  return { lat: s.lat + (Math.cos(a) * d) / NM_PER_DEG_LAT, lon: s.lon + (Math.sin(a) * d) / (NM_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180)) };
}
const auraPassable = (lat, lon) => (seafloor.depthAt(lat, lon) ?? 0) >= 3;
/** A move from a to b that crosses the drawn coast line (owner, 2026-12-09: the grid is coarser than the line, so a thin strip of land could be crossed). Within the harbour at the dock the line runs over the pier: allowed. */
const nearDock = (p) => !!harborAt(p);   // a dock's position can sit a few metres inside the finer coast line
const cutsCoast = (a, b) => seafloor.ready && !nearDock(a) && seafloor.crossesCoast(a, b, 0);
/** Nearest point of water (at least 3 m deep) within about 1.5 nm, searching outward in rings. */
function nearestWater(lat, lon) {
  for (let r = 0.02; r <= 1.5; r += 0.02) for (let a = 0; a < 360; a += 20) {
    const y = lat + (r * Math.cos((a * Math.PI) / 180)) / NM_PER_DEG_LAT, x = lon + (r * Math.sin((a * Math.PI) / 180)) / (NM_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
    if (auraPassable(y, x)) return { lat: y, lon: x };
  }
  return null;
}
/** Where a lost AURA steers to meet the ship (owner, 2026-11-30: 'return to us on an intercept of our course'). It runs the ship's
 *  position, course and speed at the moment the link was lost forward, and picks the first point on that track it can reach in time
 *  (at most two hours ahead: after that she has surely changed something). A stopped ship: her position. */
const shipState = () => { const s = sim.s; return { lat: s.lat, lon: s.lon, heading: s.heading, kt: s.speed, at: s.clock, cruise: !!s.cruise, cruiseKt: s.cruiseKt, route: s.cruise && s.route && s.route.length ? s.route.map((q) => ({ lat: q.lat, lon: q.lon })) : null }; };
const AURA_BEAM_S = 300, AURA_BEAM_DEG = 15;   // owner, 2026-12-03: an AURA chasing a ship in noisy super cruise may sound a beam ping along its intercept bearing every 3 minutes to get a fix
function shipIntercept(w) {
  const f = w.lostFrom; if (!f) return sim.s;
  const fkt = f.cruise ? (f.cruiseKt || SUPER_KT) : f.kt;   // in super cruise (or just engaged): she is assumed to run at super cruise speed (owner, 2026-12-03)
  const poly = f.route && f.route.length ? [{ lat: f.lat, lon: f.lon }, ...f.route] : null;   // ...along the plotted route, if there is one
  const at = (t) => {
    if (poly) { let d = (fkt * Math.min(7200, t - f.at)) / 3600; for (let i = 1; i < poly.length; i++) { const L = toward(poly[i - 1], poly[i]).nm; if (d <= L || i === poly.length - 1) { const k = L > 0 ? Math.min(1, d / L) : 1; return { lat: poly[i - 1].lat + (poly[i].lat - poly[i - 1].lat) * k, lon: poly[i - 1].lon + (poly[i].lon - poly[i - 1].lon) * k }; } d -= L; } }
    const nm = (fkt * Math.min(7200, t - f.at)) / 3600, a = (f.heading * Math.PI) / 180;
    return { lat: f.lat + (Math.cos(a) * nm) / NM_PER_DEG_LAT, lon: f.lon + (Math.sin(a) * nm) / (NM_PER_DEG_LAT * Math.cos((f.lat * Math.PI) / 180)) }; };
  // Robust intercept (owner, 2026-12-13: an AURA was lost to a bad one). The speed it will really fly: the lost-ship protocol puts it in super cruise when the ship was in super cruise (or when quiet super cruise is
  // researched and it is far), else base speed; it counts on 90 percent of that (a margin), and on the battery it has: it will not plan a chase that leaves it under the low-charge mark (AURA_LOW_PCT + 5).
  // If no point of her path can be reached in time, it aims at the point of her path it can get nearest to, not at the far end.
  const now = sim.s.clock, supr = !!f.cruise || (auraQuietCruise() && toward(w, at(now)).nm > AURA_FAR_NM), kt = 0.9 * (supr ? AURA_SUPER_MIN_KT : auraBaseKt(w));
  const perS = (100 / (auraBatteryHours() * 3600)) * auraDraw(Object.assign({}, w, { super: supr, moving: true })), tmax = perS > 0 ? Math.max(0, ((w.bat == null ? 100 : w.bat) - AURA_LOW_PCT - 5) / perS) : 7200;
  let p = null, bestGap = 1e9, bestP = at(now);
  for (let t = now; t <= f.at + 7200 && t - now <= tmax; t += 30) { const q = at(t), gap = toward(w, q).nm - (kt * (t - now)) / 3600; if (gap <= 0) { p = q; break; } if (gap < bestGap) { bestGap = gap; bestP = q; } }
  if (!p) p = bestP;
  return seafloor.ready && !auraPassable(p.lat, p.lon) ? (nearestWater(p.lat, p.lon) || { lat: f.lat, lon: f.lon }) : p;
}
/** A helper AURA reaching out as a relay toward a lost one (owner, 2026-11-30). It never goes past REACH_NM from the ship, so it keeps its
 *  own link (it will not follow the lost one into trouble), and aims at where we last knew the lost one to be (or its ping). */
export const REACH_NM = AURA_LINK_NM - 1.5;
/** How far from the ship a reaching relay may stand and keep its own link (owner, 2026-12-03: it lost the link too in super cruise, where the link is a quarter as long). */
const reachMax = () => (shipCruising() ? Math.max(0.5, cruiseLinkNm() * 0.7) : REACH_NM);
function reachPoint(w) {
  const s = sim.s, lost = s.auras.find((q) => q.n === w.reachFor); if (!lost) return null;
  const k = sim.auraSeen(lost), t = toward(s, k), d = Math.min(reachMax(), t.nm), a = (t.brg * Math.PI) / 180;
  return { lat: s.lat + (Math.cos(a) * d) / NM_PER_DEG_LAT, lon: s.lon + (Math.sin(a) * d) / (NM_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180)) };
}
sim.reachFor = (n, lostN) => {
  const w = sim.s.auras.find((q) => q.n === n); if (!w || w.dark || w.dead || w.arrived) return false;
  w.mode = 'reach'; w.reachFor = lostN; w.target = null; w.route = null; sim.touch(); return true;
};
function stepAuras(dt) {
  const s = sim.s; if (!s.auras.length) return;
  const esc = s.auras.filter((w) => w.mode === 'escort').sort((a, b) => (auraPerk(b).lead ? 1 : 0) - (auraPerk(a).lead ? 1 : 0));
  s.auras = s.auras.filter((w) => {
    const wasMoving = !!w.moving; w.moving = false;
    if (w.bat == null) w.bat = 100;
    if (w.arrived) { w.lat = s.lat; w.lon = s.lon; return true; }   // alongside the bay, waiting to be taken aboard (bayops.js)
    if (w.dead) { if (!w.elt) w.elt = { at: s.clock }; w.surfaced = true; sim.eltBeacon(w); if (toward(s, w).nm < 0.15) w.arrived = true; return true; }   // adrift: the ship must come to it (its ELT is on)
    if (w.fetch) return true;   // waiting for the Tern to pick it up (bayops.js fetchAura)
    if (seafloor.ready && !auraPassable(w.lat, w.lon)) { const sp = nearestWater(w.lat, w.lon); if (sp) { w.lat = sp.lat; w.lon = sp.lon; w.route = null; } }   // never sit on land (after a load, a ship move, or a thin spit)
    let goal = null; const perk = auraPerk(w), kf = 1, baseKt = auraBaseKt(w); let step = ((baseKt * dt) * TIMESCALE) / 3600;
    const ring = formationRadius(s.auraForm, w) * (perk.drift && s.auraForm !== 'tight' ? 1 + 0.35 * (0.5 + 0.5 * Math.sin((s.clock / 3600) * 2 * Math.PI)) : 1);
    { // battery: 6 h at normal draw; holding station and relaying draw less, hard running draws more
      const draw = auraDraw(w);
      w.bat = Math.max(0, w.bat - (100 / (auraBatteryHours() * 3600)) * draw * dt * TIMESCALE);
      if (w.bat <= 0) { w.dead = true; w.mode = 'recall'; w.route = null; sim.emit('aura-dead', w); return true; }
      if (w.bat <= AURA_ELT_PCT && !w.elt) { w.elt = { at: s.clock }; w.mode = 'recall'; w.target = null; w.route = null; w.thr = 0; w.low = true; w.surfaced = true; sim.emit('aura-elt-on', w); }   // B-046: surfaces, stops, and transmits its position
      if (w.bat <= AURA_LOW_PCT && w.mode !== 'recall') { w.mode = 'recall'; w.target = null; w.route = null; w.thr = 0; w.low = true; sim.emit('aura-low', w); }   // low: the bay sends it out again once it is charged
    }
    { // control link and the lost-link protocol (owner, 2026-11-30). Quiet ways first; noisy ones only when the quiet ones fail.
      // 1. LPI: out of the control link, it calls on the quiet acoustic link. Within AURA_LPI_NM of the ship that works: it keeps to its order.
      // 2. Silent return: no LPI answer, it leaves its order and runs quietly toward where the ship should be by now (her position, course
      //    and speed when the link was lost, run forward). It picks the order up again when the link comes back.
      // 3. Surface: still nothing after AURA_LOST_MIN, it comes up and calls on the surface link. The ship hears it at periscope depth or
      //    with a relay up. Anyone on the surface may see it.
      // 4. One ping: still nothing after twice AURA_LOST_MIN, it dives and sends a single active ping, once every AURA_LOST_MIN. The ship's
      //    sonar hears it within AURA_PING_NM and gets its bearing; so may anyone else (traffic.js). It keeps heading for the ship.
      // What the ship knows (owner, 2026-11-30): only what the AURA last reported. While no link is up we do not know where it is or which
      // step it has reached: the maps show it at its last known position with a '?', and Comms reports by the protocol's clock ('aura-comms').
      const lk = sim.auraLink(w), wasLpi = w.lost === 'lpi';
      if (lk.raw && w.lost && lk.nm > lk.max * 0.9) { /* at the edge of the range: the lost state holds until it is well inside (owner B-027: it flipped every half second) */ }
      else if (lk.raw) { w.lostAt = null; w.deadAt = null; w.lostFrom = null; if (w.lost || w.surfaced) { w.lost = null; w.surfaced = false; w.route = null; if (!w.dark && s.clock - (w.backSaid || -1e9) > 300) { w.backSaid = s.clock; sim.emit('aura-link-back', w); } } }
      else {
        if (w.lostAt == null) { w.lostAt = s.clock; w.beamAt = s.clock; w.lostFrom = shipState(); sim.emit('aura-link-lost', w); }   // (the first beam ping comes AURA_BEAM_S after the loss, not at once: owner B-027)
        if (lk.lpi) w.deadAt = null; else if (w.deadAt == null) w.deadAt = s.clock;   // the 10 and 20 minute steps count from the moment there is neither the control link nor LPI (owner B-028, 2026-12-12: the clock used to start with the control link, so a long LPI spell made the notices fall due at once)
        const mins = (s.clock - (w.deadAt == null ? s.clock : w.deadAt)) / 60, was = w.lost;
        if (lk.lpi) { w.lost = 'lpi'; w.surfaced = false; }
        else if (lk.via === 'surface') w.lost = 'surface';
        else if (mins >= 2 * AURA_LOST_MIN) { w.lost = 'ping'; w.surfaced = false; if (w.pingAt == null || s.clock - w.pingAt >= AURA_LOST_MIN * 60) { w.pingAt = s.clock; const heard = s.sonar && toward(s, w).nm <= AURA_PING_NM; if (w.loss) w.loss.pings++; if (heard) w.known = { lat: w.lat, lon: w.lon, at: s.clock, ping: true }; sim.emit('aura-ping', Object.assign(w, { pingHeard: heard })); } }
        else if (mins >= AURA_LOST_MIN) { w.lost = 'surface'; w.surfaced = true; }
        else w.lost = 'return';
        if (w.lost === 'return' && w.lostFrom && w.lostFrom.cruise && (w.beamAt == null || s.clock - w.beamAt >= AURA_BEAM_S)) {   // noisy super cruise: authorised to ping along the intercept bearing for a fix
          w.beamAt = s.clock; const aim = toward(w, shipIntercept(w)), tr = toward(w, s), off = Math.abs((((tr.brg - aim.brg) % 360) + 540) % 360 - 180), hit = tr.nm <= AURA_PING_NM && off <= AURA_BEAM_DEG, heard = toward(s, w).nm <= AURA_PING_NM;
          if (hit) { w.lostFrom = shipState(); w.route = null; if (w.loss) w.loss.fixes = (w.loss.fixes || 0) + 1; }
          if (heard) w.known = { lat: w.lat, lon: w.lon, at: s.clock, ping: true };
          sim.emit('aura-ping', Object.assign(w, { pingHeard: heard, beam: true, beamHit: hit }));
        }
        if (was !== w.lost) { w.route = null; if (w.loss) w.loss.steps.push(w.lost); sim.emit('aura-lost-step', w); }
        if (!wasLpi && w.lost === 'lpi' && !w.dark && s.clock - (w.lpiSaid || -1e9) > 300) { w.lpiSaid = s.clock; sim.emit('aura-comms', { aura: w, kind: 'lpi' }); }   // at most once in 5 minutes (owner, 2026-11-30: it flickered at the edge)
      }
      // Steady reports (owner, 2026-11-30: at the edge of range the link flickered and Comms repeated itself): the ship counts an AURA as
      // lost only after LINK_GRACE_S without any link, and as back only after RELINK_S with one.
      const okRaw = sim.auraLink(w).ok, gs = dt * TIMESCALE;
      w.goodFor = okRaw ? (w.goodFor || 0) + gs : 0; w.badFor = okRaw ? 0 : (w.badFor || 0) + gs;
      const okNow = w.dark ? w.goodFor >= RELINK_S : w.badFor < LINK_GRACE_S;
      if (okNow) {
        if (w.dark) { const loss = w.loss; w.dark = false; w.loss = null; w.route = null; sim.emit('aura-comms', { aura: w, kind: 'relinked', via: sim.auraLink(w).via, loss }); }
        if (okRaw) w.known = { lat: w.lat, lon: w.lon, at: s.clock };
      } else if (!w.dark) {
        w.dark = true; w.loss = { at: s.clock, mode: w.mode, target: w.target, trail: w.trail ? { ...w.trail } : null, from: { ...(w.known || { lat: w.lat, lon: w.lon, at: s.clock }) }, steps: [w.lost], pings: 0, said: 0 };
        sim.emit('aura-comms', { aura: w, kind: 'lost' });
      } else if (w.loss) {   // still dark: an update when the protocol says it should be surfacing (10 min) and pinging (20 min)
        const mins = (s.clock - (w.deadAt == null ? s.clock : w.deadAt)) / 60, due = mins >= 2 * AURA_LOST_MIN ? 2 : mins >= AURA_LOST_MIN ? 1 : 0;
        if (due > w.loss.said) { w.loss.said = due; sim.emit('aura-comms', { aura: w, kind: due === 1 ? 'overdue-surface' : 'overdue-ping' }); }
      }
    }
    if (w.elt) { w.moving = false; w.surfaced = true; sim.eltBeacon(w); return true; }   // stopped at the surface with the beacon on (B-046); the link rules above still say whether the ship hears it
    const homing = w.lost && w.lost !== 'lpi' && !sim.auraLink(w).ok;   // the protocol is running: head for the ship's predicted position
    if (w.mode === 'manual' && !homing) {
      if (!sim.auraLink(w).raw) {   // no control link (LPI or worse): manual control goes, and so does its super cruise (owner, 2026-12-02)
        if (w.cruise || w.thr || w.turn) { const was = !!w.cruise; w.cruise = false; w.super = false; w.thr = 0; w.turn = 0; sim.emit('aura-manual-lost', { aura: w, cruise: was }); }
        w.moving = false; return true;
      }
      w.super = !!w.cruise; const kt = (w.cruise ? AURA_SUPER_KT * kf : baseKt) * (w.thr || 0), nm = (kt * dt * TIMESCALE) / 3600;
      w.heading = (((w.heading == null ? s.heading : w.heading) + (w.turn || 0) * AURA_TURN_DPS * dt * pace()) % 360 + 360) % 360;
      if (nm > 0 && seafloor.ready) {
        w.limited = false;
        const a = (w.heading * Math.PI) / 180, lat = w.lat + (Math.cos(a) * nm) / NM_PER_DEG_LAT, lon = w.lon + (Math.sin(a) * nm) / (NM_PER_DEG_LAT * Math.cos((w.lat * Math.PI) / 180));
        let clear = true, nl; const pieces = Math.max(1, Math.ceil(nm / 0.02));
        for (let k = 1; clear && k <= pieces; k++) clear = auraPassable(w.lat + ((lat - w.lat) * k) / pieces, w.lon + ((lon - w.lon) * k) / pieces);
        clear = clear && !cutsCoast(w, { lat, lon });
        if (!clear) { w.thr = 0; w.blockedNow = true; }
        else if (!(nl = sim.auraLink(w, { lat, lon })).raw && nl.nm > sim.auraLink(w).nm) { w.thr = 0; w.limited = true; }   // manual control needs the control link itself
        else { w.lat = lat; w.lon = lon; w.moving = true; w.blockedNow = false; }
      }
      return true;
    }
    if (w.mode === 'escort') { const shp = auraShapeNow(), members = s.auras.filter((q) => !q.dead && !q.arrived && q.mode !== 'relay').sort((x, y) => x.n - y.n), shaped = shp !== 'screen' && s.speed > 1 && members.indexOf(w) >= 0, i = esc.indexOf(w), capNm = AURA_LINK_NM * sim.lpiFactor(w) * 0.85,
        sl = shaped ? shapeSlot(members.indexOf(w), members.length, shp, capNm / Math.max(0.1, ring)) : screenSlot(i, esc.length, s.auraForm, s.speed > 1), buzz = sl.buzz ? SCREEN_BUZZ_DEG * (s.auraForm === 'tight' ? 0.5 : 1) * Math.sin((s.clock / 300) * 2 * Math.PI + w.n * 1.7) : 0, a = ((s.heading + sl.rel + buzz) * Math.PI) / 180, rr = ring * sl.ring; goal = { lat: s.lat + (Math.cos(a) * rr) / NM_PER_DEG_LAT, lon: s.lon + (Math.sin(a) * rr) / (NM_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180)) }; w.slotNm = toward(w, goal).nm; w.rejoin = w.slotNm > 0.6 || (w.rejoin && w.slotNm > 0.25); }   // how far from its place in the formation (the AURA page: Returning to formation)
    else if (w.mode === 'search') { const pts = patternPoints(w.pat || (w.pat = { lat: w.lat, lon: w.lon, k: 1, t: 0 })); goal = pts[w.pat.k - 1]; if (!goal) { w.mode = 'escort'; w.pat = null; w.route = null; sim.emit('aura-search-done', w); return true; } }
    else if (w.mode === 'reach') {   // reaching for a lost AURA: done when it is back (or gone), or if the ship runs away from us
      const lost = s.auras.find((q) => q.n === w.reachFor);
      if (!lost || !lost.dark || lost.dead || toward(s, w).nm > reachMax() + 1) { const why = !lost || lost.dead ? 'gone' : !lost.dark ? 'found' : 'leash'; w.mode = 'escort'; w.reachFor = null; w.route = null; sim.emit('aura-reach-done', { aura: w, lost, why }); return true; }
      goal = reachPoint(w) || s;
    }
    else if (w.mode === 'relay') goal = relayGoal(w);           // under the surface: between the ship and the AURA investigating (owner B-015), else with the ship
    else if (w.mode === 'trail') { goal = trailPoint(w); if (!goal) { w.mode = 'escort'; w.trail = null; w.route = null; sim.emit('aura-trail-lost', w); return true; } }
    else if (w.mode === 'task') { goal = s.pois.find((p) => p.id === w.target); if (!goal) { w.mode = 'escort'; return true; } }
    else goal = s;
    if (homing && w.lost === 'surface') { w.moving = false; return true; }   // quietly at the surface, calling in (owner, 2026-12-03)
    if (homing) goal = shipIntercept(w);
    w.super = !!s.cruise || toward(w, goal).nm > AURA_FAR_NM;      // far to go, or the ship is in super cruise: super cruise too
    if (homing && w.lost === 'return' && w.lostFrom && w.lostFrom.cruise) w.super = true;   // the ship was in super cruise: the intercept is authorised in super cruise (owner, 2026-12-03)
    else if ((homing || (w.lost && !sim.auraLink(w).raw)) && !auraQuietCruise()) w.super = false;   // lost, or holding on through the LPI fallback (owner, 2026-12-01: Scout came back in super cruise on LPI): quietly at base speed, as super cruise is loud and drowns the LPI link; unless its super cruise is the quiet kind
    w.kt = baseKt;
    if (w.super) { const far = clamp((toward(w, goal).nm - 0.5) / 3, 0, 1); w.superKt = Math.min(AURA_SUPER_KT, Math.max(AURA_SUPER_MIN_KT + (AURA_SUPER_KT - AURA_SUPER_MIN_KT) * far, w.mode === 'escort' && s.cruise ? s.speed + 10 : 0)); /* an escort never falls behind a ship in super cruise */ step = (w.superKt * kf * dt * TIMESCALE) / 3600; }
    else {
      // Base speed 20 kt (Sprat 24; doubled by drive tuning). A recall boosts it to 1.25 times. Escorts and relays that fall behind a fast ship boost too, up to ship speed + 4.
      const boost = w.kt * AURA_BOOST, far = toward(w, goal).nm > 0.3;
      if (w.mode === 'recall') w.kt = boost;
      else if ((w.mode === 'escort' || w.mode === 'relay') && far && s.speed > w.kt - 3) w.kt = Math.min(boost, Math.max(w.kt, s.speed + 4));
      step = (w.kt * dt * TIMESCALE) / 3600;
    }
    w.chase = w.kt > baseKt ? w.kt : 0;
    if (w.super && !auraQuietCruise() && s.clock - (w.noiseAt || 0) >= 60) { w.noiseAt = s.clock; sim.emit('cruise-noise', { lat: w.lat, lon: w.lon, far: 0.25, aura: w.n }); }   // an AURA in super cruise is heard too
    // Route round land. Replanned when the goal has moved on (escorts and recalls follow the ship) or after a failed attempt.
    if (!w.route || (w.routeGoal && toward(w.routeGoal, goal).nm > 0.6) || (w.routeRetry != null && s.clock >= w.routeRetry)) {
      // owner, 2026-12-02 ("AURAs keep getting stuck on land"): a goal on land goes to the nearest water; no route with the safety margin
      // (narrow channels, the harbour) tries again without it
      const g2 = seafloor.ready && !auraPassable(goal.lat, goal.lon) ? (nearestWater(goal.lat, goal.lon) || goal) : goal;
      const r = seafloor.ready ? (planRoute(w, g2, auraPassable, { clear: (a, b) => !cutsCoast(a, b) }) || planRoute(w, g2, auraPassable, { inflate: false, clear: (a, b) => !cutsCoast(a, b) })) : [];
      w.route = r ? [...r] : []; w.routeSnapped = !!(r && r.snapped); w.routeGoal = { lat: goal.lat, lon: goal.lon }; w.routeRetry = r ? null : s.clock + 300;
    }
    while (w.route.length > 1 && toward(w, w.route[0]).nm < 0.12) w.route.shift();
    const end = w.route.length ? w.route[w.route.length - 1] : goal, t = toward(w, goal), te = toward(w, end);
    const onSite = w.routeSnapped ? te.nm < 0.12 : t.nm < 0.12;
    if (homing) { /* on the way to the ship's predicted position: no order runs */ }
    else if (w.mode === 'recall' && (t.nm < 0.15 || (w.routeSnapped && te.nm < 0.15))) { w.arrived = true; w.moving = false; return true; }
    else if (w.mode === 'task' && onSite) {          // on site: investigate, then file the scan and rejoin
      w.busy += dt * TIMESCALE;
      if (w.busy >= (perk.investigate || AURA_INVESTIGATE_S)) { const p = s.pois.find((q) => q.id === w.target); w.mode = 'escort'; w.target = null; w.route = null; sim.emit('aura-found', { aura: w, poi: p }); }
      return true;
    }
    if (w.mode === 'search' && !homing) {                  // expanding square: next corner when this one is reached (or after 30 game minutes)
      w.pat.t += dt * TIMESCALE;
      if (onSite || w.pat.t > 1800) { w.pat.k++; w.pat.t = 0; w.route = null; if (w.pat.k > patternPoints(w.pat).length) { w.mode = 'escort'; w.pat = null; sim.emit('aura-search-done', w); } return true; }
    }
    const aim = w.route[0] || goal, ta = toward(w, aim);
    // owner B-016 (2026-12-12): speed and heading no longer snap. The speed eases toward its target (AURA_ACC_KTS knots a second, AURA_ACC_SUPER_KTS in super cruise) and the heading turns at most AURA_TURN_DPS (AURA_TURN_SUPER_DPS in super cruise) a second;
    // it goes slower while the heading is off the way it wants to go, and moves along its heading, never further than the aim point.
    { const gs = dt * TIMESCALE, tgt = gs > 0 ? (step * 3600) / gs : 0, supr = !!w.super;
      if (w.heading == null || !Number.isFinite(w.heading)) w.heading = ta.brg;
      const err = ((ta.brg - w.heading + 540) % 360) - 180, lim = (supr ? AURA_TURN_SUPER_DPS : AURA_TURN_DPS) * gs;
      if (ta.nm > 0.005) w.heading = (w.heading + clamp(err, -lim, lim) + 360) % 360;
      const align = ta.nm > 0.05 ? Math.max(0.15, Math.cos(Math.min(Math.PI / 2, (Math.abs(((ta.brg - w.heading + 540) % 360) - 180) * Math.PI) / 180))) : 1;
      const acc = (supr ? AURA_ACC_SUPER_KTS : AURA_ACC_KTS) * gs, goalKt = tgt * align; w.vNow = !wasMoving || w.vNow == null ? Math.min(goalKt, acc) : w.vNow + clamp(goalKt - w.vNow, -acc * 2, acc);
      step = Math.min((w.vNow * gs) / 3600, ta.nm); w.speedNow = w.vNow; }
    if (ta.nm > (w.mode === 'trail' ? Math.min(0.02, trailNm(w) / 2) : 0.02) && !(w.mode === 'escort' && t.nm < 0.05) && !(w.mode === 'relay' && t.nm < 0.1) && !(w.mode === 'trail' && t.nm < trailNm(w))) {
      const hr = (w.heading * Math.PI) / 180, lat = w.lat + (Math.cos(hr) * step) / NM_PER_DEG_LAT, lon = w.lon + (Math.sin(hr) * step) / (NM_PER_DEG_LAT * Math.cos((w.lat * Math.PI) / 180));
      // walk the step in small pieces so a thin strip of land cannot be jumped; no data yet means hold still
      let clear = seafloor.ready; const pieces = Math.max(1, Math.ceil(Math.min(step, ta.nm) / 0.02));
      for (let k = 1; clear && k <= pieces; k++) clear = auraPassable(w.lat + ((lat - w.lat) * k) / pieces, w.lon + ((lon - w.lon) * k) / pieces);
      clear = clear && !cutsCoast(w, { lat, lon });
      if (clear) { w.moving = true; w.lat = lat; w.lon = lon; w.blocked = 0; }
      else {
        // blocked by the coast: slide along it (the nearest clear direction either side of the way it wants to go), and plan again now and then
        const len = Math.min(step, ta.nm), brg = ta.brg, kx = Math.cos((w.lat * Math.PI) / 180);
        for (const off of [30, -30, 60, -60, 90, -90, 120, -120]) {
          const rr = ((brg + off) * Math.PI) / 180, la = w.lat + (len * Math.cos(rr)) / 60, lo = w.lon + (len * Math.sin(rr)) / (60 * kx);
          let ok = true; for (let k = 1; ok && k <= pieces; k++) ok = auraPassable(w.lat + ((la - w.lat) * k) / pieces, w.lon + ((lo - w.lon) * k) / pieces);
          ok = ok && !cutsCoast(w, { lat: la, lon: lo });
          if (ok) { w.heading = (brg + off + 360) % 360; w.moving = true; w.lat = la; w.lon = lo; break; }
        }
        if ((w.blocked = (w.blocked || 0) + 1) > 8) { w.route = null; w.routeRetry = null; w.blocked = 0; }   // boxed in: plan again
      }
    }
    return true;
  });
}

/** Safest course out of here: the heading with the most clear water ahead (at least KEEL + 2 m under us), preferring south/open sea.
 *  Returns { heading, clearNm } or null before the sea floor has loaded. */
sim.safeHeading = (maxNm = 10) => {
  if (!seafloor.ready) return null;
  const s = sim.s, dock = sim.dockPoi(), harbor = !!dock; let best = null;
  for (let h = 0; h < 360; h += 5) {
    const r = (h * Math.PI) / 180; let free = 0;
    for (let d = 0.1; d <= maxNm; d += 0.1) {
      const fl = seafloor.depthAt(s.lat + (d * Math.cos(r)) / NM_PER_DEG_LAT, s.lon + (d * Math.sin(r)) / (NM_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180)));
      if (fl == null || fl < (harborAt(s) && harborAt({ lat: s.lat + (d * Math.cos(r)) / NM_PER_DEG_LAT, lon: s.lon + (d * Math.sin(r)) / (NM_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180)) }) ? 3 : KEEL + 2)) break;   // inside the dredged harbour only land stops us
      free = d;
    }
    const pref = Math.abs(((h - 180 + 540) % 360) - 180);   // distance from due south
    if (!best || free > best.clearNm + 0.5 || (Math.abs(free - best.clearNm) <= 0.5 && pref < best.pref)) best = { heading: h, clearNm: free, pref };
  }
  return best;
};
/** Deepest depth we can safely hold here: the floor minus the keel and a 5 m margin (null if unknown). */
sim.deepest = () => { const fl = seafloor.ready ? seafloor.depthAt(sim.s.lat, sim.s.lon) : null; return fl == null ? null : Math.max(0, Math.floor(fl - KEEL - 5)); };

export const DOOR_YARD_PH = 10;   // % of door damage the yard mends an hour
export const HULL_YARD_PH = 6;   // % of hull the yard mends an hour (dry dock at the UOA base only)
export const BATTERY_CHARGE_PH = 16, BATTERY_HOTEL_PER_KW_H = 0.25;   // % an hour from the plant; % an hour per kW of hotel load on the battery (20 kW: 5%/h)
/** Is the fusion plant (or shore power) carrying the ship? engineering.js replaces plantOk with its own check. */
sim.plantOk = () => true;
sim.onShipPower = () => !!sim.s.docked || sim.plantOk();
sim.dockPoi = () => sim.s.pois.find((p) => p.type === 'dock');

/** Autopilot speed limit (knots). The ship turns at a fixed rate, so its turning circle grows with speed
 *  (radius = knots * 0.0796 nm). Turn first at walking pace, then build speed as the nose comes round,
 *  and keep the circle small enough to fit inside the distance left. A target behind the ship is then
 *  reached in one turn and never orbited. */
export function autopilotCap(headingErrDeg, distNm, free = false) {   // free: the Captain ordered a speed on this course, so the approach no longer slows her (the turns still do)
  const byHeading = headingErrDeg > 60 ? 1 : headingErrDeg > 25 ? 1.5 : headingErrDeg > 10 ? 3 : sim.maxKt();
  // super cruise brakes by its real stopping distance (B-029): the drive eases down at 12% of the gap a second, so from v the ship covers about (v - 14) x TIMESCALE / 432 nm; twice that, for margin. The old
  // 6.3 kt per mile started slowing a 100 kt ship 16 miles out whatever the clock.
  const brake = sim.s.cruise ? MAX_KT + (distNm * 432) / (2 * Math.max(1, TIMESCALE)) : 0;
  const byDistance = free ? Infinity : Math.max(1, distNm * 6.3, brake);
  return Math.min(byHeading, byDistance);
}

const arriveNm = (w) => (w && w.type === 'dock' ? DOCK_RADIUS_NM : POI_RADIUS_NM);   // how close counts as arrived: wider at a dock
/** Game hours to reach the current waypoint, from a dry run of the same turn and speed rules (no sea floor checks). null if none. */
sim.etaHours = (maxHours = 96) => {
  const s = sim.s; if (!s.wpt || s.docked) return null;
  let { lat, lon, heading, speed } = s; const dt = 0.5, route = (s.route || []).map((q) => q);
  for (let t = 0; t * TIMESCALE / 3600 < maxHours; t += dt) {
    while (route.length > 1 && toward({ lat, lon }, route[0]).nm < 0.25) route.shift();
    const end = toward({ lat, lon }, route.length ? route[route.length - 1] : s.wpt);
    if (end.nm < arriveNm(s.wpt) * 0.6) return (t * TIMESCALE) / 3600;
    const tw = toward({ lat, lon }, route[0] || s.wpt);
    const turn = angDiff(tw.brg, heading), rate = turnDps(speed) * dt * pace();
    heading = norm360(heading + clamp(turn, -rate, rate));
    const want = Math.min(s.throttle * sim.maxKt(), autopilotCap(Math.abs(turn), route.length > 1 ? Infinity : end.nm));
    speed += clamp(want - speed, -(s.cruise ? 6 : 2) * dt * pace(), (s.cruise ? 3 : 1.2) * dt * pace());
    const nm = (speed * dt * TIMESCALE) / 3600, r = (heading * Math.PI) / 180;
    lat += (nm * Math.cos(r)) / NM_PER_DEG_LAT; lon += (nm * Math.sin(r)) / (NM_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  }
  return null;
};

sim.hooks = [];   // extra per-step work added by other modules (the Science ROV)
let cruiseWas = null;
sim.hooks.push(() => { const c = !!sim.s.cruise; if (cruiseWas !== null && c !== cruiseWas) sim.emit('cruise-change', { on: c }); cruiseWas = c; });   // however it starts or stops
sim.hooks.push(() => {   // active sonar pings on a clock; with the sonar off it stops
  const s = sim.s; if (!s.sonar) { s.sonarActive = false; return; }
  if (s.sonarActive && s.clock - s.pingAt >= ACTIVE_PING_S) { s.pingAt = s.clock; sim.emit('sonar-ping', { beam: s.beam }); }
  // super cruise is loud (owner, 2026-11-30): once a minute, whoever is near hears us go by (traffic.js), unless the drive is the quiet kind
  if (s.cruise && s.speed > 30 && !(sim.researched && sim.researched('ship-quiet-cruise')) && s.clock - (s.cruiseNoiseAt || 0) >= 60) { s.cruiseNoiseAt = s.clock; sim.emit('cruise-noise', { lat: s.lat, lon: s.lon, far: 0.5, ship: true }); }
  if (s.listen && (s.clock - s.listen.t0) * LISTEN_DPS >= 360 + 30) s.listen = null;   // the listen sweep has gone once round
});
sim.hooks.push(() => {   // each AURA's own sonar: pings on the same clock; the listen sweep ends after one turn
  const s = sim.s;
  for (const w of s.auras) { const e = w.son; if (!e) continue; if (!e.sonar) { e.sonarActive = false; continue; }
    if (e.sonarActive && s.clock - e.pingAt >= ACTIVE_PING_S) { e.pingAt = s.clock; ping(e); }
    if (e.listen && (s.clock - e.listen.t0) * LISTEN_DPS >= 360 + 30) e.listen = null; }
});
const stepOnce = (dt) => {
  const s = sim.s;
  s.clock += dt * TIMESCALE;
  if (s.cruise) {                                // super cruise drops out when it is no longer safe
    const why = s.docked ? 'docked' : s.battery <= 0 ? 'power' : !superWaterAhead() ? 'shallow' : null;
    if (why) { s.cruise = false; sim.emit('cruise-off', { why }); }
  }
  if (s.docked) { s.throttle = 0; s.speed = 0; s.targetDepth = 0; s.wpt = null; }   // clamps hold the ship
  // heading
  let capDist = Infinity;
  if (!s.wpt) { if (!s.plotted || !s.fixes.length) { s.route = []; s.plotted = false; } s._routeFor = null; if (s.fixes.length && s.fixes.some((f) => f.type === 'waypoint' && toward(s, f).nm < 0.3)) s.fixes = s.fixes.filter((f) => !(f.type === 'waypoint' && toward(s, f).nm < 0.3)); }   // steering by hand: a waypoint we reach is done with
  else {
    if (s._routeFor !== s.wpt) { if (s.fixes[s.fixes.length - 1] !== s.wpt) s.fixes = [s.wpt]; if (!sim.plotRoute().ok) s.wpt = null; }   // the destination is always the last fix; after a load the steering points are rebuilt from the Route
    while (s.route.length > 1 && toward(s, s.route[0]).nm < (s.route[0].ch ? 0.05 : 0.25)) { const q = s.route.shift(); if (q.fix) s.fixes = s.fixes.filter((f) => f.id !== q.fix); }   // a fix we have passed leaves the Route
    const end = s.route.length ? s.route[s.route.length - 1] : s.wpt, t = toward(s, end);
    if (t.nm < arriveNm(s.wpt) * 0.6) { const handback = s.wpt && s.wpt.handback; s.wpt = null; s.route = []; s.fixes = []; s.plotted = false; const held = !!s.speedFree; s.speedFree = false; if (!held) s.throttle = 0; sim.emit('arrived', { held, kt: s.speed, handback }); }   // handback: the end of a port channel (portOrders.js), the helm is the captain's again   // an ordered speed (Hold my speed) carries on through the waypoint on the same course; otherwise she stops
    else { const steer = toward(s, s.route[0] || s.wpt); s.targetHeading = steer.brg; capDist = s.route.length > 1 ? Infinity : t.nm; }
  }
  const turn = angDiff(s.targetHeading, s.heading);
  const rate = turnDps(s.speed) * dt * pace();
  s.heading = norm360(s.heading + clamp(turn, -rate, rate));
  // speed (smooth)
  let wantKt = s.throttle * sim.maxKt() * (s.battery > 0 ? 1 : 0);
  if (s.depth < SURFACE_M) wantKt = Math.min(wantKt, SURFACE_KT);
  { let held = false; for (const f of sim.speedCaps) { const c = f(s); if (c != null && wantKt > c) { wantKt = c; held = true; if (!s.speedCapSaid) { s.speedCapSaid = true; sim.emit('speed-cap', { kt: c, why: f.why || 'bay' }); } } } if (!held) s.speedCapSaid = false; }   // a limit is held and the Captain told, unless overridden
  // hugging a steep floor: slow down until the climb or dive needed to follow it is one the ship can make
  if ((s.hug || s.avoiding) && s.hugG > 0.05 && (s.hugG > 0.85 * PITCH_TAN || s.hugG * KT_MPS * s.speed > 0.85 * MAX_DIVE_MPS)) wantKt = Math.min(wantKt, Math.max(1, (0.85 * (s.hugG > 0.85 * PITCH_TAN ? HOVER_MPS : MAX_DIVE_MPS)) / (s.hugG * KT_MPS)));
  if (s.wpt) wantKt = Math.min(wantKt, autopilotCap(Math.abs(turn), capDist, !!s.speedFree));
  // super cruise spools up first (like a turbo: SPOOL_S seconds at full jets before the drive bites), then speed eases in and out:
  // fast while far from the target, gentle as it closes (owner, 2026-11-27)
  // owner, 2026-12-13: no waiting for the AURAs (B-028). Super cruise engages at once; AURAs that are out of range lose the link and plot an intercept of the route (shipIntercept)
  if (s.cruise) { const was = s.spool || 0; s.spool = Math.min(1, was + (dt * pace()) / SPOOL_S); if (was < 1 && s.spool >= 1) sim.emit('cruise-spooled', {}); if (s.spool < 1) wantKt = Math.min(wantKt, MAX_KT); }
  else s.spool = 0;
  { const d = wantKt - s.speed, fast = s.speed > MAX_KT + 0.5 || wantKt > MAX_KT + 0.5;
    const up = fast ? Math.max(0.6, d * 0.16) : 1.2, down = fast ? Math.max(0.8, -d * 0.12) : 2;
    s.speed += clamp(d, -down * dt * pace(), up * dt * pace()); }
  // depth
  if (s.hug) {
    const hold = s.docked || !seafloor.ready ? null : hugHold(), t = hold ? hold.t : null;
    s.hugG = hold ? hold.g : 0;
    if (t == null || (s.floor != null && s.floor < HUG_MIN_FLOOR)) { s.hug = false; sim.emit('hug-off', { why: s.docked ? 'docked' : 'shallow' }); }
    else {   // a climb is followed at once (it is the safe side); a descent is eased, so the planes do not chase every small dip in the floor
      s.hugT = s.hugT == null || t < s.hugT || s.docked ? t : s.hugT + (t - s.hugT) * Math.min(1, dt / 3);
      s.targetDepth = Math.round(s.hugT);
    }
  } else s.hugT = null;
  // Terrain protection: the helm never lets a depth order put the ship into the floor. If the ground within a minute
  // of travel is shallower than the ordered depth, it holds HUG_ALT above it; when the ground falls away it goes back
  // to the ordered depth (never deeper). s.targetDepth stays the Captain's order.
  let want = s.targetDepth;
  if (!s.hug && !s.docked && s.autoAvoid !== false && seafloor.ready && seafloor.inside(s.lat, s.lon)) {
    // in the harbour a shallower margin, but never into the floor. The look-ahead is the floor-following one (hugHold): it climbs early for a
    // rise, at the rate the ship can climb at this speed, and slows her on a slope too steep to follow (owner, 2026-11-30)
    const harbor = !!harborAt(s), h = hugHold(harbor ? HARBOR_GAP : HOLD_GAP), lim = h ? h.t : null;
    s.hugG = h && lim < s.targetDepth ? h.g : 0;
    if (lim != null && lim < s.targetDepth) {
      want = lim;
      if (!s.avoiding) { s.avoiding = true; const now = Date.now(); if (now - (sim.lastAvoid || 0) > 20000) { sim.lastAvoid = now; sim.emit('avoid-on', { margin: harbor ? HARBOR_GAP - HARBOR_CLEAR : HUG_ALT, hold: Math.round(lim), ordered: Math.round(s.targetDepth), ahead: s.speed > 0.5 }); } }
    } else if (s.avoiding) { s.avoiding = false; if (Date.now() - (sim.lastAvoid || 0) > 3000) sim.emit('avoid-off', { ordered: Math.round(s.targetDepth) }); }
  } else s.avoiding = false;
  if (s.cruise && want < CRUISE_MIN_DEPTH) { want = CRUISE_MIN_DEPTH; if (!s.cruiseDepthSaid) { s.cruiseDepthSaid = true; sim.emit('cruise-depth', { depth: CRUISE_MIN_DEPTH }); } } else if (!s.cruise) s.cruiseDepthSaid = false;   // in super cruise she holds 10 m or deeper
  for (const f of sim.depthCaps) { const c = f(s); if (c != null && want > c) { want = c; if (!s.capSaid) { s.capSaid = true; sim.emit('depth-cap', { depth: c }); } } }
  if (want <= 0 || s.depth < 5) s.capSaid = false;
  s.wantDepth = want;   // what the helm is steering for now (the order, or less to clear the floor): the vertical profile draws the path to it
  const dd = want - s.depth;
  const vz = vzWanted(dd, s.speed, s.cruise, s.avoiding || s.hug) * dt * pace();
  let mv = clamp(dd, -vz, vz); for (const f of sim.depthMods) mv = f(s, mv, dt);
  s.depth = clamp(s.depth + mv, 0, 6000);
  // move, then check the sea floor
  const prevLat = s.lat, prevLon = s.lon;
  const nm = (s.speed * dt * TIMESCALE) / 3600;
  const r = (s.heading * Math.PI) / 180;
  s.lat += (nm * Math.cos(r)) / NM_PER_DEG_LAT;
  s.lon += (nm * Math.sin(r)) / (NM_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180));
  if (seafloor.ready && !s.docked) {
    const harbor = !!harborAt(s);
    let hit = null;
    if (nm > 0) {   // Area of Operations: warn once when the limit is about to be reached (six nautical miles ahead, or two minutes at this speed)
      const look = Math.max(AO_WARN_NM, (s.speed * 2) / 60);
      const out = !seafloor.inside(s.lat + (Math.cos(r) * look) / NM_PER_DEG_LAT, s.lon + (Math.sin(r) * look) / (NM_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180)));
      if (out && !sim.aoNear) sim.emit('bump', { kind: 'ao-near', nm: look });
      sim.aoNear = out;
    }
    if (!seafloor.inside(s.lat, s.lon)) hit = nm > 0 ? 'edge' : null;
    else if (nm > 0 && !harbor && !nearDock({ lat: prevLat, lon: prevLon }) && seafloor.crossesCoast({ lat: prevLat, lon: prevLon }, s, 0)) hit = 'shoal';   // across the drawn coast line where the grid shows water: aground, as on a shoal
    else {
      const fl = sim.floorAt(s.lat, s.lon), keel = harbor ? Math.min(HARBOR_CLEAR, Math.max(0, fl)) : KEEL;   // in a harbour the clearance never exceeds the water there: a ship at the surface over a shallow berth (Woods Hole, 2.7 m) is not on the bottom (B-055)
      if (!harbor && fl < KEEL) hit = nm > 0 ? 'shoal' : null;   // a ship that is not moving cannot run aground
      else if (s.depth > fl - keel) { s.depth = Math.max(0, fl - keel); if (!sim.onBottom) hit = 'bottom'; sim.onBottom = true; }
      else sim.onBottom = false;
    }
    if (hit === 'edge' || hit === 'shoal') {      // blocked: back to where we were, stopped
      const kt = s.speed; s.lat = prevLat; s.lon = prevLon; s.speed = 0; s.throttle = 0; s.wpt = null;
      if (hit === 'edge') sim.emit('bump', { kind: 'edge' });
      else sim.hurt(kt, 'shoal');
    } else if (hit === 'bottom') sim.hurt(s.speed, 'bottom');
    if (!seafloor.ready) sim.onBottom = false;
  }
  s.floor = seafloor.ready ? seafloor.depthAt(s.lat, s.lon) : null;
  stepAuras(dt);
  for (const h of sim.hooks) h(dt);
  chartSurroundings();
  // systems
  s.power = Math.min(100, 8 + (Math.min(s.speed, MAX_KT) / MAX_KT) * 70 + (s.lights ? 5 : 0) + (s.sonar ? 4 : 0) + (s.sonar && s.sonarActive ? 6 : 0) + (s.snr && s.snr.sweep ? 30 : 0) + (s.sonar && s.mapping !== false ? 2 : 0) + Math.max(0, s.speed - MAX_KT) / (SUPER_KT - MAX_KT) * 18);
  // The battery (owner, 2026-12-01): the ship's reserve. Shore power or the fusion plant keep it charged; it only runs down when the plant is
  // off line (engineering.js sets sim.plantOk), carrying the hotel load and, if asked, recharging craft in the bay: its size is just enough
  // to recharge the four AURAs from empty with nothing else drawing (BATTERY_PER_CRAFT in bayops.js).
  if (s.docked) { // shore power and air: about 20% battery and 30% oxygen per game hour
    const gh = (dt * TIMESCALE) / 3600;
    s.battery = clamp(s.battery + 20 * gh, 0, 100); s.oxygen = clamp(s.oxygen + 30 * gh, 0, 100);
    s.scrubbers = clamp((s.scrubbers == null ? 100 : s.scrubbers) + 50 * gh, 0, 100);   // fresh scrubber canisters come aboard
  } else {
    const gh = (dt * TIMESCALE) / 3600;
    if (sim.plantOk()) s.battery = clamp(s.battery + BATTERY_CHARGE_PH * gh, 0, 100);   // the plant charges it (about 6 h from empty)
    else s.battery = clamp(s.battery - (s.power || 0) * BATTERY_HOTEL_PER_KW_H * gh, 0, 100);   // plant off line: the hotel load runs on the battery
    if (s.scrubbers == null) s.scrubbers = 100;
    const gs = dt * TIMESCALE;
    if (s.depth < SURFACE_M) s.oxygen = clamp(s.oxygen + 30 * gs / 3600, 0, 100);   // on the surface: fresh air, and the scrubbers are not used
    else if (s.scrubbers > 0) s.scrubbers = clamp(s.scrubbers - 100 * gs / (SCRUB_DAYS * 86400), 0, 100);   // submerged: single-use CO2 scrubbers wear out (months)
    else s.oxygen = clamp(s.oxygen - 100 * gs / (12 * 3600), 0, 100);   // scrubbers spent: the air goes bad in about 12 hours
  }
  s.co2 = clamp(0.04 + (100 - (s.scrubbers == null ? 100 : s.scrubbers)) * 0.012 + (100 - s.oxygen) * 0.012 + ((s.eng && s.eng.co2x) || 0), 0, 5);   // co2x: scrubbers off or out (engineering.js)
  s.temp = clamp(20 - Math.sqrt(s.depth) * 0.28, 1.5, 20);
  if (s.docked && s.yardDoors && s.bay && (s.bay.doorDmg > 0 || s.bay.broken) && s.at && sim.dockPoi() && s.at.id === sim.dockPoi().id) { s.bay.doorDmg = Math.max(0, s.bay.doorDmg - DOOR_YARD_PH * (dt * TIMESCALE) / 3600); if (s.bay.doorDmg <= 0) { s.bay.broken = false; s.bay.crew = false; s.yardDoors = false; sim.emit('yard-done', {}); } }   // the doors are the yard's too
  if (s.docked && s.yardHull && s.at && sim.dockPoi() && s.at.id === sim.dockPoi().id) s.damage = Math.max(0, s.damage - HULL_YARD_PH * (dt * TIMESCALE) / 3600);   // the hull is the yard's work: only in the dry dock at the UOA base, about 6% an hour (owner, 2026-11-30)
  s.hull = clamp(100 - s.damage - Math.max(0, s.depth - CRUSH_M * 0.8) / 30, 0, 100);   // pressure strain starts at 80% of crush depth
  // arrival at POI
  let here = null;
  for (const p of s.pois) if (toward(s, p).nm < (p.type === 'dock' ? DOCK_RADIUS_NM : POI_RADIUS_NM)) { here = p; break; }
  if (here && (!s.at || s.at.id !== here.id)) {
    s.at = here;
    document.dispatchEvent(new CustomEvent('location-enter', { detail: { location: here.name.toLowerCase() } }));
    sim.emit('enter', here);
  } else if (!here && s.at) { s.at = null; }
  sim.dirty = true;
};

/** An impact costs hull: 2% plus 1.5% per knot (at most once every 30 game seconds). */
let lastHurt = -1e9;
sim.hurt = (kt, kind) => {
  const now = sim.s.clock; if (now - lastHurt < 30) return; lastHurt = now;   // game seconds
  if (sim.lessonGrace && sim.lessonGrace(kind)) return;   // the helm lesson: a novice's bump costs nothing (B-112)
  const d = 2 + 1.5 * kt; sim.s.damage = Math.min(100, sim.s.damage + d);
  sim.emit('bump', { kind, damage: d });
};

/** Docking needs a dock marker, low speed and the surface. */
sim.canDock = () => { const s = sim.s; return !s.docked && !!s.at && s.at.type === 'dock' && s.speed <= 1.5 && s.depth <= 5; };

/** "Game clock" text: the game's date and time, e.g. "18 AUG 06:30" (clockText below). */
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** The game's calendar date and time, for example "16 AUG 2076  06:00:12". */
/** Day 1 of the game is 50 years after the day the game was first started. The date is kept with the logbook (`epoch`);
 *  this default only holds until the logbook is loaded. */
export const timeBase = { epoch: Date.UTC(2074, 7, 16) };
export const gameNowISO = (secs = sim.s.clock) => new Date(timeBase.epoch + secs * 1000).toISOString();
export const gameDateText = (secs = sim.s.clock) => {
  const d = new Date(timeBase.epoch + secs * 1000), p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}  ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
};
/** The game clock as the date and time the player reads (owner, B-049: everything on screen is game time, never elapsed days): "18 AUG 14:00". year: true adds the year ("18 AUG 2074 14:00"), for where there is room and it matters. */
export const clockText = (secs = sim.s.clock, { year = false } = {}) => {
  const d = new Date(timeBase.epoch + secs * 1000), p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]}${year ? ' ' + d.getUTCFullYear() : ''} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
};
/** The time of day alone, "14:00" (game time), where a row has no room for the date. */
export const clockHM = (secs = sim.s.clock) => clockText(secs).slice(-5);

/** One update. A long step is cut into pieces of about 8 game seconds or less, so fast ships and high time compression stay safe. */
sim.afterStep = [];   // functions run once after each update (traffic)
sim.step = (dt) => { const n = Math.max(1, Math.ceil((dt * TIMESCALE) / 8)); for (let i = 0; i < n; i++) stepOnce(dt / n); for (const f of sim.afterStep) f(dt); };

/** Sleep: jump the game forward. The ship keeps its course, speed and destination, so a long
 *  transit takes less of the player's time. The crew wake the player early for an emergency, or on arrival.
 *  Returns { hours, reason, arrived }: reason is an emergency text, arrived is the destination name. */
sim.warp = (hours) => {
  const s = sim.s, total = hours * 3600, stepGame = s.cruise ? 6 : 15;   // 15 game seconds per step
  const startWpt = s.wpt;
  let done = 0, reason = null, arrived = null, sinceCheck = 0, hit = null;
  const off = sim.on((type, d) => { if (type === 'arrived') hit = 'arrived'; else if (type === 'bump' && !hit) hit = d && d.kind; });   // why the course ended
  while (done < total) {
    sim.step(stepGame / TIMESCALE); done += stepGame; sinceCheck += stepGame;
    if (startWpt && !s.wpt) {   // the course has ended: a real arrival, or the ship was stopped (ran aground, the chart edge)
      if (hit === 'arrived') arrived = startWpt.name;
      else reason = hit === 'edge' ? 'we reached the edge of the chart and stopped' : hit ? 'we touched bottom and stopped short of the destination' : 'the course ended before the destination';
      break;
    }
    if (sinceCheck >= 60) {
      sinceCheck = 0;
      if (s.oxygen < LEVELS.oxygen.stop && !s.docked) reason = `oxygen reserves are down to ${Math.round(s.oxygen)}%`;
      else if (s.battery < LEVELS.battery.stop && !s.docked) reason = `battery is down to ${Math.round(s.battery)}%`;
      else if (s.hull < LEVELS.hull.stop) reason = `hull integrity has dropped to ${Math.round(s.hull)}%`;
      if (reason) break;
    }
  }
  off(); sim.dirty = true; sim.emit('tick');
  return { hours: done / 3600, reason, arrived };
};

sim.emit = (type, data) => sim.listeners.forEach((fn) => { if (sim.muted && !fn.keep) return; try { fn(type, data); } catch (e) { console.error(e); } });   // muted: the crew catching up while the app was closed (away.js) do not chatter at the screen

sim.start = () => {
  if (sim.timer || sim.held) return;   // held: the logbook is ejected, time stands still (campaigns.js)
  sim.last = performance.now();
  sim.timer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.5, (now - sim.last) / 1000);
    sim.last = now;
    sim.step(dt);
    if (sim.dirty) { sim.dirty = false; sim.emit('tick'); }
  }, TICK_MS);
};
sim.pause = () => { clearInterval(sim.timer); sim.timer = null; };

document.addEventListener('visibilitychange', () => { if (document.hidden) sim.pause(); else if (sim.wanted) sim.start(); });
const _start = sim.start;
sim.start = () => { sim.wanted = true; _start(); };

