// The `start` block of a logbook (docs/LOGBOOK_CAMPAIGNS.md, section 1): a small readable set of changes laid over the default state and the first entry's
// snapshot, applied once when a logbook is first played (`progress.startApplied` is saved with the state, so a reload never applies it twice).
// A logbook with no `start` block (Sea Trials as it is today) is not touched. The name is NOT here: the sign-in is per logbook (owner, 2026-12-16).
import { gameState, saveManager } from './persist.js';
import { sim } from './sim.js';
import { seafloor } from './seafloor.js';
import { startEconomy } from './economy.js';
import { loadReputation, setStandings } from './reputation.js';
import { START_ROOMS } from './rooms.js';
import { dlog } from '../../utils/log.js';

/** Meeting someone also switches off the first-time speech that goes with them (every "first visit" introduction found in app.js and crew.js):
 *  Dr. Patel's tour of the lab (labIntro) and her first-grants talk (grantTalk), Alex's sonar explanation at the first undock (sonarIntro). The crew's own
 *  first greeting is `progress.met.<id>`. Manny (the yard foreman) is a contact, not crew, and has his own first greeting. */
export const INTRO_FLAGS = { science: ['progress.labIntro', 'progress.grantTalk'], sensors: ['progress.sonarIntro'] };
export const ALL_ROOMS = [...START_ROOMS, 'science', 'medbay', 'engineering'];
export const ALL_STATIONS = ['helm', 'nav', 'sys', 'sensors', 'comms', 'lab', 'remora', 'aura', 'bay', 'eng', 'cruise'];
const set = (p, v) => gameState.updateProperty(p, v);
export const activeStart = () => { const l = saveManager.getActiveLogbook(); return (l && l.start) || null; };

/** First deep point from `candidates` (the sea floor at least minDepthM), else `fallback`. */
export async function deepPoint({ candidates = [], minDepthM = 3000, fallback = [37, -65] } = {}) {
  let ok = false; try { ok = await seafloor.load(); } catch (e) { ok = false; }
  if (ok) for (const [lat, lon] of candidates) { const d = seafloor.depthAt(lat, lon); if (d != null && d >= minDepthM) return { lat, lon, floor: d }; }
  return { lat: fallback[0], lon: fallback[1], floor: null };
}

/** Apply the active logbook's start block, once. Returns the block when it was applied now, else null. */
export async function applyStart() {
  const st = activeStart();
  if (!st || gameState.getProperty('progress.startApplied') === true) return null;
  set('progress.startApplied', true);
  if (st.money != null || st.supplies != null) startEconomy({ funds: st.money, supplies: st.supplies });
  if (st.standings) { try { await loadReputation(); } catch (e) { console.warn('reputation not loaded', e); } setStandings(st.standings); }
  const crew = Object.keys(gameState.getProperty('contacts.crew') || {}).filter((id) => id !== 'captain');
  const met = st.crewMet === 'all' ? crew : Array.isArray(st.crewMet) ? st.crewMet : [];
  if (st.crewMet === 'all') set('progress.met.yardForeman', true);
  for (const id of met) { gameState.unlockCrewMember(id); set(`progress.met.${id}`, true); for (const f of INTRO_FLAGS[id] || []) set(f, true); }
  if (st.rooms) set('progress.roomsOpen', st.rooms === 'all' ? ALL_ROOMS : st.rooms);
  if (st.stations === 'all') set('progress.gated', false);   // no gate at all
  else if (st.stations === 'gated') set('progress.gated', true);   // the campaign's own missions commission the stations (Sea Trials)
  else if (Array.isArray(st.stations)) { set('progress.gated', true); set('progress.stationsUnlocked', st.stations); }
  for (const [k, v] of Object.entries(st.flags || {})) set(k, v);
  if (typeof st.clock === 'number') { set('progress.gameClock', st.clock); sim.s.clock = st.clock; }
  const pl = st.place, s = sim.s;
  if (pl) {
    if (pl.at) { const p = (s.pois || []).find((q) => q.name === pl.at); if (p) { Object.assign(s, { lat: p.lat, lon: p.lon, at: p, docked: p.type === 'dock', speed: 0, throttle: 0 }); } }
    else { const at = await deepPoint(pl); Object.assign(s, { lat: at.lat, lon: at.lon, at: null, docked: false, speed: 0, throttle: 0 }); }
    if (pl.depthM != null) Object.assign(s, { depth: pl.depthM, targetDepth: pl.depthM });
    if (pl.heading != null) Object.assign(s, { heading: pl.heading, targetHeading: pl.heading });
    sim.touch();
  }
  if (st.scene) set('progress.startScene', st.scene);
  dlog(`Start block applied for ${(saveManager.getActiveLogbook() || {}).name}`);
  return st;
}
/** Where the first screen should be, once (the app opens it, then this is cleared). */
export function takeStartScene() { const sc = gameState.getProperty('progress.startScene'); if (sc) set('progress.startScene', null); return sc || null; }
