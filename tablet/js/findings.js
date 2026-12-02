// Filing a scan of a site (from the Sensors station or from an AURA). Shows in PED → Findings.
import { gameState } from './persist.js';
import { seafloor } from './seafloor.js';

export const findings = () => gameState.getProperty('mission.discoveries') || [];
export const scanned = (p) => findings().some((f) => f.id === `poi-${p.id}`);
// A passive scan listens and looks; it does not touch (owner, 2026-12-02). It files what was heard and seen as a list of observations.
// The active work is a survey (sonar pulses charting the floor, survey.js) and Remora (samples, drilling).
const SOUNDS = {
  reef: ['Biological noise all round: snapping shrimp and fish choruses', 'Soft, irregular echoes: living reef, not bare rock'],
  trench: ['A strong current over the canyon lip, carrying sediment noise', 'Long, late echoes from the walls: the floor drops away fast'],
  wreck: ['Hard, bright echoes: metal, not rock', 'Creaks and ticks from the wreck as the current works it'],
  site: ['Strong echoes from boulders and outcrops breaking up the sandy floor', 'Fish sounds near the rock; quiet over the sand'],
};
/** What a passive scan of a site observes: a few short lines. */
export function observe(p) {
  const fl = seafloor.ready ? seafloor.depthAt(p.lat, p.lon) : null, obs = [];
  if (fl != null) obs.push(`Sea floor at about ${Math.round(fl)} m; water near the floor about ${Math.max(1.5, 20 - Math.sqrt(fl) * 0.28).toFixed(1)} °C`);
  obs.push(...(SOUNDS[p.type] || ['Nothing unusual heard: the ordinary noise of the sea']));
  obs.push('Next: a survey to chart it in detail, and Remora to sample it');
  return obs;
}
/** Returns false if the site was already scanned. */
export function fileScan(p) {
  if (scanned(p)) return false;
  const obs = observe(p);
  gameState.updateProperty('mission.discoveries', [...findings(), { id: `poi-${p.id}`, name: p.name, description: `${p.text || `Scanned ${p.name}.`}\n\nObservations:\n${obs.map((o) => '- ' + o).join('\n')}`, obs, type: p.type, scannedAt: new Date().toISOString() }]);
  return true;
}
