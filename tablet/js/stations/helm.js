import { sim } from '../sim.js';
import { mountPxPage } from '../pxPage.js';

// The Helm station: the Main display's HLM page (pxMain.js), the same instruments and the same ten keys (PORT STBD STOP FAST UP / SRFC NOE
// CRUISE SLOW DN), filling the picture with HELM in place of the tabs (owner, 2026-12-08: one layout everywhere, HD by default).
// LNAV and NOE are tappable on the page; tap the compass bezel to order a heading. Docking and exact depths are spoken orders to Marcus.
export function mount(body) {
  body.classList.add('eng-px', 'helm-st');
  const page = mountPxPage(body, 'hlm', { page: true, title: 'HELM' });
  function update() { page.update(); body.classList.toggle('docked-st', !!sim.s.docked); }
  return { update, destroy() { page.destroy(); } };
}
