// The mission debrief send path (owner, B-025: "after a mission is completed there should be an option to send a mission debrief"). The Comms page shows a DEBRIEF key while one is due.
// Contract with the story session (it writes the text and decides when one is due):
//   gameState 'mission.debriefDue'  [{ id, name }]  set when a mission is completed and its debrief is not sent yet (the story session fills it);
//   missionManager.debrief(id)      optional: returns { subject, text } for the debrief of mission `id` (until it exists the default below is sent).
import { gameState } from './persist.js';
import { sim } from './sim.js';
import { logSent } from './transfer.js';
import { canTransmit } from './commsModel.js';
import missionManager from '../../game/systems/missionManager.js';

export const debriefsDue = () => gameState.getProperty('mission.debriefDue') || [];
/** Send the debrief of mission `id` (the first one due when omitted) over the active link. Returns { ok, why }: why 'none' (nothing due) or 'link'. */
export function sendDebrief(id = null, { link = canTransmit().ok } = {}) {
  const due = debriefsDue(), d = id ? due.find((q) => q.id === id) : due[0];
  if (!d) return { ok: false, why: 'none' };
  if (!link) return { ok: false, why: 'link' };
  const body = missionManager.debrief ? missionManager.debrief(d.id) : null;
  logSent(body && body.subject ? body.subject : `Debrief: ${d.name}`, body && body.text ? body.text : `Mission complete: ${d.name}. Debrief of the mission follows from the Captain's log.`);
  gameState.updateProperty('mission.debriefDue', due.filter((q) => q.id !== d.id));
  sim.touch();
  return { ok: true, id: d.id, name: d.name };
}
