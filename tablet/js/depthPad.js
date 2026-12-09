// The depth keypad, in the communicator (owner, 2026-12-05: no popups). crew.js shows these as a page of tappable lines.
import { sim } from './sim.js';

export const MAX_DEPTH = 6000;
export const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
/** The text after a key press: digits up to 4 characters and MAX_DEPTH, C clears, ⌫ deletes one. */
export function pressKey(txt, k) {
  if (k === '⌫') return txt.slice(0, -1);
  if (k === 'C') return '';
  return (txt + k).length <= 4 && Number(txt + k) <= MAX_DEPTH ? String(Number(txt + k)) : txt;
}
/** What the readout says for the typed depth. */
export function depthNote(txt) {
  const safe = sim.deepest(), v = Number(txt || 0);
  return safe != null && v > safe ? `Only ${safe} m is safe here. The ship holds ${safe} m and goes deeper when the floor drops away.` : safe != null ? `Safe to ${safe} m here. Maximum ${MAX_DEPTH} m.` : `Maximum ${MAX_DEPTH} m.`;
}
