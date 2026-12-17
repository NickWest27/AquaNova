// Campaigns are logbooks (docs/LOGBOOK_CAMPAIGNS.md). This is the API behind the Campaigns page in the Log station (UI builds the screens):
//   shelf()                the bookshelf, one row per logbook, for the list
//   previewFile(file)      read and check a file with no side effects, for the held "What is this?" screen
//   importFile(file)       put a checked file on the shelf (it is not played yet)
//   play(id)               switch to a logbook: its own saved game if it has one, else its beginning; the page reloads
//   startOver(id)          play a logbook again from M.LOG-0001
//   remove(id)             take one off the shelf (not the one being played, and never Sea Trials or Free Play)
//   eject()                put the logbook away; the ship stays as it is (the last known good state) until load()
//   load(id)               after eject(): the same logbook carries on as it was; another one starts at its latest entry (the page reloads)
// Every logbook keeps its own saves, flags, name (the sign-in is per logbook) and money. Only the player's settings follow the Captain.
import { saveManager, gameState, checkpoint, freezeSaves, thawSaves, leaveCarry, leaveRealign, anchorAway, snapshotSim, ejectedState, setEjected, isEjected } from './persist.js';
import { sim } from './sim.js';
import { syncNow } from './sync.js';
import { dlog } from '../../utils/log.js';

const PLAIN = 'That logbook is not on the shelf.';
const find = (id) => { const l = saveManager.bookshelf.find((b) => b.id === id); if (!l) throw new Error(PLAIN); return l; };
const snapOf = (l) => (l.checkpoint && l.checkpoint.gameSnapshot) || ((l.entries || []).slice(-1)[0] || {}).gameSnapshot || {};
const dayOf = (l) => { const c = snapOf(l).progress && snapOf(l).progress.gameClock; return typeof c === 'number' ? Math.floor(c / 86400) + 1 : null; };

/** One row per logbook: id, name, description, campaignId, entries, played (last checkpoint), day, captain, hasProgress, active. */
export function shelf() {
  return saveManager.bookshelf.map((l) => {
    const pl = snapOf(l).progress && snapOf(l).progress.player;
    return { id: l.id, name: l.name, description: l.description || '', campaignId: l.campaignId || null, kind: l.kind || 'campaign', entries: (l.entries || []).length,
      played: (l.checkpoint && l.checkpoint.timestamp) || null, day: dayOf(l), captain: pl && pl.surname ? `${pl.first || ''} ${pl.surname}`.trim() : null,
      hasProgress: !!l.checkpoint || (l.entries || []).length > 1, active: l.id === saveManager.activeLogbookId };
  });
}
export const previewFile = (file) => saveManager.previewLogbook(file);
/** Returns { id, name } of the logbook now on the shelf (a copy with a new id when the file's id was already there). */
export async function importFile(file) { const l = await saveManager.importLogbook(file); await saveManager.flush(); return { id: l.id, name: l.name }; }

// what happens before the page reloads into another logbook: the running game is saved into its own logbook, saving stops, the settings are left for the next boot
async function leave() {
  checkpoint();
  const keep = JSON.parse(JSON.stringify(gameState.getProperty('settings') || {}));
  freezeSaves(); leaveCarry(keep);
}
// after the switch: the shelf is written, the PED pointer moves (a few seconds at most), and the page starts the new logbook clean
async function arrive() {
  await saveManager.flush();
  try { await Promise.race([syncNow({ manual: true }), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* offline: the boot sync catches up */ }
  location.reload();
}

/** Play a logbook. Its own checkpoint comes back if it has one (a game in progress, or an exported progress point); a fresh copy starts at its beginning. */
export async function play(id) {
  find(id);
  if (id === saveManager.activeLogbookId) return false;
  await leave();
  await saveManager.mountLogbook(id);
  dlog(`campaigns: playing ${id}`);
  await arrive(); return true;
}

/** Play a logbook again from its first entry. The two logbooks that ship with the game get a fresh copy of their data (new texts); an imported one goes back to its own M.LOG-0001. */
export async function startOver(id) {
  const l = find(id), active = id === saveManager.activeLogbookId;
  if (!active) await leave(); else { freezeSaves(); }
  if (!active) await saveManager.mountLogbook(id);
  if (l.campaignId === 'sea-trials') await saveManager.restartFresh('campaign');
  else if (l.campaignId === 'free-play') await saveManager.restartFresh('freeplay');
  else saveManager.resetToStart();
  await arrive(); return true;
}

/** The two logbooks that come with the game: they are never removed. */
export const BASE = ['LB-SeaTrials-740816', 'LB-FreePlay-740816'];
export const isBase = (id) => BASE.includes(id);
export { isEjected };

/** Take a logbook off the shelf. Throws a plain sentence for the one being played and for the two that come with the game. The ejected one may go: the ship waits for another logbook. */
export async function remove(id) {
  find(id);
  if (isBase(id)) throw new Error('Sea Trials and Free Play come with the game and stay on the list.');
  const ej = ejectedState();
  if (ej && ej.id === id) {   // the logbook that was ejected: the pointer moves to another one (the first on the shelf), the ship's state stays
    saveManager.activeLogbookId = saveManager.bookshelf.find((b) => b.id !== id).id;
    setEjected({ ...ej, id: null });
  }
  saveManager.removeLogbook(id); await saveManager.flush(); return true;
}

/** Eject (owner, 2026-12-17): the logbook is put away and nothing more is saved into any logbook. The ship stays exactly as it is, kept as the last known good state. */
export function eject() {
  if (isEjected()) return false;
  snapshotSim();
  setEjected({ id: saveManager.activeLogbookId, snapshot: gameState.createSnapshot(), at: new Date().toISOString() });
  freezeSaves(); sim.held = true; sim.pause(); document.dispatchEvent(new CustomEvent('game-held'));   // time stands still while no logbook is loaded
  document.dispatchEvent(new CustomEvent('logbook-ejected'));
  return true;
}

/** Load a logbook after an eject. The same one: the game carries on as if nothing had happened. Another one: its latest entry, and the page reloads.
 *  Returns 'continued' or 'switched'. */
export async function load(id) {
  const ej = ejectedState(); if (!ej) throw new Error('A logbook is loaded already. Eject it first.');
  const l = find(id);
  if (id === ej.id) { const paused = Date.now() - Date.parse(ej.at || new Date().toISOString()); setEjected(null); thawSaves(); anchorAway(paused); sim.held = false; sim.start(); document.dispatchEvent(new CustomEvent('logbook-loaded')); return 'continued'; }
  const keep = JSON.parse(JSON.stringify(gameState.getProperty('settings') || {}));
  l.checkpoint = null;   // the latest entry, not an old exit save
  setEjected(null); freezeSaves(); leaveCarry(keep); leaveRealign();   // the ship that was put away is gone; the settings follow the Captain
  await saveManager.mountLogbook(id);
  dlog(`campaigns: loaded ${id}`);
  await arrive(); return 'switched';
}
