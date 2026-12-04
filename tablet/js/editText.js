// Dialogue rewrite tool (owner, 2026-12-04). A developer toggle in the PED puts a pencil on a crew reply. The owner rewrites the line with the iPad keyboard.
// The browser cannot change the game's source files, so two things happen: (1) the new wording shows at once on this device (a saved override, matched on
// the original text), and (2) a note goes into the Bug notes ("REWRITE ..."), so "Copy all" carries it to Claude, who puts it into the code.
import { clockText } from './sim.js';
const ON_KEY = 'aquaNova_editText', MAP_KEY = 'aquaNova_textOverrides', BUG_KEY = 'aquaNova_bugnotes';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };
let build = '…';
try { if (window.caches) caches.keys().then((k) => { const v = k.find((n) => n.startsWith('aquanova-')); build = v ? v.slice(9) : 'not saved offline'; }); } catch (e) { /* ignore */ }

export const editOn = () => read(ON_KEY, false) === true;
export const setEditOn = (v) => write(ON_KEY, !!v);
/** The text to show: the owner's rewrite when there is one. */
// Keyed on the speaker as well as the sentence, so a rewrite of Marcus's "Aye, Captain." leaves everyone else's alone.
const keyOf = (who, text) => `${who}|${text}`;
export const rewrite = (text, who = '') => { const m = read(MAP_KEY, {}), k = keyOf(who, text); return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : text; };
export const clearRewrites = () => write(MAP_KEY, {});
export const rewriteCount = () => Object.keys(read(MAP_KEY, {})).length;
/** Keep a rewrite: show it from now on, and add a bug note Claude can act on. who: the speaker; where: the place. */
export function saveRewrite(original, text, who, where) {
  const m = read(MAP_KEY, {}), v = text.trim(), k = keyOf(who, original); if (!v || v === original) { delete m[k]; write(MAP_KEY, m); return; }
  m[k] = v; write(MAP_KEY, m);
  write(BUG_KEY, [...read(BUG_KEY, []), { id: Date.now(), clock: clockText(), where, build, text: `REWRITE (${who}). Change this line:\n"${original}"\nto:\n"${v}"` }]);
}
