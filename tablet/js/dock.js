// Docking and undocking: a short scripted sequence, then the ship is held at the berth. Used by the Helm and the bridge.
import { sim } from './sim.js';
import { toast } from './util.js';
import { say } from './notify.js';
import { liveNav, checkpoint, gameState } from './persist.js';
import { line as crewLine } from './crewLines.js';
import { sfx } from './audio.js';
import { enemyDock } from './reputation.js';
import { yardWork, atDryDock } from './economy.js';

let busy = false, gen = 0;   // gen: a revert or an eject cancels a sequence under way (it would otherwise dock the restored ship)
export function cancelDock() { gen++; busy = false; pendingSplash = null; }
// No crew dialogue during the sequence (owner, 2026-11-29): the steps show as short ship notices on the bridge's overhead panel, with
// their sounds (sfx.js: clamps, shore power); when it is done ARIA says where we are. onChange may return a line to add to hers.
const notice = (text) => document.dispatchEvent(new CustomEvent('notice', { detail: { text } }));
const sequence = (steps, done) => {
  busy = true; let t = 0; const me = gen;
  for (const [at, snd, note] of steps) { setTimeout(() => { if (me !== gen) return; if (snd) sfx(snd); if (note) notice(note); }, at); t = Math.max(t, at); }
  setTimeout(() => { if (me !== gen) return; busy = false; done(); }, t + 1500);
};
const placeName = () => { const s = sim.s, p = s.at && s.at.type === 'dock' ? s.at : sim.dockPoi(); return (p && p.name) || 'the berth'; };

/** onChange runs after the ship docks or undocks (the Helm resets its throttle lever there); a text it returns is added to ARIA's line. */
// Leaving the dry dock before the yard has finished (owner, 2026-12-09): Chief Doyle says what would be left undone, and the Captain answers
// with Finish the dock work, Splash now (stops the work and boards, still docked) or Undock anyway (leaves the dock; orders in stations/crew.js).
let pendingSplash = null;
export const splashPending = () => !!pendingSplash && sim.s.docked;
export const splashTake = () => { const p = pendingSplash; pendingSplash = null; return p; };
/** "Splash now" (owner, B-060): stop all the yard's repair work and board the Aqua Nova. It never undocks: only the word Undock leaves the dock. The scene (app.js) takes the Captain from the dry dock to the launch bay. */
export function stopYardWork() {
  Object.assign(sim.s, { yardHull: false, yardDoors: false, yardSystems: false }); sim.touch();
  setTimeout(() => document.dispatchEvent(new CustomEvent('manny-splash')), 2500);
}
/** True (and Doyle asks) when the yard has work left; the caller then stops. onChange is kept for the undocking that follows. */
export function splashGate(onChange = () => {}) {
  const y = yardWork(); if (!sim.s.docked || !y.here || y.left <= 0) return false;
  pendingSplash = { onChange };
  say('engineering', `Captain, Manny Tavares says the yard has not finished. Leaving now would leave ${y.jobs.map((j) => j.name).join(', ')} outstanding. Do we finish the work, stop it and stay aboard, or undock anyway?`, 'mission', { key: 'splash', valid: () => splashPending(), choices: ['Finish the dock work', 'Splash now', 'Undock anyway'] });
  return true;
}
export function toggleDock(onChange = () => {}, splash = false) {
  const s = sim.s;
  if (busy) return;
  if (s.docked) {
    if (!splash && splashGate(onChange)) return;
    pendingSplash = null;
    const where = placeName();
    return sequence([[100, null, 'UNDOCKING'], [200, 'shorePower', 'SHORE POWER DISCONNECTED'], [1500, 'clampRelease', 'CLAMPS RELEASED'], [2600, null, 'CLEAR OF THE BERTH']], () => {
      s.docked = false; liveNav(); sim.emit('undocked', { where }); const more = onChange();
      say('aria', `We are clear of ${where}, {captain}. Lines are in and everyone is aboard.${typeof more === 'string' ? ' ' + more : ''}`);
    });
  }
  if (!sim.canDock()) { say('helm', s.at && s.at.type === 'dock' ? 'Slow to 1.5 knots and come to the surface to dock, Captain.' : 'We need to be at a dock first, Captain.', 'error'); return; }
  const where = placeName();
  sequence([[100, null, 'DOCKING'], [200, 'dockBump', 'ALONGSIDE'], [1200, 'dockClamps', 'CLAMPS LATCHED'], [4000, 'shorePower', 'SHORE POWER CONNECTED']], () => {
    s.docked = true; s.throttle = 0; s.speed = 0; liveNav(); checkpoint();
    const more = onChange();
    if (atDryDock()) {   // in the dry dock ARIA does not offer the yard quote: the Captain finds Manny for it (B-059); she says so the first time only
      const first = !gameState.getProperty('progress.mannyTold'); if (first) gameState.updateProperty('progress.mannyTold', true);
      say('aria', `${crewLine('dock.drydock', { where }, `We are docked at ${where} and in dry dock, {captain}. The crew have gone ashore.`)}${first ? ' ' + crewLine('dock.drydockFirst', {}, 'Manny Tavares, the yard foreman, will quote you for repairs or supplies, {captain}.') : ''}${typeof more === 'string' ? ' ' + more : ''}`);
    } else say('aria', `We are docked at ${where}, {captain}. Shore power is on and she is charging, and the away team is going ashore.${typeof more === 'string' ? ' ' + more : ''}`);
    // then the pier's supplies (economy.js): ARIA asks before she spends (owner, 2026-12-01: "docked first, then the Captain gives the go-ahead"). Never at an enemy's.
    if (!(s.at && enemyDock(s.at))) sim.emit('docked-resupply', { where });
  });
}
