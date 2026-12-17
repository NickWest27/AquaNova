// Checks for a logbook that comes from outside (an imported file). Strict on purpose: the files that ship with the game and the logbooks already
// on the bookshelf are not run through this. A failure gives ONE plain sentence for the player (docs/LOGBOOK_CAMPAIGNS.md, "Load flow"); no technical words.
// Pure functions, no imports, so the tests can run them in Node.
export const GAME_SCHEMA = 1;                       // the newest logbook schema this game can play
export const MAX_BYTES = 8 * 1024 * 1024;           // a logbook bigger than this is refused
/** The mission actions a logbook may use: the cases of executeActions in game/systems/missionManager.js (a test keeps the two lists in step). */
export const ACTION_TYPES = ['set_property', 'unlock_station', 'crew_say', 'aria_decision', 'unlock_crew', 'unlock_room', 'add_item', 'show_dialogue', 'add_contextual', 'spawn_interactive', 'send_message', 'start_mission'];
/** set_property in an imported mission may only write inside these parts of the game state. */
export const PROPERTY_PREFIXES = ['progress.', 'mission.', 'tutorial.', 'world.', 'contacts.'];
/** the keys a `start` block may hold (docs/LOGBOOK_CAMPAIGNS.md section 1); an unknown key is only a warning */
export const START_KEYS = ['money', 'supplies', 'standings', 'crewMet', 'rooms', 'stations', 'flags', 'place', 'scene', 'clock', 'offers', 'signIn', 'signInLocation', 'signInOrder'];

const fail = (error, code) => ({ ok: false, error, code });
const actionsOf = (m) => {
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if ((k === 'onStart' || k === 'onComplete') && Array.isArray(v)) out.push(...v); walk(v); }
  };
  walk(m); return out;
};

/** Check a parsed logbook. Returns { ok: true, warnings } or { ok: false, error, code }. */
export function checkLogbook(lb, { bytes = 0 } = {}) {
  if (!lb || typeof lb !== 'object' || Array.isArray(lb)) return fail('This file is not a logbook: it could not be read.', 'notlogbook');
  if (bytes > MAX_BYTES) return fail('This logbook is too big to keep on this device.', 'toobig');
  if (typeof lb.name !== 'string' || !lb.name.trim()) return fail('This logbook has no name.', 'noname');
  const need = Math.max(Number(lb.requires) || 0, Number(lb.schemaVersion) || 0);
  if (need > GAME_SCHEMA) return fail(`This logbook needs a newer version of the game (it asks for ${need}).`, 'toonew');
  const es = lb.entries;
  if (!Array.isArray(es) || !es.length || !es[0] || !es[0].logbook || (es[0].logbook.entryId || es[0].logbook.id) !== 'M.LOG-0001') return fail('This logbook has no opening entry (M.LOG-0001).', 'noopening');
  for (let i = 0; i < es.length; i++) {
    const l = es[i] && es[i].logbook; const id = l && (l.entryId || l.id);
    if (!l || !id) return fail(`Entry ${i + 1} cannot be read.`, 'badentry');
    if (!l.timestamp || Number.isNaN(Date.parse(l.timestamp))) return fail(`Entry ${id.replace(/^M\.LOG-0*/, '') || i + 1} has no date.`, 'nodate');
  }
  const warnings = [];
  if (lb.start != null) {
    if (typeof lb.start !== 'object' || Array.isArray(lb.start)) return fail('This logbook has a starting block that cannot be read.', 'badstart');
    for (const k of Object.keys(lb.start)) if (!START_KEYS.includes(k)) warnings.push(`Unknown start setting: ${k}`);
    for (const k of Object.keys(lb.start.flags || {})) if (!PROPERTY_PREFIXES.some((p) => k.startsWith(p))) return fail(`This logbook's starting block tries to change something it may not (${k}).`, 'badproperty');
  }
  if (lb.missions != null) {
    if (!Array.isArray(lb.missions)) return fail('This logbook has a list of missions that cannot be read.', 'badmissions');
    const ids = new Set();
    for (const m of lb.missions) {
      if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !m.id) return fail('A mission in this logbook has no name.', 'nomissionid');
      if (ids.has(m.id)) return fail(`Two missions in this logbook share one name (${m.id}).`, 'dupmission');
      ids.add(m.id);
      if (!Array.isArray(m.objectives) || !m.objectives.length || m.objectives.some((o) => !o || typeof o.id !== 'string')) return fail(`A mission in this logbook has no steps (${m.id}).`, 'nosteps');
    }
    for (const m of lb.missions) for (const a of actionsOf(m)) {
      if (!a || !ACTION_TYPES.includes(a.type)) return fail(`A mission in this logbook uses an action this game does not know (${a && a.type}).`, 'badaction');
      if (a.type === 'set_property' && !(typeof a.property === 'string' && PROPERTY_PREFIXES.some((p) => a.property.startsWith(p)))) return fail(`A mission in this logbook tries to change something it may not (${a.property}).`, 'badproperty');
      if (a.type === 'start_mission' && !ids.has(a.missionId)) return fail(`A mission in this logbook points to one that does not exist (${a.missionId}).`, 'badref');
    }
  }
  return { ok: true, warnings };
}

/** What the load screen shows about a checked logbook, with no side effects. */
export function summarize(lb) {
  const first = (lb.entries && lb.entries[0] && lb.entries[0].logbook) || {};
  return { name: lb.name, description: lb.description || '', id: lb.id || null, campaignId: lb.campaignId || null, openingEntry: String(first.content || ''), entries: (lb.entries || []).length,
    missions: Array.isArray(lb.missions) ? lb.missions.length : 0, hasStart: !!lb.start, money: lb.start && lb.start.money != null ? lb.start.money : null };
}
