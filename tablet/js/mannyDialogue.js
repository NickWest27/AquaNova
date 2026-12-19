// Manny Tavares, the yard foreman: the dry dock dialogue screen (owner, 2026-12-14, B-054). Logic and lines are Story's (manny.js: greeting(), orders(), run(id));
// this builds it like every crew dialogue (the scene picture, the text box on the side opposite the picture, the portrait row from dialogueSide.js, the orders as lines). In the room, no popup.
import { el } from './util.js';
import { sceneScreen } from './dialogueSide.js';
import { greeting, orders, run } from './manny.js';
import { quoteOpen } from './quote.js';

/** The dialogue element (hidden to start); .open() shows it with his greeting. */
export function mannyDialogue() {
  const reply = el('p'), kids = el('div', { class: 'comm-chips' });
  const box = el('div', { class: 'rd-box comm-page' }, el('div', { class: 'rd-name', text: 'MANNY TAVARES' }),
    el('div', { class: 'comm-reply' }, reply), kids);   // no portrait row: the scene picture is his face (as every crew dialogue on the full picture)
  const root = el('div', { class: 'dd-dialogue', hidden: true }, sceneScreen('yardForeman', box));
  let timer = 0;
  root.addEventListener('click', (e) => { if (e.target.isConnected && !e.target.closest('.rd-box')) {   /* a tapped button replaced by his reply is detached: that was a tap inside the box */ clearTimeout(timer); root.hidden = true; } });   // a tap outside the box ends his dialogue (owner, B-063), as on the communicator
  const menu = (text) => { reply.textContent = text; kids.replaceChildren(...orders().map((t) => el('button', { class: 'comm-line chip', text: t, 'data-order': t, onclick: () => pick(t) }))); };
  function pick(t) {
    const r = run(t);
    if (r.done) { reply.textContent = r.text; kids.replaceChildren(); timer = setTimeout(() => { root.hidden = true; }, 2200); return; }
    if (t === 'Get a quote' && r.ok && quoteOpen()) { root.hidden = true; return; }   // the quote pad is up: his words wait behind it
    menu(r.text);
  }
  root.open = () => { clearTimeout(timer); menu(greeting()); root.hidden = false; };
  return root;
}
