// Lesson flags, and "the Captain has looked at a page" (B-107, B-110, B-122): a page counts once it has been in front of the Captain for a few seconds, by whatever route (a station, the bridge desk, the Main display).
import { gameState } from './persist.js';
import { isCommissioned } from './unlocks.js';

/** Saved, so a reload does not forget what the Captain has done. */
export const setFlag = (k) => { if (gameState.getProperty('tutorial.' + k) !== true) { gameState.updateProperty('tutorial.' + k, true); gameState.updateProperty('progress.flags', { ...(gameState.getProperty('progress.flags') || {}), [k]: true }); } };
/** The tab each tabbed station shows now (the stations tell us). */
export const tabOf = {};
export const showing = (station, tab) => { tabOf[station] = tab; };
/** An Act 1 lesson is waiting on the Captain: ARIA does not suggest rest or the next thing meanwhile (B-115, B-117). */
export const LESSONS = ['helmLesson', 'listening', 'commsLesson', 'plant'];
export const lessonOn = () => (gameState.getProperty('mission.objectives') || []).some((o) => LESSONS.includes(o.missionId) && o.status !== 'completed');

/** page: 'sys' | 'hlm' | 'snr' | 'esm' | 'eng' | ... */
export function pageSeen(page) {
  if (page === 'sys' && gameState.getProperty('progress.faultPlanted')) setFlag('fault_sys');
  if (page === 'eng' && gameState.getProperty('progress.faultPlanted')) setFlag('fault_eng');
  if (page === 'hlm' && isCommissioned('helm')) setFlag('seen_helm');
  if (page === 'snr' && isCommissioned('sensors')) setFlag('seen_sonar');
  if (page === 'esm') setFlag('opened_esm');
  if (page === 'comms' && isCommissioned('comms')) setFlag('seen_comms');
}
/** One look, about once a second: the page in front of the Captain (null: none). */
export const DWELL = 3;
let last = null, n = 0;
export function look(page) {
  if (page !== last) { last = page; n = 0; }
  if (page && ++n >= DWELL) pageSeen(page);
}
