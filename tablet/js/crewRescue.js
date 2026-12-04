// Crews of ships put out of action (owner, 2026-12-04: "rescue is a big part of the game").
//
// When a ship is put out of action (defense.js disable(): by our round or by another ship's), its crew are adrift. They call for help, and the
// clock runs: 6 hours for a surface ship (survival suits and rafts), 3 hours for a submarine on the floor (the air). The Tern does the work, by the same
// rules as a mission rescue (missionGen.js rescueTick): surfaced and within 0.2 nm, still, for 60 s (a submarine: at her depth, within 0.12 nm,
// for 90 s), six seats less the two pilots. Survivors land in the bay, or at a friendly dock.
// Standing (reputation.json): saved crews count for us, even the crew of a hostile ship (the group remembers it, and the harbour hears of it);
// a civil crew we disabled and left behind is a heavy mark. Too deep for the Tern (over TERN_SAFE_M): no rescue is possible and nothing is asked.
// Every stage has its crew voice: Nicole (distress call, the Tern's radio), Washington (the Tern, the guard), Dr. Patel (the people), Alex (the clock).
// The state lives on the traffic.disabled entry (e.rs) and is saved with it ('world.disabled').
import { sim, toward } from './sim.js';
import { traffic } from './traffic.js';
import { gameState } from './persist.js';
import { say } from './notify.js';
import { applyOutcome, groupOf, enemyDock, isEnemy } from './reputation.js';
import { shuttle, aboard, dockList, SHUTTLE_SEATS, SHUTTLE_KT, TERN_SAFE_M } from './bayops.js';

export const RELAY_S = 900;
export const WINDOW_H = { surface: 6, dock: 3 }, ON_SCENE_NM = { surface: 0.2, dock: 0.12 }, LOAD_S = { surface: 60, dock: 90 };
const save = () => gameState.updateProperty('world.disabled', Object.fromEntries(traffic.disabled));
const hash = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 100003; return h; };
const pick = (arr, id) => arr[hash(id) % arr.length];
const mins = (s) => { const m = Math.max(1, Math.round(s / 60)); return m >= 90 ? `about ${Math.round(m / 60 * 2) / 2} hours` : `${m} minutes`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** The rescue record of a disabled ship, made the first time it is looked at. */
function rsOf(id, e) {
  if (e.rs) return e.rs;
  const sub = !!e.sub, mode = sub ? 'dock' : 'surface', deep = sub && (e.depth || 0) > TERN_SAFE_M - 50, n = e.crew || 4, now = sim.s.clock, until = (e.at || now) + WINDOW_H[mode] * 3600;
  const hostile = e.stance === 'hostile' || isEnemy(groupOf(e.fkey || '')), rs = { mode, deep, n, waiting: n, aboard: 0, saved: 0, lost: 0, until, last: null, alongside: 0, stage: 0, warn: 0, hostile, byUs: !!e.byUs, grp: groupOf(e.fkey || ''), done: now >= until, silent: now >= until };
  e.rs = rs; return rs;
}
const live = () => [...traffic.disabled.entries()].filter(([, e]) => e.crew && !(e.rs && e.rs.done));
/** The ship whose crew the Tern should go for next: the nearest with people still waiting and a chance of reaching them. */
export function crewTarget() {
  const s = sim.s; let best = null;
  for (const [id, e] of live()) { const rs = rsOf(id, e); if (rs.done || rs.deep || rs.waiting <= 0 || sim.s.clock >= rs.until) continue; const nm = toward(s, e).nm; if (!best || nm < best.nm) best = { id, e, rs, nm }; }
  return best;
}
/** A line for the contact card: the crew and the clock. Empty if this ship has no crew in need. */
export function crewStatus(id) {
  const e = traffic.disabled.get(id); if (!e || !e.crew) return ''; const rs = rsOf(id, e);
  if (rs.done) return rs.saved >= rs.n ? `CREW ${rs.n}: ALL SAVED` : rs.saved > 0 ? `CREW ${rs.n}: ${rs.saved} SAVED, ${rs.lost} LOST` : `CREW ${rs.n}: LOST`;
  if (rs.deep) return `CREW ${rs.n}: TOO DEEP FOR THE TERN`;
  const left = Math.max(0, rs.until - sim.s.clock);
  return `CREW ${rs.n}: ${rs.waiting} WAITING${rs.aboard ? `, ${rs.aboard} ABOARD THE TERN` : ''} · ${Math.floor(left / 3600)}:${String(Math.floor((left % 3600) / 60)).padStart(2, '0')} LEFT`;
}

// ---- the crew's voices ----
const nm = (e) => e.name || e.label || 'the ship';
const where = (e) => { const t = toward(sim.s, e); return `bearing ${String(Math.round(t.brg)).padStart(3, '0')}, about ${Math.max(1, Math.round(t.nm))} miles`; };
const L = {
  /** The call as Nicole gives it: heard on guard, or relayed because nobody was listening. */
  call: (e, rs, heard) => {
    const head = heard ? '' : 'UOA Operations has relayed this, Captain: we were not listening on guard. ';
    if (e.kind === 'aircraft') return `${head}Captain, an emergency beacon on one two one decimal five and two four three: a ${e.name} down in the water, ${plural(rs.n, 'person')} aboard, ${where(e)}. ${heard ? 'Two bearings from different places will fix her.' : 'Their position is good to a few miles.'} The clock is running.`;
    return `${head}${L.distress(e, rs)} ${heard ? 'I have them' : 'They are'} ${where(e)}.`;
  },
  distress: (e, rs) => {
    const n = nm(e), id = n;
    if (rs.mode === 'dock') return rs.hostile
      ? pick([`Captain, a pinger on the floor and a plain voice on the underwater phone: ${n}, dead in the water, ${plural(rs.n, 'person')} aboard. They are asking for a pick-up. ${rs.byUs ? 'They do not say thank you for the ping.' : ''}`, `Captain, ${n} is tapping on the LPI, no codes, no tricks that I can hear. Down on the floor, ${rs.n} aboard, air running.`], id)
      : pick([`Captain, I have ${n} on the LPI. They are down on the floor, ${plural(rs.n, 'person')} aboard, and the air is limited. ${rs.byUs ? 'They want to know what hit them.' : 'They are asking for anyone who can hear them.'}`, `Captain, a pinger and a voice on the underwater phone: ${n}, on the bottom, ${rs.n} aboard. They are calm. They are counting their air out loud.`], id);
    return rs.hostile
      ? pick([`Captain, ${n} is on the radio in plain voice. Dead in the water, ${plural(rs.n, 'person')} aboard, asking for help from "whoever is out there". ${rs.byUs ? 'They do not sound proud.' : ''}`, `Captain, ${n} is calling for anyone. No codes, no threats, just ${rs.n} people who have lost their power. ${rs.byUs ? 'They know who we are.' : ''}`], id)
      : pick([`Captain, Mayday on the VHF from ${n}: no power, taking water, ${plural(rs.n, 'person')} aboard. ${rs.byUs ? 'They are asking why we fired.' : 'They are asking for anyone who can help.'}`, `Captain, ${n} is calling on sixteen. They have lost everything and the crew are going into the raft. ${plural(rs.n, 'person')}. ${rs.byUs ? 'One of them is asking if we can hear them.' : ''}`], id);
  },
  tern: (e, rs, bay, deepNow) => {
    const n = nm(e);
    if (rs.deep) return `Captain, ${n} is too deep for the Tern: ${Math.round(e.depth)} metres, and she is rated for ${TERN_SAFE_M}. Nothing we carry reaches her. I am sorry. I would not give up the position: it will matter to someone.`;
    if (!bay) return `Captain, the Tern is already out. Ask Nicole to radio her and I will brief the team for ${n}.`;
    if (deepNow) return `Captain, the Tern is ready for ${n}, but Engineering will not clear a launch below ${TERN_SAFE_M} metres. Bring us up, give me the order, and we go.`;
    if (rs.hostile) return pick([`Captain, the Tern is ready for ${n}. They may be armed, so I will take a full team and keep them under guard on the way back. Say the word: launch the Tern to search and rescue.`, `Captain, I can have the Tern at ${n} in minutes. These are people who would have shot at us yesterday. They are also in the water. I will keep them secured. Your order.`], n);
    return rs.mode === 'dock'
      ? `Captain, the Tern can dock to ${n}'s escape hatch if we get her down to the floor beside her. Three hands on the hatch. Launch the Tern to search and rescue and I will see to it.`
      : `Captain, the Tern is ready for ${n}. A team on the rail, blankets and a boat hook. Launch the Tern to search and rescue and we go.`;
  },
  patel: (e, rs) => rs.hostile
    ? `Captain, sick bay is ready for ${plural(rs.n, 'patient')}. I treat anyone who comes through that door. Lieutenant Washington can stand outside it.`
    : `Captain, sick bay is ready: ${rs.n} berths, blankets, warm drinks and a defibrillator I hope stays in its case.`,
  warn: (e, rs, left, urgent) => urgent
    ? `Captain, ${mins(left)} left for ${nm(e)}'s crew. ${rs.waiting} still out there.`
    : `Captain, the clock on ${nm(e)}: ${mins(left)} left. ${rs.waiting} people waiting.`,
  onScene: (e, rs) => `Captain, the Tern reports on scene with ${nm(e)}. ${rs.mode === 'dock' ? 'They are mating to the escape hatch' : 'They are alongside'} and starting to bring people across.`,
  loaded: (e, rs, k, m) => `Captain, the Tern reports ${plural(k, 'survivor')} aboard from ${nm(e)}. ${rs.waiting ? `${rs.waiting} still waiting. Call her home to land them, then send her back.` : 'That is everyone.'} From here she is about ${m} minutes from us.`,
  full: () => 'Captain, the Tern reports she is full. She needs to land this load before she can take more.',
  landed: (e, rs, k, home, saved) => rs.hostile
    ? `${plural(k, 'survivor')} from ${nm(e)} ${home ? 'aboard, under guard' : 'landed at the dock'}. Cold and frightened, no fight left in them. ${saved >= rs.n ? 'Everyone is accounted for.' : `${saved} of ${rs.n} so far.`}`
    : `${plural(k, 'survivor')} from ${nm(e)} ${home ? 'in sick bay' : 'landed at the dock'}. Cold, shaken, a few cuts. They will be fine. ${saved >= rs.n ? 'Everyone is accounted for.' : `${saved} of ${rs.n} so far.`}`,
  guard: (e, rs, home) => home
    ? `Captain, ${nm(e)}'s people are secured in the aft compartment, two of mine on the door. We hand them to the authorities at the next friendly port.`
    : `Captain, ${nm(e)}'s people are handed to the harbour security. They will be looked after, and asked a great many questions.`,
  lost: (e, rs) => rs.saved > 0
    ? `Captain, we are out of time on ${nm(e)}. ${plural(rs.saved, 'person')} saved, ${rs.lost} we could not reach.`
    : `Captain, we are out of time on ${nm(e)}. No one reached. ${rs.byUs ? 'I will not pretend that sits well with me.' : 'There was nothing more we could do from here.'}`,
  lostAlex: (e, rs) => `Captain, the survival window on ${nm(e)} has closed. I am holding her position on the chart anyway.`,
  all: (e, rs) => rs.hostile
    ? `Captain, that is every one of ${nm(e)}'s crew: ${rs.n} saved. It will be remembered, by them and by the people who hear of it.`
    : `Captain, that is every one of ${nm(e)}'s crew: ${rs.n} saved. ${rs.byUs ? 'It does not take back the ship, but the harbour will hear that we came back for them.' : 'Good work, Captain.'}`,
};

function standing(id, e, rs) {
  const why = `crew of ${nm(e)}`;
  try {
    if (rs.saved <= 0) { if (rs.byUs && !rs.hostile && !rs.deep) applyOutcome('crew_lost_civil', {}, `${why} left behind`); return; }
    if (rs.hostile) { applyOutcome('rescue_crew_hostile', { [rs.grp]: 3 }, `${why} saved`); return; }
    applyOutcome(rs.saved >= rs.n ? 'rescue_crew_civil' : 'rescue_crew_partial', {}, `${why} saved`);
  } catch (err) { /* standing not loaded (tests) */ }
}

function finish(id, e, rs) {
  rs.done = true; save();
  sim.emit('crew-rescue-done', { id, name: nm(e), saved: rs.saved, lost: rs.lost, n: rs.n });
  if (rs.silent) return;
  standing(id, e, rs);
  if (rs.saved >= rs.n) say('comms', L.all(e, rs), 'mission');
}

function tick() {
  const now = sim.s.clock, sh = shuttle();
  for (const [id, e] of live()) {
    const rs = rsOf(id, e); if (rs.done) { if (rs.silent) save(); continue; }
    const t = now - (e.at || now), left = rs.until - now;
    // the crew call, the Tern is offered, sick bay is made ready
    // heard on a guard channel (guard.js sets e.heard), or relayed by UOA Operations if nobody was listening for 15 minutes
    if (rs.stage < 1 && t >= 12 && (e.heard || t >= RELAY_S)) { rs.stage = 1; rs.calledAt = now; say('comms', L.call(e, rs, !!e.heard), 'mission', { notice: 'CREW CALLING FOR HELP' }); sim.emit('crew-distress', { id, name: nm(e), n: rs.n, deep: rs.deep }); save(); }
    if (rs.stage >= 1 && rs.stage < 2 && now - (rs.calledAt ?? -1e9) >= 28) { rs.stage = 2; say('security', L.tern(e, rs, sh.state === 'bay', sim.s.depth > TERN_SAFE_M), 'mission'); save(); }
    if (rs.stage >= 2 && rs.stage < 3 && now - (rs.calledAt ?? -1e9) >= 58 && !rs.deep) { rs.stage = 3; say('science', L.patel(e, rs), 'mission'); save(); }
    // the clock
    if (!rs.deep && rs.waiting > 0) {
      if (rs.warn < 1 && left <= (rs.until - (e.at || now)) * 0.5) { rs.warn = 1; say('sensors', L.warn(e, rs, left, false), 'mission'); save(); }
      if (rs.warn < 2 && left <= 20 * 60) { rs.warn = 2; say('sensors', L.warn(e, rs, left, true), 'mission'); save(); }
    }
    // the Tern at the ship: on scene, then four at a time (two seats are the pilots')
    const dt = Math.min(rs.last == null ? 0 : now - rs.last, 120); rs.last = now;
    if (!rs.deep && rs.waiting > 0 && now < rs.until && sh.state === 'out') {
      const depthOk = rs.mode === 'dock' ? Math.abs((sh.depth || 0) - Math.round(e.depth || 0)) <= 15 : (sh.depth || 0) <= 3;
      const there = toward(sh, e).nm <= ON_SCENE_NM[rs.mode] && !sh.moving && depthOk;
      if (there && !rs.onScene) { rs.onScene = true; say('comms', L.onScene(e, rs), 'mission'); }
      if (!there) rs.onScene = false;
      rs.alongside = there ? rs.alongside + dt : 0;
      if (rs.alongside >= LOAD_S[rs.mode]) {
        const free = SHUTTLE_SEATS - aboard(sh), k = Math.min(rs.waiting, free); rs.alongside = 0;
        if (k > 0) { sh.pax = (sh.pax || 0) + k; rs.waiting -= k; rs.aboard += k; const m = Math.max(1, Math.round((toward(sh, sim.s).nm / SHUTTLE_KT) * 60)); say('comms', L.loaded(e, rs, k, m), 'mission'); sim.emit('crew-loaded', { id, k }); save(); }
        else if (!rs.fullSaid) { rs.fullSaid = true; say('comms', L.full(), 'mission'); }
      }
    }
    // landing: in the bay, or at a friendly dock
    if (rs.aboard > 0) {
      const home = sh.state === 'bay', dock = sh.state === 'out' && dockList().some((p) => !enemyDock(p) && toward(sh, p).nm <= 0.4);
      if (home || dock) {
        const k = rs.aboard; sh.pax = Math.max(0, (sh.pax || 0) - k); rs.saved += k; rs.aboard = 0; rs.fullSaid = false;
        say('science', L.landed(e, rs, k, home, rs.saved), 'mission'); if (rs.hostile) setTimeout(() => say('security', L.guard(e, rs, home), 'mission'), 4000);
        sim.emit('crew-landed', { id, name: nm(e), k, saved: rs.saved, n: rs.n }); save();
      }
    }
    // the window closes
    if (now >= rs.until && rs.waiting > 0 && !rs.silent) { rs.lost = rs.waiting; rs.waiting = 0; if (!rs.deep) { say('science', L.lost(e, rs), 'mission'); say('sensors', L.lostAlex(e, rs), ''); } sim.emit('crew-lost', { id, name: nm(e), lost: rs.lost, saved: rs.saved }); }
    if (rs.waiting === 0 && rs.aboard === 0) finish(id, e, rs);
  }
}
sim.hooks.push(tick);
