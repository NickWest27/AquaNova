// Sensors station: two pages. SONAR (the passive sonar display, the same as the bridge's SNR page: contacts, sweep, scan, and Scan site when the
// ship is at a site) and AURAs (the autonomous remote sensors: launch, orders, investigate; tap a site on their chart to select it).
// The old "Sites and scans" page was removed on 2026-11-25 (owner): its information is on these two pages.
import { tell } from '../notify.js';
import { el } from '../util.js';
import { mountAuraPanel } from './aura.js';
import { isCommissioned, EXCUSES } from '../unlocks.js';
import { mountPxPage } from '../pxPage.js';
import { mountEsm } from '../esmView.js';

export function mount(body) {
  body.style.flexDirection = 'column';
  const pageB = el('div', { style: 'display:flex;flex-direction:column;flex:1;min-height:0;gap:0.6rem' });   // AURAs
  const pageS = el('div', { style: 'display:flex;flex-direction:column;flex:1;min-height:0;gap:0.5rem' });   // the main page: SONAR, the same passive sonar display as the bridge
  const pageE = el('div');   // ESM: radio emitters (owner, 2026-12-05)
  let snrPage = null, panel = null, esm = null, tab = 'snr';
  const tabs = el('div', { class: 'tabs' });
  const go = (t) => {
    if (t === 'auras' && !isCommissioned('aura')) { tell('sensors', EXCUSES.aura, 'error'); return; }
    tab = t; if (t === 'auras' && !panel) panel = mountAuraPanel(pageB);
    if (t === 'snr' && !snrPage) snrPage = mountPxPage(pageS, 'snr', { title: 'SONAR' });   // the Main display's SNR page (owner, 2026-12-08: one layout everywhere)
    if (t === 'esm' && !esm) esm = mountEsm(pageE);
    tabs.replaceChildren(...[['snr', 'SONAR'], ['auras', 'AURAs'], ['esm', 'ESM']].map(([id, label]) => el('button', { class: 'btn chip' + (tab === id ? ' on' : ''), text: label, onclick: () => go(id) })));
    pageS.hidden = tab !== 'snr'; pageB.hidden = tab !== 'auras'; pageE.hidden = tab !== 'esm'; update();
  };
  body.append(tabs, pageS, pageB, pageE); pageB.hidden = true; pageE.hidden = true;
  function update() {
    if (tab === 'snr') { if (snrPage) snrPage.update(); return; }
    if (tab === 'esm') { if (esm) esm.update(); return; }
    if (panel) panel.update();
  }
  go('snr');
  return { update, destroy() { if (panel) panel.destroy(); if (snrPage) snrPage.destroy(); } };
}
