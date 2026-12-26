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
    const apply = () => { const q = getQuality(); img.classList.toggle('px', q === 'retro'); const src = p[q]; if (!img.src.endsWith(src)) img.src = src; };
    apply(); window.addEventListener('art-change', apply); pics.set(key, img);
  }
  return img;
}
/** A crew member's portrait (or null when there is none yet). */
// Crew sit round the Captain, so their pictures stand the way they sit (owner, 2026-12-13): Nicole and Marcus on the LEFT, Alex on the RIGHT. Registered as `native` (pictures never flip).
for (const [id, side] of [['communications', 'left'], ['helm', 'left'], ['sensors', 'right']]) Object.assign(PORTRAITS[id], { native: side });
// Portraits of the people who write or call the ship (the owner's pictures of 2026-12-13, tools/contact_art.py). file: [the id the game uses, the side the subject
// stands on as drawn]. Pictures never flip: the side drawn is the side kept. Each of the 16 senders of docs/ASSET_BRIEFS.md joins this table.
const CONTACT_PORTRAITS = { okafor: ['operationsDirector', 'right'], uoa_accounts: ['uoa_accounts', 'left'], webb: ['researchCoordinator', 'right'], grey_net: ['grey_net', 'right'], harbour_office: ['nantucket', 'left'], sarah_mitchell: ['harbormaster', 'left'], coast_guard: ['rescueCoordinator', 'left'], institute_scientist: ['rv-gannet', 'right'], fisheries_enforcement: ['fisheries', 'left'], concord_navy: ['concordNavy', 'right'], fishing_skipper: ['fv-marguerite', 'right'], freight_dispatcher: ['freight', 'left'], mining_supervisor: ['deepcut', 'right'], abyssal_coop: ['abyssal', 'left'], meridian_colony: ['meridian', 'left'], black_tide: ['blacktide', 'right'] };
for (const [file, [id, native]] of Object.entries(CONTACT_PORTRAITS)) PORTRAITS[id] = { original: `retro/assets/contacts/${file}_original.jpg`, retro: `retro/assets/contacts/${file}.png`, native };
// Manny Tavares, the yard foreman (a contact, not a crew id; owner's art of 2026-12-13, tools/manny_art.py): speaks only in the dry dock
PORTRAITS.yardForeman = { original: 'retro/assets/crew/yardForeman_original.jpg', retro: 'retro/assets/crew/yardForeman.png', native: 'left' };   // 
export const portrait = (id, cls = 'portrait') => pic(PORTRAITS, id, cls);

// Crew scene pictures (owner, 2026-11-26): talking with this crew member, the communicator becomes a 90s-style dialogue screen: the picture
// fills the 4:3 box and a text box on the empty side carries what they say and the choices. Original and a 320x240 palette copy.
export const SCENES = {
  communications: { original: 'retro/assets/crew/communications_scene_original.jpg', retro: 'retro/assets/crew/communications_scene.png' },   // Nicole at the comms station (a stand-in until the owner has the over-the-shoulder pose)
  ...Object.fromEntries(['helm', 'executiveOfficer', 'science', 'engineering', 'security', 'sensors'].map((id) => [id, { original: `retro/assets/crew/${id}_scene_original.jpg`, retro: `retro/assets/crew/${id}_scene.png` }])),   // the owner's pictures, 2026-11-27
};
SCENES.yardForeman = { original: 'retro/assets/crew/yardForeman_scene_original.jpg', retro: 'retro/assets/crew/yardForeman_scene.png', native: 'left' };   // his dialogue frame in the dry dock room
/** Where the text box goes on each scene picture: on the empty side. 'right' (default), 'left', 'side-left' (narrow, beside a standing figure),
 *  'right-short' (right, stopping above a hand at the bottom) or 'bottom' (across the lower third, when the figure fills the middle). */
export const SCENE_BOX = { helm: 'right-short', science: 'side-left', security: 'left', engineering: 'bottom' };

// Which side a picture stands on, and where the text goes (owner, 2026-12-13). Pictures never flip (owner: "once a side has been chosen, it is fixed; only
// sprites can flip"): the side you draw is the side it keeps. A picture entry says where its subject stands (`native`: 'left' or 'right'), and the dialogue
// text box goes on the opposite side. A picture with no `native` gets a default that matches today's look (listed by `sidesDefaulted()`, logged in docs/ASSETS.md):
// a face defaults to 'left'; a crew scene follows SCENE_BOX below.
const entryOf = (id, set) => (set || SCENES)[id] || SCENES[id] || PORTRAITS[id] || null;
/** The side a picture's subject stands on: its `native` side; a face with none registered is 'left'; a scene with none registered gives null (SCENE_BOX decides the text place). */
export function pictureSide(id, set) {
  const p = entryOf(id, set); if (p && p.native) return p.native;
  return set === PORTRAITS && p ? 'left' : null;
}
/** Pictures never mirror. (Kept so older callers keep working; always false.) */
export const pictureMirror = () => false;
/** Where the dialogue text box goes: 'left' or 'right' (the empty side, opposite the subject), or 'bottom' for a crew picture that fills the middle.
 *  For a crew picture with no registered side it follows SCENE_BOX ('left', 'side-left' -> 'left'; 'bottom'; else 'right'). The UI lays the text box out on this side. */
export function textSide(id) {
  const side = pictureSide(id); if (side) return side === 'left' ? 'right' : 'left';
  const b = SCENE_BOX[id] || 'right'; return b === 'left' || b === 'side-left' ? 'left' : b === 'bottom' ? 'bottom' : 'right';
}
/** Pictures with no `native` side registered, and the default each uses now (so we can see which need a side). */
export const sidesDefaulted = () => [...Object.keys(PORTRAITS).filter((id) => !PORTRAITS[id].native).map((id) => ['face', id, 'left']), ...Object.keys(SCENES).filter((id) => !SCENES[id].native).map((id) => ['scene', id, 'text ' + textSide(id)])];
// Tight head-and-shoulders pictures for the communications views, letters and mail (owner, 2026-12-13; tools/contact_art.py: 128 px smooth, 64 px Retro). Pictures never flip.
// Keyed by the same id as PORTRAITS (a contact id or a crew id). Which ids have one: the file stems below.
const TIGHT_IDS = { operationsDirector: 'okafor', uoa_accounts: 'uoa_accounts', researchCoordinator: 'webb', grey_net: 'grey_net', harbormaster: 'sarah_mitchell', rescueCoordinator: 'coast_guard', nantucket: 'harbour_office', yardForeman: 'yardForeman', 'rv-gannet': 'institute_scientist', fisheries: 'fisheries_enforcement', concordNavy: 'concord_navy', 'fv-marguerite': 'fishing_skipper', freight: 'freight_dispatcher', deepcut: 'mining_supervisor', abyssal: 'abyssal_coop', meridian: 'meridian_colony', blacktide: 'black_tide',
  communications: 'communications', helm: 'helm', sensors: 'sensors', executiveOfficer: 'executiveOfficer', science: 'science', engineering: 'engineering', security: 'security' };
const TIGHTS = Object.fromEntries(Object.entries(TIGHT_IDS).map(([id, f]) => [id, { original: `retro/assets/contacts/${f}_tight_original.jpg`, retro: `retro/assets/contacts/${f}_tight.png` }]));
/** The url of the sender's tight head-and-shoulders picture for the current Pictures setting (Original or Retro), or null when there is no portrait yet. */
export const tightPicture = (id) => (TIGHTS[id] ? TIGHTS[id][getQuality()] : null);
/** The same as an <img> that follows the Pictures setting (null when there is none): one per id and class, made once, like portrait(). */
export const tightImg = (id, cls = 'tight') => pic(TIGHTS, id, cls);
/** A crew member's scene picture (or null). */
export const scenePic = (id, cls = 'rd-pic') => pic(SCENES, id, cls);

// Radio faces for ships at sea (owner, 2026-12-24; tools/radio_faces.py). Traffic ships have random names, so the face goes by the kind of ship; where a kind has
// more than one face, a ship keeps the same one (picked from her id).
const RADIO_FACES = { cargo: ['merchant_master', 'ship_mate', 'radio_officer'], tanker: ['tanker_captain', 'ship_mate'], freight: ['radio_officer', 'merchant_master'],
  trawler: ['old_fisher', 'fisherwoman', 'deckhand'], yacht: ['yacht_owner', 'yacht_captain'], patrol: ['patrol_captain', 'harbour_inspector'], harbour: ['harbour_inspector', 'patrol_captain'],
  research: ['research_scientist', 'research_pilot'], survey: ['research_pilot', 'research_scientist'], dsv: ['ferry_pilot', 'colony_elder'], ferry: ['ferry_pilot', 'colony_elder'],
  raider: ['pirate_captain', 'raider_hand'], smuggler: ['smuggler_skipper', 'young_hand'], poacher: ['poacher_bold', 'young_hand'], dredger: ['poacher_bold', 'young_hand'],
  tender: ['habitat_chief', 'sub_pilot'], minesub: ['sub_pilot', 'habitat_chief'], rig: ['supply_hand', 'habitat_chief'] };
const radioUrls = (n) => ({ original: `retro/assets/radio/${n}_original.jpg`, retro: `retro/assets/radio/${n}.png` });
/** The url of the radio face for a traffic vessel (see RADIO_FACES), or null. */
export function radioFace(v) {
  if (!v) return null;
  if (v.kind === 'navy' || v.kind === 'navysub') return TIGHTS.concordNavy[getQuality()];
  const pool = v.faction === 'ridgeline' ? ['ridgeline_boss'] : RADIO_FACES[v.kind];
  if (!pool) return null;
  const k = [...String(v.id)].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return radioUrls(pool[k % pool.length])[getQuality()];
}
