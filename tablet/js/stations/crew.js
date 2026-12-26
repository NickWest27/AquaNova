// Crew comms through the communicator pin (Star Trek style): crew on the left, the voice channel (transcript) in the middle, things to say on the right.
import { pendingDecisions, decide } from '../aria.js';
import { fill } from '../player.js';
import { reply as chatReply, statusReport } from '../chat.js';
import { startMapSweep, setSource, selected as snrSelected } from '../sonar.js';
const snrSelBearing = () => { try { const c = snrSelected(); return c && c.bearing != null ? c.bearing : null; } catch (e) { return null; } };
import { sim, toward, auraName, HUG_ALT, HUG_MIN_FLOOR, PERISCOPE_M, cruiseWhy, MAX_KT } from '../sim.js';
import { jetTop } from '../trials.js';
import { GATES_ON, haveAuras } from '../unlocks.js';
import { research, TOOLS, startAnalysis, samples as labSamples } from '../science.js';
import { el, toast } from '../util.js';
import { gameState } from '../persist.js';
import { editOn, rewrite, saveRewrite } from '../editText.js';
import { crewIcon } from '../icons.js';
import { portrait, scenePic, SCENE_BOX } from '../art.js';
import { faceRow, sceneScreen } from '../dialogueSide.js';
import { startReport } from '../transfer.js';
import { topicsFor, askTopic } from '../topics.js';
import { askDepth } from '../depthPad.js';
import { SIZE_IDS, SIZES, KIND_IDS, startSearch, planText, contactDatum } from '../searchPlan.js';
import { KINDS } from '../searchPattern.js';
import { orderTern, callBackTern, ternReport, launchTern, destinations } from '../tern.js';
import { clearToDock, recoverRemora, TERN_SAFE_M, BAY_SAFE_KT, crewDoors, shuttle, bayDoorsOpen, setBayOverride, launchAllAuras, slowForRecovery, aurasWaiting, bay as bayState } from '../bayops.js';
import { toggleDock, splashGate, splashTake, splashPending, stopYardWork } from '../dock.js';
import { takeToSea, channelFor } from '../portOrders.js';
import { supplies, pendingGrants } from '../economy.js';
import { reportReady, debriefReady, markDebriefSent, storyDebriefDue } from '../reports.js';
import { reportAsked } from '../missionGen.js';
import { openQuote } from '../quote.js';
import { incomingNow } from '../arms.js';
import { send as sendRound, readyDecoy, decoysOut } from '../defense.js';
import { alarmOn, soundAlarm, secureAlarm } from '../engineering.js';
import * as E from '../engineering.js';
import { say as crewSay, takeHeld, takeHeldOne, heldChoices, unreadFor, unreadCount, transcript, logLine, setOpenCrew } from '../notify.js';

// First meeting with each crew member. Spoken once, saved in progress.met.<id>. {captain} = "Captain Surname".
const ARRIVAL_DIRECTIONS = 'ARIA tells me your communicator pin is on the desk in your quarters. The pin will let you speak to the crew. Your quarters are forward: through the hatch to the hub, on into the main corridor, then the near door on the right. ARIA asks that you put the pin on and give her a call.';
const INTRO = {
  executiveOfficer: 'Welcome aboard, {captain}. I am A.R.I.A., the Advanced Research and Interface Assistant: the Aqua Nova\'s artificial intelligence, and her executive officer. I am wired into the ship, so I see every system and can reach every control. I am here to assist you, and to run the ship in your absence, when you sleep, step away, or hand me the con. The crew work their stations and make the calls, so talk to them first. I back them up, I keep the log, and I will say so plainly if I think something is unwise. A little about me. The Woods Hole team began teaching me before the keel was laid: decades of deep-sea mission records, every dive that went well and the ones that did not. I have lived in her wiring ever since, through each pressure test and each fitting, so I have been aboard longer than anyone. I do not claim to feel what you feel, and the engineers who built me stopped arguing the point. I do care how this ship comes home. Admiral Okafor speaks highly of you. I hope to earn the same opinion.',
  helm: 'Marcus Chen, helm, {captain}. I have spent the fitting-out in the simulator with her, and I am glad to finally have water under the keel. Tell me where you want to go and I will get us there. I will also tell you if the floor comes up to meet us.',
  science: 'Dr. Samira Patel, {captain}. I look after the laboratory and the sick bay, so I suppose I am responsible for both the samples and the people. Bring me something strange from the deep and I will be happy. Bring me yourself with a headache and I will be almost as happy.',
  sensors: 'Alex Torres, sensors, {captain}. Everything this boat uses to sense the world is mine: the sonar, the radio listening gear, in time the AURAs,, the cameras and the environmental sensors. If something is out there, big or small, I will find it before it finds us. Mostly.',
  engineering: 'Ryan Doyle, chief engineer, {captain}. Boston born, twenty years in merchant engine rooms, and this is the first ship I ever loved on sight. The reactor, the pumps and the hull are mine, so please bring her back in one piece. If you hear a noise you do not like, call me before you worry.',
  security: 'Lieutenant Andre Washington, head of security, {captain}. Twelve years a Marine, and I still stand up when an officer walks in, so bear with me. Nothing is wrong on this boat, and I intend to keep it that way. If that changes, you hear it from me first.',
  communications: 'Nicole Brooks, communications, {captain}. Every message in and out of this boat comes through me. Satellite, laser, radio, whatever reaches us. I will tell you when U.O.A. calls.'
};

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const GREET = { executiveOfficer: 'Yes, Captain?', helm: 'Helm here, Captain.', sensors: 'Sensors, Captain.', engineering: 'Engineering. What do you need?', science: 'Patel here, Captain.', communications: 'Comms, Captain. Go ahead.', security: 'Washington. Go ahead, Captain.' };   // when the line opens

/** a short name for a picker tile: DR. PATEL, LT. WASHINGTON, CHIEF DOYLE, or first and last (NICOLE BROOKS) */
const tileName = (n) => {
  const m = /^(Dr\.|Lt\.|Lieutenant|Chief Engineer|Chief|Commander|Captain|Specialist|Engineer) /.exec(n), rest = n.slice(m ? m[0].length : 0).split(' ').filter(Boolean);
  const pre = m ? ({ 'Dr.': 'DR.', 'Lt.': 'LT.', Lieutenant: 'LT.', 'Chief Engineer': 'CHIEF', Chief: 'CHIEF' })[m[1]] || '' : '';
  return (pre ? `${pre} ${rest[rest.length - 1]}` : rest.length > 2 ? `${rest[0]} ${rest[rest.length - 1]}` : rest.join(' ')).toUpperCase();
};
export const knownCrew = () => Object.values(gameState.getProperty('contacts.crew') || {})
  .filter((c) => c && c.id !== 'captain' && c.id !== 'yardForeman' && (c.known || unreadFor(c.id) > 0) && c.name);   // someone who has called in is reachable

const docked = () => sim.s.docked;
/** Dive to a depth, but never deeper than the water allows. */
function dive(want, lead) {
  const max = sim.deepest();
  if (max == null) { sim.setDepth(want); return `${lead} Making my depth ${want} metres.`; }
  if (max < 5) return `${lead} There is not enough water under us to dive here, Captain. The floor is only ${Math.round(sim.s.floor)} metres.`;
  if (want > max) { sim.setDepth(want); return `${lead} The floor is ${Math.round(sim.s.floor)} metres here, so I will hold ${max} metres for now and go on down to ${want} when the floor drops away.`; }   // the order stays: terrain protection holds us off the floor (owner, 2026-11-28: he forgot the 300 m order)
  sim.setDepth(want); return `${lead} Making my depth ${want} metres.`;
}
const HEADINGS = [['North 000', 0], ['045', 45], ['East 090', 90], ['135', 135], ['South 180', 180], ['225', 225], ['West 270', 270], ['315', 315]];
const hdgText = (h) => String(Math.round(((h % 360) + 360) % 360)).padStart(3, '0');

// Helm orders wait until the communicator closes (owner, 2026-11-29). Each order runs against the ship as already ordered (so its reply and
// "come left 10" build on earlier orders), but its changes are kept aside, not given to the ship. On close they go to the ship together:
// for each setting the latest order wins (three speed orders: the last one), and other settings ordered meanwhile go with it.
const STAGE_F = ['throttle', 'overdrive', 'cruise', 'targetHeading', 'targetDepth', 'hug', 'avoiding', 'wpt'];
const STAGED_ORDERS = new Set(['Keep slowing', 'Hold my speed', 'Make your depth', 'Come left', 'Come right', 'Make your heading', 'Make your speed', 'All stop', 'All ahead flank', 'Make periscope depth', 'Hug the floor', 'Stop hugging the floor', 'Navigate the route', 'Steer by hand']);
let staged = null;   // { field: value } waiting for the communicator to close
function stage(fn) {
  const s = sim.s, real = {}; STAGE_F.forEach((f) => { real[f] = s[f]; });
  if (staged) Object.assign(s, staged);
  const before = {}; STAGE_F.forEach((f) => { before[f] = s[f]; });
  const emit = sim.emit; sim.emit = () => {};   // no 'cruise-off' sound or note for an order that has not gone yet
  let out; try { out = fn(); } finally { sim.emit = emit; }
  const diff = {}; STAGE_F.forEach((f) => { if (s[f] !== before[f]) diff[f] = s[f]; });
  Object.assign(s, real);
  if (Object.keys(diff).length) staged = { ...(staged || {}), ...diff };
  return out;
}
/** Give the ship the helm orders said while the communicator was open. */
/** Run one order by its text, as if spoken (tests). Returns the crew member's reply. */
export const runOrder = (text, id) => textOf(ORDERS[text] ? ORDERS[text]({}, id) : null);
export function flushOrders() {
  if (queue.length) setTimeout(runQueue, 0);   // after the communicator has gone, so a report can open it again
  if (!staged) return;
  const s = sim.s, o = staged; staged = null;
  if (s.docked) return;
  const dropCruise = s.cruise && o.cruise === false;
  Object.assign(s, o);
  if (dropCruise) sim.emit('cruise-off', { why: 'throttle' });
  sim.touch();
}
/** Read the ship as already ordered (the menu offers Stop hugging the floor once Hug the floor is ordered). */
// Every other order works the same way (owner, 2026-11-29: like ordering from a menu). The crew member acknowledges at once; the order goes
// when the communicator closes. Picking the opposite of a waiting order (Disengage after Engage) cancels both. After the close an order
// that could not be done is reported by whoever had it; one that worked is just carried out (its line goes in their history).
const ASK_ONLY = new Set(['Status Report', 'Status report', 'Engineering status report', 'Crew health report', 'Report on the Tern', 'Request departure clearance']);   // questions: answered now
const PAIRS = [['Mapping on', 'Mapping off'], ['Engage super cruise', 'Disengage super cruise'], ['Sound General Alarm', 'Secure from General Alarm'], ['Open the bulkheads', 'Close the bulkheads'], ['Set up a relay', 'Stand down the relay'],
  ['Override the bay speed limit', 'Restore the bay speed limit'], ['Launch all AURAs', 'Recall all AURAs'], ['Undock', 'Dock']];
const opposite = (t) => { for (const [a, b] of PAIRS) { if (t === a) return b; if (t === b) return a; } return null; };
const SAME = [['Go passive', 'Go active', 'Sonar off']];   // one setting: the latest wins
const groupOf = (t) => { const g = SAME.find((l) => l.includes(t)); return g ? g[0] : t; };
const ROLE = { executiveOfficer: 'aria', communications: 'comms' };
const ACK = { executiveOfficer: 'Aye, Captain.', helm: 'Aye aye, Captain.', sensors: 'Aye, Captain.', engineering: 'Aye, Captain. On it.', communications: 'Aye, Captain.', security: 'Aye, sir.', science: 'Of course, Captain.' };
let queue = [];   // [{ id, key, order, run }] waiting for the communicator to close
/** Queue an order. Returns the acknowledgement. */
function enqueue(id, order, key, run) {
  const opp = opposite(order), was = queue.find((q) => q.order === opp && q.key === opp);
  if (opp && was) { queue = queue.filter((q) => q !== was); return 'Belay that, aye. Cancelled.'; }
  queue = queue.filter((q) => q.key !== key && groupOf(q.order) !== groupOf(order) || q.id !== id);
  queue.push({ id, order, key, run });
  return ACK[id] || 'Aye, Captain.';
}
const queued = (t) => queue.some((q) => q.order === t);
function runQueue() {
  const l = queue; queue = [];
  for (const q of l) {
    const done = (r) => {
      if (r && typeof r === 'object' && r.ok === false) crewSay(ROLE[q.id] || q.id, r.text, 'mission');   // could not be done: they say why
      else if (q.report) crewSay(ROLE[q.id] || q.id, textOf(r), 'mission');
      else if (textOf(r)) logLine(q.id, 'crew', textOf(r));
    };
    try { const r = q.run(); if (r && typeof r.then === 'function') r.then(done); else done(r); } catch (e) { console.error('order', q.order, e); }
  }
}
function asOrdered(fn) { if (!staged) return fn(); const s = sim.s, real = {}; STAGE_F.forEach((f) => { real[f] = s[f]; }); Object.assign(s, staged); try { return fn(); } finally { Object.assign(s, real); } }

// Orders that do something. Anything not listed here (or in PARAM) is shown in the "not yet" colour.
// Orders added here show up even in old saves (a save keeps its own copy of the crew's lines).
const unreadMail = () => (gameState.getProperty('mission.inbox') || []).filter((m) => !m.read).length;
const reportFor = (ctx, id) => statusReport(id, { mail: unreadMail(), objective: (() => { try { const o = ctx.objectives().find((x) => !x.done); return o ? o.text : null; } catch (e) { return null; } })() });
const DRY_SONAR = 'The sonar will not work out of the water, Captain. We are in the dry dock.';
const no = (text) => ({ ok: false, text });   // an order that cannot be done: the reason, which the crew member reports
const textOf = (r) => (r && typeof r === 'object' ? r.text : r);
sim.hooks.push(() => {   // "Take us home" (B-106): the depth is the Captain's until the dock's channel begins; then she comes up, once
  const s = sim.s; if (!s.surfaceAtChannel) return;
  if (s.docked || !s.wpt || s.wpt.type !== 'dock') { s.surfaceAtChannel = false; return; }
  if (!(s.route && s.route[0] && s.route[0].ch)) return;
  s.surfaceAtChannel = false;
  if (s.targetDepth > 0) { sim.setDepth(0); crewSay('helm', 'At the sea buoy, Captain. Surfacing for the channel.', '', { hold: false }); }
});
sim.hooks.push(() => {   // Marcus's Dock order: dock as soon as she is surfaced and slow; give it up if we leave the dock or someone takes the helm
  const s = sim.s; if (!s.dockWhenReady) return;
  if (s.docked || !atDock() || s.throttle > 0.05 || s.targetDepth > 5) { s.dockWhenReady = false; return; }
  if (sim.canDock()) { s.dockWhenReady = false; crewSay('helm', 'Surfaced and under 1.5 knots, Captain. Docking.', '', { hold: false }); toggleDock(); }
});
function sendReport(kind) {   // science | position | action (owner, 2026-12-09)
  const r = startReport(kind);
  if (r.ok) return `Sending it on ${r.L.label}, Captain. About ${Math.ceil(r.eta)} seconds to upload.`;
  if (r.why === 'busy') return no('A transmission is already under way, Captain.');
  return no(`No ${r.L.label} link, Captain: ${r.st.status.toLowerCase()}. The antenna must be near the surface. Raise it, or pick another source on the Comms controls.`);
}
/** "Captain, " goes in front of a held line, so its first letter drops to lower case, unless the first word is an acronym (MAKO, MAKO-V, AURA, ARIA, UOA) or a name
 *  (B-034: "MAKO-V away" read "mAKO-V away"). */
export const lcFirst = (h) => (/^(?:[A-Z]{2,}|Remora|Tern|Aqua|Chief|Dr\b|Lt\b|Marcus|Alex|Nicole|Doyle|Washington|Patel|Meridian)/.test(h) ? h : h.charAt(0).toLowerCase() + h.slice(1));
const ORDERS = {
  'Undock': () => { if (!docked()) return no('We are already undocked, Captain.'); if (splashGate()) return SPLASH_ASK; setTimeout(() => toggleDock(), 600); return 'Undocking. Disconnecting shore power and releasing the clamps.'; },
  'Dock': () => {
    if (docked()) return no('We are already docked, Captain.');
    if (!atDock()) return no('We need to be at a dock first, Captain.');
    if (sim.canDock()) { setTimeout(() => toggleDock(), 600); return 'Docking. Aligning with the berth.'; }
    // owner, 2026-12-01: Marcus brings her up and slows her himself, then docks (a hook below watches for it)
    const s = sim.s; if (s.cruise) sim.setCruise(false); if (s.hug) sim.setHug(false); sim.cancelCourse({ quiet: true }); sim.setDepth(0); sim.setThrottle(0); s.dockWhenReady = true; sim.touch();
    return `Aye, Captain. Surfacing and slowing${s.depth > 5 ? `, up from ${Math.round(s.depth)} metres` : ''}. I will take her in once we are up and under 1.5 knots.`;
  },
  'Resupply the ship': () => (openQuote({ kind: 'ship' }) ? 'Aye, Captain. The port quote is in front of you.' : 'The port has nothing to quote us, Captain.'),
  'Status Report': (ctx, id) => reportFor(ctx, id || 'executiveOfficer'),
  'Status report': (ctx, id) => reportFor(ctx, id),
  'Engineering status report': (ctx) => reportFor(ctx, 'engineering'),
  "Let's take her to sea": (ctx) => {
    const go = () => {
      const ch = takeToSea();   // from a dock, or near a port with a charted channel: follow the channel out (B-062)
      if (ch.ok) return `Aye, Captain. ${ch.text}. On the surface, steering through the buoys; take her deeper once you have open water.`;
      const c = sim.safeHeading();
      if (!c || c.clearNm < 1) return no('I cannot find a mile of safe water in any direction, Captain. Better to plot a course ourselves.');
      sim.setHeading(c.heading); sim.setThrottle(0.3); sim.cancelCourse({ quiet: true });   // the depth stays as ordered (B-106): the floor avoidance looks after the rest
      return `Heading ${hdgText(c.heading)} at about four knots, holding our depth. ${c.clearNm >= 9.9 ? 'Clear water for ten miles' : `${c.clearNm.toFixed(1)} miles of clear water ahead`}.`;
    };
    if (docked()) { const onChange = () => textOf(go()); if (splashGate(onChange)) return SPLASH_ASK; setTimeout(() => toggleDock(onChange), 600); return 'Undocking first, Captain. Then I will set a safe course out.'; }   // her course goes in her 'clear of the berth' line
    return go();
  },
  'Take us to sea': (ctx) => ORDERS["Let's take her to sea"](ctx),
  'Take us out': (ctx) => ORDERS["Let's take her to sea"](ctx),   // the owner's wording (2026-12-19); the menu keeps "Let's take her to sea"
  'Make periscope depth': () => (docked() ? no('We are docked, Captain.') : dive(PERISCOPE_M, 'Periscope depth, aye.')),
  "Let's go home": () => {
    const dock = sim.dockPoi(); if (!dock) return no('No dock on the charts.');
    if (docked()) return no('We are already at the dock, Captain.');
    sim.setWpt(dock); sim.setThrottle(0.5); sim.s.surfaceAtChannel = true;   // B-106: the depth stays (the floor avoidance climbs when needed); she surfaces for the channel, and Dock surfaces her
      // sim.legsFor takes her to the sea end of the dock's channel and in by the centre line (B-062)
    return `Course set for ${dock.name}${channelFor(dock, 0.3) ? ': to the sea buoy, then in by the channel' : ''}. ${toward(sim.s, dock).nm.toFixed(1)} nautical miles.${sim.s.depth > 5 ? ` Holding ${Math.round(sim.s.targetDepth)} metres; I will bring her up ${channelFor(dock, 0.3) ? 'for the channel' : 'to dock'}.` : ''}`;
  },
  'XO has the con': (ctx) => { setTimeout(() => ctx.openScene('sleepAway'), 400); return 'Aye, Captain. I have the con. Choose how long I keep it.'; },
  'All stop': () => { sim.stop(); return 'All stop, aye.'; },
  'All ahead flank': () => { if (docked()) return no('We are docked, Captain.'); if (sim.orderSpeed(1, null, true)) return sim.approachQuestion({ kt: sim.maxKt() }); return `All ahead flank, ${jetTop()} knots!`; },
  'Deploy countermeasures': () => { const c = readyDecoy(); if (!c) return no('No countermeasures are ready, Captain.'); const r = sendRound(c); return r.ok ? 'Countermeasures away, Captain.' : no(`Countermeasures: ${String(r.why).toLowerCase()}, Captain.`); },
  'Sound General Alarm': () => (soundAlarm('captain').ok ? 'Sounding the general alarm. All hands to emergency stations! Damage control teams are closing up, Captain.' : no('The general alarm is already sounding, Captain.')),
  'Secure from General Alarm': () => { const r = secureAlarm(); return r.ok ? (r.casualty ? 'General alarm cancelled, Captain. Damage control stays on the casualty.' : 'Securing from general alarm. Normal lighting is back and the crew are standing down, Captain.') : no('There is no alarm sounding, Captain.'); },
  'Emergency blow': () => { const r = E.blow(); return r.ok ? 'Emergency blow! Air into every tank. We are going up fast, Captain.' : no({ air: 'Not enough air in the bank for an emergency blow, Captain. It recharges near the surface.', offline: 'The ballast system is down, Captain. I cannot blow.', valve: 'The air bank valve is shut, Captain. Open it on the engineering computer.', surface: 'We are already on the surface, Captain.' }[r.why] || 'I cannot blow the tanks right now, Captain.'); },
  'Discharge fire suppression': () => { const r = E.discharge(); return r.ok ? 'Suppression discharged. The fire is out, Captain.' : no({ nofire: 'There is no fire, Captain.', agent: 'We are out of suppression agent, Captain.', offline: 'Fire suppression is down, Captain.', valve: 'The suppression main valve is shut, Captain.' }[r.why] || 'I cannot discharge right now, Captain.'); },
  'Close the bulkheads': () => { E.setBulkhead('fwd', false); E.setBulkhead('aft', false); return 'Bulkheads closed fore and aft, Captain. Any flooding is contained.'; },
  'Open the bulkheads': () => { E.setBulkhead('fwd', true); E.setBulkhead('aft', true); return 'Bulkheads open, Captain.'; },
  'Emergency dive': () => { if (docked()) return no('We are docked, Captain.'); return dive(500, 'Diving!'); },
  'Full sensor sweep': () => { setSource('ship'); return startMapSweep() ? 'Full map sweep, Captain. About forty seconds to go round. It draws a lot of power and it is loud: anyone near will hear it. The chart fills in out to eight miles.' : no(sim.s.sonar ? 'We cannot sweep right now, Captain.' : 'The sonar is off, Captain. Bring it up first.'); },
  'Launch all AURAs': () => {
    const r = launchAllAuras();
    if (r.ok) return `Launching ${r.count === 1 ? 'the last AURA' : `all ${r.count} AURAs`}, aye. The bay takes a minute each, so they go out one after another.`;
    return no({ docked: 'We are docked, Captain. Undock first.', fast: `We are over ${BAY_SAFE_KT} knots, Captain. Slow down and the bay will launch them.`, full: 'Every AURA is already out, Captain.', charge: 'None of the AURAs in the rack has the charge to launch, Captain. They need 20 percent.' }[r.why] || 'The bay cannot launch them now, Captain.');
  },
  'Recall all AURAs': () => { const n = sim.recallAuras(); return n ? `Recalling ${n === 1 ? 'the AURA' : `all ${n} AURAs`}, aye. The bay takes each one aboard when we are under ${BAY_SAFE_KT} knots.` : no('No AURAs are out, Captain.'); },
  'Hug the floor': () => { const r = sim.setHug(true), fl = sim.s.floor, at = fl != null ? Math.max(0, Math.round(fl - (HUG_MIN_FLOOR - 2))) : null;   // owner, 2026-12-02: say what depth that means (in shallow water it is hardly a change)
    return r.ok ? `Hugging the floor, aye. I will keep ${HUG_ALT} metres under the keel and follow the bottom.${at != null ? ` The floor is ${Math.round(fl)} metres here, so that puts us at about ${at} metres${Math.abs(at - sim.s.depth) < 3 ? ', about where we are now' : ''}.` : ''}` : r.why === 'docked' ? no('We are docked, Captain.') : no('Not enough water here to hug the floor, Captain. I need at least ' + HUG_MIN_FLOOR + ' metres under us.'); },
  'Stop hugging the floor': () => { if (!sim.s.hug) return no('We are not following the floor, Captain.'); sim.setHug(false); return `Leaving the floor, aye. Holding ${Math.round(sim.s.depth)} metres.`; },
  'Engage super cruise': () => { const r = sim.setCruise(true); return r.ok ? 'Spooling up the drive, Captain. Eight seconds.' : no(cruiseWhy(r.why)); },
  'Disengage super cruise': () => { sim.setCruise(false); return 'Out of super cruise, aye. Easing back to the jets.'; },
  'Set up a relay': () => {
    if (GATES_ON && !research.has('aura-orders')) return no('We have not got the relay procedures yet, Captain. Science needs to finish the AURA orders research.');
    const r = sim.setupRelay();
    if (r.ok) return `${auraName(r.aura)} is going to the surface to follow us as a relay, Captain. Once it is up, comms and a GPS fix work at any depth.`;
    return no((r.why === 'already' ? 'We already have a relay up, Captain.' : r.why === 'none' ? 'No AURAs are out, Captain. Say the word and I will launch one.' : 'Every AURA is busy, Captain. Recall one or let it finish.'));
  },
  'Finish the dock work': () => { const p = splashTake(); return p ? 'Aye, Captain, continuing the dock work. I will tell you when the yard has signed her off.' : no('There is nothing to finish, Captain.'); },
  'Splash now': () => { const p = splashTake(); if (!p) return no('Nothing is waiting on the yard, Captain.'); stopYardWork(); return "Aye, Captain. I have told Manny Tavares to stop the work. We are still alongside: say Undock when you want to leave the dock."; },   // B-060: never undocks
  'Undock anyway': () => { const p = splashTake(); if (!p) return no('Nothing is waiting on the yard, Captain.'); setTimeout(() => toggleDock(p.onChange, true), 6000); return "Aye, Captain. Manny Tavares will hate it, but the lines are coming off with the work left undone. Give us a minute, wicked quick, would ya?"; },
  'Stand down the relay': () => { const r = sim.standDownRelay(); return r.ok ? `${auraName(r.aura)} is rejoining the formation.` : no('There is no relay up, Captain.'); },
  'Send a repair crew': () => (crewDoors() ? `Aye, Captain. A repair crew is going to the doors. ${bayDoorsOpen() ? 'They cannot work while the doors are open: they start as soon as the doors close.' : ''} ${bayState().broken ? 'They are jammed open, so the crew can only take them so far: the dry dock does the rest.' : 'About two to three hours for a bad one, and they will be good as new.'}` : no('The doors need nothing, Captain, or the crew are on them already.')),
  'Send a science report': () => sendReport('science'),
  'Send the debrief': () => { if (storyDebriefDue()) return sendReport('science'); if (!debriefReady()) return no('There is no debrief waiting, Captain.'); const r = sendReport('debrief'); if (typeof r === 'string') markDebriefSent(); return r; },
  'No debrief': () => { if (!debriefReady()) return no('There is no debrief waiting, Captain.'); markDebriefSent(); return 'No debrief, Captain. The reply from them stands as the record.'; },
  'Send a position report': () => sendReport('position'),
  'Send an action report': () => sendReport('action'),
  'Listen all round': () => { if (!sim.s.sonar) return no('The sonar is off, Captain.'); sim.setBeam(null); return 'Listening all round, Captain.'; },
  'Run a listen sweep': () => (sim.startListen() ? 'Listen sweep, Captain. I will turn the beam once round, about forty seconds; faint contacts come up as it passes them.' : no('The sonar is off, Captain. Bring it up first.')),
  'Mapping on': () => { if (!sim.s.sonar) return no('The sonar is off, Captain. The mapping sonar runs with it.'); sim.setMapping(true); return 'Mapping sonar on, Captain. Quiet, high frequency: I chart the floor four miles round us as we go.'; },
  'Mapping off': () => { sim.setMapping(false); return 'Mapping sonar off, Captain. We chart nothing new until it is back on.'; },
  'Go passive': () => { if (sim.outOfWater()) return no(DRY_SONAR); sim.setSonarMode('passive'); return 'Active sonar off, Captain. Passive, listening only.'; },
  'Go active': () => { if (sim.outOfWater()) return no(DRY_SONAR); sim.setSonarMode('active'); return 'Going active, Captain. We will hear a long way out, but everyone out there will hear us too. Poachers will run, and anything hostile will know where we are.'; },
  'Sonar off': () => { sim.setSonarMode('off'); return 'Sonar off, Captain. We are deaf past a mile, and we will lose our contacts.'; },
  'Override the bay speed limit': () => (setBayOverride(true) ? 'Aye, Captain. The bay speed limit is overridden until the doors close.' : no('The outer doors are closed, Captain. No limit to override.')),
  'Restore the bay speed limit': () => (setBayOverride(false) ? 'Bay speed limit restored, Captain.' : no('The outer doors are closed, Captain.')),
  'Crew health report': () => 'Everyone is fit for duty, Captain. A couple of stiff necks from the bunks, nothing I need to see twice. Morale is good.',
  'Request departure clearance': () => (docked() ? 'Woods Hole Harbour Control has cleared us to depart at your discretion, Captain. Commander Mitchell says safe travels, and to bring her back in one piece.' : 'We are already under way, Captain. The harbour knows.'),
};
// Orders that need a number. Each option runs when picked.
const PARAM = {
  'Set the super cruise speed': () => ({ title: 'Super cruise at …', opts: [['40 knots', 40], ['60 knots', 60], ['80 knots', 80], ['Full: 100 knots', 100]].map(([l, kt]) => [l, () => { const r = sim.setCruise(true, kt); return r.ok ? `Super cruise at ${kt} knots, aye.${sim.s.spool >= 1 || (sim.s.speed > 30) ? '' : ' Spooling up the drive: eight seconds.'}` : no(cruiseWhy(r.why)); }]) }),   // B-029: the speed is chosen, not only on or off
  'Make your depth': () => ({ title: 'Make your depth …', opts: [['Surface', 0], ['30 m', 30], ['100 m', 100], ['300 m', 300], ['500 m', 500], ['1000 m', 1000], ['2000 m', 2000]].map(([l, v]) => [l, () => (docked() ? 'We are docked, Captain.' : v ? dive(v, 'Aye.') : (sim.setDepth(0), 'Coming to the surface, aye.'))]).concat([['Custom depth …', null, (give) => askDepth((v) => give(stage(() => (docked() ? 'We are docked, Captain.' : v ? dive(v, 'Aye.') : (sim.setDepth(0), 'Coming to the surface, aye.')))), 'Make your depth')]]) }),
  'Come left': () => ({ title: 'Come left …', opts: [5, 10, 20, 45, 90].map((d) => [`${d}°`, () => { sim.setHeading(sim.s.targetHeading - d); sim.cancelCourse({ quiet: true }); return `Coming left to ${hdgText(sim.s.targetHeading)}, aye.`; }]) }),
  'Come right': () => ({ title: 'Come right …', opts: [5, 10, 20, 45, 90].map((d) => [`${d}°`, () => { sim.setHeading(sim.s.targetHeading + d); sim.cancelCourse({ quiet: true }); return `Coming right to ${hdgText(sim.s.targetHeading)}, aye.`; }]) }),
  'Make your heading': () => ({ title: 'Make your heading …', opts: HEADINGS.map(([l, v]) => [l, () => { sim.setHeading(v); sim.cancelCourse({ quiet: true }); return `Steering ${hdgText(v)}, aye.`; }]) }),
  'Make your speed': () => {   // in knots (owner, 2026-11-27). Full is the jets' rating, 14 kt; Flank is the top speed the Sea Trials found, when that is more (owner, 2026-11-29).
    const top = jetTop(), kts = [['All stop', 0], ['5 knots', 5], ['8 knots (bay safe)', 8], ['10 knots', 10], [`Full: ${MAX_KT} knots`, MAX_KT], ...(top > MAX_KT ? [[`Flank: ${top} knots`, top]] : [])];
    return { title: 'Make your speed …', opts: kts.map(([l, kt]) => [l, () => {
      if (docked()) return 'We are docked, Captain.';
      if (!kt) { sim.stop(); return 'All stop, aye.'; }
      if (sim.orderSpeed(kt / top, null, true)) return sim.approachQuestion({ kt }); return kt === top && top > MAX_KT ? `All ahead flank, ${kt} knots, aye.` : kt === MAX_KT ? `Full speed, ${kt} knots, aye.` : `Making ${kt} knots, aye.`;
    }]) };
  },
};
PARAM['Focus the sonar'] = () => ({ title: 'Focus the sonar on …', opts: [
  ...(snrSelBearing() != null ? [['The picked contact', () => { sim.setBeam(snrSelBearing()); return `Beam on the contact, bearing ${hdgText(sim.s.beam)}, Captain.`; }]] : []),
  ['Dead ahead', () => { sim.setBeam(sim.s.heading); return `Beam dead ahead, ${hdgText(sim.s.beam)}, Captain.`; }],
  ...HEADINGS.map(([l, v]) => [l, () => { sim.setBeam(v); return `Beam on ${hdgText(v)}, Captain.${sim.s.sonarActive ? ' Our pings go that way only now.' : ' We hear further that way, less elsewhere.'}`; }])] });
// The Tern: by radio through Nicole when she is out, through Security when she is in the bay.
const destOpts = (run) => destinations().map((d) => [`Go to ${d.name}`, () => run(d)]);
const auraPick = (go) => { const A = sim.s.auras || []; if (!A.length) return 'All the AURAs are aboard, Captain.'; return { title: 'Fetch which AURA?', opts: A.map((w) => [`AURA ${w.n} (${w.dead ? 'no power' : Math.round(w.bat) + '%'})`, () => go(w.n)]) }; };
// A search in two taps and no dialog (owner, 2026-12-08): the pattern, then its size; it runs round the craft's own position.
const searchMenu = (craft) => ({ title: 'Search pattern …', opts: KIND_IDS.map((k) => [KINDS[k].name, () => ({ title: `${KINDS[k].name}: how big?`, opts: SIZE_IDS.map((z) => [SIZES[z].name[0] + SIZES[z].name.slice(1).toLowerCase(), () => startSearch(craft, k, z).text]).concat(contactDatum() ? [['Small, round the picked contact', () => startSearch(craft, k, 'small', 'contact').text], ['Medium, round the picked contact', () => startSearch(craft, k, 'medium', 'contact').text]] : []) })]) });
PARAM['Plot a search pattern'] = () => searchMenu('ship');
/** B-088 (owner): Doyle > Repairs > Assign a repair team > the broken system. Repair teams never start a job by themselves. */
const repairable = () => { const e = E.eng(); return E.SYSTEMS.filter((x) => e.health[x.id] < 99.5 && e.health[x.id] < E.repairCap(x.id) && E.teamsOn(x.id) < E.MAX_ON_ONE); };
const distressAsked = () => { try { return gameState.getProperty('mission.distress').phase === 'asked'; } catch (e) { return false; } };
const helperHere = () => { try { const p = gameState.getProperty('mission.distress').phase; return p === 'alongside' || p === 'coming'; } catch (e) { return false; } };
const teamFree = () => E.busyTeams() < E.teamCount();
PARAM['Assign a repair team'] = () => ({ title: 'Assign a repair team to …', opts: repairable().map((x) => [`${x.name} (${Math.round(E.eng().health[x.id])}%)${E.teamsOn(x.id) ? ' +1' : ''}`, () => {
  const r = E.repair(x.id);
  if (r.ok) return `Aye, Captain. ${r.n > 1 ? 'A second team is' : 'A team is'} on the ${x.name}.`;
  return no({ teams: 'Both teams are busy, Captain. Stand one down first, or let one finish.', supplies: 'We have no spares left to mend with, Captain: we need supplies.', cap: 'The crew can do no more at sea, Captain: the dry dock must finish it.', already: 'Both teams are on it already, Captain.', full: 'That system is sound, Captain.' }[r.why] || 'I cannot do that now, Captain.');
}]) });

/** B-109: one tap takes one team off a job. */
const staffed = () => E.SYSTEMS.filter((x) => E.teamsOn(x.id) > 0);
PARAM['Stand down a repair team'] = () => ({ title: 'Stand down a team from …', opts: staffed().map((x) => [`${x.name}${E.teamsOn(x.id) > 1 ? ' (2 teams)' : ''}`, () => { E.standDown(x.id); return `Aye, Captain. ${E.teamsOn(x.id) ? 'One team stays on' : 'No team is on'} the ${x.name} now.`; }]) });
PARAM['Order the Tern to'] = () => ({ title: 'Order the Tern to …', opts: [
  ['Hold position', () => orderTern({ kind: 'hold' })],
  ['Surface', () => orderTern({ kind: 'surface' })],
  ['Set up a relay', () => orderTern({ kind: 'relay' })],
  ['Return to mission', () => orderTern({ kind: 'resume' })],
  ['Fetch an AURA …', () => auraPick((n) => orderTern({ kind: 'fetch', n }))],
  ['Make depth …', () => ({ title: 'Make depth …', opts: [10, 50, 100, 200, 400, 600, TERN_SAFE_M].map((m) => [`${m} m`, () => orderTern({ kind: 'depth', m })]) })],
  ['Make heading …', () => ({ title: 'Make heading …', opts: HEADINGS.map(([l, v]) => [l, () => orderTern({ kind: 'heading', deg: v })]) })],
  ['Make speed …', () => ({ title: 'Make speed …', opts: [['All stop', 0], ['5 knots', 5], ['10 knots', 10], ['15 knots', 15], ['20 knots', 20]].map(([l, kt]) => [l, () => orderTern({ kind: 'speed', kt })]) })],
  ['Go to …', () => ({ title: 'Go to …', opts: destOpts((d) => orderTern({ kind: 'goto', dest: d })) })],
  ['Run a search pattern …', () => searchMenu('tern')]] });
PARAM['Launch the Tern to'] = () => ({ title: 'Launch the Tern to …', opts: [
  ['Supply run: closest dock', () => launchTern({ kind: 'supply' })],
  ['Search and rescue', () => launchTern({ kind: 'sar' })],
  ['Fetch an AURA …', () => auraPick((n) => launchTern({ kind: 'fetch', n }))],
  ['Go to …', () => ({ title: 'Go to …', opts: destOpts((d) => launchTern({ kind: 'goto', dest: d })) })]] });
ORDERS['Call back the Tern'] = () => callBackTern();
ORDERS['Hail the nearest contact'] = async () => { const C = await import('../commsModel.js'); await C.loadContacts(); return C.hailNearest(); };
ORDERS['Report on the Tern'] = () => ternReport();
// the distress call (owner, 2026-12-20): Nicole warns first, the Captain answers repairs, defence or cancel; one helper alongside at a time
ORDERS['Send a distress call'] = async () => { const D = await import('../distress.js'); const r = D.ask(); return r.ok ? r.text : no(r.text); };
ORDERS['Distress call: for repairs'] = async () => { const D = await import('../distress.js'); const r = D.callFor('repairs'); return r.ok ? r.text : no(r.text); };
ORDERS['Distress call: for defence'] = async () => { const D = await import('../distress.js'); const r = D.callFor('defence'); return r.ok ? r.text : no(r.text); };
ORDERS['Distress call: cancel'] = async () => { const D = await import('../distress.js'); return D.cancel(); };
ORDERS['Release the helper'] = async () => { const D = await import('../distress.js'); const r = D.release(); return r.ok ? r.text : no(r.text); };
// NAV (owner, 2026-11-30): Plot on the NAV page draws the course; Marcus steers it on this order (or the NAV key). Any other heading order ends it.
ORDERS['Navigate the route'] = () => { const r = sim.engageNav(); return r.ok ? `LNAV on, aye: navigating the route. ${sim.s.fixes.length} fix${sim.s.fixes.length === 1 ? '' : 'es'} to ${sim.s.wpt.name}.${sim.s.throttle > 0.01 ? '' : ' We are stopped, Captain: give me a speed.'}` : r.why === 'empty' ? no('There is no route, Captain. Give me a course and I will steer it.') : r.why === 'docked' ? no('We are docked, Captain.') : no(`No safe way to ${r.fix.name}, Captain: land or shallows block every way round.`); };
ORDERS['Steer by hand'] = () => { sim.cancelCourse({ quiet: true }); return `LNAV off, aye. Holding ${hdgText(sim.s.targetHeading)}. The route stays plotted.`; };   // plain orders, not menus (they were in PARAM by mistake: Marcus turned but said nothing; owner, 2026-12-01)
// Remora (owner, 2026-12-01): Dr. Patel runs her; orders for a sample, a core, or home now
const rovNo = { none: 'Remora is aboard, Captain. Say the word and I will launch her.', lost: 'Remora is out of contact, Captain: her tether parted.', busy: 'She is working a tool now, Captain. It will be done soon.', full: 'Her sample store is full, Captain: three samples. Bring her home to unload.', floor: 'She needs to be within 6 metres of the bottom for that, Captain.', nothing: 'There is nothing here for that tool, Captain.' };
const rovDo = (tool, want, what) => () => { const r = sim.rovUse(tool, want); return r.ok ? `${what}, aye. About ${Math.round(TOOLS[tool].secs / 60)} minutes, and she holds still while she works.` : { ok: false, text: rovNo[r.why] || 'She cannot do that now, Captain.' }; };
ORDERS['Remora: take a water sample'] = rovDo('collector', 'water', 'Taking a water sample');
ORDERS['Remora: drill a core'] = rovDo('drill', null, 'Drilling a core');
ORDERS['Remora: come home now'] = () => { const r = sim.rovHomeNow(); return r.ok ? `${r.dropped ? 'Dropping the job and bringing' : 'Bringing'} her home now, Captain. About ${Math.max(1, Math.round(r.hours * 60))} minutes; she will be alongside, and we take her aboard.` : { ok: false, text: rovNo[r.why] || 'She cannot come home now, Captain.' }; };
// the comm buoy (owner, 2026-12-01): Nicole floats it on its 1,100 m tether, or reels it in
ORDERS['Float the comm buoy'] = async () => { const C = await import('../commsModel.js'); const st = C.buoyState(); if (st === 'fixing' || st === 'broken') return { ok: false, text: 'The buoy is lost, Captain. Chief Doyle is fitting the spare.' }; if (sim.s.speed > C.BUOY_KT) { C.ant('buoy').pending = true; return { ok: false, text: `We are too fast, Captain. Slow to ${C.BUOY_KT} knots or less and I will float it then.` }; } C.deployBuoy(); return `Floating the comm buoy, aye. ${Math.round(Math.min(300, C.buoyNeed()))} metres of tether to reach the surface. Keep us at ${C.BUOY_KT} knots or less while it is out.`; };
ORDERS['Bring her aboard'] = () => { const r = recoverRemora(); return r.ok ? `Aye, Captain. Bringing Remora aboard, about ${Math.round(r.secs)} seconds.` : no(r.why === 'busy' ? 'The bay is busy, Captain. I will wait for it.' : 'She is not close enough to the ship yet, Captain.'); };
ORDERS['Remora: stand by'] = () => 'Remora stays alongside, Captain. Tell me when you want her aboard.';
ORDERS['Cleared to dock'] = () => { if (!clearToDock()) return no('Nothing is waiting to dock, Captain.'); return sim.s.speed > BAY_SAFE_KT ? `Tern, you are cleared to dock. She will come in once we are below ${BAY_SAFE_KT} knots, Captain.` : 'Tern, you are cleared to dock.'; };
ORDERS['Tern: stand by'] = () => (shuttle().awaitClear ? 'Tern, stand by alongside. Tell me when to clear her to dock, Captain.' : no('Nothing is waiting to dock, Captain.'));
ORDERS['Start analysis'] = () => { const raw = labSamples().filter((q) => q.status === 'raw'); if (!raw.length) return no('There is nothing waiting on the bench, Captain.'); let n = 0; for (const q of raw) if (startAnalysis(q.id)) n++; return n ? `Starting the analysis now, Captain. ${n} sample${n > 1 ? 's' : ''} on the instruments${n < raw.length ? '; the rest wait for a free instrument' : ''}.` : no('Every instrument is busy, Captain. The rest wait their turn.'); };
ORDERS['Analyse later'] = () => 'Understood, Captain. The samples keep. Tell me when you want them started.';
ORDERS['Slow for the recovery'] = () => (slowForRecovery() ? `Aye, Captain. Easing her down to ${BAY_SAFE_KT} knots for the recovery. Once the bay doors are closed I will bring her back to your speed.` : no('Nothing is waiting to come aboard, Captain, or we are slow enough already.'));
ORDERS['Keep slowing'] = () => { sim.s.speedAsk = null; return 'Keeping her easing down, Captain. We stop at the waypoint.'; };
ORDERS['Hold my speed'] = () => { const a = sim.s.speedAsk, kt = a ? Math.round(a.v * sim.maxKt() * 10) / 10 : 0; if (!sim.holdSpeed()) return no('There is no speed order waiting, Captain.'); return `Holding ${kt} knots, Captain. I will keep it through the waypoint.`; };
ORDERS['Reel in the comm buoy'] = async () => { const C = await import('../commsModel.js'); C.stowBuoy(); return 'Reeling the buoy in, Captain.'; };
// What the Captain says when picking an order: conversational, not a menu item (owner, 2026-11-27). The key is the order's id.
const SPLASH_ASK = 'Hold on, Captain. Let me check with Manny Tavares at the yard, and I will tell you where the work stands.';
const SAY = {
  'Assign a repair team': 'Assign a repair team …', 'Stand down a repair team': 'Stand down a repair team …', 'Finish the dock work': 'Finish the dock work.', 'Splash now': 'Splash now: stop the work, and we stay alongside.', 'Undock anyway': 'Undock anyway.',
  'Send a distress call': 'Nicole, send a distress call.', 'Distress call: for repairs': 'Send it: we need help with repairs.', 'Distress call: for defence': 'Send it: we need help to defend the ship.', 'Distress call: cancel': 'Cancel the call.', 'Release the helper': 'Release the ship alongside.',
  'Keep slowing': 'Keep slowing, and stop at the waypoint.', 'Hold my speed': 'Hold the speed I ordered.',
  'Status Report': 'How is the ship, ARIA?', 'XO has the con': 'You have the con.',
  'Engineering status report': 'How is she running, Ryan?', 'Crew health report': "How's the crew?",
  'Full sensor sweep': 'Give me a full map sweep.', 'Listen all round': 'Listen all round.', 'Run a listen sweep': 'Run a listen sweep.', 'Mapping on': 'Mapping sonar on.', 'Mapping off': 'Mapping sonar off.', 'Focus the sonar': 'Focus the sonar …', 'Launch all AURAs': 'Launch the AURAs.', 'Recall all AURAs': 'Bring the AURAs home.',
  'Go passive': 'Go passive.', 'Go active': 'Go active.', 'Sonar off': 'Switch the sonar off.', 'Set up a relay': 'Put an AURA up as a relay.', 'Stand down the relay': 'Bring the relay down.',
  'Resupply the ship': 'Open the port quote.', 'Send a repair crew': 'Repair the bay doors.', 'Slow for the recovery': 'Slow down for the AURA recovery.', 'Bring her aboard': 'Bring Remora aboard.', 'Start analysis': 'Start the analysis.', 'Send the debrief': 'Send them the debrief.', 'No debrief': 'No debrief this time.', 'Analyse later': 'Later. Keep the samples.', 'Remora: stand by': 'Have Remora stand by.', 'Cleared to dock': 'Tern, cleared to dock.', 'Tern: stand by': 'Tern, stand by.', 'Send a science report': 'Send a science report.', 'Send a position report': 'Send a position report.', 'Send an action report': 'Send an action report.', 'Hail the nearest contact': 'Call the nearest station.', 'Float the comm buoy': 'Float the comm buoy.', 'Remora: take a water sample': 'Have Remora take a water sample.', 'Remora: drill a core': 'Have Remora drill a core.', 'Remora: come home now': 'Bring Remora home now.', 'Reel in the comm buoy': 'Reel the buoy in.', 'Order the Tern to': 'Tell the Tern to …', 'Call back the Tern': 'Bring the Tern home.', 'Report on the Tern': "How's the Tern doing?",
  'Launch the Tern to': 'Get the Tern ready to go to …', 'Request departure clearance': 'Ask the harbour for departure clearance.',
  'Plot a search pattern': 'Plot a search pattern …', 'Make your depth': 'Take us to …', 'Make your heading': 'Steer …', 'Make your speed': 'Make our speed …', 'Make periscope depth': 'Periscope depth.', 'Navigate the route': 'Navigate the route.', 'Steer by hand': 'Take her off NAV. Steer by hand.',
  'Override the bay speed limit': 'Ignore the bay speed limit.', 'Restore the bay speed limit': 'Back to the bay speed limit.',
  'Open the bulkheads': 'Open the bulkheads.', 'Engage super cruise': 'Super cruise.', 'Set the super cruise speed': 'Super cruise at …', 'Disengage super cruise': 'Out of super cruise.',
};
const STATUS_SAY = { helm: 'How are things at the helm?', sensors: 'Anything out there, Alex?', communications: 'Any traffic, Nicole?', security: 'All quiet, Lieutenant?', science: 'How is the lab?' };
const sayFor = (t, id) => { const l = (t === 'Status report' && STATUS_SAY[id]) || SAY[t] || t; return t in PARAM && !l.endsWith('…') ? `${l} …` : l; };   // an order that asks for a value opens a menu: it ends with …
const sub = (l) => (l.endsWith('…') ? l : `${l} …`);   // a line that opens a menu
const works = (t, pleasantry) => pleasantry || t in ORDERS || t in PARAM;


// ---------- The orders menu ----------
// Orders sit in folders by what they do, and an order is only offered when it makes sense now: Dock or Undock, never both; Hug the floor or Stop hugging it.
// F(folder label, ...items). O(order text, show). Only orders listed here are offered (the old placeholder lines in saves are ignored).
const F = (label, ...items) => ({ label, items });
const O = (text, show = () => true) => ({ text, show });
const relayOut = () => sim.s.auras.some((w) => w.mode === 'relay' && !w.dead);
const ternOut = () => shuttle().state === 'out';
const atDock = () => !!(sim.s.at && sim.s.at.type === 'dock');
const underway = () => !sim.s.docked;
const nearBerth = () => underway() && !!sim.dockPoi() && toward(sim.s, sim.dockPoi()).nm < 2;   // just off the pier: still the place to ask for a course out to sea
const canSail = () => docked() || nearBerth();
// The orders that fit the moment, per crew member (owner, 2026-12-02). Shown first on the Captain's menu, and alone when they call him.
const CONTEXT = {
  helm: () => { const s = sim.s; return s.docked ? ['Undock'] : [...(s.speedAsk ? ['Keep slowing', 'Hold my speed'] : []), ...(aurasWaiting() ? ['Slow for the recovery'] : []), ...((s.at && s.at.type === 'dock') ? ['Dock'] : []), ...(!s.wpt && s.fixes && s.fixes.length ? ['Navigate the route'] : [])]; },
  sensors: () => (!sim.s.docked && !sim.s.sonar ? ['Go passive', 'Go active'] : []),
  engineering: () => (repairable().some((x) => !E.teamsOn(x.id)) && teamFree() ? ['Assign a repair team'] : []),   // damage is waiting for a team (B-088)
  communications: () => [...(shuttle().awaitClear ? ['Cleared to dock', 'Tern: stand by'] : []), ...(storyDebriefDue() ? ['Send the debrief'] : debriefReady() ? ['Send the debrief', 'No debrief'] : []), ...(reportAsked() ? [`Send a${reportAsked() === 'action' ? 'n' : ''} ${reportAsked()} report`] : []), ...(pendingGrants() > 0 && reportAsked() !== 'science' && !storyDebriefDue() ? ['Send a science report'] : [])],   // the report the mission asks for comes first (B-005)
  science: () => (sim.s.rov && !sim.s.rov.lost && !sim.s.rov.home ? ['Remora: come home now'] : sim.s.rov && sim.s.rov.home ? ['Bring her aboard', 'Remora: stand by'] : labSamples().some((q) => q.status === 'raw') ? ['Start analysis'] : []),
};
const TREE = {
  executiveOfficer: () => [
    F('Ship', O('Status Report'), O('XO has the con'), O('Resupply the ship', () => docked() && supplies() < 99.5)),
    F('Getting underway', O("Let's take her to sea", canSail), O("Let's go home", () => underway() && !!sim.dockPoi() && !atDock())),
  ],
  helm: () => [
    F('Depth', O('Make periscope depth', () => underway() && Math.abs(sim.s.depth - PERISCOPE_M) > 1.5), O('Make your depth', underway), O('Hug the floor', () => underway() && !sim.s.hug), O('Stop hugging the floor', () => !!sim.s.hug)),
    F('Heading', O('Navigate the route', () => underway() && !sim.s.wpt && sim.s.fixes.length > 0), O('Steer by hand', () => !!sim.s.wpt), O('Make your heading', underway), O('Come left', underway), O('Come right', underway)),
    F('Speed', O('Slow for the recovery', aurasWaiting), O('Keep slowing', () => !!sim.s.speedAsk), O('Hold my speed', () => !!sim.s.speedAsk), O('Make your speed', underway), O('All stop', () => underway() && (sim.s.speed > 0.1 || sim.s.throttle > 0)), O('Override the bay speed limit', () => bayDoorsOpen() && !bayState().override), O('Restore the bay speed limit', () => bayDoorsOpen() && !!bayState().override), O('Engage super cruise', () => underway() && !sim.s.cruise), O('Set the super cruise speed', underway), O('Disengage super cruise', () => !!sim.s.cruise)),
    F('Docking', O('Undock', docked), O("Let's take her to sea", canSail), O('Dock', () => underway() && atDock())),
    F('Navigation', O("Let's go home", () => underway() && !!sim.dockPoi() && !atDock()), O('Plot a search pattern', underway)),
    F('Ship', O('Status report')),
  ],
  sensors: () => [
    F('Sonar', O('Go passive', () => !sim.s.sonar || !!sim.s.sonarActive), O('Go active', () => !sim.s.sonarActive), O('Sonar off', () => !!sim.s.sonar), O('Focus the sonar', () => !!sim.s.sonar), O('Listen all round', () => sim.s.sonar && sim.s.beam != null), O('Run a listen sweep', () => sim.s.sonar && !sim.s.sonarActive && !sim.s.listen)),
    F('Mapping', O('Mapping on', () => sim.s.sonar && sim.s.mapping === false), O('Mapping off', () => sim.s.sonar && sim.s.mapping !== false), O('Full sensor sweep', () => underway() && sim.s.sonar)),
    haveAuras() && F('AURAs', O('Launch all AURAs', underway), O('Recall all AURAs', () => sim.s.auras.length > 0), O('Set up a relay', () => underway() && !relayOut()), O('Stand down the relay', relayOut)),
    F('Ship', O('Status report')),
  ],
  engineering: () => [F('Dry dock', O('Finish the dock work', splashPending), O('Splash now', splashPending), O('Undock anyway', splashPending)), F('Repairs', O('Assign a repair team', () => repairable().length > 0 && teamFree()), O('Stand down a repair team', () => staffed().length > 0)), F('Ship', O('Engineering status report'), O('Open the bulkheads', () => { const b = E.eng().bulk; return !b.fwd || !b.aft; }))],
  science: () => [F('Remora', O('Remora: take a water sample', () => !!(sim.s.rov && !sim.s.rov.lost)), O('Remora: drill a core', () => !!(sim.s.rov && !sim.s.rov.lost)), O('Remora: come home now', () => !!(sim.s.rov && !sim.s.rov.lost && !sim.s.rov.home)), O('Bring her aboard', () => !!(sim.s.rov && sim.s.rov.home)), O('Remora: stand by', () => !!(sim.s.rov && sim.s.rov.home))), F('Lab', O('Start analysis', () => labSamples().some((q) => q.status === 'raw')), O('Analyse later', () => labSamples().some((q) => q.status === 'raw'))), F('Ship', O('Status report'), O('Crew health report'))],
  communications: () => [
    F('Radio', O('Hail the nearest contact'), O('Send a distress call'), O('Distress call: for repairs', distressAsked), O('Distress call: for defence', distressAsked), O('Distress call: cancel', distressAsked), O('Release the helper', helperHere), O('Send the debrief', debriefReady), O('No debrief', debriefReady), O('Send a science report', () => reportReady('science')), O('Send a position report'), O('Send an action report', () => reportReady('action')), O('Request departure clearance', docked), O('Float the comm buoy', () => underway() && !(sim.s.ants && sim.s.ants.buoy && sim.s.ants.buoy.on)), O('Reel in the comm buoy', () => !!(sim.s.ants && sim.s.ants.buoy && sim.s.ants.buoy.on))),
    F('The Tern', O('Cleared to dock', () => !!shuttle().awaitClear), O('Tern: stand by', () => !!shuttle().awaitClear), O('Order the Tern to', ternOut), O('Call back the Tern', ternOut), O('Report on the Tern', ternOut)),
    F('Ship', O('Status report')),
  ],
  security: () => [F('The Tern', O('Launch the Tern to', () => !ternOut() && underway())), F('Ship', O('Status report'))],
};

// EMERGENCY: only orders that do something now, per crew member (owner, 2026-11-27). A crew member with none has no EMERGENCY folder.
const EMERGENCY = {
  executiveOfficer: () => [...(!sim.s.docked && incomingNow().length && readyDecoy() && !decoysOut().length ? ['Deploy countermeasures'] : []), alarmOn() ? 'Secure from General Alarm' : 'Sound General Alarm'],
  helm: () => (underway() ? ['All stop', 'All ahead flank', 'Emergency dive'] : []),
  engineering: () => { const e = E.eng(); return [...(bayState().doorDmg > 0 && !bayState().crew && !(bayState().broken && bayState().doorDmg <= 40) ? ['Send a repair crew'] : []), ...(underway() && sim.s.depth > 1 ? ['Emergency blow'] : []), ...(e.fire ? ['Discharge fire suppression'] : []), ...(e.bulk.fwd || e.bulk.aft ? ['Close the bulkheads'] : [])]; },
};

/** The order tables, for tools/crew_orders_test.py: every order the menus, the context and the emergency lists name must be one the crew can do (ORDERS or PARAM) and have a line to say. */
export const orderTables = () => ({ ORDERS, PARAM, SAY, TREE, CONTEXT, EMERGENCY });

export function mount(body, ctx, opts = {}) {
  body.classList.add('comm-menu');
  const crew = knownCrew();
  let page = 'crew', cur = null, cat = null, reply = null, greeted = false, param = null;
  // What the Captain is reading stays on screen; anything said meanwhile waits behind "Continue" (owner, 2026-11-27: a new line hijacked ARIA's introduction)
  let readTo = 0;
  const markRead = () => { readTo = cur ? transcript(cur.id).length : 0; };
  const unread = () => (cur ? transcript(cur.id).map((l, i) => ({ ...l, i })).slice(readTo).filter((l) => l.from === 'crew') : []);
  const advance = () => { const u = unread(); if (!u.length || (page !== 'reply' && page !== 'cat')) return false; reply = { said: null, text: u[0].text }; readTo = u[0].i + 1; page = 'reply'; render(); return true; };   // a tap outside the buttons goes on to the next queued line; only when none is left does it end the call (owner, 2026-12-04)
  const nextLine = () => { const u = unread(); if (!u.length) return null; return line(`Continue${u.length > 1 ? ` (${u.length})` : ''}`, advance); };
  // The menu is a tree of folders. A folder is { folder: true, label, title, kids }, a leaf is { label, run, cls }.
  // the menu as ordered: a waiting order is replaced by its opposite (picking it cancels the order)
  const swapQueued = (l) => [...new Set(l.map((t) => (queued(t) && opposite(t) ? opposite(t) : t)))];
  const orderLeaf = (t) => ({ label: sayFor(t, cur && cur.id), run: () => speak(t) });
  const orderKids = () => {   // the folders in TREE, each order shown only when it makes sense now
    const id = cur && cur.id, kids = [];
    for (const f of (TREE[id] ? TREE[id]().filter(Boolean) : [])) {
      const shown = swapQueued(f.items.filter((i) => (i.text in ORDERS || i.text in PARAM) && i.show()).map((i) => i.text)).map((text) => ({ text }));
      if (shown.length) kids.push({ folder: true, label: f.label, title: f.label, kids: shown.map((i) => orderLeaf(i.text)) });
    }
    const all = kids.flatMap((k) => k.kids);
    return all.length <= 6 ? all : kids;   // a few orders: show them straight away
  };
  const askKids = () => {
    const id = cur && cur.id, kids = [];
    const topics = topicsFor(id);
    if (topics.length) kids.push({ folder: true, label: 'Background', title: `Ask ${first(cur)} about …`, kids: topics.map((q) => ({ label: `${q.told ? '✓ ' : ''}${q.label}`, cls: q.told ? 'stub' : '', run: () => say(`Ask about ${q.label}`, askTopic(id, q.id)) })) });
    return kids;
  };
  // What fits the moment (owner, 2026-12-02: "are dialogues context sensitive?"): the orders this crew member would expect now, and decisions
  // they are waiting on. When they open the line only these are offered; when the Captain does, they come first.
  const contextLeaves = (extra = [], onlyExtra = false) => {   // onlyExtra: they called with something to say, so only the orders that answer it (owner, 2026-12-09: Nicole's "incoming message" offered a report)
    const id = cur && cur.id, top = [];
    const ro = id === 'sensors' && sim.reachOffer ? sim.reachOffer() : null;   // Alex's offer to send a relay toward a lost AURA: the Captain decides (owner, 2026-11-30)
    if (ro) {
      const h = auraName(ro.helper), l = auraName(ro.lost);
      top.push({ label: `Send ${h} as a relay toward ${l}`, cls: 'decide', run: () => { sim.acceptReach(); say(`Send ${h} as a relay toward ${l}.`, `Aye, Captain. ${h} is going out along ${l}'s last bearing. It stops short of our link limit, so we keep it.`); } },
        { label: `Keep ${h} in formation`, cls: 'decide', run: () => { sim.declineReach(); say(`Keep ${h} in formation.`, `Aye, Captain. ${h} stays with us. ${l} will have to find its own way back.`); } });
    }
    const shown = new Set((TREE[id] ? TREE[id]().filter(Boolean) : []).flatMap((f) => f.items.filter((i) => i.show()).map((i) => i.text)));   // only orders that make sense now
    const want = [...new Set([...extra, ...(!onlyExtra && CONTEXT[id] ? CONTEXT[id]() : [])])].filter((t) => (t in ORDERS || t in PARAM) && shown.has(t));
    return [...top, ...swapQueued(want).map((t) => ({ ...orderLeaf(t), cls: 'context' }))];
  };
  const cats = () => {
    const top = [...contextLeaves()];
    const ok = asOrdered(orderKids); if (ok.length) top.push({ folder: true, label: 'Orders', title: `Orders for ${first(cur)}`, kids: ok });
    const more = askKids().flatMap((f) => f.kids);   // the background topics (no "where can I read up": the manual is on the bridge, owner 2026-12-02)
    if (more.length) top.push({ folder: true, label: 'Something else', title: `Ask ${first(cur)} about …`, kids: more });
    const em = EMERGENCY[cur.id] ? swapQueued(EMERGENCY[cur.id]()) : []; if (em.length) top.push({ folder: true, label: 'EMERGENCY', cls: 'danger', title: 'EMERGENCY', kids: em.map((t) => ({ label: t, cls: 'danger', run: () => speak(t) })) });
    return top;
  };
  let trail = [];   // labels of the folders open now, outermost first. Looked up again on every draw, so the menu follows the ship's state.
  const openFolder = () => { let kids = cats(), f = null; for (const l of trail) { f = kids.find((k) => k.folder && k.label === l); if (!f) return null; kids = f.kids; } return f; };
  const line = (text, onclick, cls = '') => el('button', { class: `comm-line ${cls}`, text, onclick });
  const first = (c) => (c.id === 'executiveOfficer' ? 'ARIA' : c.name.replace(/^(Captain|Commander|Dr\.|Specialist|Engineer|Lieutenant) /, '').split(' ')[0]);
  const initial = (c) => c.name.replace(/^(Captain|Commander|Dr\.|Specialist|Engineer|Lieutenant) /, '')[0];

  // Say that again (owner, 2026-11-28: a pop-up can appear just as he taps, and is gone): the crew member's last message, shown again without logging it twice
  const lastLine = (id) => { const l = transcript(id).filter((x) => x.from === 'crew'); return l.length ? l[l.length - 1] : null; };
  const sayAgain = () => { const l = lastLine(cur.id); if (!l) return; reply = { said: 'Say that again.', text: l.text }; page = 'reply'; render(); };
  function say(text, done, you = true) {
    if (you && text) logLine(cur.id, 'you', text);
    if (done) logLine(cur.id, 'crew', done);
    reply = { said: text, text: done };
    page = 'reply'; markRead();
    render();
  }
  function speak(text) {
    const o = cur.dialogueOptions || {};
    const spoken = sayFor(text, cur.id);
    logLine(cur.id, 'you', spoken);   // before the order runs, so the running notes it starts land after it
    if (PARAM[text]) { const p = PARAM[text](); param = { said: spoken.replace(/ …$/, ''), key: text, ...p }; page = 'param'; render(); return; }
    if (ORDERS[text]) {
      const id = cur.id, run = () => ORDERS[text](ctx, id);
      if (STAGED_ORDERS.has(text)) { say(spoken, textOf(stage(run)), false); return; }
      if (ASK_ONLY.has(text)) { say(spoken, textOf(run()), false); return; }
      say(spoken, enqueue(id, text, text, run), false);
      if (text === 'Hail the nearest contact') queue[queue.length - 1].report = true;   // what the station answers is worth hearing
      return;
    }
    reply = { said: text, text: 'Say again, Captain?', stub: true }; page = 'reply'; render();
  }

  // Earlier lines scroll above; the newest thing the crew member said is always the big reply block below.
  const logView = (n, dropLast = false) => {
    let L = transcript(cur.id).slice(0, readTo || undefined).slice(-n); if (dropLast && L.length && L[L.length - 1].from === 'crew') L = L.slice(0, -1);   // only what has been read: newer lines wait behind Continue
    if (!L.length) return null;
    const box = el('div', { class: 'comm-log' }, ...L.map((l) => l.from === 'you' ? el('div', { class: 'cl you', text: `You: ${l.text}` }) : el('div', { class: 'cl crew' }, el('small', { text: first(cur) }), l.text)));
    requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
    return box;
  };
  const onLine = (e) => { if (cur && e.detail.id === cur.id && (page === 'reply' || page === 'cat')) render(); };
  document.addEventListener('crew-line', onLine);
  // ARIA asks for a decision while her line is already open (owner, 2026-11-28: the question came with no yes or no): show it with its choices.
  const onDecision = () => { if (cur && cur.id === 'executiveOfficer' && page !== 'decision' && page !== 'param' && pendingDecisions().length) { page = 'decision'; render(); } };
  document.addEventListener('inbox-change', onDecision);

  /** What a crew member says, with their portrait beside it when there is one (static portrait + speech box). */
  const sceneOn = () => !!(cur && page !== 'crew' && scenePic(cur.id));   // 90s dialogue screen: their picture fills the box, a text box carries the talk
  const withFace = (node) => { const f = !sceneOn() && cur && portrait(cur.id, 'comm-face'); return f ? faceRow(cur.id, f, node) : node; };
  /** Open the line to one crew member: their first meeting, a decision, what they were holding back, or the menu. */
  function pick(c) {
    cur = c; cat = null; readTo = 0;
    document.dispatchEvent(new CustomEvent('dialogue-complete', { detail: { characterId: c.id, dialogueId: 'first_contact' } }));   // reaching them is meeting them (tutorial)
    const met = !!gameState.getProperty('progress.met.' + c.id);
    if (c.id === 'executiveOfficer' && pendingDecisions().length) { gameState.updateProperty('progress.met.' + c.id, true); greeted = true; page = 'decision'; markRead(); render(); return; }   // ARIA is waiting for an answer
    if (INTRO[c.id] && !met) { gameState.updateProperty('progress.met.' + c.id, true); greeted = true;
      // just aboard, before the pin (owner, 2026-12-02): Washington, in the bay where the Captain arrives, sends him to his quarters
      const arriving = c.id === 'security' && !!opts.face && (gameState.getProperty('mission.objectives') || []).some((o) => o.id === 'meetTheCrew_pickup_communicator' && o.status !== 'completed');   // the pin not picked up yet (app.js commsLocked)
      const intro = INTRO[c.id] + (arriving ? ' ' + ARRIVAL_DIRECTIONS : ''); logLine(c.id, 'crew', fill(intro)); reply = { said: null, text: fill(intro), more: unreadFor(c.id) }; page = 'reply'; markRead(); render(); return; }   // more: what they held back waits behind the first meeting, one tap away (B-084)
    const one = takeHeldOne(c.id);   // what they tried to tell the Captain while he was elsewhere: ONE message per dialogue (the good-morning briefing first, then each other message on its own, B-084), and the orders that answer it
    if (one) { greeted = true; reply = { said: null, text: /\bCaptain\b/.test(one.text) ? one.text : `Captain, ${lcFirst(one.text)}`, held: true, called: !!opts.called, answers: one.choices, more: one.more }; page = 'reply'; } else page = 'cat';
    markRead(); render();
  }
  // developer: rewrite the line on screen (editText.js). The box has the keyboard; Save keeps it here and writes a bug note for Claude.
  function editLine(original) {
    const ta = el('textarea', { class: 'field', rows: 6 }); ta.value = rewrite(original, first(cur));
    const shield = el('div', { class: 'edit-shield' }, el('div', { class: 'edit-box' }, el('div', { class: 'lbl', text: `Rewrite ${first(cur)}'s line` }), ta,
      el('div', { class: 'row' },
        el('button', { class: 'btn primary', text: 'Save', onclick: () => { saveRewrite(original, ta.value, first(cur), ctx.place ? ctx.place() : ''); shield.remove(); render(); } }),
        el('button', { class: 'btn', text: 'Original', onclick: () => { ta.value = original; } }),
        el('button', { class: 'btn', text: 'Cancel', onclick: () => shield.remove() }))));
    shield.addEventListener('click', (e) => e.stopPropagation());   // not a tap outside the dialogue
    (body.closest('#comm-pop') || body).append(shield); ta.focus();
  }
  function render() {
    setOpenCrew(!cur || page === 'crew' ? null : cur.id);   // while we are on the line with someone, what they say is read as it comes
    let kids;
    if (!crew.length) kids = [el('div', { class: 'comm-head', text: 'No one else seems to be available right now…' })];
    else if (page === 'crew') {
      kids = [el('div', { class: 'comm-head pick-head', text: 'Who would you like to reach out to?' }),
        unreadCount() > 0 && el('div', { class: 'comm-waiting', text: 'You have messages waiting.' }),
        (() => { const last = crew.map((c) => ({ c, l: lastLine(c.id) })).filter((x) => x.l).sort((a, b) => b.l.at - a.l.at)[0];   // the latest message from anyone
          return last && line(`Repeat the last message (${first(last.c)})`, () => { cur = last.c; cat = null; readTo = 0; sayAgain(); }, 'back'); })(),
        el('div', { class: 'comm-tiles' }, ...(() => {   // laid out as the crew sit on the ship (owner, 2026-12-08): ARIA top centre; Nicole, Marcus, Alex; Dr Patel, Doyle, Washington. A slot stays empty until you have met them.
          const SLOTS = [null, 'executiveOfficer', null, 'communications', 'helm', 'sensors', 'science', 'engineering', 'security'], seat = new Set(SLOTS.filter(Boolean));
          return [...SLOTS.map((id) => (id ? crew.find((c) => c.id === id) || 'gap' : 'gap')), ...crew.filter((c) => !seat.has(c.id))];
        })().map((c) => (c === 'gap' ? el('span', { class: 'comm-tile gap' }) : el('button', { class: `comm-tile${unreadFor(c.id) > 0 ? ' waiting' : ''}`, onclick: () => pick(c) },   // big picture tiles (owner, 2026-12-08): picture, name, role
          el('span', { class: 'tile-pic' }, portrait(c.id, 'tile-face') || crewIcon(c.id) || initial(c), unreadFor(c.id) > 0 && el('span', { class: 'tile-badge', text: String(unreadFor(c.id)) })),
          el('b', { text: tileName(c.name) }), el('small', { text: c.role })))))];
    } else if (page === 'cat') {
      kids = [logView(5), withFace(el('div', {}, el('div', { class: 'comm-head', text: GREET[cur.id] || 'Yes, Captain?' }), el('div', { class: 'comm-who-label', text: `${cur.name} · ${cur.role}` }))),
        nextLine(),
        ...cats().map((f) => (f.folder ? line(sub(f.label), () => { trail = [f.label]; page = 'lines'; render(); }, f.cls || '') : line(f.label, f.run, f.cls || ''))),
        lastLine(cur.id) && line('Say again', sayAgain, 'back'),
        !opts.face && line('Ask someone else …', () => { page = 'crew'; render(); }, 'back'), line('That is all.', () => ctx.closeComm(), 'back')];
    } else if (page === 'lines') {
      const f = openFolder();
      if (!f) { trail = []; page = 'cat'; return render(); }
      kids = [el('div', { class: 'comm-head', text: f.title }),
        ...f.kids.map((k) => k.folder ? line(sub(k.label), () => { trail.push(k.label); render(); }, k.cls || '') : line(k.label, k.run, k.cls || '')),
        line('Back', () => { trail.pop(); if (!trail.length) page = 'cat'; render(); }, 'back')];
    } else if (page === 'decision') {
      const d = pendingDecisions()[0];
      if (!d) { page = 'cat'; return render(); }
      kids = [withFace(el('div', { class: 'comm-reply' }, el('small', { text: cur.name }), el('p', { text: fill(d.text) }))),
        ...d.options.map((o) => line(o.label, () => { say(o.label, decide(d.id, o.id)); }, 'decide')),
        line('Not yet', () => { page = 'crew'; render(); }, 'back')];
    } else if (page === 'param') {
      kids = [el('div', { class: 'comm-head', text: param.title }),
        el('div', { class: 'comm-chips' }, ...param.opts.map(([l, fn, custom]) => line(l, () => { if (custom) return custom((text) => say(`${param.said}: ${l.replace(/ …$/, '').replace(/^Custom /, '')}`, text)); const r = STAGED_ORDERS.has(param.key) ? textOf(stage(() => fn(ctx))) : fn.length === 0 && /Tern|Focus the sonar/.test(param.key) && !/^Make |^Go to …|^Run a search/.test(l) && !/…$/.test(l) ? enqueue(cur.id, `${param.key}: ${l}`, param.key, fn) : fn(ctx); if (r && typeof r === 'object') { param = { said: `${param.said}: ${l.replace(/ …$/, '')}`, key: param.key, ...r }; render(); } else say(`${param.said}: ${l}`, r); }, 'chip'))),
        line('Back', () => { page = 'lines'; render(); }, 'back')];
    } else {
      kids = [!reply.stub && logView(8, true),
        reply.said && el('div', { class: 'comm-you', text: `You: ${reply.said}` }),
        withFace(el('div', { class: 'comm-reply' + (reply.stub ? ' stub' : '') }, el('small', { text: cur.name }), el('p', { text: rewrite(reply.text, first(cur)) }), editOn() && !reply.stub && el('button', { class: 'comm-pencil', text: '✎', 'aria-label': 'Rewrite this line', onclick: () => editLine(reply.text) }))),
        nextLine(),
        reply.more > 0 && line(`Next message (${reply.more} more)`, () => pick(cur), ''),   // the next held message is its own dialogue (B-084)
        ...(reply.held && reply.called
          ? [...contextLeaves(reply.answers || [], true).map((k) => line(k.label, k.run, k.cls || '')), line('That is all.', () => ctx.closeComm(), 'back')]   // they called: only what answers them
          : [...((reply.held || sim.s.speedAsk) ? contextLeaves(reply.answers || [], !!reply.held).map((k) => line(k.label, k.run, k.cls || '')) : []),   // a question is waiting (held, or Marcus's speed question): its answers come first (owner, 2026-12-05)
            line(`${first(cur)}, I need something`, () => { page = 'cat'; render(); }, 'back'),
            !opts.face && line('Ask someone else …', () => { page = 'crew'; render(); }, 'back'),   // face to face before the pin: nobody else to call
            line('That is all.', () => ctx.closeComm(), 'back')])];
    }
    if (sceneOn()) {   // the retro dialogue screen: tap a choice, or tap the picture to end the call (app.js closes on a tap outside buttons and text)
      body.closest('#comm-pop')?.classList.add('rd-on');
      body.replaceChildren(sceneScreen(cur.id, el('div', { class: 'rd-box comm-page' }, el('div', { class: 'rd-name', text: cur.name.toUpperCase() }), ...kids.filter(Boolean))));
      const box = body.querySelector('.rd-box'), more = el('button', { class: 'rd-more', text: '▼', 'aria-label': 'More', onclick: () => box.scrollBy({ top: box.clientHeight * 0.7, behavior: 'smooth' }) });
      box.append(more); const chk = () => more.classList.toggle('on', box.scrollTop + box.clientHeight < box.scrollHeight - 6);   // more below: show the arrow
      box.addEventListener('scroll', chk, { passive: true }); requestAnimationFrame(chk);
    } else {
      body.closest('#comm-pop')?.classList.remove('rd-on');
      body.replaceChildren(el('div', { class: 'comm-page' }, ...kids.filter(Boolean)));
    }
  }
  const want = opts.who && crew.find((c) => c.id === opts.who);
  if (want) pick(want); else render();   // opened on one person: a tap on them on the bridge, or they called in
  return { who: () => (page === 'crew' || !cur ? null : cur.id), update() {}, advance, destroy() { flushOrders(); setOpenCrew(null); document.removeEventListener('crew-line', onLine); document.removeEventListener('inbox-change', onDecision); } };
}
