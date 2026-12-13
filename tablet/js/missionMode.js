// "Mission" start (owner, 2026-12-13): a starting logbook (data/logbooks/MissionMode.json) whose `seed` opens the whole ship, puts the Aqua Nova in
// deep water and hands the first random mission to the generator. No story missions. The Campaign start has no seed.
// Applied once per new game: `progress.seedApplied` is saved with the logbook, so a reload does not start it again.
import { gameState, saveManager } from './persist.js';
import { sim } from './sim.js';
import { seafloor } from './seafloor.js';
import { setPlayer } from './player.js';
import { START_ROOMS } from './rooms.js';
import { dlog } from '../../utils/log.js';

const ALL_ROOMS = [...START_ROOMS, 'science', 'medbay', 'engineering'];
const setPath = (p, v) => gameState.updateProperty(p, v);
export const isMissionMode = () => gameState.getProperty('progress.mode') === 'mission';

/** First deep point from the seed's candidates (the sea floor at least minDepthM), or its fallback. Needs the sea floor data. */
export async function deepStart(start) {
  let ok = false; try { ok = await seafloor.load(); } catch (e) { ok = false; }
  if (ok) for (const [lat, lon] of start.candidates || []) { const d = seafloor.depthAt(lat, lon); if (d != null && d >= start.minDepthM) return { lat, lon, floor: d }; }
  const [lat, lon] = start.fallback || [37, -65]; return { lat, lon, floor: null };
}

/** Apply the active logbook's seed, once. Returns the seed when it was applied now (the caller then starts the generator), else null. */
export async function applyMissionSeed() {
  const lb = saveManager.getActiveLogbook(), seed = lb && lb.seed;
  if (!seed || gameState.getProperty('progress.seedApplied') === true) return null;
  setPath('progress.mode', seed.mode || 'mission'); setPath('progress.seedApplied', true);
  // the Captain signs in on the PED (intake.js, mission wording) and gives his own name; automated tests have no one to sign in, so they get the test name
  if (navigator.webdriver && !/[?&]intake=1/.test(location.search) && seed.testPlayer) setPlayer(seed.testPlayer.first, seed.testPlayer.surname);
  for (const [k, v] of Object.entries(seed.flags || {})) setPath(k, v);
  if (seed.crew === 'all') for (const id of Object.keys(gameState.getProperty('contacts.crew') || {})) gameState.unlockCrewMember(id);
  if (seed.rooms === 'all') setPath('progress.roomsOpen', ALL_ROOMS);
  if (seed.storyMissions === 'completed') {   // none of the canned missions may start or come back
    try { const idx = await (await fetch(new URL('../../data/missions/index.json', import.meta.url))).json(); setPath('mission.completedIds', (idx.missions || []).map((f) => f.replace(/\.json$/, ''))); } catch (e) { console.warn('mission index not read', e); }
  }
  // stations: `progress.gated` is only set by a Campaign start, so with no gate every station is open
  const st = seed.start, at = await deepStart(st), s = sim.s;
  Object.assign(s, { lat: at.lat, lon: at.lon, at: null, docked: false, speed: 0, throttle: 0, depth: st.depthM, targetDepth: st.depthM, heading: st.heading || 0, targetHeading: st.heading || 0 });
  sim.touch(); dlog(`Mission start at ${at.lat}, ${at.lon} (sea floor ${at.floor == null ? 'unknown' : Math.round(at.floor) + ' m'})`);
  return seed;
}
