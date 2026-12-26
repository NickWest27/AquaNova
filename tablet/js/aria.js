// ARIA is wired into the ship. She sees what the Captain does, offers guidance, and brings the decisions that matter.
// Hints: a mission can list "hints" (objective_active_for). ARIA speaks one when the objective has waited long enough.
// Decisions: a mission action "aria_decision" puts a choice to the Captain in the communicator. The answer runs that option's actions
// and is recorded, so later missions can react to it (trigger "decision_made", or the property progress.decisions.made.<id>).
import { gameState } from './persist.js';
import { say, hush } from './notify.js';
import { fill } from './player.js';
import missionManager from '../../game/systems/missionManager.js';
import { sim } from './sim.js';
import { viewProbe } from './util.js';
import { lessonOn } from './lessonFlag.js';
// A hint waits while the Captain is already doing what it would ask (owner, 2026-12-02: "you know the drill" came after the sample was taken;
// the analysis reminder came while the analysis ran). Mission JSON: "waitWhile": "remora" | "lab".
const BUSY = {
  lesson: () => lessonOn(),   // no rest or small talk prompts while a lesson waits (B-117)
  damage: () => { const t = gameState.getProperty('progress.trials') || {}; return !!t.damage; },   // no next test while the damage waits (B-128)
  remora: () => { const s = sim.s, r = s.rov, b = s.bay || {}; return !!((r && (r.job || (r.cargo || []).length || r.auto)) || ((b.ops && b.ops.rov) || (b.op && b.op.craft === 'rov')) || b.rearm); },
  lab: () => ((gameState.getProperty('mission.science') || {}).jobs || []).length > 0,
  notQuarters: () => !!viewProbe.room && viewProbe.room() !== 'quarters',   // the tour's quarters hints wait until he is in the quarters (B-064)
  tourLeft: () => ['log', 'ped', 'walkway'].some((k) => { const o = (gameState.getProperty('mission.objectives') || []).find((x) => x.id === 'shipTour_' + k); return o && o.status !== 'completed'; }),   // the bridge hint waits for the quarters steps
};

// ---------- decisions ----------
const store = () => { const d = gameState.getProperty('progress.decisions') || {}; return { pending: d.pending || [], made: d.made || {} }; };
const save = (d) => gameState.updateProperty('progress.decisions', d);
const changed = () => document.dispatchEvent(new CustomEvent('inbox-change'));

export const pendingDecisions = () => store().pending;

/** def: { id, text, options: [{ id, label, reply, actions }] } */
export function offerDecision(def) {
  const d = store();
  if (d.made[def.id] || d.pending.some((p) => p.id === def.id)) return false;   // asked once only
  save({ ...d, pending: [...d.pending, def] });
  say('aria', def.text, 'mission', { hold: false, notice: 'ARIA NEEDS A DECISION', keep: def.text, valid: () => store().pending.some((p) => p.id === def.id) });   // gone once answered, or after a logbook revert
  setTimeout(() => document.dispatchEvent(new CustomEvent('crew-call', { detail: { id: 'executiveOfficer' } })), 0);   // she opens the line with the question
  changed();
  return true;
}
/** The Captain's answer. Returns ARIA's reply. */
export function decide(id, optionId) {
  const d = store(), def = d.pending.find((p) => p.id === id), opt = def && def.options.find((o) => o.id === optionId);
  if (!opt) return null;
  save({ pending: d.pending.filter((p) => p.id !== id), made: { ...d.made, [id]: optionId } });   // recorded first, so the actions can see it
  try { missionManager.executeActions(opt.actions || []); } catch (e) { console.error('Decision actions failed', e); }
  missionManager.handleTrigger('decision_made', { decisionId: id, optionId });
  document.dispatchEvent(new CustomEvent('aria-decided', { detail: { id, optionId } }));   // for code that asked (economy.js: resupply)
  changed();
  return fill(opt.reply || 'Understood, Captain.');
}

// ---------- hints ----------
const shown = () => gameState.getProperty('progress.hintsShown') || [];
// When an objective became the current one, on the ship's clock and in the saved state (progress.hintSince): a revert, a logbook switch or an eject keeps its own count.
const SINCE = 'progress.hintSince';
const since = { has: (k) => (gameState.getProperty(SINCE) || {})[k] != null, get: (k) => (gameState.getProperty(SINCE) || {})[k],
  set: (k, v) => { const o = gameState.getProperty(SINCE) || {}; if (o[k] !== v) gameState.updateProperty(SINCE, { ...o, [k]: v }); },
  delete: (k) => { const o = gameState.getProperty(SINCE) || {}; if (k in o) { const { [k]: _, ...r } = o; gameState.updateProperty(SINCE, r); } } };
export function checkHints() {
  if (hush.fn()) return;                 // no guidance until the communicator pin has been picked up
  const objs = gameState.getProperty('mission.objectives') || [], scale = missionManager.delayScale ?? 1, now = sim.s.clock;
  for (const mid of missionManager.activeMissions) {
    const m = missionManager.missions.get(mid); if (!m || !m.hints) continue;
    m.hints.forEach((h, i) => {
      const key = `${mid}:${i}`, c = h.condition || {};
      if (shown().includes(key) || c.type !== 'objective_active_for') return;
      const oid = `${mid}_${c.objectiveId}`, entry = objs.find((o) => o.id === oid), def = m.objectives.find((o) => o.id === c.objectiveId);
      const prev = def && def.after ? objs.find((o) => o.id === `${mid}_${def.after}`) : null;
      if (!entry || entry.status === 'completed' || (def.after && !(prev && prev.status === 'completed'))) { since.delete(oid); return; }
      if (h.waitWhile && BUSY[h.waitWhile] && BUSY[h.waitWhile]()) { since.set(oid, now); return; }   // busy with it: the clock starts again
      if (!since.has(oid)) since.set(oid, now);
      if (now - since.get(oid) >= Math.max(120, c.seconds * 2) * scale) {   // a hint never comes sooner than two minutes, and every delay is doubled (owner, 2026-11-27; 2026-12-20: not enough time to do it himself)
        gameState.updateProperty('progress.hintsShown', [...shown(), key]);
        say('aria', h.message, 'mission', { hold: false });   // heard at once; not kept for later
      }
    });
  }
}
export function startAria() {
  document.addEventListener('aria-decision', (e) => offerDecision(e.detail));
  let acc = 0; sim.hooks.push((dt) => { acc += dt; if (acc < 1) return; acc = 0; try { missionManager.tickPending(); } catch (e) { console.warn('pending', e); } });
  setInterval(() => { if (!sim.held) checkHints(); }, 5000);
}
