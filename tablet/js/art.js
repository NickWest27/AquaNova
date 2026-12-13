// Room pictures and the Display > Pictures setting.
// "original" uses the pictures as the owner handed them over (smooth, any size); "retro" uses the 320x240 palette-snapped copies in hard pixels.
// Every tap area and sign is placed in stage pixels, so swapping a picture never moves them: the picture is always stretched to the same box.
import { el } from './util.js';

const KEY = 'aquaNova_pictures';
export const ART = {
  // bridge: the owner's 1448x1086 picture, cut to the art (1448x992) with real transparent holes; bridge.png is the 320x240 pixel frame
  bridge: { original: { src: 'retro/assets/bridge_original.png', smooth: true }, retro: { src: 'retro/assets/bridge.png', smooth: false } },
  // the overhead light bars in red, shown over the bridge during general alarm (tools/alarm_lights.py; owner, 2026-12-01)
  bridgeAlarm: { original: { src: 'retro/assets/bridge_alarm_original.png', smooth: true }, retro: { src: 'retro/assets/bridge_alarm.png', smooth: false } },
  // each room: the owner's original (smooth) and the 320x240 palette copy made by tools/snap_picture.py
  // rooms with a screen or window cut out of the frame (tools/cut_windows.py, 2026-12-13) load a WebP with alpha; the others a JPEG
  ...Object.fromEntries(['walkway', 'walkway2', 'quarters', 'science', 'launchbay', 'medbay', 'engineering', 'drydock'].map((n) => [n, { original: { src: `retro/assets/${n}_original.${n === 'drydock' ? 'jpg' : 'webp'}`, smooth: true }, retro: { src: `retro/assets/${n}.png`, smooth: false } }])),
};

export const getQuality = () => { try { return localStorage.getItem(KEY) === 'retro' ? 'retro' : 'original'; } catch (e) { return 'original'; } };
export function setQuality(q) {
  try { localStorage.setItem(KEY, q === 'retro' ? 'retro' : 'original'); } catch (e) { /* storage may be unavailable: the choice then lasts until reload */ }
  window.dispatchEvent(new Event('art-change'));
}

// Display > Consoles (owner, 2026-12-06): the console pages a tap on a console opens, in HD (the default) or retro (native 320 x 240 pixel
// screens in the 64-colour palette). Every console is to get a retro version; until it has one it shows HD in both. Consoles that exist only
// as pixel screens so far (no HD version yet) show retro in both.
const CONSOLE_KEY = 'aquaNova_consoles_dev';   // a new key (2026-12-08): HD is the standard again, so an old 'retro' choice does not carry over
export const RETRO_READY = ['bay', 'main', 'eng', 'shipmap'];                // consoles with both versions (the launch bay's port diagram)
export const RETRO_ONLY = [];      // pixel screens with no HD version yet
export const getConsoles = () => { try { return localStorage.getItem(CONSOLE_KEY) === 'retro' ? 'retro' : 'hd'; } catch (e) { return 'hd'; } };
export function setConsoles(v) {
  try { localStorage.setItem(CONSOLE_KEY, v === 'retro' ? 'retro' : 'hd'); } catch (e) { /* the choice then lasts until reload */ }
  window.dispatchEvent(new Event('console-change'));
}
/** whether a console shows its retro version now */
export const retroConsole = (name) => RETRO_ONLY.includes(name) || (getConsoles() === 'retro' && RETRO_READY.includes(name));

// Display > Monitor bezel (owner, 2026-12-07): a pixel-art monitor case in the space round a console's pixel screen (pxFit.js). Off by default.
const BEZEL_KEY = 'aquaNova_bezel';
export const getBezel = () => { try { return localStorage.getItem(BEZEL_KEY) === 'on'; } catch (e) { return false; } };
export function setBezel(on) {
  try { localStorage.setItem(BEZEL_KEY, on ? 'on' : 'off'); } catch (e) { /* the choice then lasts until reload */ }
  window.dispatchEvent(new Event('bezel-change'));
}

// Display > Screen (owner, 2026-11-30): "original" keeps the picture's shape with black bars at the sides; "full" stretches the rooms to fill the screen.
// Station pages, the PED and the communicator keep their 4:3 shape either way (stretched text is hard to read).
const FIT_KEY = 'aquaNova_screen';
// Retired 2026-12-07: the picture is never stretched (CLAUDE.md, screen and scaling). The stored choice is ignored.
export function applyFit() { document.body.classList.remove('screen-full'); window.dispatchEvent(new Event('resize')); }

/** A frame <img> for a scene that follows the setting live. */
export function artImg(name) {
  const img = el('img', { class: 'frame retro', alt: '', draggable: 'false', decoding: 'async' });
  const apply = () => { const a = ART[name][getQuality()]; img.classList.toggle('hires', a.smooth); if (!img.src.endsWith(a.src)) img.src = a.src; };
  apply(); window.addEventListener('art-change', apply);
  return img;
}

// Crew portraits (owner, 2026-11-26): the static portrait shown with what a crew member says on the communicator, and in the crew list.
// Like the rooms: the owner's original (smooth) and a 64x64 palette copy (Display > Pictures > Retro). Keyed by crew id (data/contacts.json).
export const PORTRAITS = {
  communications: { original: 'retro/assets/crew/communications_original.jpg', retro: 'retro/assets/crew/communications.png' },   // Nicole Brooks
  ...Object.fromEntries(['helm', 'executiveOfficer', 'science', 'engineering', 'security', 'sensors'].map((id) => [id, { original: `retro/assets/crew/${id}_original.jpg`, retro: `retro/assets/crew/${id}.png` }])),   // Marcus, ARIA, Dr. Patel, Chief Doyle, Lt. Washington, Alex (tools/crew_art.py)
};
/** One <img> per picture and class, made once and reused (it follows the Pictures setting; no new listener on every redraw). */
const pics = new Map();
function pic(set, id, cls) {
  const p = set[id]; if (!p) return null;
  const key = cls + '|' + id; let img = pics.get(key);
  if (!img) {
    img = el('img', { class: cls, alt: '', draggable: 'false', decoding: 'async' });
    const apply = () => { const q = getQuality(); img.classList.toggle('px', q === 'retro'); img.classList.toggle('flip-x', pictureMirror(id, set)); const src = p[q]; if (!img.src.endsWith(src)) img.src = src; };
    apply(); window.addEventListener('art-change', apply); pics.set(key, img);
  }
  return img;
}
/** A crew member's portrait (or null when there is none yet). */
// Crew sit round the Captain, so their pictures stand the way they sit (owner, 2026-12-13): Nicole and Marcus on the LEFT, Alex on the RIGHT. Registered as `native` (not mirror-safe: the game never flips them).
for (const [id, side] of [['communications', 'left'], ['helm', 'left'], ['sensors', 'right']]) Object.assign(PORTRAITS[id], { native: side, mirrorSafe: false });
// Portraits of the people who write or call the ship (the owner's pictures of 2026-12-13, tools/contact_art.py). file: [the id the game uses, the side the subject
// stands on as drawn]. No readable text in the art, so the game may mirror them (mirrorSafe). Each of the 16 senders of docs/ASSET_BRIEFS.md joins this table.
const CONTACT_PORTRAITS = { okafor: ['operationsDirector', 'right'], uoa_accounts: ['uoa_accounts', 'left'], webb: ['researchCoordinator', 'right'], grey_net: ['grey_net', 'right'] };
for (const [file, [id, native]] of Object.entries(CONTACT_PORTRAITS)) PORTRAITS[id] = { original: `retro/assets/contacts/${file}_original.jpg`, retro: `retro/assets/contacts/${file}.png`, native, mirrorSafe: true };
// Manny Tavares, the yard foreman (a contact, not a crew id; owner's art of 2026-12-13, tools/manny_art.py): speaks only in the dry dock
PORTRAITS.yardForeman = { original: 'retro/assets/crew/yardForeman_original.jpg', retro: 'retro/assets/crew/yardForeman.png', native: 'left', mirrorSafe: false };   // a readable TAVARES patch: never mirrored
export const portrait = (id, cls = 'portrait') => pic(PORTRAITS, id, cls);

// Crew scene pictures (owner, 2026-11-26): talking with this crew member, the communicator becomes a 90s-style dialogue screen: the picture
// fills the 4:3 box and a text box on the empty side carries what they say and the choices. Original and a 320x240 palette copy.
export const SCENES = {
  communications: { original: 'retro/assets/crew/communications_scene_original.jpg', retro: 'retro/assets/crew/communications_scene.png' },   // Nicole at the comms station (a stand-in until the owner has the over-the-shoulder pose)
  ...Object.fromEntries(['helm', 'executiveOfficer', 'science', 'engineering', 'security', 'sensors'].map((id) => [id, { original: `retro/assets/crew/${id}_scene_original.jpg`, retro: `retro/assets/crew/${id}_scene.png` }])),   // the owner's pictures, 2026-11-27
};
SCENES.yardForeman = { original: 'retro/assets/crew/yardForeman_scene_original.jpg', retro: 'retro/assets/crew/yardForeman_scene.png', native: 'left', mirrorSafe: false };   // his dialogue frame in the dry dock room
/** Where the text box goes on each scene picture: on the empty side. 'right' (default), 'left', 'side-left' (narrow, beside a standing figure),
 *  'right-short' (right, stopping above a hand at the bottom) or 'bottom' (across the lower third, when the figure fills the middle). */
export const SCENE_BOX = { helm: 'right-short', science: 'side-left', security: 'left', engineering: 'bottom' };

// Which side a picture stands on, and where the text goes (owner, 2026-12-13). A picture entry may say where its subject stands (`native`: 'left' or 'right')
// and whether the game may mirror it (`mirrorSafe`: true when it has no readable text and nothing else that would read backwards). The game picks a side
// per id, random but stable (a hash of the id: the same on every visit and for the whole conversation); a mirror-safe picture is flipped when its native side
// is not the chosen one, a picture that is not mirror-safe keeps its own side. Crew (no `native`) keep their SCENE_BOX place.
const hashId = (t) => { let h = 2166136261; for (const c of t) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const entryOf = (id, set) => (set || SCENES)[id] || SCENES[id] || PORTRAITS[id] || null;
/** The side a contact's subject stands on in its picture now: 'left' or 'right' (null for a picture with no `native`, such as a crew picture). */
export function pictureSide(id, set) {
  const p = entryOf(id, set); if (!p || !p.native) return null;
  return p.mirrorSafe ? ((hashId('side:' + id) & 1) ? 'left' : 'right') : p.native;
}
/** True when the game flips this picture left to right to put the subject on its chosen side. */
export const pictureMirror = (id, set) => { const p = entryOf(id, set); const side = pictureSide(id, set); return !!(p && side && p.mirrorSafe && side !== p.native); };
/** Where the dialogue text box goes: 'left' or 'right' (the empty side, opposite the subject), or 'bottom' for a crew picture that fills the middle.
 *  For a crew picture it follows SCENE_BOX ('left', 'side-left' -> 'left'; 'bottom'; else 'right'). The UI lays the text box out on this side. */
export function textSide(id) {
  const side = pictureSide(id); if (side) return side === 'left' ? 'right' : 'left';
  const b = SCENE_BOX[id] || 'right'; return b === 'left' || b === 'side-left' ? 'left' : b === 'bottom' ? 'bottom' : 'right';
}/** A crew member's scene picture (or null). */
export const scenePic = (id, cls = 'rd-pic') => pic(SCENES, id, cls);
