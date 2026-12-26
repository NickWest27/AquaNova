// Commissioning: systems the player has not been shown yet stay offline ("not commissioned").
// The first missions look like sea trials but each one teaches a system and commissions it.
// A mission commissions a station with the action { "type": "unlock_station", "station": "aura" }.
// A new game plays with the stations locked (owner, 2026-12-02); saves from before that keep everything open. The developer switch in
// PED > Settings (or ?open=1) opens every station and room; ?locked=1 forces the locks on (tests). Automated tests play unlocked unless they ask.
// GATES_ON is the older, separate switch for features that need research first (synthetic vision, AURA orders): still ?locked=1 only.
import { gameState } from './persist.js';

export const GATES_ON = /[?&]locked=1/.test(location.search);
const DEV_KEY = 'aquaNova_devOpen';
export const devOpen = () => { if (/[?&]open=1/.test(location.search)) return true; try { return localStorage.getItem(DEV_KEY) === '1'; } catch (e) { return false; } };
export const setDevOpen = (on) => { try { if (on) localStorage.setItem(DEV_KEY, '1'); else localStorage.removeItem(DEV_KEY); } catch (e) { /* storage blocked: the switch just does not stick */ } };
/** Are the stations locked in this game? */
export const stationGates = () => GATES_ON || (!devOpen() && (!navigator.webdriver || /[?&]play=1/.test(location.search)) && gameState.getProperty('progress.gated') === true);   // ?play=1: tests play as a real player
/** A new game starts locked. */
export const startLocked = () => gameState.updateProperty('progress.gated', true);
// available from the first minute of play
export const ALWAYS = ['ped', 'crew', 'log', 'manual', 'main', 'shipmap'];   // shipmap: the hub's wall map   // main: the centre display's page (its tabs show what the desk shows)
// older missions name stations the long way
const ALIAS = { communications: 'comms', logbook: 'log', navigation: 'nav', systems: 'sys', 'science lab': 'lab' };
const norm = (n) => { const k = String(n).toLowerCase(); return ALIAS[k] || k; };
// shown when a station is tried too early
export const EXCUSES = {
  helm: 'The helm has not been commissioned yet. It opens once you reach the bridge.',
  nav: 'Navigation has not been commissioned yet. Finish your sea trials first.',
  sys: 'Systems monitoring has not been commissioned yet. It opens once you reach the bridge.',
  sensors: 'The sensor suite has not been commissioned yet. Finish your sea trials first.',
  comms: 'The communications console has not been commissioned yet. Use the communicator for now.',
  lab: 'The science lab has not been commissioned yet. The equipment is still in crates.',
  remora: 'Remora is still in its cradle and has not been commissioned yet.',
  aura: 'The AURA control link has not been commissioned yet. The drones are still being tested.',
  bay: 'The launch bay controls have not been commissioned yet.',
  eng: 'The engineering computer has not been commissioned yet. Chief Doyle signs it off in the trials area.',
  cruise: 'Super cruise has not been commissioned yet. UOA wants it tested in the trials area first.',
};
export const isCommissioned = (name) => !stationGates() || ALWAYS.includes(name) || (gameState.getProperty('progress.stationsUnlocked') || []).map(norm).includes(name);
/** Have the AURAs been signed off? Until then nobody speaks of them as ours (B-133). */
export const haveAuras = () => isCommissioned('aura');
const TOUR_STEPS = { log: 'open your logbook', ped: 'open your PED', walkway: 'step into the main corridor', bridge: 'go to the bridge' };
/** ARIA's reason a station is not ready. For the ship tour stations she names only the steps still left. */
export function excuse(name) {
  if ((name === 'helm' || name === 'sys') && !(gameState.getProperty('progress.stationsUnlocked') || []).map(norm).includes(name)) {
    const objs = (gameState.getProperty('mission.objectives') || []).filter((o) => o.missionId === 'shipTour');
    const left = objs.filter((o) => o.status !== 'completed').map((o) => TOUR_STEPS[String(o.id).replace(/^shipTour_/, '')]).filter(Boolean);
    const what = name === 'helm' ? 'The helm' : 'Systems monitoring';
    if (!objs.length) return `${what} has not been commissioned yet. Call me on the communicator first, ${'{captain}'}, and I will show you your quarters.`;
    if (left.length) return `${what} has not been commissioned yet. Still to do first: ${left.join(', ')}.`;
  }
  return EXCUSES[name] || 'That system has not been commissioned yet.';
}
