// Manny Tavares, the yard foreman (owner, 2026-12-14, B-054): a crew-style dialogue in the dry dock, no popups. The screen (UI) shows his greeting,
// then the orders from orders(); run(id) does one and gives his reply. His lines are in data/gen/phrases.json under crew.manny.
<<<<<<< HEAD
//   the first meeting offers only  "That's all"
//   orders:  'Get a quote'  |  "That's all"  |  'Splash now'   and, after a Splash now with work still under way:  'Splash anyway'  |  'Wait'
=======
//   orders:  'Get a quote'  |  "That's all"  |  'Splash now' (the yard's repairs stop and the Captain goes back to the launch bay, still docked; B-060)   and, after a Splash now with work still under way:  'Splash anyway'  |  'Wait'
>>>>>>> origin/tablet
import { sim } from './sim.js';
import { yardWork } from './economy.js';
import { openQuote } from './quote.js';
import { splashTake } from './dock.js';
import { line } from './crewLines.js';
import { gameState } from './persist.js';

let warned = false, first = false;   // first: this is the first meeting, so the only order is That's all (owner, 2026-12-19, B-063)
const phase = () => gameState.getProperty('progress.opening') || null;   // the Sea Trials opening: 'ask' (he asks the Captain to sign in), 'greet' (the first meeting follows the sign-in), then none
export const startOpening = () => gameState.updateProperty('progress.opening', 'ask');   // his warning is up: the Captain answers Splash anyway or Wait
const eta = (sec) => { const m = Math.max(1, Math.round(sec / 60)); return m >= 90 ? `${Math.round(m / 6) / 10} hours` : `${m} minutes`; };
const jobsText = (y) => y.jobs.map((j) => j.name).join(', ');

/** What he says when the dialogue opens. */
export function greeting() {
  warned = false; first = false;
  if (phase() === 'ask') return line('opening.drydock.ask', {}, 'Captain, Manny Tavares, yard foreman. The Admiral\'s office needs you to sign in.');
  if (!gameState.getProperty('progress.met.yardForeman')) { first = true; gameState.updateProperty('progress.opening', null); gameState.updateProperty('progress.met.yardForeman', true); return line('opening.drydock.mannyFirst', {}, 'Tavares, yard foreman. Welcome to my dry dock, Captain.'); }   // the first meeting, once (Sea Trials opens here)
  const y = yardWork(), hurt = sim.s.hull < 99.5;
  if (y.here && y.left > 0) return line('manny.greet.work', { jobs: jobsText(y), left: eta(y.left) }, 'Tavares. What do you need, Captain?');
  return line(hurt ? 'manny.greet.hurt' : 'manny.greet.idle', {}, 'Tavares. What do you need, Captain?');
}
/** The orders on offer now, in menu order. */
export const orders = () => (phase() === 'ask' ? ['Sign in'] : first ? ["That's all"] : warned ? ['Splash anyway', 'Wait'] : ['Get a quote', "That's all", 'Splash now']);
/** Do one order. Returns { text, done } (done: the dialogue closes) or { ok: false, text } when it cannot be done. */
export function run(id) {
  if (!orders().includes(id)) return { ok: false, text: line('manny.none', {}, 'I cannot do that from here, Captain.') };
  if (id === 'Sign in') { gameState.updateProperty('progress.opening', 'greet'); document.dispatchEvent(new CustomEvent('manny-signin')); return { ok: true, done: true, text: line('opening.drydock.askDone', {}, 'Right this way, Captain.') }; }
  const y = yardWork();
  if (id === 'Get a quote') {
    const ok = openQuote({ where: (sim.dockPoi() || {}).name || 'the yard', kind: 'ship' });
    return { ok, text: line(ok ? 'manny.quote' : 'manny.noQuote', {}, ok ? 'Here is what I have, Captain.' : 'Nothing to quote you today, Captain.') };
  }
  if (id === "That's all") { first = false; return { ok: true, done: true, text: line('manny.thatsAll', {}, 'Right you are, Captain.') }; }
  if (id === 'Wait') { warned = false; return { ok: true, text: line('manny.wait', {}, 'Good. I will have her done.') }; }
  if (id === 'Splash now' && !gameState.getProperty('progress.met.security')) return { ok: false, text: line('opening.drydock.splashRefused', {}, 'Not yet, Captain. Your crew are not aboard.') };   // the crew are not aboard until Washington has met him
  if (id === 'Splash now' && y.here && y.left > 0) { warned = true; return { ok: true, text: line('manny.splashWarn', { jobs: jobsText(y) }, 'Captain, the work is not done. Your call.') }; }
  // Splash now with nothing outstanding, or Splash anyway: the lines come off
  // B-060 (owner): Splash now stops all the yard's repair work and takes the Captain back to the launch bay; the ship stays docked. Marcus's Undock order is what gets her underway.
  splashTake(); warned = false;
  Object.assign(sim.s, { yardHull: false, yardDoors: false, yardSystems: false }); sim.touch();
  setTimeout(() => document.dispatchEvent(new CustomEvent('manny-splash')), 2500);
  return { ok: true, done: true, text: line(id === 'Splash anyway' ? 'manny.splashAnyway' : 'manny.splashClear', {}, 'Lines coming off, Captain.') };
}
