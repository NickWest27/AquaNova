// Pushing the jets in the Sea Trials (owner, 2026-11-26, reworked 2026-11-28). After the full-speed trial Marcus asks, through ARIA,
// to try a knot more, again and again, until the Captain says stop or something gives (light damage, shown on the engineering computer).
import { sim, MAX_KT } from './sim.js';
import { gameState } from './persist.js';
import { offerDecision, pendingDecisions } from './aria.js';
import { tell, say } from './notify.js';
import { toast } from './util.js';
import { sfx } from './audio.js';
import { eng, SYSTEMS, teamsOn, repairCap } from './engineering.js';
import { traffic } from './traffic.js';

// The escort (owner, 2026-11-27): while Sea Trials runs, two friendly ships patrol the Trials AO on AIS, as Admiral Okafor's letter promised.
// A: one end of the patrol leg, B: the other, L: its length in nm (posAt in traffic.js walks it back and forth).
const ESCORTS = [
  { id: 'esc:seaward', name: 'UOA Seaward', kind: 'research', faction: 'oera', factionName: 'U.O.A.', stance: 'friendly', label: 'Support ship', size: 3, kt: 8, A: { lat: 39.82, lon: -71.17 }, B: { lat: 39.82, lon: -70.83 }, L: 15.7, phase: 0.2, boldness: 0, ais: true, bias: 0, escort: true },
  { id: 'esc:vigilant', name: 'CGC Vigilant', kind: 'patrol', faction: 'civil', factionName: 'Civil Harbour Authority', stance: 'friendly', label: 'Patrol cutter', size: 2, kt: 14, A: { lat: 40.02, lon: -70.95 }, B: { lat: 39.78, lon: -71.05 }, L: 15.4, phase: 0.7, boldness: 0, ais: true, bias: 0, escort: true },
];
const trialsRunning = () => (gameState.getProperty('mission.objectives') || []).some((o) => o.missionId === 'seaTrialsAO');

// The jets test (owner, 2026-11-28). Depth is only a certification tick (300 m) and super cruise is not pushed. The hydro-jets are the real
// test: after the full-speed trial Marcus keeps asking to try a knot more, each step riskier, until something gives. The last speed reached
// without damage is the ship's top speed on the jets from then on (sim.jetTop). Backing off keeps the speed reached so far.
const STEP_KT = 1, RISK0 = 0.1, RISK_STEP = 0.12;   // 15 kt: 10%, 16 kt: 22%, 17 kt: 34% ...
// Who says what (owner, 2026-11-29): Marcus tells ARIA how the helm is handling, Chief Doyle how the engine and jets are handling,
// and ARIA puts it to the Captain: push her further, or back it off.
// one line a step (B-127: the last line repeated from 16 knots on)
const HELM = ['the helm answers cleanly and she tracks straight', 'she is a little light at the stern but still answering well', 'she is starting to buck and he is working for it', 'she is fighting him now, and he says so', 'the wheel is shaking in his hands', 'she wants to wander and he has to catch her every few seconds', 'he is holding her with both arms and not much to spare', 'he says she is barely steerable, and he means it'];
const JETS = ['the hydro-jets are running cool and he can take them past their rating', 'the jets are hot but inside his limits', 'the jets are near the red line and he would not stay there long', 'the jets are past anything he has seen and he does not like the noise', 'the bearings are complaining and the pumps are flat out', 'something aft is vibrating that he cannot trace', 'the temperatures are climbing faster than he can bleed them off', 'it is a question of which part lets go first'];
export const TRIALS = {
  speed: { obj: 'seaTrialsAO_speed', who: 'helm', name: 'Marcus', unit: 'kt', hit: ['propulsion'],
    ask: (b, t, step) => `{captain}, we are holding ${b} knots on the hydro-jets. Marcus reports ${HELM[Math.min(step, HELM.length - 1)]}. Chief Doyle reports ${JETS[Math.min(step, JETS.length - 1)]}. Shall we push her to ${t} knots, or back it off?`,
    ok: (t) => `${t} knots on the jets, Captain. Holding her there.`,
    record: (t) => `Top speed on the hydro-jets: ${t} knots, found in the Sea Trials (rated ${MAX_KT}).` },
};
/** Marcus briefs super cruise once the jets trial is done (owner, 2026-12-02: nobody said what to do next, or what super cruise needs). */
export const CRUISE_BRIEF = 'Next is super cruise, Captain. The rules first. She needs deep water: 120 metres under her, and the same for 9 miles ahead, so keep off the shelf and point her south. She needs 10 metres of water over her, or the gas envelope breaks the surface. Any other power order drops her out, and so does shallow water ahead. She is loud, and blind astern, while she runs. Tap Cruise on the Helm, or tell me, when you are ready.';
const DMG = [8, 18];   // light damage: this much health off one system

const st = () => gameState.getProperty('progress.trials') || {};   // { speed: { top, done }, push: { kind, target } }
const put = (v) => gameState.updateProperty('progress.trials', v);
const objActive = (id) => ((gameState.getProperty('mission.objectives') || []).find((o) => o.id === id) || {}).status === 'active';
const objDone = (id) => ((gameState.getProperty('mission.objectives') || []).find((o) => o.id === id) || {}).status === 'completed';
const commOpen = () => { const c = typeof document !== 'undefined' && document.getElementById('comm-pop'); return !!(c && !c.hidden); };
const trialsOn = () => (gameState.getProperty('mission.objectives') || []).some((o) => o.missionId === 'seaTrialsAO');

/** The ship's records (logbook too). records().speed = top speed on the jets found in the trials. */
export const records = () => gameState.getProperty('progress.records') || {};
/** The jets' top speed: the trials' result, or their rating. */
export const jetTop = () => Math.max(MAX_KT, records().speed || 0);
sim.jetTop = jetTop;

const topNow = (t) => (t.speed && t.speed.top) || MAX_KT;
function offer(top) {
  const to = top + STEP_KT;
  return offerDecision({ id: `trials_speed_${to}`, text: TRIALS.speed.ask(top, to, Math.round((top - MAX_KT) / STEP_KT)), options: [
    { id: 'push', label: `Push her to ${to} kt`, reply: 'Aye, {captain}. Marcus is on it.', actions: [{ type: 'set_property', property: 'progress.trials.push', value: { kind: 'speed', target: to } }] },
    { id: 'hold', label: 'Back it off', reply: `Backing her off, {captain}. ${top} knots is her top speed.`, actions: [{ type: 'set_property', property: 'progress.trials.speed', value: { top, done: true } }] },
  ] });
}
function setTop(kt) {
  const rec = { ...records(), speed: kt }; gameState.updateProperty('progress.records', rec);
  const fs = (gameState.getProperty('mission.discoveries') || []).filter((f) => f.id !== 'record-speed');
  gameState.updateProperty('mission.discoveries', [...fs, { id: 'record-speed', name: 'Top speed', description: TRIALS.speed.record(kt), type: 'record' }]);   // in PED Findings
}

let waitUntil = 0;
const said = { start: null, wait: null };
function check() {
  const s = sim.s, t = st();
  if (t.push) {   // a push in progress: Marcus runs the jets up, then we see what happened
    const T = TRIALS.speed, target = t.push.target, top = topNow(t), pk = 'speed' + target;
    if (commOpen()) return;   // orders go once the communicator is closed (owner, 2026-11-29)
    if (said.start !== pk) { said.start = pk; said.wait = null; }   // no 'opening up' line (owner, 2026-11-29: too much talk); ARIA's next question carries the report
    if (s.cruise) { if (said.wait !== pk) { said.wait = pk; tell(T.who, `Take us out of super cruise, Captain. This one is on the hydro-jets alone. Then I will open them up to ${target} knots.`, 'mission'); } return; }
    s.overdrive = { kind: 'speed', f: target / MAX_KT }; s.throttle = 1;
    if (s.speed < target - 0.3) return;
    s.overdrive = null;
    const step = Math.round((target - MAX_KT) / STEP_KT), risk = Math.min(0.95, RISK0 + RISK_STEP * (step - 1));
    if (Math.random() < risk) {   // something gave: the last safe speed is her top speed
      const e = eng(), id = T.hit[Math.floor(Math.random() * T.hit.length)], d = Math.round(DMG[0] + Math.random() * (DMG[1] - DMG[0]));
      e.health[id] = Math.max(0, e.health[id] - d);
      const name = SYSTEMS.find((x) => x.id === id).name;
      sfx('impact');
      say('engineering', `We touched ${target} knots, Captain, but we paid for it. ${name} took ${d}% damage. It is on the engineering computer for a repair team, and the yard at Woods Hole will finish the job. ${top} knots is her safe top speed. I would not push her past it. Nothing here stops the trials: super cruise is next.`, 'error', { notice: `DAMAGE: ${name.toUpperCase()} ${d}%` });
      setTop(top); put({ ...t, push: null, speed: { top, done: true }, damage: { id, name } });
    } else {
      toast(`JETS HOLDING ${target} KT`);   // a short ship notice instead of Marcus talking
      setTop(target); put({ ...t, push: null, speed: { top: target, done: false } });
      waitUntil = sim.s.clock + 15;   // a breather on the ship's clock (15 s), then Marcus and Chief Doyle report through ARIA
    }
    return;
  }
  if (!trialsOn() || sim.s.clock < waitUntil) return;
  if (t.damage) {   // the damage comes first (B-128): a team on it, or the Captain says carry on
    const id = t.damage.id, ans = ((gameState.getProperty('progress.decisions') || {}).made || {})['trials_damage_' + id];
    if (ans || teamsOn(id) > 0 || eng().health[id] >= repairCap(id)) { put({ ...t, damage: null }); return; }
    if (!commOpen()) offerDecision({ id: 'trials_damage_' + id, text: `{captain}, ${t.damage.name} is damaged. I suggest we see to it before the next test: send a team from the engineering computer. Or shall we carry on as we are?`, options: [{ id: 'on', label: 'Carry on as we are', reply: 'Understood, {captain}. The damage stays on the list.', actions: [] }] });
    return;
  }
  if (pendingDecisions().some((d) => d.id.startsWith('trials_speed'))) return;   // one question at a time
  if (t.speed && t.speed.done && !t.briefed && objActive('seaTrialsAO_cruise') && !commOpen()) {   // what next, and the rules of super cruise (owner, 2026-12-02)
    put({ ...t, briefed: true });
    say('helm', CRUISE_BRIEF, 'mission');
    return;
  }
  if (!objDone(TRIALS.speed.obj) || (t.speed && t.speed.done)) return;
  if (!t.speed) put({ ...t, speed: { top: MAX_KT, done: false } });
  offer(topNow(st()));
}
/** Tests: skip the breather between offers. */
export const skipWait = () => { waitUntil = 0; };
// A logbook revert puts the game back before the trials: forget what was said and any push in hand.
if (typeof document !== 'undefined') document.addEventListener('game-reverted', () => { waitUntil = 0; said.start = null; said.wait = null; sim.s.overdrive = null; });
let acc = 0;
sim.hooks.push((dt) => { acc += dt; if (acc < 1) return; acc = 0; try { traffic.escorts = trialsRunning() ? ESCORTS : []; check(); } catch (e) { console.warn('trials', e); } });
