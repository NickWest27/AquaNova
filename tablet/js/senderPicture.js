// The sender's picture in Comms (owner, 2026-12-13: "make communications include a tight head and shoulders picture of their sender"). A small tight head-and-shoulders picture of who a message is from,
// where the sender is shown: in the open letter (in the sender's seal) and at the right end of the message list. art.js `tightPicture(contactId)` (Assets) gives the picture: a tight crop, or null when a
// contact has no portrait yet; until it exists, and for a sender with none, there is no picture and the layout simply has none (the seal stays, the row has nothing at its end). Portraits are never flipped.
import * as ART from './art.js';

export const hook = { fn: null };   // tests: a function (contactId) -> an image, in place of art.js tightPicture
const SENDERS = [   // what a message's `from` says -> the contact's id (data/contacts.json, the crew)
  [/okafor|uoa operations/i, 'operationsDirector'], [/mitchell|harbou?r master/i, 'harbormaster'], [/nantucket/i, 'nantucket'], [/webb|u\.o\.a\. research/i, 'researchCoordinator'], [/tavares|manny/i, 'yardForeman'], [/rescue co-?ordination/i, 'rescueCoordinator'],
  [/fisheries/i, 'fisheries'], [/concord/i, 'concordNavy'], [/gannet/i, 'rv-gannet'],
  [/marguerite/i, 'fv-marguerite'], [/atlantic freight/i, 'freight'], [/deepcut/i, 'deepcut'], [/abyssal/i, 'abyssal'], [/meridian/i, 'meridian'], [/black tide/i, 'blacktide'],
  [/\baria\b/i, 'executiveOfficer'], [/marcus|chen/i, 'helm'], [/doyle/i, 'engineering'], [/alex|torres/i, 'sensors'], [/nicole|brooks/i, 'communications'], [/patel/i, 'science'], [/washington/i, 'security'],
];
export const senderId = (from) => { const t = String(from || ''); const hit = SENDERS.find(([re]) => re.test(t)); return hit ? hit[1] : null; };
const loaded = new Map();
/** an image ready to draw for the sender, or null (no contact, no picture yet, or it has not loaded) */
export function senderImage(from) {
  const id = senderId(from), fn = hook.fn || ART.tightPicture;
  if (!id || typeof fn !== 'function') return null;
  let img; try { img = fn(id); } catch (e) { return null; }
  return ready(img);
}
/** the face on the radio head for a station: a traffic ship goes by her kind (art.js radioFace), anyone else by name */
export function radioImage(station, name) {
  return station && station.vessel ? ready(ART.radioFace(station.vessel)) : senderImage(name);
}
function ready(img) {
  if (!img) return null;
  if (typeof img === 'string') { let i = loaded.get(img); if (!i) { i = new Image(); i.src = img; loaded.set(img, i); } img = i; }
  return img.complete && img.naturalWidth ? img : null;
}
/** draw it to fill the box x, y, w, h (cover: the centre of the picture, nothing stretched) */
export function drawSender(scr, img, x, y, w, h) {
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), sw = w / k, sh = h / k, g = scr.g;
  g.save(); g.imageSmoothingEnabled = !!scr.hd; g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h); g.restore();
}
