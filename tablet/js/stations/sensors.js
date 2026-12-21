// Sensors station (Alex Torres): three pages in one 320 x 240 picture (owner, 2026-12-08: one layout everywhere), the tabs drawn on it:
// SONAR (the passive sonar display, the same as the bridge's SNR page: contacts, sweep, scan, and Scan site when the ship is at a site),
// AURA (the autonomous remote sensors: launch, orders, investigate; tap a site on their chart to select it) and ESM (radio emitters).
// The old "Sites and scans" page was removed on 2026-11-25 (owner): its information is on these pages.
import { tell } from '../notify.js';
import { isCommissioned, EXCUSES } from '../unlocks.js';
import { mountPxPage } from '../pxPage.js';
import { SENS_TABS } from '../pxMain.js';
import { gameState } from '../persist.js';
// lesson flags (Listening): the waterfall and the ESM page have been opened. Saved, like app.js flag().
const seen = (k) => { if (gameState.getProperty('tutorial.' + k) !== true) { gameState.updateProperty('tutorial.' + k, true); gameState.updateProperty('progress.flags', { ...(gameState.getProperty('progress.flags') || {}), [k]: true }); } };

export function mount(body) {
  body.classList.add('eng-px', 'helm-st');
  let tab = 'snr', page = null;
  const go = (t) => {
    if (t === 'aur' && !isCommissioned('aura')) { tell('sensors', EXCUSES.aura, 'error'); return; }
    tab = t; page.setTab(t);
    if (t === 'wtr') seen('opened_wtrfl');
    if (t === 'esm') seen('opened_esm');
  };
  page = mountPxPage(body, 'snr', { page: true, tabs: SENS_TABS, go });
  return { update() { page.update(); }, destroy() { page.destroy(); } };
}
