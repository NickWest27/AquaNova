// Lesson flags, and "the Captain has looked at a page" (B-107, B-110): the same page is reached by several routes (a station, the bridge desk, the Main display), and every one of them counts.
import { gameState } from './persist.js';
import { isCommissioned } from './unlocks.js';

/** Saved, so a reload does not forget what the Captain has done. */
export const setFlag = (k) => { if (gameState.getProperty('tutorial.' + k) !== true) { gameState.updateProperty('tutorial.' + k, true); gameState.updateProperty('progress.flags', { ...(gameState.getProperty('progress.flags') || {}), [k]: true }); } };
/** page: 'sys' | 'snr' (any sonar page) | 'wtr' | 'esm' | ... */
export function pageShown(page) {
  if (page === 'sys' && gameState.getProperty('progress.faultPlanted')) setFlag('fault_sys');
  if (page === 'snr' && isCommissioned('sensors')) setFlag('seen_sonar');
  if (page === 'wtr') setFlag('opened_wtrfl');
  if (page === 'esm') setFlag('opened_esm');
}
