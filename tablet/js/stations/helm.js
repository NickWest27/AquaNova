import { sim } from '../sim.js';
import { createHelmDisplay } from '../helmDisplay.js';
import { createHelmKeys } from '../helmKeys.js';
import { el } from '../util.js';

// The Helm station (owner, 2026-11-30): the big ship-control panel (helmDisplay.js) and, below it, the same ten keys as the bridge desk's
// HLM page (helmKeys.js), laid out PORT STBD STOP FAST UP / SRFC NOE CRUISE SLOW DN. LNAV and NOE are also tappable on the panel itself;
// tap its compass card to order a heading. Docking and exact depths are spoken orders to Marcus.
export function mount(body) {
  body.classList.add('helm-st');
  const panel = createHelmDisplay({ onHeading: (h) => { sim.setHeading(h); sim.cancelCourse(); } });
  const keys = createHelmKeys((text, onclick, cls = '') => el('button', { class: `btn helm-key ${cls}`, text, onclick }));
  // the owner's layout (2026-12-01): PORT STBD STOP FAST UP / SRFC NOE CRUISE SLOW DN
  const [port, stbd, stop, slow, fast] = keys.c, [up, dn, srfc, noe, cruise] = keys.v;
  body.append(el('div', { class: 'helm-panel' }, panel.m), el('div', { class: 'helm-keys' }, el('div', { class: 'helm-keyrow' }, port, stbd, stop, fast, up), el('div', { class: 'helm-keyrow' }, srfc, noe, cruise, slow, dn)));
  function update() { panel.update(); keys.paint(); body.classList.toggle('docked-st', !!sim.s.docked); }
  requestAnimationFrame(update);
  return { update, destroy() {} };
}
