// What other ships carry and fire (owner, 2026-12-03). Navy ships have MAKOs, MAKO-Vs and decoys; pirates have low quality MAKOs, MAKO-Vs and decoys;
//   poachers have low quality MAKOs and decoys; everyone else only low quality decoys (data/world/traffic.json `loadouts`). Subs follow the same rule as surface ships.
// Who launches a MAKO at whom (`fire`): pirates at any ship (and at the Aqua Nova), poachers only at the Aqua Nova, navy ships at pirates and poachers. A ship has a limited rack, and reloads for a while after each send.
// A round (or a decoy) from another ship is a noisy "vessel" of its own (kind 'round' or 'decoy', listed in traffic.ordnance), so the sonar hears it, the track gets a fix quickly, and our own MAKO can be sent at it.
//   The plot draws a MAKO as a letter T and a decoy as a letter D: red when it comes at us, yellow when it is ours, orange when we do not know whose it is (a MAKO between other ships).
// A round steers at where its target seems to be (the nearest decoy of the target's, else the target with a position error), locks onto the nearest noise source inside SEEKER_NM,
//   is spent on a decoy, and otherwise meets its target with a chance (quality x the target's speed). A target that sees a MAKO close drops a decoy if it has one.
import { sim } from './sim.js';
import { traffic, posAt, allVessels } from './traffic.js';
import { say } from './notify.js';
import { gameState } from './persist.js';
import { def, decoysOut, readyDecoy, leadPoint, rng, enemyFixError, hooks, disable, healthOf, sizeOf, DAMAGE, ROUND_KT, AIR_KT, LRC_RUN_S, SPLASH_NM, AIR_PK_LOSS, SEEKER_NM, HIT_NM, MARK_HOLD_S, DECOY_S, DECOY_NOISE_NM, SURFACE_M } from './defense.js';
import { applyOutcome, groupOf } from './reputation.js';
import { SYSTEMS, eng } from './engineering.js';

const NM = 60;
export const IN_PK = 0.7, IN_DAMAGE = 15, IN_FIX_NM = 0.3, RUN_S_NPC = 480, SYS_HIT = [25, 50];   // a hit also takes SYS_HIT[0]..[1] health off one system
export const ROUND_COL = { hostile: '#FF004D', ours: '#FFEC27', unknown: '#FFA300' };   // palette: red, yellow, orange

const cfg = () => traffic.cfg || { loadouts: {}, fire: {} };
const K = (lat) => Math.cos((lat * Math.PI) / 180);
const nmBetween = (a, b) => Math.hypot((b.lat - a.lat) * NM, (b.lon - a.lon) * NM * K(a.lat));
const bearing = (a, b) => ((Math.atan2((b.lon - a.lon) * K(a.lat), b.lat - a.lat) * 180) / Math.PI + 360) % 360;
const live = (x) => !traffic.disabled.has(x.id) && !traffic.sunk.has(x.id);
const isOrd = (x) => x.kind === 'round' || x.kind === 'decoy';

/** What a ship carries: { ctr?: {n,q}, lrc?, decoy? } by its faction. */
export const loadoutOf = (v) => { const L = cfg().loadouts || {}; return L[v.faction] || L.default || {}; };
/** Its rack now (made the first time it is asked for). */
export function rackOf(v) {
  const d = def(); if (!d.arms) d.arms = {};
  if (!d.arms[v.id]) { const L = loadoutOf(v), r = { next: 0 }; for (const k of ['ctr', 'lrc', 'decoy']) r[k] = L[k] ? L[k].n : 0; d.arms[v.id] = r; }
  return d.arms[v.id];
}
/** Difficulty (owner, 2026-12-03): how good the rounds are that other ships send at the Aqua Nova. Normal is the old behaviour. Kept in the save as settings.difficulty. */
export const DIFFICULTY = { rookie: { label: 'Rookie', q: 0.4, note: 'Enemy MAKOs are poor. Most of them miss.' }, beginner: { label: 'Beginner', q: 0.7, note: 'Enemy MAKOs are weaker than usual.' }, normal: { label: 'Normal', q: 1, note: 'The standard fight.' }, expert: { label: 'Expert', q: 1.3, note: 'Enemy rounds are better than usual. Keep your decoys ready.' } };
export const getDifficulty = () => { const k = gameState.getProperty('settings.difficulty'); return DIFFICULTY[k] ? k : 'normal'; };
export const setDifficulty = (k) => { if (DIFFICULTY[k]) gameState.updateProperty('settings.difficulty', k); };
const qualityOf = (v, kind) => { const L = loadoutOf(v); return L[kind] ? L[kind].q : 1; };

const syncList = () => { const d = def(); traffic.ordnance = (d.npc || []).filter((x) => x.state === 'run'); };
const pos = (t) => (t === 'ship' ? sim.s : (() => { const v = allVessels().find((x) => x.id === t); return v ? posAt(v, sim.s.clock) : null; })());
const depthOf = (t) => (t === 'ship' ? sim.s.depth : ((allVessels().find((x) => x.id === t) || {}).depth || 0));

/** Rounds from other ships that are coming at the Aqua Nova now (for the strip and the alarm). */
export const incomingNow = () => (sim.s.def && sim.s.def.npc ? sim.s.def.npc.filter((x) => x.state === 'run' && x.kind === 'round' && x.target === 'ship') : []);
/** Everything of another ship's still flying (rounds and decoys). */
export const ordnanceNow = () => (sim.s.def && sim.s.def.npc ? sim.s.def.npc.filter((x) => x.state === 'run') : []);
export const ordnanceMarks = () => (sim.s.def && sim.s.def.npc ? sim.s.def.npc.filter((x) => x.state === 'dead' && x.kind === 'round') : []);

const wpnName = (o) => (o.rkind === 'lrc' ? 'MAKO-V' : 'MAKO');
function newId(d) { d.nOrd = Math.max(d.nOrd || 0, 0) + 1; return `${'r'}:${d.nOrd}`; }
function makeOrdnance(d, from, kind, p, extra) {
  const base = { id: newId(d), kind, label: kind === 'round' ? 'MAKO' : 'Decoy', name: kind === 'round' ? 'MAKO' : 'Decoy', size: 0, ident: true, ais: false, stance: 'round', faction: from.faction, factionName: from.factionName, bias: 0, phase: 0, boldness: 0, L: 1, hitAt: -1e9,
    A: { lat: p.lat, lon: p.lon }, B: { lat: p.lat, lon: p.lon }, dyn: { lat: p.lat, lon: p.lon, hdg: p.hdg || 0 }, from: from.id, fromName: from.label || from.name, state: 'run', at: sim.s.clock, depth: 0, ordnance: true, scanFixUntil: 1e12 };   /* loud: the sonar gets a fix at once (easy to track) */
  const o = Object.assign(base, extra); if (kind === 'round' && o.rkind === 'lrc') o.label = o.name = 'MAKO-V'; d.npc.push(o); syncList(); return o;
}

/** A ship launches a MAKO (or a MAKO-V that flies in the air) at its target. */
function sendRound(d, x, kind, tgt, tp, rk) {
  const p = posAt(x, sim.s.clock), q = qualityOf(x, kind) * (tgt === 'ship' ? DIFFICULTY[getDifficulty()].q : 1), air = kind === 'lrc';
  const lure = tgt === 'ship' ? nearestDecoy(p) : nearestNpcDecoy(p, tgt), g = lure || tp;
  const fe = tgt === 'ship' ? enemyFixError(IN_FIX_NM) : IN_FIX_NM, ang = rng.f() * 6.2832, rad = Math.sqrt(rng.f()) * fe;
  const aim = { lat: g.lat + (Math.cos(ang) * rad) / NM, lon: g.lon + (Math.sin(ang) * rad) / (NM * K(g.lat)) };
  rk[kind]--; rk.next = sim.s.clock + (cfg().fire.reload_s || 240);
  const hostileToUs = tgt === 'ship' && x.stance === 'hostile';
  const o = makeOrdnance(d, x, 'round', p, { kt: air ? AIR_KT : ROUND_KT, quiet: 3, rkind: kind, air, q, target: tgt, aim, lock: null, left: air ? LRC_RUN_S : RUN_S_NPC, rcol: hostileToUs ? 'hostile' : 'unknown', depth: air ? 0 : depthOf(tgt) });
  o.dyn.hdg = bearing(p, aim);
  if (tgt === 'ship') {
    const nm = nmBetween(sim.s, p);
    say('sensors', `${air ? 'MAKO-V' : 'MAKO'} in the ${air ? 'air' : 'water'}, bearing ${String(Math.round(bearing(sim.s, p))).padStart(3, '0')}, Captain! Launched by ${o.fromName}, ${Math.round(nm * 10) / 10} miles off. About ${Math.round((nm / (air ? AIR_KT : ROUND_KT)) * 3600)} seconds. A decoy or a change of speed may help.${air ? '' : ' Our MAKO can meet it: pick it on the TAC page.'}`, 'mission', { notice: 'ROUND INCOMING' });
    sim.emit('round-incoming', { id: o.id, from: x.id, bearing: Math.round(bearing(sim.s, p)) });
  } else sim.emit('round-away', { id: o.id, from: x.id, target: tgt });
  sim.touch(); return o;
}
/** How well a ship hides beside its own decoy (owner, 2026-12-03): 1 far from it, down to DECOY_MASK_FLOOR right beside it. Hidden from our sonar, and it hears less itself (reach in step 1). */
export function npcMask(v, p) {
  const r = (cfg().fire || {}).decoy_mask_nm || 3; let m = 1;
  for (const x of ordnanceNow()) { if (x.kind !== 'decoy' || x.by !== v.id) continue; m = Math.min(m, Math.max(0.12, Math.min(1, (nmBetween(p, x.dyn) / r) ** 2))); }
  return m;
}
traffic.npcMask = npcMask;
const nearestDecoy = (p) => { let best = null, bd = DECOY_NOISE_NM; for (const x of decoysOut()) { const dd = nmBetween(p, x); if (dd <= bd) { best = x; bd = dd; } } return best; };
const nearestNpcDecoy = (p, by) => { let best = null, bd = DECOY_NOISE_NM; for (const x of ordnanceNow()) { if (x.kind !== 'decoy' || x.by !== by) continue; const dd = nmBetween(p, x.dyn); if (dd <= bd) { best = x.dyn; bd = dd; } } return best; };

/** Whom a ship may launch a MAKO at: [{ t, p, nm }] in reach. */
function targetsOf(x, p) {
  const f = cfg().fire || {}, out = [], s = sim.s;
  const wantsShip = x.stance === 'hostile' && (f.attack_ship || []).includes(x.faction) && !s.docked && (x.drawn || x.alerted || nmBetween(s, p) < 3);
  if (wantsShip) out.push({ t: 'ship', p: s, nm: nmBetween(s, p) });
  if ((f.defend || []).includes(x.faction)) for (const y of ordnanceNow()) {   /* a navy ship shoots at a MAKO that is coming for the Aqua Nova or for a ship that is not a pirate's or poacher's */
    if (y.kind !== 'round' || y.air || y.from === x.id) continue;
    const tv = y.target === 'ship' ? null : allVessels().find((q) => q.id === y.target);
    if (tv && (tv.stance === 'hostile' || tv.faction === x.faction)) continue;
    if (y.target !== 'ship' && !tv) continue;
    out.push({ t: y.id, p: y.dyn, nm: nmBetween(p, y.dyn), y, defence: true });
  }
  if (f.self_defence && x.stance !== 'hostile' && !(f.defend || []).includes(x.faction)) for (const y of ordnanceNow()) {   /* a ship that is not hostile shoots at a MAKO that is coming for it */
    if (y.kind !== 'round' || y.air || y.from === x.id || y.target !== x.id) continue;
    out.push({ t: y.id, p: y.dyn, nm: nmBetween(p, y.dyn), y, defence: true });
  }
  const all = (f.attack_all || []).includes(x.faction), hostileOnly = (f.attack_hostile || []).includes(x.faction);
  if (all || hostileOnly) for (const y of allVessels()) {
    if (y === x || isOrd(y) || !live(y)) continue;
    if (hostileOnly && !(y.stance === 'hostile')) continue;
    if (y.faction === x.faction) continue;
    const yp = posAt(y, sim.s.clock); out.push({ t: y.id, p: yp, nm: nmBetween(p, yp), y });
  }
  return out.sort((a, b) => (b.defence ? 1 : 0) - (a.defence ? 1 : 0) || a.nm - b.nm);
}

/** ARIA's nudge: a MAKO is close, no decoy is out, and the Captain has not acted. Said once per round, and quietly (no dialogue pops open in a crisis). */
const NUDGE_NM = 4;
function nudge() {
  const s = sim.s; if (s.docked) return;
  const inc = incomingNow().filter((r) => !r.nudged && nmBetween(s, r.dyn || r.A) <= NUDGE_NM);
  if (!inc.length) return;
  for (const r of inc) r.nudged = true;
  if (decoysOut().length || !readyDecoy()) return;
  say('executiveOfficer', 'Captain, should we deploy countermeasures?', '', { feedback: true, notice: 'Deploy countermeasures?' });   /* feedback: no communicator pop-up; the notice and the pulsing pin carry it */
  sim.emit('aria-nudge');
}
let last = null;
function step() {
  nudge();
  const s = sim.s, d = s.def; if (!d) return;
  const now = s.clock, dt = last == null ? 0 : Math.min(4000, now - last); last = now;
  if (!d.npc) d.npc = []; if (!d.arms) d.arms = {};
  d.npc = d.npc.filter((r) => r.state === 'run' || now - r.at < MARK_HOLD_S);
  const f = cfg().fire || {}, reach = f.reach_nm || 6, lreach = f.lrc_reach_nm || 20;
  // 0. timid ships: a ship that is not hostile runs from an armed hostile ship that comes close (traffic.js moves it while it is near us)
  if (traffic.cfg) { const fl = f.flee_nm || 8, hos = allVessels().filter((y) => !isOrd(y) && live(y) && y.stance === 'hostile' && (rackOf(y).ctr > 0 || rackOf(y).lrc > 0));
    for (const v of allVessels()) {
      if (isOrd(v) || !live(v) || v.stance === 'hostile') continue;
      const vp = posAt(v, now); let thr = null, bd = fl;
      if (hos.length && nmBetween(s, vp) <= 30) for (const y of hos) { const dd = nmBetween(vp, posAt(y, now)); if (dd <= bd) { thr = posAt(y, now); bd = dd; } }
      if (thr) { v.fleeFrom = { lat: thr.lat, lon: thr.lon }; if (!v.dyn) v.dyn = { lat: vp.lat, lon: vp.lon, hdg: vp.hdg || 0 }; }
      else if (v.fleeFrom) { v.fleeFrom = null; v.dyn = null; }
    } }
  // 1. sends
  if (dt > 0 && traffic.cfg) for (const x of allVessels()) {
    if (isOrd(x) || !live(x)) continue;
    const rk = rackOf(x); if (now < rk.next || (!rk.ctr && !rk.lrc)) continue;
    const p = posAt(x, now); if (nmBetween(s, p) > 45) continue;   // far from us: nobody there to hear it, and nothing to track
    const tg = targetsOf(x, p); if (!tg.length) continue; const mk = npcMask(x, p);   /* beside its own decoy it hears little */
    const surfaced = !x.sub || (x.depth || 0) <= SURFACE_M;
    const near = tg.find((t) => t.nm <= reach * mk && rk.ctr > 0);
    if (near) { sendRound(d, x, 'ctr', near.t, near.p, rk); continue; }
    const far = tg.find((t) => !t.defence && t.nm <= lreach * mk && rk.lrc > 0 && surfaced);   /* a target below the surface: the MAKO-V splashes down 5 nm short of it */
    if (far) sendRound(d, x, 'lrc', far.t, far.p, rk);
  }
  syncList();
  // 2. targets drop decoys when a MAKO closes
  if (dt > 0) for (const r of d.npc.filter((o) => o.state === 'run' && o.kind === 'round' && o.target !== 'ship')) {
    const tv = allVessels().find((y) => y.id === r.target); if (!tv || !live(tv) || isOrd(tv)) continue;
    const rk = rackOf(tv), tp = posAt(tv, now);
    if (rk.decoy > 0 && nmBetween(r.dyn, tp) <= (f.decoy_trigger_nm || 2.5) && !ordnanceNow().some((o) => o.kind === 'decoy' && o.by === tv.id)) {
      rk.decoy--; const q = qualityOf(tv, 'decoy');
      makeOrdnance(d, tv, 'decoy', tp, { kt: 0, quiet: 6, by: tv.id, left: DECOY_S * q, q, rcol: 'unknown' });
    }
  }
  // 3. flight
  if (dt <= 0) return;
  for (const o of d.npc.filter((x) => x.state === 'run')) {
    if (o.kind === 'decoy') { o.left -= dt; if (o.left <= 0) { o.state = 'dead'; o.at = now; o.why = 'expired'; } continue; }
    const n = Math.max(1, Math.ceil(dt / (o.air ? 0.25 : 1))), h = dt / n;
    for (let i = 0; i < n && o.state === 'run'; i++) {
      const tp = pos(o.target), tv = o.target === 'ship' ? null : allVessels().find((y) => y.id === o.target);
      if (o.target !== 'ship' && (!tv || !live(tv))) { end(o, 'lost'); break; }
      if (tv && tp && !o.lock) o.aim = leadPoint(o.dyn, o.kt, tp, tp.hdg, tv.kt * (tv.fleeFrom ? 1.5 : 1));   /* its target is under way (a MAKO, or a ship that runs): it steers to where that will be (its sonar hears it) */
      /* the loudest thing near it: a decoy of its target's, else the target */
      let near = null, bd = SEEKER_NM;
      const dcs = o.target === 'ship' ? decoysOut().map((x) => ({ id: x.id, lat: x.lat, lon: x.lon })) : ordnanceNow().filter((x) => x.kind === 'decoy' && x.by === o.target).map((x) => ({ id: x.id, lat: x.dyn.lat, lon: x.dyn.lon }));
      for (const x of dcs) { const dd = nmBetween(o.dyn, x); if (dd <= bd) { near = x; bd = dd; } }
      if (!near && tp && nmBetween(o.dyn, tp) <= SEEKER_NM) near = { id: 'target' };
      if (near && !o.lock) o.lock = near.id;
      const goal = o.lock ? (o.lock === 'target' ? tp : dcs.find((x) => x.id === o.lock) || null) : o.aim;
      if (o.lock && !goal) o.lock = null;
      if (goal && (o.lock || nmBetween(o.dyn, goal) > 0.08)) o.dyn.hdg = bearing(o.dyn, goal);
      const nm = (o.kt * h) / 3600, a = (o.dyn.hdg * Math.PI) / 180;
      o.dyn = { lat: o.dyn.lat + (Math.cos(a) * nm) / NM, lon: o.dyn.lon + (Math.sin(a) * nm) / (NM * K(o.dyn.lat)), hdg: o.dyn.hdg };
      o.left -= h; if (!o.air) o.depth = depthOf(o.target);
      if (o.air && tp && depthOf(o.target) > SURFACE_M && nmBetween(o.dyn, tp) <= SPLASH_NM) {   /* the target is below the surface: it enters the water short of it and runs as a normal MAKO */
        o.air = false; o.kt = ROUND_KT; o.depth = SURFACE_M;
        if (o.target === 'ship') say('sensors', `The ${wpnName(o)} from ${o.fromName} is in the water, Captain, ${SPLASH_NM} miles short of us. It has ${Math.floor(o.left / 60)}:${String(Math.round(o.left % 60)).padStart(2, '0')} of battery left and runs as a normal MAKO.`);
        sim.emit('round-splash-npc', { id: o.id });
      }
      if (dcs.some((x) => nmBetween(o.dyn, x) <= HIT_NM * 2)) { end(o, 'decoy'); break; }
      if (tp && nmBetween(o.dyn, tp) <= HIT_NM * 2) { meet(o, tv); break; }
      if (o.left <= 0) { end(o, 'battery'); break; }
    }
  }
  syncList(); sim.touch();
}

function end(o, why) {
  o.state = 'dead'; o.at = sim.s.clock; o.why = why; syncList();
  if (o.target === 'ship') say('sensors', why === 'decoy' ? `The ${wpnName(o)} went for the decoy, Captain. It is spent.` : why === 'shot' ? `The ${wpnName(o)} is destroyed, Captain.` : `The ${wpnName(o)} has run out of battery, Captain. It is disabled and sinking.`, '', { notice: why === 'decoy' ? 'ROUND DECOYED' : 'ROUND SPENT' });
  sim.emit('round-incoming-end', { id: o.id, why });
}
/** A round meets its target: the roll uses the MAKO's quality and the target's speed. */
function meet(o, tv) {
  const s = sim.s;
  if (tv && tv.kind === 'round') {   /* a MAKO meets another ship's round */
    if (rng.f() >= Math.max(0.05, 0.85 * o.q)) { end(o, 'miss'); return; }
    o.state = 'dead'; o.at = s.clock; o.why = 'hit'; shoot(tv, o.fromName); syncList(); return;
  }
  const kt = tv ? (tv.dyn ? tv.kt * 1.2 : tv.kt) : s.speed, p = Math.min(0.95, Math.max(0.02, IN_PK * o.q * (1 - Math.min(0.4, kt / 50)) - (o.air ? AIR_PK_LOSS : 0)));
  if (rng.f() >= p) { end(o, 'miss'); return; }
  o.state = 'dead'; o.at = s.clock; o.why = 'hit'; syncList();
  if (!tv) {
    s.damage = Math.min(100, s.damage + IN_DAMAGE);
    const sys = SYSTEMS[Math.min(SYSTEMS.length - 1, Math.floor(rng.f() * SYSTEMS.length))], e = eng(), cut = SYS_HIT[0] + Math.floor(rng.f() * (SYS_HIT[1] - SYS_HIT[0] + 1));
    e.health[sys.id] = Math.max(0, e.health[sys.id] - cut);
    say('sensors', `We are hit, Captain! The hull has taken ${IN_DAMAGE} percent damage, and ${sys.name} is down to ${Math.round(e.health[sys.id])} percent. Damage control can take it from the Engineering computer.`, 'mission', { notice: 'HIT' });
    sim.emit('ship-hit', { id: o.id, damage: IN_DAMAGE, system: sys.id }); sim.touch(); return;
  }
  const h = Math.max(0, healthOf(tv) - DAMAGE[sizeOf(tv)]); traffic.health.set(tv.id, h); gameState.updateProperty('world.health', Object.fromEntries(traffic.health));
  const near = nmBetween(s, posAt(tv, s.clock)) <= 30;
  if (h <= 0 && tv.stance !== 'hostile' && near) { const fv = allVessels().find((y) => y.id === o.from); if (fv && fv.stance === 'hostile') try { applyOutcome('witnessed_attack', {}, `${tv.name || tv.label} was disabled by ${o.fromName} while we watched`); } catch (e) { /* standing not loaded */ } }
  if (h <= 0) disable(tv, o, near ? o.fromName : null); else if (near) say('sensors', `${tv.name || tv.label} has been hit by a ${wpnName(o)} from ${o.fromName}, Captain. It is damaged: ${Math.round(h)} percent.`);
  sim.emit('round-hit-other', { id: tv.id, by: o.from, health: h });
}
/** A round of another ship is destroyed by a MAKO: ours (defense.js hook) or a navy ship's. */
function shoot(v, byName) {
  const d = def(), o = (d.npc || []).find((x) => x.id === v.id); if (!o || o.state !== 'run') return;
  o.state = 'dead'; o.at = sim.s.clock; o.why = 'shot'; syncList();
  const mine = !byName;
  say('sensors', mine ? `We have met the ${wpnName(o)} from ${o.fromName}, Captain. It is destroyed${o.target === 'ship' ? '' : ' and its target is safe'}.` : o.target === 'ship' ? `A ${wpnName(o)} from ${byName} has met the ${wpnName(o)} coming for us, Captain. It is destroyed.` : `${byName} has shot down the ${wpnName(o)} from ${o.fromName}.`, 'mission', { notice: 'ROUND INTERCEPTED' });
  if (mine) { const fv = allVessels().find((y) => y.id === o.from); if (fv && fv.stance !== 'hostile' && !(cfg().fire.defend || []).includes(fv.faction)) try { applyOutcome('shot_civil_round', {}, `we shot down a MAKO from ${fv.name || fv.label}`); } catch (e) { /* standing not loaded */ } }
  if (mine && o.target !== 'ship' && !String(o.target).startsWith('r:')) {   /* we saved another ship (not: we shot a MAKO that was itself a MAKO at a MAKO): its side is grateful, and the sender's is not */
    const tv = allVessels().find((y) => y.id === o.target), fv = allVessels().find((y) => y.id === o.from), fg = fv ? groupOf(fv.faction) : null;
    try { applyOutcome('defended_other', fg && (fg === 'pirates' || fg === 'poachers') ? { [fg]: -1 } : {}, `shot down a MAKO at ${(tv && (tv.name || tv.label)) || 'a ship'}`); } catch (e) { /* standing not loaded: nothing to move */ }
  }
  sim.emit('round-shot', { id: o.id, target: o.target });
}
hooks.kill = (v) => shoot(v, null);

sim.afterStep.push(step);
/** After a load: the flying things come back into the traffic list. */
export const resumeOrdnance = () => { last = null; syncList(); };
