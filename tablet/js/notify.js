// Crew notices. On the bridge they appear on the upper display only. Anywhere else (a station, quarters, the walkway)
// the relevant crew member calls in: a communicator chirp and a short message under the top edge.
// Anti-spam: the chirp sounds at most once every 20 s; messages from the same person within 8 s replace each other.
import { fill } from './player.js';
import { viewProbe } from './util.js';
import { portrait } from './art.js';
import { gameState } from './persist.js';
import { chirp, ping, actionTick } from './audio.js';

const CREW_ID = { helm: 'helm', aria: 'executiveOfficer', sensors: 'sensors', engineering: 'engineering', comms: 'communications', science: 'science', security: 'security' };   // security: Lt. Washington (his lines were not kept for the dialogue before 2026-11-29)
const FALLBACK = { helm: ['Helm', 'Helm officer'], aria: ['ARIA', 'Executive officer'], sensors: ['Sensors', 'Sensors officer'], engineering: ['Engineering', 'Engineer'], comms: ['Comms', 'Communications'], science: ['Science', 'Science officer'], security: ['Security', 'Head of security'] };
export const stats = { chirps: 0, shown: 0 };
let lastChirp = -1e9, lastPing = -1e9;

// Held messages: what a crew member said that the Captain may have missed. Kept until the Captain reads it in the communicator.
// Dialogue stays current: a held message belongs to a moment, and when that moment has passed it is dropped, never shown late and never filed as a past conversation.
// A message can say when it stops applying: opts.valid (a function that is true while it still applies), opts.key (a newer message with the same key replaces it,
// and retire(key) removes it, for example when the thing it described has finished), opts.ttl (seconds). Only what the Captain has actually read reaches the transcript.
const held = new Map();   // crew id -> [{ text, at, key, valid, ttl }]
const emitChange = () => document.dispatchEvent(new CustomEvent('inbox-change'));
const waiting = () => ((gameState.getProperty('progress.decisions') || {}).pending || []).length;   // decisions ARIA is waiting on
const fresh = (m) => !(m.valid && !m.valid()) && !(m.ttl && Date.now() - m.at > m.ttl * 1000);
function prune() { let gone = false; for (const [id, l] of held) { const k = l.filter(fresh); if (k.length !== l.length) { gone = true; if (k.length) held.set(id, k); else held.delete(id); } } if (gone) emitChange(); }
export const unreadCount = () => { prune(); return [...held.values()].reduce((n, l) => n + l.length, 0) + waiting(); };
/** Who is waiting to be heard, oldest message first (ARIA first when she is waiting on a decision). */
export const waitingCallers = () => { prune(); const l = [...held.entries()].filter(([, m]) => m.length).sort((a, b) => a[1][0].at - b[1][0].at).map(([id]) => id); return waiting() && !l.includes('executiveOfficer') ? ['executiveOfficer', ...l] : l; };
export const unreadFor = (id) => { prune(); return (held.get(id) || []).length + (id === 'executiveOfficer' ? waiting() : 0); };
/** Drop every held message with this key (what it described is over). */
export function retire(key) { let gone = false; for (const [id, l] of held) { const k = l.filter((m) => m.key !== key); if (k.length !== l.length) { gone = true; if (k.length) held.set(id, k); else held.delete(id); } } if (gone) emitChange(); }
/** Returns and clears the held messages for one crew member that still apply, and files them in the conversation: the Captain has now read them. */
/** The orders that answer what this crew member is waiting to tell the Captain (read before takeHeld clears them). */
export function heldChoices(id) { prune(); return [...new Set((held.get(id) || []).flatMap((m) => m.choices || []))]; }
export function takeHeld(id) { prune(); const l = held.get(id) || []; held.delete(id); if (l.length) emitChange(); for (const m of l) logLine(id, 'crew', m.text); return l.map((m) => m.text); }
/** One held message at a time (B-084): the good-morning briefing first, then the rest oldest first, each its own dialogue. Returns { text, choices, more } or null. */
export function takeHeldOne(id) {
  prune(); const l = held.get(id) || []; if (!l.length) return null;
  const i = Math.max(0, l.findIndex((m) => m.key === 'briefing')), m = l[i], rest = l.filter((_, k) => k !== i);
  if (rest.length) held.set(id, rest); else held.delete(id);
  emitChange(); logLine(id, 'crew', m.text);
  return { text: m.text, choices: m.choices || [], more: rest.length };
}
export function clearHeld() { held.clear(); emitChange(); }
// The crew member whose communicator page is open right now: what they say meanwhile is read as it arrives.
let openCrew = null;
export const setOpenCrew = (id) => { if (id === openCrew) return; openCrew = id; document.dispatchEvent(new CustomEvent('crew-talk', { detail: { id } })); };   // a crew member standing in the room turns to talk (scene.js)

// The conversation with each crew member: what they said (including running notes such as the undocking sequence) and what the Captain said.
// Kept in memory for the session; the communicator shows it as a transcript and updates it live.
const talk = new Map();   // crew id -> [{ from: 'you' | 'crew', text, at }]
export const transcript = (id) => talk.get(id) || [];
export function logLine(id, from, text) {
  const l = talk.get(id) || []; l.push({ from, text, at: Date.now() }); talk.set(id, l.slice(-24));
  document.dispatchEvent(new CustomEvent('crew-line', { detail: { id } }));
}

const who = (role) => {
  const c = gameState.getProperty(`contacts.crew.${CREW_ID[role] || role}`);
  return { name: (c && c.name) || (FALLBACK[role] || [role])[0], role: (c && c.role) || (FALLBACK[role] || [, ''])[1] };
};

/** role: 'helm' | 'aria' | 'sensors' | 'engineering' | 'comms' | 'science'. kind: '' | 'mission' | 'error'. */
/** While hush.fn() is true nobody calls in: no chirps, no console lines, no ARIA guidance. (Before the communicator pin is picked up.) */
export const hush = { fn: () => false };
const BRIDGE_CREW = new Set(['executiveOfficer', 'helm', 'sensors', 'communications']);
const ROOM_OF = { helm: ['bridge'], sensors: ['bridge'], communications: ['bridge'], executiveOfficer: ['bridge'], security: ['launchbay'], science: ['science', 'medbay'], engineering: ['engineering'] };
/** Is this crew member in the same room as the Captain? Then they just speak to him: no communicator, no chirp (owner, 2026-12-02). */
export const inPerson = (id) => { const room = viewProbe.room ? viewProbe.room() : (viewProbe.bridge && viewProbe.bridge() ? 'bridge' : null); return !!room && (ROOM_OF[id] || []).includes(room); };
/** The crew member whose conversation is open right now (or null). */
export const openCrewId = () => openCrew;
const DEPT = { helm: 'The helm', sensors: 'Sensors', engineering: 'Engineering', comms: 'Comms', science: 'The lab', security: 'Security' };
const shortName = (n) => (/ARIA/.test(n) ? 'ARIA' : n.replace(/^(Captain|Commander|Dr\.|Specialist|Engineer|Lieutenant|Lt\.|Chief|Petty Officer|Ensign) /, '').split(' ')[0]);   // the portrait says who; the line just needs a name
export function say(role, text, kind = '', opts = {}) {
  if (hush.fn()) return;
  // someone the Captain has not met yet (they join the communicator when he visits their room): ARIA passes the message on
  if (CREW_ID[role] && role !== 'aria' && gameState.getProperty(`contacts.crew.${CREW_ID[role]}`) && !gameState.getProperty(`contacts.crew.${CREW_ID[role]}.known`)) {
    const nm = (who(role) || {}).name || DEPT[role] || 'The crew';   // quoted and named, so "my lab" is plainly theirs, not ARIA's (owner, 2026-12-02)
    return say('aria', `${nm} asks me to pass this on: “${fill(text).replace(/^Captain, /, '')}”`, kind, opts);
  }
  text = fill(text); if (opts.keep) opts = { ...opts, keep: fill(opts.keep) };
  const now = Date.now(), w = who(role);
  // Everything a crew member says opens the dialogue with them (owner, 2026-11-27), except the instant reply to a button the Captain just
  // pressed (tell(), opts.feedback) and routine action ticks (opts.action): those stay a short line at the foot of the screen.
  // A line marked hold: false (a hint, "Objective complete") is kept only briefly, so it is never shown late.
  // A line too long for the bridge's overhead panel (or a quick look at the pin) is a message, not a notice (owner, 2026-11-27): it opens the dialogue.
  const LONG = 80;
  const refusal = kind === 'warn' || kind === 'error';   // something could not be done: the Captain must read why
  const keepIt = !!CREW_ID[role] && (!(opts.feedback || opts.action) || text.length > LONG || refusal) && CREW_ID[role] !== openCrew;
  if (keepIt && opts.hold === false && !opts.ttl) opts = { ...opts, ttl: 30 };
  if (CREW_ID[role]) {
    if (!keepIt) logLine(CREW_ID[role], 'crew', text);   // the running notes belong in their communicator too. A kept message is filed when it is read.
  }
  if (keepIt) {
    // waiting messages stay short (owner, 2026-12-01: a long run of old lines about the same thing): a newer line with the same key replaces
    // the older; ordinary lines more than 10 minutes old go once a newer one comes; at most three wait (mission and warning lines are kept first)
    const id = CREW_ID[role] || role, hkey = opts.key || (refusal ? `refusal:${text}` : undefined), l = (held.get(id) || []).filter((m) => !(hkey && m.key === hkey) && (m.keepIt || now - m.at < 600000));   // the same refusal twice shows once (owner, B-018)
    l.push({ text: opts.keep || text, at: now, key: hkey, valid: opts.valid, ttl: opts.ttl, keepIt: kind === 'mission' || refusal, choices: opts.choices });   // choices: the orders that answer it (crew.js shows them when the crew member opens the line)
    while (l.length > 3) { const i = l.findIndex((m) => !m.keepIt); l.splice(i >= 0 && i < l.length - 1 ? i : 0, 1); }
    held.set(id, l); emitChange();
    const urgent = !!opts.urgent || (kind === 'error' && !opts.feedback);   // damage, fire, flooding, alarms: may interrupt a conversation in progress
    setTimeout(() => document.dispatchEvent(new CustomEvent('crew-call', { detail: { id, urgent } })), 0);   // app.js: opens the line now, or puts them in line
  }
  if (viewProbe.fn() && opts.notice) {   // bridge: ship-state notices go to the upper display. Voice never does; it uses the line at the foot of the screen like everywhere else.
    document.dispatchEvent(new CustomEvent('notice', { detail: { text: opts.notice, kind, who: w.name.split(' ').pop().toUpperCase() } }));
  }
  if (opts.action) { actionTick(); }   // a routine action report: a short tick, not the communicator
  else if (inPerson(CREW_ID[role]) || keepIt) { /* same room: they just speak. A call to read chirps when its line opens (app.js callChirp) */ }
  else if (now - lastChirp > 20000) { lastChirp = now; stats.chirps++; chirp(); }
  stats.shown++;
  if (!keepIt) {   // a short line (the reply to a button press): on the bridge a notice on the overhead console. Nothing at the foot of the screen
    // any more (owner, 2026-11-27): the line is in that crew member's communicator log, and the pin pulses, unless the Captain is talking to them.
    // The overhead panel carries only short ship messages (opts.notice, toast), never crew speech (owner, 2026-11-29).
    if (CREW_ID[role] !== openCrew && !opts.quiet) {   // quiet: an acknowledgement the Captain can already see (a lamp lit); log and status panel only (owner, 2026-12-02)
      document.dispatchEvent(new CustomEvent('pin-pulse'));
      // owner, 2026-12-02: these lines break immersion, so only a direct reply to what the Captain just did shows at the foot of the screen
      // (with the speaker's portrait); routine reports go to the communicator log and the pulsing pin only
    }   // owner, 2026-12-02: a reply only in the log went unnoticed ("a silent pulsing"); it shows at the foot of the screen with who said it
  }

}

/** The communicator chirp for a call from another room, as its line opens (at most once every 4 s). */
export function callChirp(id) { if (inPerson(id)) return; const now = Date.now(); if (now - lastChirp < 4000) return; lastChirp = now; stats.chirps++; chirp(); }
/** A crew member reports on what the Captain just did. Replaces the old pop-up toast. kind 'mission' keeps it until read. */
export const tell = (role, text, kind = '', opts = {}) => say(role, text, kind === 'mission' || kind === 'warn' || kind === 'error' ? kind : '', kind === 'mission' ? opts : { feedback: true, ...opts });   // the reply to what the Captain just did: a short line, no dialogue (a 'mission' tell still opens it)
/** The quiet acknowledgement of a button whose result shows for itself (LNAV lit, NOE lit): into the log, and on the bridge the status panel
 * says it in a few words (notice). No line at the foot of the screen (owner, 2026-12-02: these break immersion). */
export const ack = (role, text, notice) => say(role, text, '', { feedback: true, quiet: true, notice });
