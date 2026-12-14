// Manny Tavares, the yard foreman: the dry dock dialogue (owner, 2026-12-14, B-054). It is built like every crew dialogue (the scene picture, the text box on the
// side opposite the picture, the portrait row from dialogueSide.js, answers as a list of lines) and sits in the room: no popup.
// STORY writes his words: edit MANNY below (strings, or functions that return a string). The ORDERS ids are the answers the Captain can give.
import { el } from './util.js';
import { portrait } from './art.js';
import { faceRow, sceneScreen } from './dialogueSide.js';

/** the order ids (shared with Story) */
export const ORDERS = { quote: 'Get a quote', done: "That's all", splash: 'Splash now', finish: 'Finish the dock work' };
/** what Manny says */
export const MANNY = {
  greet: ['"A patch is not a repair."', '"Nothing to quote you today. Mind the sparks."', '"We\'ll set her right."', '"Every weld gets my anchor before she goes back in."'],
  working: (left) => `"We're on her now, Captain. About ${left} left on the work. Anything else you need?"`,
  noQuote: 'Nothing to quote you today, Captain. The yard is square with you.',
  quote: '"Here is what she needs. Take what you like, leave the rest."',
  warn: (jobs, left) => `"Hold on, Captain. We're not done: ${jobs} still outstanding, about ${left}. Splash her now and I put a patch on it and she goes back in half-finished. Your call."`,
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hm = (s) => (s >= 3600 ? `${Math.round(s / 3600)} h` : `${Math.max(1, Math.round(s / 60))} min`);

/** The dialogue element (hidden to start). h: { yard() -> { jobs: [{name}], left }, quote() -> bool, splash(), close() } */
export function mannyDialogue(h) {
  const reply = el('p'), kids = el('div', { class: 'comm-chips' });
  const line = (text, fn) => el('button', { class: 'comm-line chip', text, 'data-order': text, onclick: fn });
  const box = el('div', { class: 'rd-box comm-page' }, el('div', { class: 'rd-name', text: 'MANNY TAVARES · YARD FOREMAN' }),
    faceRow('yardForeman', portrait('yardForeman', 'comm-face'), el('div', { class: 'comm-reply' }, reply)), kids);
  const root = el('div', { class: 'dd-dialogue', hidden: true }, sceneScreen('yardForeman', box));
  const show = (text, orders) => { reply.textContent = text; kids.replaceChildren(...orders.map(([t, fn]) => line(t, fn))); };
  const hide = () => { root.hidden = true; h.close && h.close(); };
  const menu = (text) => show(text, [[ORDERS.quote, quote], [ORDERS.done, done], [ORDERS.splash, splash]]);
  function quote() { if (!h.quote()) { menu(MANNY.noQuote); return; } root.hidden = true; }
  function done() { hide(); }
  function splash() {
    const y = h.yard();
    if (y.left > 0) { show(MANNY.warn(y.jobs.map((j) => j.name).join(', '), hm(y.left)), [[ORDERS.finish, () => { hide(); }], [ORDERS.splash, go]]); return; }
    go(true);
  }
  function go(clean) { hide(); h.splash(); }
  root.open = () => { const y = h.yard(); root.hidden = false; menu(y.left > 0 ? MANNY.working(hm(y.left)) : pick(MANNY.greet)); };
  root.say = (t) => { menu(t); root.hidden = false; };
  return root;
}
