// Docking and undocking: a short scripted sequence, then the ship is held at the berth. Used by the Helm and the bridge.
import { sim } from './sim.js';
import { toast } from './util.js';
import { say } from './notify.js';
import { liveNav, checkpoint } from './persist.js';
import { sfx } from './audio.js';
import { enemyDock } from './reputation.js';

let busy = false;
// No crew dialogue during the sequence (owner, 2026-11-29): the steps show as short ship notices on the bridge's overhead panel, with
// their sounds (sfx.js: clamps, shore power); when it is done ARIA says where we are. onChange may return a line to add to hers.
const notice = (text) => document.dispatchEvent(new CustomEvent('notice', { detail: { text } }));
const sequence = (steps, done) => {
  busy = true; let t = 0;
  for (const [at, snd, note] of steps) { setTimeout(() => { if (snd) sfx(snd); if (note) notice(note); }, at); t = Math.max(t, at); }
  setTimeout(() => { busy = false; done(); }, t + 1500);
};
const placeName = () => { const s = sim.s, p = s.at && s.at.type === 'dock' ? s.at : sim.dockPoi(); return (p && p.name) || 'the berth'; };

/** onChange runs after the ship docks or undocks (the Helm resets its throttle lever there); a text it returns is added to ARIA's line. */
export function toggleDock(onChange = () => {}) {
  const s = sim.s;
  if (busy) return;
  if (s.docked) {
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
    if (!(s.at && enemyDock(s.at))) sim.emit('docked-resupply', { where });   // the pier sells supplies (economy.js); never an enemy's   // resupply at the pier: an autosave, written to the database at once (owner, 2026-11-29)
    const more = onChange();
    say('aria', `We are docked at ${where}, {captain}. Shore power is on and she is charging. I will start the resupply, and the away team is going ashore.${typeof more === 'string' ? ' ' + more : ''}`);
  });
}
