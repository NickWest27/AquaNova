// Which side the picture and the text go on in a dialogue (owner, 2026-12-13): a contact's picture stands on its own side (art.js pictureSide: random per contact, stable for the whole conversation, the
// picture mirrored for it where that is safe) and the text box and the answers go on the opposite side (art.js textSide), so a face is never under the words. One place for the markup, used by the
// communicator's dialogue screen and portrait rows (stations/crew.js) and the station briefing card (app.js). A crew picture with no chosen side keeps its place (art.js SCENE_BOX).
import { el } from './util.js';
import { PORTRAITS, pictureSide, textSide, scenePic, SCENE_BOX } from './art.js';

/** the side a small portrait stands on beside its text: 'left' or 'right' */
export const faceSideOf = (id) => pictureSide(id, PORTRAITS) || 'left';
/** the dialogue screen's box class: where the text box goes on the full picture */
export const sceneBoxClass = (id) => 'box-' + (pictureSide(id) ? textSide(id) : (SCENE_BOX[id] || 'right'));
/** a portrait row: the face and its text, the face on its own side */
export const faceRow = (id, face, node) => el('div', { class: 'comm-say face-' + faceSideOf(id) }, face, node);
/** the full-picture dialogue screen: the picture, and the text box (with the answers) on the empty side */
export const sceneScreen = (id, boxNode) => el('div', { class: 'rd ' + sceneBoxClass(id) }, scenePic(id), boxNode);
