// Distress call (owner, 2026-12-20, B-092 to B-094; plan: docs/DISTRESS_PLAN.md). Nicole asks nearby ships for help on a band that really reaches them.
// A friendly ship comes alongside and adds one repair team (repairs only) for up to 30 game minutes; for a call for defence only an armed friendly ship comes,
// and it only raises an enemy's chance to break off. Everyone on the band hears the call, so hostile ships may come for us. It costs supplies when the helper leaves.
// State is `mission.distress` (saved with the game); the helper's team is read by engineering.js through sim.helperTeams.
import { sim, toward, PERISCOPE_M } from './sim.js';
import { traffic, allVessels, posAt, vhfNm, seededU } from './traffic.js';
import { gameState } from './persist.js';
import { say } from './notify.js';
import { useSupplies } from './economy.js';
import { bandOpen, lpiRange } from './commsModel.js';
import { groupOf, isEnemy } from './reputation.js';

export const D = {
  cooldown_s: 3600, miss_cooldown_s: 300, again_s: 6 * 3600, stay_s: 1800, slow_kt: 6, leave_kt: 10, alongside_nm: 0.12, hold_nm: 0.35, accel_kts: 0.25, defence_nm: 6, check_s: 10, flee_s: 600,
  hf_nm: 60, bands: ['VHF', 'HF', 'UHF', 'LPI'],
  armed: { patrol: 0.5, navy: 0.8, navysub: 0.7 },   // the kinds that carry arms, and their strength
  sat: ['patrol', 'navy', 'navysub', 'research', 'harbour', 'tender', 'dsv', 'survey'],   // the kinds that have satellite comms
  cost: { patrol: 0.04, navy: 0.04, navysub: 0.04, harbour: 0.04, tender: 0.08, research: 0.08, survey: 0.08, dsv: 0.08, default: 0.15 },   // supplies, percent per minute alongside
};
const KEY = 'mission.distress';
const st = () => gameState.getProperty(KEY) || { phase: 'idle', cooldownUntil: 0, helped: {} };
const put = (o) => { gameState.updateProperty(KEY, o); return o; };
export const state = () => st();
const NM = 60;

// Nicole's words (Story may rewrite them: they are all here)
export const LINES = {
  warn: 'Captain, a distress call goes out on the open band: everyone in range hears it, friend or enemy, and they will know where we are. Shall I send it for repairs or for defence?',
  cancelled: 'Aye, Captain. No call sent.',
  cooldown: (m) => `We called for help a short while ago, Captain. We cannot call again for ${m} minutes.`,
  busy: 'We already have help on the way, Captain.',
  nothing: 'Our masts are down and no band can carry a call, Captain. We need periscope depth, or the buoy or a relay up.',
  sent: (band, who, brg, nm, eta) => `Sent on ${band}, Captain. ${who} answers: bearing ${brg}, ${nm} miles, about ${eta} minutes. They will come alongside; we need to be under ${D.slow_kt} knots.`,
  silent: (band) => `Sent on ${band}, Captain, and nobody friendly answered. ${'The call was heard by anyone in range.'}`,
  slow: (who) => `${who} is close, Captain. We need to be under ${D.slow_kt} knots for them to come alongside.`,
  alongside: (who, kind) => `${who} is alongside, Captain, and their repair team is on our lists for ${kind === 'defence' ? 'the fight and ' : ''}repairs, up to ${D.stay_s / 60} minutes. Tell me when to release them.`,
  engage: (who, enemy) => `${who} is engaging ${enemy}, Captain.`,
  broke: (enemy) => `${enemy} has broken off.`,
  stood: (enemy) => `${enemy} is standing off.`,
  left: (who, mins, pct, why) => `${who} has ${why}, Captain, after ${mins} minutes alongside. It cost us ${pct.toFixed(1)} percent of our supplies.`,
  gone: 'The ship that was coming to us is gone from our scope, Captain. The call is over.',
};

// ---- who can hear a call on a band ----
const alive = (v) => !traffic.sunk.has(v.id) && !traffic.disabled.has(v.id) && !v.falseContact && !v.ordnance;
const nmTo = (v) => toward(sim.s, posAt(v, sim.s.clock)).nm;
/** Does this vessel hear a call on this band from us now? */
export function hears(v, band) {
  const nm = nmTo(v), up = !v.sub || (v.depth || 0) <= PERISCOPE_M;   // a submarine hears radio only at periscope depth
  if (band === 'VHF') return up && nm <= vhfNm(sim.s);
  if (band === 'HF') return up && nm <= D.hf_nm;
  if (band === 'UHF') return up && D.sat.includes(v.kind);
  if (band === 'LPI') return !!v.sub && nm <= lpiRange();
  return false;
}
const friendly = (v) => v.stance === 'friendly';
const enemyGroup = (v) => { try { return isEnemy(groupOf(v.faction || '')); } catch (e) { return true; } };   // (a hostile stance is enough while the standings are not loaded)
const armed = (v) => !!D.armed[v.kind];
/** The bands the ship can use now, in the order they are tried. */
export const usableBands = () => D.bands.filter((b) => bandOpen(b));
const brgText = (b) => String(Math.round(((b % 360) + 360) % 360)).padStart(3, '0');

// ---- the order ----
/** Nicole's warning; the Captain answers with callFor('repairs' | 'defence') or cancels. */
export function ask() {
  const s = st(); if (s.phase === 'coming' || s.phase === 'alongside') return { ok: false, text: LINES.busy };
  if (s.cooldownUntil > sim.s.clock) return { ok: false, text: LINES.cooldown(Math.ceil((s.cooldownUntil - sim.s.clock) / 60)) };
  if (!usableBands().length) return { ok: false, text: LINES.nothing };
  put({ ...s, phase: 'asked' }); return { ok: true, text: LINES.warn };
}
export const asked = () => st().phase === 'asked';
export function cancel() { const s = st(); if (s.phase === 'asked') put({ ...s, phase: 'idle' }); return LINES.cancelled; }
/** Send the call. kind: 'repairs' or 'defence'. */
export function callFor(kind) {
  const s = st(), now = sim.s.clock, def = kind === 'defence';
  if (s.phase === 'coming' || s.phase === 'alongside') return { ok: false, text: LINES.busy };
  if (s.cooldownUntil > now) return { ok: false, text: LINES.cooldown(Math.ceil((s.cooldownUntil - now) / 60)) };
  const bands = usableBands(); if (!bands.length) return { ok: false, text: LINES.nothing };
  const vs = allVessels().filter(alive), can = (v, b) => friendly(v) && (!def || armed(v)) && !((s.helped || {})[v.id] > now) && hears(v, b);
  const band = bands.find((b) => vs.some((v) => can(v, b))) || bands[0];
  alertHostile(vs, band);   // the call is heard by everyone on the band: the enemy may come for us
  const cands = vs.filter((v) => can(v, band)).sort((a, b) => nmTo(a) / Math.max(1, a.kt) - nmTo(b) / Math.max(1, b.kt));
  const bandName = { VHF: 'VHF channel 16', HF: 'the HF distress watch', UHF: 'the satellite link', LPI: 'LPI' }[band];
  if (!cands.length) { put({ ...s, phase: 'idle', cooldownUntil: now + D.miss_cooldown_s }); return { ok: true, text: LINES.silent(bandName) }; }
  const v = cands[0], p = posAt(v, now), t = toward(sim.s, p), eta = Math.max(1, Math.round((t.nm / Math.max(3, v.kt * 1.5)) * 60));
  v.assist = true; v.ident = true; v.identReal = true; v.dyn = { lat: p.lat, lon: p.lon, hdg: p.hdg }; v.vNow = v.kt;   // it answered: we have met
  put({ phase: 'coming', kind: def ? 'defence' : 'repairs', band, res: { id: v.id, name: v.name, vkind: v.kind, armed: armed(v) }, calledAt: now, cooldownUntil: now + D.cooldown_s, helped: { ...(s.helped || {}), [v.id]: now + D.again_s }, slowSaid: false, engaged: {} });
  return { ok: true, text: LINES.sent(bandName, v.name, brgText(t.brg), t.nm.toFixed(0), eta) };
}
/** A hostile ship that hears the call may come for us (the same reaction as a ship that hears us: its boldness decides in traffic.js). */
function alertHostile(vs, band) {
  for (const v of vs) if (v.stance === 'hostile' && hears(v, band) && nmTo(v) <= 20 && !v.dyn) { const p = posAt(v, sim.s.clock); v.dyn = { lat: p.lat, lon: p.lon, hdg: p.hdg }; v.heardYouAt = sim.s.clock; }
}
export function release(why = 'been released') {
  const s = st(); if (s.phase !== 'alongside' && s.phase !== 'coming') return { ok: false, text: 'We have no one alongside, Captain.' };
  return { ok: true, text: finish(why) };
}
export const helperAlongside = () => st().phase === 'alongside';
export const helperComing = () => st().phase === 'coming';

function finish(why) {
  const s = st(), now = sim.s.clock, v = allVessels().find((x) => x.id === (s.res && s.res.id));
  const mins = s.since != null ? Math.max(0, Math.round((now - s.since) / 60)) : 0, rate = D.cost[(s.res && s.res.vkind)] ?? D.cost.default, pct = s.since != null ? rate * ((now - s.since) / 60) : 0;
  if (pct > 0) useSupplies(pct, true);
  if (v) { v.assist = false; const p = v.dyn || posAt(v, now); v.dyn = { lat: p.lat, lon: p.lon, hdg: p.hdg }; }   // it sails off (traffic.js moves a reacting friendly ship away); it is back on its leg once far
  put({ ...s, phase: 'idle', res: null, since: null, until: null, cooldownUntil: Math.max(s.cooldownUntil || 0, now + D.cooldown_s) });
  if (sim.onHelperLeft) sim.onHelperLeft();
  const text = LINES.left(s.res ? s.res.name : 'The helper', mins, pct, why);
  say('comms', text, 'mission'); return text;
}

// ---- each step ----
sim.helperTeams = () => (st().phase === 'alongside' ? 1 : 0);
let last = null;
sim.hooks.push(() => {
  const s = st(), now = sim.s.clock; if (s.phase !== 'coming' && s.phase !== 'alongside') { last = now; return; }
  const dt = last == null ? 0 : Math.min(30, Math.max(0, now - last)); last = now; if (dt <= 0) return;
  const v = allVessels().find((x) => x.id === (s.res && s.res.id));
  if (!v || !alive(v)) { put({ ...s, phase: 'idle', res: null, since: null }); if (sim.onHelperLeft) sim.onHelperLeft(); say('comms', LINES.gone, 'mission'); return; }
  const ship = sim.s, kx = Math.max(0.2, Math.cos((ship.lat * Math.PI) / 180)), ha = ((ship.heading + 90) * Math.PI) / 180;
  const abeam = (nm) => ({ lat: ship.lat + (Math.cos(ha) * nm) / NM, lon: ship.lon + (Math.sin(ha) * nm) / (NM * kx) });
  const cur = v.dyn || posAt(v, now);
  if (s.phase === 'coming') {
    const goal = abeam(D.alongside_nm * 0.7), t = toward(cur, goal), near = t.nm <= D.hold_nm, tooFast = ship.speed > D.slow_kt;
    if (near && tooFast && !s.slowSaid) { put({ ...s, slowSaid: true }); say('comms', LINES.slow(v.name), 'mission'); }
    const want = near && tooFast ? Math.max(2, ship.speed) : Math.max(3, Math.min(v.kt * 1.5, t.nm * 25 + ship.speed)), acc = D.accel_kts * dt;   // slows as it closes
    v.vNow = (v.vNow == null ? v.kt : v.vNow) + Math.max(-acc * 2, Math.min(acc, want - (v.vNow == null ? v.kt : v.vNow)));
    const step = Math.min((v.vNow * dt) / 3600, near && tooFast ? Math.max(0, t.nm - D.hold_nm) : t.nm), a = (t.brg * Math.PI) / 180;
    v.dyn = { lat: cur.lat + (Math.cos(a) * step) / NM, lon: cur.lon + (Math.sin(a) * step) / (NM * Math.max(0.2, Math.cos((cur.lat * Math.PI) / 180))), hdg: t.brg };
    if (t.nm <= D.alongside_nm && !tooFast) {
      put({ ...st(), phase: 'alongside', since: now, until: now + D.stay_s });
      say('comms', LINES.alongside(v.name, s.kind), 'mission');
    }
    return;
  }
  // alongside: it keeps station abeam and moves with us
  const g = abeam(D.alongside_nm * 0.7); v.dyn = { lat: g.lat, lon: g.lon, hdg: ship.heading }; v.vNow = ship.speed;
  if (now >= s.until) { finish('finished and gone'); return; }
  if (ship.docked) { finish('left as we docked'); return; }
  if (ship.speed > D.leave_kt) { finish('fallen away as we got under way'); return; }
  // defence: an armed helper makes a common enemy more likely to break off (a chance, never a guarantee)
  if (s.res && s.res.armed && now - (s.lastCheck || 0) >= D.check_s) {
    const slot = Math.floor(now / D.check_s), eng = { ...(s.engaged || {}) }; let changed = false;
    for (const e of allVessels()) {
      if (e.stance !== 'hostile' || !alive(e) || e.assist || !enemyGroup(e)) continue;
      const nmE = toward(cur, posAt(e, now)).nm; if (nmE > D.defence_nm) continue;
      if (!eng[e.id]) { eng[e.id] = 1; changed = true; say('comms', LINES.engage(s.res.name, e.name || 'the enemy'), 'mission'); }
      const strength = D.armed[s.res.vkind] || 0.5, theirs = 0.25 + (e.size || 1) * 0.2 + (e.boldness || 0) * 0.3, p = strength / (strength + theirs) * 0.35;   // by strength
      if (e.fleeFrom == null && seededU(e.id, 'assist', slot) < p) { e.fleeFrom = { lat: cur.lat, lon: cur.lon }; e.spooked = true; if (!e.dyn) { const q = posAt(e, now); e.dyn = { lat: q.lat, lon: q.lon, hdg: q.hdg }; } eng[e.id] = 2; changed = true; say('comms', LINES.broke(e.name || 'the enemy'), 'mission'); }
    }
    put({ ...st(), lastCheck: now, engaged: changed ? eng : s.engaged });
  }
});
/** The status of the helper for the NAV page (a tag and its ETA): null when there is none. */
export function helperInfo() {
  const s = st(); if (!s.res || (s.phase !== 'coming' && s.phase !== 'alongside')) return null;
  const v = allVessels().find((x) => x.id === s.res.id); if (!v) return null;
  const nm = nmTo(v); return { id: v.id, name: v.name, phase: s.phase, nm, etaS: s.phase === 'coming' ? Math.round((nm / Math.max(1, v.vNow || v.kt)) * 3600) : 0, until: s.until || 0 };
}
sim.helperInfo = helperInfo;   // for the contact record (sonar.js rec.assist)
