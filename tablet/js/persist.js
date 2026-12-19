// Saves. The sim lives in GameState (so the desktop game and the tablet share one save),
// and GameState lives in the active logbook via saveManager.
//   checkpoint = exit save, one slot, overwritten. Only on exit (and before sleep).
//   entry      = a logbook entry with a snapshot; the player can revert to it.
import gameState from '../../game/state.js';
import saveManager from '../../game/saveManager.js';
import { sim, setTimeScale, timeBase, gameNowISO } from './sim.js';
import { seafloor } from './seafloor.js';
import { saveDef, loadDef } from './defense.js';
import { dlog } from '../../utils/log.js';
import { MISSION_SHELVED } from './newGame.js';   // a cycle (newGame imports this file) that is safe: the flag is read only inside restartGame

export { gameState, saveManager };

/** The player's own settings (time scale, detection, difficulty) follow the Captain from one logbook to the next: campaigns.js leaves them here for the first boot of the new one. */
const CARRY_KEY = 'aquaNovaCarry';
export function leaveCarry(settings) { try { localStorage.setItem(CARRY_KEY, JSON.stringify({ settings })); } catch (e) { /* storage blocked: the new logbook just uses its own settings */ } }
function takeCarry() { try { const c = JSON.parse(localStorage.getItem(CARRY_KEY) || 'null'); localStorage.removeItem(CARRY_KEY); if (c && c.settings) gameState.updateProperty('settings', { ...(gameState.getProperty('settings') || {}), ...c.settings }); } catch (e) { /* nothing carried */ } }
export async function loadGame() {
  await saveManager.init(gameState);
  takeCarry();   // settings carried over from the logbook the Captain was playing before (campaigns.js)
  const lb = saveManager.getActiveLogbook(); if (lb && lb.epoch) timeBase.epoch = Date.parse(lb.epoch);
  const ej = ejectedState(), realign = takeRealign();
  if (ej && ej.snapshot) { gameState.loadFromSnapshot(ej.snapshot); frozen = true; sim.held = true; dlog('persist: the logbook is ejected, the ship is as it was left'); }   // a page reload while ejected: the last known good state, saves stay off
  restoreSim();
  if (realign) anchorAway();   // another logbook was loaded: the real time since its entry is not time away
}

/** Eject (Log station, LOGBOOKS tab): the logbook is put away but the ship stays as it is, kept as the last known good state until a logbook is loaded.
 *  Nothing is written into any logbook while it is ejected. The state lives in localStorage so a page reload comes back to it. */
const EJECT_KEY = 'aquaNovaEjected';
let ejectedMem = null;
export function ejectedState() {
  if (ejectedMem) return ejectedMem;
  try { const e = JSON.parse(localStorage.getItem(EJECT_KEY) || 'null'); if (e && e.snapshot) ejectedMem = e; } catch (err) { /* none, or unreadable */ }
  return ejectedMem;
}
/** The "crew has the con" plan counts real time since it was armed (away.js). A revert or another logbook puts the ship back to an old moment: the real time since then must not count.
 *  anchorAway() starts it from now; anchorAway(ms) moves it later by ms (the time spent ejected). */
export function anchorAway(shiftMs = null) { const a = sim.away; if (!a) return; if (shiftMs == null) a.real = Date.now(); else a.real += shiftMs; }
const REALIGN_KEY = 'aquaNovaRealign';
export const leaveRealign = () => { try { localStorage.setItem(REALIGN_KEY, '1'); } catch (e) { /* storage blocked */ } };
function takeRealign() { try { const r = localStorage.getItem(REALIGN_KEY) === '1'; localStorage.removeItem(REALIGN_KEY); return r; } catch (e) { return false; } }
export const isEjected = () => !!ejectedState();
export function setEjected(e) {   // e = { id, snapshot } or null
  ejectedMem = e || null;
  try { if (e) localStorage.setItem(EJECT_KEY, JSON.stringify(e)); else localStorage.removeItem(EJECT_KEY); } catch (err) { console.warn('Could not keep the ejected state', err); }
}
/** Switch saving on again (the same logbook was loaded back after an eject). */
export function thawSaves() { frozen = false; }

/** Copy the sim into GameState. One batch, so observers run once. */
export function snapshotSim() {
  const s = sim.s;
  gameState.batch(() => {
    const here = s.at || { name: 'Open water', type: 'open_water', text: '' };
    gameState.updateProperty('navigation.location', {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [+s.lon.toFixed(5), +s.lat.toFixed(5)] },
      properties: { name: here.name, type: here.type, description: here.text || '' },
    });
    gameState.updateProperty('navigation.depth', Math.round(s.depth));
    gameState.updateProperty('navigation.heading', Math.round(s.heading));
    gameState.updateProperty('navigation.course', Math.round(s.targetHeading));
    gameState.updateProperty('navigation.speed', +s.speed.toFixed(1));
    gameState.updateProperty('navigation.targetDepth', Math.round(s.targetDepth || 0)); gameState.updateProperty('navigation.cruise', !!s.cruise);   // the order stands after a reload: the helm goes back to the ordered depth, not the depth it had at the save (owner, 2026-12-03)
    gameState.updateProperty('navigation.throttle', +(s.throttle || 0).toFixed(3));   // the ship resumes at the speed it had (owner, 2026-12-03)
    gameState.updateProperty('navigation.charted', seafloor.chartToString());
    gameState.updateProperty('navigation.destination', s.wpt ? s.wpt.name : null);
    gameState.updateProperty('navigation.fixes', s.fixes.map((f) => (f.type === 'waypoint' ? { name: f.name, id: f.id, lat: +f.lat.toFixed(5), lon: +f.lon.toFixed(5), depth: f.depth } : { poi: f.name })));
    gameState.updateProperty('navigation.wpN', s.wpN);
    gameState.updateProperty('navigation.docked', !!s.docked);
    gameState.updateProperty('navigation.sonarMode', !s.sonar ? 'off' : s.sonarActive ? 'active' : 'passive');
    gameState.updateProperty('navigation.sonarBeam', s.beam == null ? null : s.beam); gameState.updateProperty('navigation.sonarMap', s.mapping !== false);
    gameState.updateProperty('navigation.auras', s.auras.map((w) => ({ lat: +w.lat.toFixed(5), lon: +w.lon.toFixed(5), n: w.n, name: w.name, mode: w.mode, target: w.target, trail: w.mode === 'trail' ? w.trail : undefined, auto: w.mode === 'trail' && w.auto ? true : undefined, bat: +(w.bat == null ? 100 : w.bat).toFixed(1), dead: w.dead || undefined, heading: w.heading == null ? undefined : Math.round(w.heading), pat: w.pat ? { lat: +w.pat.lat.toFixed(5), lon: +w.pat.lon.toFixed(5), k: w.pat.k, t: 0, spec: w.pat.spec } : undefined,
      lost: w.lost || undefined, lostAt: w.lostAt == null ? undefined : w.lostAt, deadAt: w.deadAt == null ? undefined : w.deadAt, elt: w.elt || undefined, lostFrom: w.lostFrom || undefined, surfaced: w.surfaced || undefined, pingAt: w.pingAt == null ? undefined : w.pingAt, dark: w.dark || undefined, loss: w.loss || undefined, known: w.known || undefined, store: w.store || undefined, reachFor: w.reachFor == null ? undefined : w.reachFor })));   // the lost-link protocol (sim.js)
    gameState.updateProperty('navigation.bay', { doorDmg: +((s.bay && s.bay.doorDmg) || 0).toFixed(2), broken: !!(s.bay && s.bay.broken), crew: !!(s.bay && s.bay.crew), ops: s.bay && s.bay.ops ? Object.values(s.bay.ops).filter(Boolean).map((o) => ({ kind: o.kind, craft: o.craft, n: o.n, t: Math.round(o.t), dur: Math.round(o.dur), air: o.air || 0 })) : [],   /* one per launch bay (owner, 2026-12-03) */ base: (s.bay && s.bay.base) || 0, rearm: s.bay && s.bay.rearm ? { t: Math.round(s.bay.rearm.t), dur: Math.round(s.bay.rearm.dur), load: s.bay.rearm.load } : null, relaunch: (s.bay && s.bay.relaunch) || {}, launchAll: !!(s.bay && s.bay.launchAll), tetherFix: s.bay && s.bay.tetherFix ? { t: Math.round(s.bay.tetherFix.t), dur: s.bay.tetherFix.dur } : null, tetherBroken: !!(s.bay && s.bay.tetherBroken), tubes: Object.fromEntries(Object.entries((s.bay && s.bay.tubes) || {}).map(([n, t]) => [n, { kind: t.kind, craft: 'aura', n: t.n, t: Math.round(t.t), dur: Math.round(t.dur) }])) });
    gameState.updateProperty('navigation.rack', s.rack || {});
    gameState.updateProperty('navigation.yardHull', !!s.yardHull); gameState.updateProperty('navigation.yardDoors', !!s.yardDoors); gameState.updateProperty('navigation.yardSystems', !!s.yardSystems);   // the hull repair the Captain has paid for (quote.js)
    gameState.updateProperty('navigation.def', saveDef());   // the defence tubes and spare rounds (defense.js)
    gameState.updateProperty('navigation.shuttle', s.shuttle ? { state: s.shuttle.state, mode: s.shuttle.mode, bat: +s.shuttle.bat.toFixed(1), o2: +(s.shuttle.o2 == null ? 100 : s.shuttle.o2).toFixed(1), lat: s.shuttle.lat, lon: s.shuttle.lon, dest: s.shuttle.dest || null, dead: s.shuttle.dead || undefined, air: s.shuttle.air || 0, pilots: s.shuttle.pilots, pax: s.shuttle.pax, ashore: s.shuttle.ashore, stay: s.shuttle.stay || undefined, ...Object.fromEntries(['depth', 'holdDepth', 'ordKt', 'ordHdg', 'mission', 'queue', 'lost', 'missed', 'nextCheck', 'lastContact', 'supply', 'surfUntil', 'attempt', 'pending', 'pat', 'carry'].filter((k) => s.shuttle[k] != null).map((k) => [k, s.shuttle[k]])), standoff: s.shuttle.standoff || undefined, boarding: s.shuttle.boarding || undefined } : null);
    gameState.updateProperty('navigation.auraForm', s.auraForm); gameState.updateProperty('navigation.auraShape', s.auraShape || 'screen');
    gameState.updateProperty('navigation.auraAuto', s.auraAuto !== false);
    gameState.updateProperty('navigation.auraChased', s.auraChased || []);
    gameState.updateProperty('navigation.survey', s.survey || null);
    gameState.updateProperty('navigation.eng', s.eng || null);   // the engineering state (engineering.js)   // a site survey under way (survey.js)   // contacts the auto-intercept has already chased (sonar.js): each only once
    gameState.updateProperty('navigation.selContact', s.selContact || null);
    gameState.updateProperty('navigation.away', sim.away || null);   // "crew has the con" plan (away.js)
    gameState.updateProperty('navigation.auraDepth', s.auraDepth);
    gameState.updateProperty('navigation.rov', s.rov ? { lat: +s.rov.lat.toFixed(5), lon: +s.rov.lon.toFixed(5), heading: Math.round(s.rov.heading), depth: Math.round(s.rov.depth), cargo: s.rov.cargo || [], auto: !!s.rov.auto, home: !!s.rov.home, thrSet: s.rov.thrSet || 0, hdgTo: s.rov.hdgTo == null ? null : s.rov.hdgTo, depTo: s.rov.depTo == null ? null : s.rov.depTo, go: s.rov.go || null, lost: s.rov.lost || undefined, lostAt: s.rov.lostAt == null ? undefined : Math.round(s.rov.lostAt) } : null);
    gameState.updateProperty('progress.gameClock', Math.round(s.clock));
    gameState.updateProperty('shipSystems.vitals', { battery: +s.battery.toFixed(1), oxygen: +s.oxygen.toFixed(1), scrubbers: +(s.scrubbers == null ? 100 : s.scrubbers).toFixed(1) });
    gameState.updateProperty('shipSystems.hull.integrity', Math.round(s.hull));
  });
}

/** Missions watch depth and speed, so keep those two current. Cheap: writes only when a rounded value changed. */
export function liveNav() {
  const s = sim.s, depth = Math.round(s.depth), speed = +s.speed.toFixed(1), docked = !!s.docked;
  if (gameState.getProperty('navigation.depth') === depth && gameState.getProperty('navigation.speed') === speed && gameState.getProperty('navigation.docked') === docked) return;
  gameState.batch(() => { gameState.updateProperty('navigation.depth', depth); gameState.updateProperty('navigation.speed', speed); gameState.updateProperty('navigation.docked', docked); });
}

/** Copy GameState into the sim. The ship resumes at the speed it was saved at (a docked ship stays still). */
export function restoreSim() {
  setTimeScale(1);   // time runs 1:1: a time scale stored in an older save is ignored (owner, 2026-12-17)
  const nav = gameState.getProperty('navigation');
  if (!nav || !nav.location || !nav.location.geometry) return;
  const s = sim.s;
  const [lon, lat] = nav.location.geometry.coordinates;
  s.lon = lon; s.lat = lat;
  s.heading = nav.heading || 0; s.targetHeading = typeof nav.course === 'number' && !nav.docked ? nav.course : s.heading;
  s.depth = nav.depth || 0; s.targetDepth = typeof nav.targetDepth === 'number' && !nav.docked ? nav.targetDepth : s.depth;
  s.throttle = 0; s.speed = 0;
  if (!nav.docked && typeof nav.speed === 'number' && nav.speed > 0) { s.speed = nav.speed; s.throttle = typeof nav.throttle === 'number' ? nav.throttle : Math.min(1, nav.speed / Math.max(1, sim.maxKt ? sim.maxKt() : 20)); }   /* resumes under way, at the speed it was saved at */
  if (nav.cruise && !nav.docked && s.speed > 0) { s.cruise = true; s.spool = 1; s.cruiseAt = s.clock || 0; s.throttle = 1; }   /* and in super cruise if she was in it */
  const v = gameState.getProperty('shipSystems.vitals');
  s.battery = v && v.battery != null ? v.battery : 100;
  s.oxygen = v && v.oxygen != null ? v.oxygen : 100;
  s.scrubbers = v && v.scrubbers != null ? v.scrubbers : 100;
  const hull = gameState.getProperty('shipSystems.hull.integrity');
  s.hull = hull != null ? hull : 100; s.damage = 100 - s.hull;
  const name = nav.location.properties && nav.location.properties.name;
  s.at = s.pois.find((p) => p.name === name) || null;
  s.docked = (nav.docked == null ? (nav.depth || 0) === 0 : !!nav.docked) && !!s.at && s.at.type === 'dock';   // saves from before docking existed: parked at the dock counts as docked
  seafloor.setChart(nav.charted || '');
  s.auras = Array.isArray(nav.auras) ? nav.auras.map((w) => ({ busy: 0, mode: 'escort', target: null, bat: 100, ...w })) : [];
  s.auraForm = nav.auraForm === 'tight' ? 'tight' : 'loose'; s.auraShape = ['screen', 'abreast', 'trail', 'arrow'].includes(nav.auraShape) ? nav.auraShape : 'screen'; s.auraAuto = nav.auraAuto !== false; s.auraChased = Array.isArray(nav.auraChased) ? [...nav.auraChased] : []; s.survey = nav.survey && nav.survey.end ? { ...nav.survey } : null; s.eng = nav.eng ? JSON.parse(JSON.stringify(nav.eng)) : null;
  s.bay = { doorDmg: (nav.bay && nav.bay.doorDmg) || 0, broken: !!(nav.bay && nav.bay.broken), crew: !!(nav.bay && nav.bay.crew), ops: Object.fromEntries([...((nav.bay && nav.bay.ops) || []), ...(nav.bay && nav.bay.op ? [nav.bay.op] : [])].map((o) => [o.craft, { t: 0, ...o }])),   /* old saves: one op */ base: (nav.bay && nav.bay.base) || 0, rearm: nav.bay && nav.bay.rearm ? { ...nav.bay.rearm } : null, relaunch: (nav.bay && nav.bay.relaunch) || {}, launchAll: !!(nav.bay && nav.bay.launchAll), tubes: (nav.bay && nav.bay.tubes) || {}, tetherFix: (nav.bay && nav.bay.tetherFix) || null, tetherBroken: !!(nav.bay && nav.bay.tetherBroken) };
  s.rack = nav.rack && typeof nav.rack === 'object' ? { ...nav.rack } : {};
  loadDef(nav.def); sim.s.yardHull = !!nav.yardHull; sim.s.yardDoors = !!nav.yardDoors; sim.s.yardSystems = !!nav.yardSystems;
  s.shuttle = nav.shuttle && nav.shuttle.state ? { state: 'bay', mode: 'follow', bat: 100, ...nav.shuttle } : { state: 'bay', mode: 'follow', bat: 100 };
  s.selContact = typeof nav.selContact === 'string' ? nav.selContact : null;
  sim.away = nav.away && typeof nav.away === 'object' && nav.away.maxH ? JSON.parse(JSON.stringify(nav.away)) : null;
  s.auraDepth = ['shallow', 'deep'].includes(nav.auraDepth) ? nav.auraDepth : 'auto';
  s.rov = nav.rov ? { cmd: { thr: 0, turn: 0, dive: 0 }, job: null, cargo: [], ...nav.rov } : null;
  const clk = gameState.getProperty('progress.gameClock'); if (typeof clk === 'number') s.clock = clk;
  s.wpN = nav.wpN || 0;
  { const m = nav.sonarMode || 'off'; s.sonar = m !== 'off'; s.sonarActive = m === 'active'; }
  s.pingAt = s.clock; s.activeSince = s.clock;   // clock-relative sonar timers are not saved: they start from the restored clock (a revert would otherwise keep the old ones)
  s.beam = typeof nav.sonarBeam === 'number' ? nav.sonarBeam : null; s.mapping = nav.sonarMap !== false; s.listen = null;   // the sonar as it was left (a new game: off)
  s.fixes = (nav.fixes || []).map((f) => (f.poi ? s.pois.find((p) => p.name === f.poi) : { type: 'waypoint', text: 'Plotted position', ...f })).filter(Boolean);
  s.wpt = nav.destination && s.fixes.length ? s.fixes[s.fixes.length - 1] : null;
  dlog('persist: restored sim at', s.lat, s.lon);
}

let frozen = false;   // set while the game restarts, so the exit save cannot write the old moment back
/** Stop every autosave (the exit save too) while the game switches logbook or restarts, so the old moment cannot be written into the new logbook. */
export function freezeSaves() { frozen = true; }
export function checkpoint() {
  if (frozen) return;
  try { snapshotSim(); saveManager.saveCheckpoint(); saveManager.flush(); } catch (e) { console.error('Autosave failed', e); }   // flush: the bookshelf goes to IndexedDB at once (the app may be closing)
}

/** Add a logbook entry with a revertable snapshot. */
export function addLogEntry(content, extra = {}) {
  if (isEjected()) return null;   // no logbook is loaded: nothing is written (the callers carry on)
  snapshotSim();
  return saveManager.addEntry({ type: 'personal_log', content, timestamp: gameNowISO(), ...extra });
}

/** Saves only happen two ways: a logbook entry (the player's save point), and
 *  this exit save, which keeps the current moment if the app is closed or hidden.
 *  There is no timed autosave, so a bad decision stays a bad decision. */
export function startExitSave() {
  const onExit = () => { if (document.visibilityState === 'hidden' || document.hidden) checkpoint(); };
  document.addEventListener('visibilitychange', onExit);
  window.addEventListener('pagehide', () => checkpoint());
}

/** Call before any big jump in time (sleep) so the player can return to this moment. */
export function saveBeforeSleep() { checkpoint(); }

/** Start again from M.LOG-0001, then reload the game so everything starts clean. */
export function restartGame(kind = null) {   // kind: 'campaign' | 'freeplay'; none keeps the logbook's own
  frozen = true;
  if (!saveManager.getActiveLogbook()) { frozen = false; throw new Error('No active logbook'); }
  if (MISSION_SHELVED) kind = 'campaign';   // Mission mode is shelved (owner, 2026-12-16): a restart always goes back to Sea Trials, even from a Free Play save
  saveManager.restartFresh(kind).finally(() => location.reload());   // a fresh copy of the starting logbook, written before the page reloads
}
