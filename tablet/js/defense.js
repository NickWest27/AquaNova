// The ship's defence kit (owner, 2026-12-03): six cells.
//   Two counter-round cells (C1, C2), two vertical launch cells (L1, L2: long range, fly, splash down, dive; not built yet) and two decoy cells (D1, D2).
//   Spare rounds are limited; they are restocked alongside a friendly pier (restock below).
// A counter-round (owner, 2026-12-03): leaves the ship at 100 kt, very noisy, matches the depth of its contact and runs for it. Its battery is a 20 nm run at 100 kt (12 minutes).
//   It steers at the contact's latest estimated place (the sonar's estimate keeps updating after it has left); inside SEEKER_NM it locks onto the contact itself.
//   Meeting is not certain: the chance (hitChance) depends on the contact's size and speed and on how well its place is known. A meeting costs the contact health;
//   at 0% it is out of action: it stops, goes silent and stays on the plot as a red circle with a bold red X. Out of battery, the round is disabled and sinks: a grey X.
import { sim } from './sim.js';
import { traffic, posAt, maneuver, allVessels } from './traffic.js';
import { gameState } from './persist.js';
import { say } from './notify.js';
import { contactsFor } from './sonar.js';

export const KINDS = { ctr: { label: 'COUNTER', short: 'CTR', reload: 45 }, lrc: { label: 'LONG RANGE', short: 'LRC', reload: 90 }, decoy: { label: 'DECOY', short: 'DCY', reload: 30 } };
export const CELLS = [{ id: 'C1', kind: 'ctr', n: 1 }, { id: 'C2', kind: 'ctr', n: 2 }, { id: 'L1', kind: 'lrc', n: 1 }, { id: 'L2', kind: 'lrc', n: 2 }, { id: 'D1', kind: 'decoy', n: 1 }, { id: 'D2', kind: 'decoy', n: 2 }];
export const STOCK_MAX = { ctr: 6, lrc: 4, decoy: 6 };
export const ROUND_PRICE = { ctr: 40000, lrc: 90000, decoy: 8000 };   // $ per round, at a friendly pier
export const BUILT = { ctr: true, lrc: true, decoy: true };   // the kinds whose rounds do something yet
export const cellLabel = (t) => `${KINDS[t.kind].short} ${t.n}`;

// ---- the counter-round ----
export const ROUND_KT = 100, RUN_NM = 20, RUN_S = (RUN_NM / ROUND_KT) * 3600;   // 720 s of battery
export const SEEKER_NM = 0.4, HIT_NM = 0.05, CLIMB_MPS = 30, NOISE_NM = 30, MARK_HOLD_S = 1800;
const SIZE_F = [0.55, 0.7, 0.85, 0.95], DAMAGE = [100, 55, 34, 25];   // by vessel size 0 (smallest) .. 3: the chance factor, and the health a meeting takes
// ---- the long range round (owner, 2026-12-03): leaves the vertical launch cell, only while the ship is at the surface; flies in the air at 600 kt.
//   One battery of 10 minutes covers the air and the water: 6 min in the air leaves 4 min in the water. Out of time, it is disabled and sinks (grey X).
//   A contact below the surface: the round enters the water SPLASH_NM short of it and becomes a normal round (100 kt) with what battery is left. A contact on the surface: it stays in the air all the way.
//   Air flight is 5% less likely to meet (AIR_PK_LOSS).
export const AIR_KT = 600, LRC_RUN_S = 600, SPLASH_NM = 5, AIR_PK_LOSS = 0.05, SURFACE_M = 1;
/** How far a long range round can reach: a surface contact, all in the air; a contact below the surface, in the air until 5 nm short and 5 nm at 100 kt in the water. */
export const LRC_REACH_SURFACE_NM = (AIR_KT * LRC_RUN_S) / 3600;
export const LRC_REACH_DEEP_NM = SPLASH_NM + ((LRC_RUN_S - (SPLASH_NM / ROUND_KT) * 3600) * AIR_KT) / 3600;
// ---- the decoy (owner, 2026-12-03): a very loud noise maker from a DCY cell. It lasts 60 s where it was dropped and masks the ship's sound:
//   an enemy takes the decoy for the ship (hostiles in earshot go for it, not for us), and any fix an enemy has on the ship becomes much worse while one is out (enemyFixError).
export const DECOY_S = 60, DECOY_NOISE_NM = 40, DECOY_FIX_FACTOR = 5, DECOY_MASK_NM = 12, DECOY_MASK_FLOOR = 0.12;
export const rng = { f: Math.random };   // tests replace it
const NM = 60;
const sizeOf = (v) => Math.max(0, Math.min(3, v.size == null ? 1 : v.size));
/** The chance that a round meets its contact: size, the contact's speed, and how well its place is known (err: the estimate's error in nm). */
export function hitChance(v, err = 0, air = false) {
  const kt = v.dyn ? v.kt * 1.2 : v.kt, speedF = Math.max(0.4, Math.min(1, 1 - kt / 60)), accF = Math.max(0.3, 1 / (1 + (err / 0.5) ** 2));
  const evade = v.dyn ? 1 - 0.25 * maneuver(v) : 1;   // a contact that has seen the round turns away: a nimble one is harder
  return Math.max(0.05, Math.min(0.95, 0.95 * SIZE_F[sizeOf(v)] * speedF * accF * evade - (air ? AIR_PK_LOSS : 0)));
}
export const healthOf = (v) => (traffic.health.has(v.id) ? +traffic.health.get(v.id) : 100);

/** The defence state, made on first use. cells[id]: { state: 'ready' | 'cycling' | 'empty', until }. rounds: the rounds away and the grey marks of spent ones. */
export function def() {
  const s = sim.s;
  if (!s.def) s.def = { stock: { ...STOCK_MAX }, cells: Object.fromEntries(CELLS.map((t) => [t.id, { state: 'ready' }])), cell: null, rounds: [], n: 0 };
  return s.def;
}
export const cellState = (id) => def().cells[id];
export const stockOf = (kind) => def().stock[kind];
/** Seconds until a cycling cell is ready again. */
export const cycleLeft = (id) => { const t = cellState(id); return t.state === 'cycling' ? Math.max(0, Math.ceil(t.until - sim.s.clock)) : 0; };

/** Choose a cell (the one the SEND key will use). */
export function pickCell(id) { const d = def(); d.cell = d.cell === id ? null : id; sim.touch(); return d.cell; }
/** Why a cell cannot send now, or '' if it can. */
export function whyNot(id) {
  const t = cellState(id); if (!t) return 'NO SUCH CELL';
  if (!BUILT[CELLS.find((x) => x.id === id).kind]) return 'NOT YET';
  if (CELLS.find((x) => x.id === id).kind === 'lrc' && sim.s.depth > SURFACE_M) return 'SURFACE ONLY';
  if (t.state === 'cycling') return `RELOADING ${cycleLeft(id)} S`;
  if (t.state === 'empty') return 'EMPTY';
  return '';
}
/** Why a contact (a sonar contact from sonar.js) cannot be the track of a counter-round, or ''. */
export function whyTrack(c, kind = 'ctr') {
  if (!c) return 'PICK A CONTACT';
  if (c.kind !== 'ship' || !c.ref) return 'NOT A SHIP';
  if (traffic.disabled.has(c.ref.id)) return 'ALREADY OUT OF ACTION';
  if (!c.pos || c.range == null) return 'NO FIX';
  const reach = kind === 'lrc' ? (tdep(c.ref) > SURFACE_M ? LRC_REACH_DEEP_NM : LRC_REACH_SURFACE_NM) : RUN_NM;   // a long range round: see LRC_REACH_*
  if (c.range > reach * 0.95) return 'OUT OF RANGE';
  return '';
}
const tdep = (v) => Math.max(SURFACE_M, v.depth || 0);   // the depth a round runs at: the contact's depth, never above 1 m
const findV = (id) => allVessels().find((v) => v.id === id) || null;
const nmBetween = (a, b) => { const k = Math.cos((a.lat * Math.PI) / 180); return Math.hypot((b.lat - a.lat) * NM, (b.lon - a.lon) * NM * k); };

/** Send a cell's round at a contact (a counter-round needs one). Uses the loaded round, starts the reload, and a counter-round leaves the ship. */
export function send(id, c = null) {
  const d = def(), t = d.cells[id], spec = CELLS.find((x) => x.id === id); let why = whyNot(id);
  if (!why && spec.kind !== 'decoy') why = whyTrack(c, spec.kind); if (why) return { ok: false, why };
  const k = KINDS[spec.kind]; t.sentAt = sim.s.clock;
  if (d.stock[spec.kind] > 0) { d.stock[spec.kind]--; t.state = 'cycling'; t.until = sim.s.clock + k.reload; } else { t.state = 'empty'; return { ok: false, why: 'EMPTY' }; }
  if (spec.kind === 'decoy') launchDecoy(id); else launchRound(id, c, spec.kind);
  sim.emit('rack-send', { cell: id, kind: spec.kind, track: c ? c.id : null }); sim.touch();
  return { ok: true };
}
function launchDecoy(cell) {
  const d = def(), s = sim.s; if (!d.decoys) d.decoys = [];
  d.decoys.push({ id: ++d.n, cell, lat: s.lat, lon: s.lon, left: DECOY_S });
  for (const x of allVessels()) {   // very loud: every hostile ship in earshot turns toward it
    if (x.stance !== 'hostile' || traffic.disabled.has(x.id) || nmBetween(s, posAt(x, s.clock)) > DECOY_NOISE_NM) continue;
    if (!x.dyn) { const p = posAt(x, s.clock); x.dyn = { lat: p.lat, lon: p.lon, hdg: p.hdg }; } x.drawn = true;
  }
  say('sensors', `Decoy away, Captain. It is very loud and will cover us for ${DECOY_S} seconds.`); sim.emit('decoy-away', { cell });
}
/** The decoys now out (each { lat, lon, left }). */
export const decoysOut = () => (sim.s.def && sim.s.def.decoys ? sim.s.def.decoys.filter((x) => x.left > 0) : []);
/** Where an enemy at p takes the ship to be: the nearest decoy within earshot, else null (the ship itself). traffic.js asks this when a hostile ship steers. */
const lure = (p) => { let best = null, bd = DECOY_NOISE_NM; for (const x of decoysOut()) { const d = nmBetween(p, x); if (d <= bd) { best = x; bd = d; } } return best; };   // registered in step(): this module loads before traffic.js has finished
/** How much a decoy deafens a listener (the ship or an AURA at o): 1 far away (DECOY_MASK_NM and more), DECOY_MASK_FLOOR right beside it. The nearest decoy counts. */
export function maskAt(o) { let m = 1; for (const x of decoysOut()) { const d = nmBetween(o, x); m = Math.min(m, Math.max(DECOY_MASK_FLOOR, Math.min(1, (d / DECOY_MASK_NM) ** 2))); } return m; }
/** How much worse an enemy's fix on the ship is: 1 normally, DECOY_FIX_FACTOR times worse while a decoy is out. For any enemy that aims at us (hostiles do not fire yet). */
export const enemyFixError = (base) => base * (decoysOut().length ? DECOY_FIX_FACTOR : 1);
function launchRound(cell, c, kind) {
  const d = def(), s = sim.s, v = c.ref, des = c.desig || 'the contact';
  const r = { id: ++d.n, cell, vid: v.id, name: `${des}`, lat: s.lat, lon: s.lon, depth: kind === 'lrc' ? 0 : s.depth, tdepth: tdep(v), air: kind === 'lrc', hdg: c.bearing, left: kind === 'lrc' ? LRC_RUN_S : RUN_S, aim: { lat: c.pos.lat, lon: c.pos.lon, err: c.pos.err || 0 }, lock: false, state: 'run', at: s.clock, errLock: null };
  d.rounds.push(r);
  for (const x of allVessels()) {   // very noisy: every hostile ship in earshot turns to look
    if (x.stance !== 'hostile' || traffic.disabled.has(x.id) || nmBetween(s, posAt(x, s.clock)) > NOISE_NM) continue;
    if (!x.dyn) { const p = posAt(x, s.clock); x.dyn = { lat: p.lat, lon: p.lon, hdg: p.hdg }; } x.drawn = true;
  }
  say('sensors', `${kind === 'lrc' ? 'Long range round' : 'Round'} away at ${des}, bearing ${String(Math.round(c.bearing)).padStart(3, '0')}, ${c.range.toFixed(1)} miles. Hit chance ${Math.round(hitChance(v, r.aim.err, r.air) * 100)} percent. It is very loud: everyone out there will hear it.`);
  sim.emit('round-away', { id: r.id, cell });
}

// ---- flight ----
let last = null;
function step() {
  if (!traffic.lure) traffic.lure = lure; if (!traffic.mask) traffic.mask = maskAt;
  const d = sim.s.def; if (!d) return;
  const now = sim.s.clock;
  for (const t of CELLS) { const x = d.cells[t.id]; if (x.state === 'cycling' && now >= x.until) { x.state = 'ready'; sim.touch(); } }
  const dt = last == null ? 0 : Math.min(4000, now - last); last = now;
  if (d.decoys && d.decoys.length) { for (const x of d.decoys) x.left -= dt; d.decoys = d.decoys.filter((x) => x.left > 0); sim.touch(); }
  if (!d.rounds || !d.rounds.length) return;
  d.rounds = d.rounds.filter((r) => r.state === 'run' || now - r.at < MARK_HOLD_S);   // a grey mark stays a while
  const live = d.rounds.filter((r) => r.state === 'run'); if (!live.length || dt <= 0) return;
  let cons = null;
  for (const r of live) {
    const v = findV(r.vid);
    if (v) r.tdepth = tdep(v);   // a submarine changes depth: the round follows it
    if (v && !r.lock) {   // the sonar's latest estimate of its contact: it keeps improving after the round has left
      cons = cons || contactsNow(); const c = cons.find((q) => q.ref && q.ref.id === r.vid && !q.lost && q.pos);
      if (c) { r.aim = { lat: c.pos.lat, lon: c.pos.lon, err: c.pos.err || 0 }; r.tdepth = tdep(v); }
    }
    const n = Math.max(1, Math.ceil(dt / (r.air ? 0.25 : 1))), h = dt / n, k = Math.cos((sim.s.lat * Math.PI) / 180);
    for (let i = 0; i < n && r.state === 'run'; i++) {
      const truth = v && !traffic.disabled.has(v.id) ? posAt(v, now - dt + (i + 1) * h) : null;
      if (truth && !r.lock && nmBetween(r, truth) <= SEEKER_NM) { r.lock = true; r.errLock = r.aim ? r.aim.err : 0.5; }
      const goal = r.lock && truth ? truth : r.aim;
      if (goal && (r.lock || nmBetween(r, goal) > 0.08)) r.hdg = (Math.atan2((goal.lon - r.lon) * k, goal.lat - r.lat) * 180 / Math.PI + 360) % 360;   // reached its estimate without a lock: keeps its heading
      const nm = ((r.air ? AIR_KT : ROUND_KT) * h) / 3600, a = (r.hdg * Math.PI) / 180;
      r.lat += (Math.cos(a) * nm) / NM; r.lon += (Math.sin(a) * nm) / (NM * k);
      if (r.air) {
        r.left -= h;
        if (truth && nmBetween(r, truth) <= HIT_NM) { resolve(r, v); break; }
        if (v && (truth ? nmBetween(r, truth) <= SPLASH_NM && (v.depth || 0) > SURFACE_M : false)) splash(r, v);   /* a contact below the surface: in the water 5 nm short */
        else if (r.left <= 0) spend(r, 'battery');
        continue;
      }
      r.depth += Math.max(-CLIMB_MPS * h, Math.min(CLIMB_MPS * h, r.tdepth - r.depth)); r.left -= h;
      if (truth && nmBetween(r, truth) <= HIT_NM) { resolve(r, v); break; }
      if (r.left <= 0) { spend(r, 'battery'); break; }
    }
  }
  sim.touch();
}
const contactsNow = () => contactsFor('ship');
function splash(r, v) {
  r.air = false; r.depth = SURFACE_M; r.tdepth = v ? tdep(v) : SURFACE_M;
  say('sensors', `Long range round in the water at ${r.name}, Captain. It has ${Math.floor(r.left / 60)}:${String(Math.round(r.left % 60)).padStart(2, '0')} of battery left and runs as a normal round.`); sim.emit('round-splash', { id: r.id });
}
function spend(r, why) {
  r.state = 'dead'; r.at = sim.s.clock; r.why = why;
  say('sensors', why === 'battery' ? `The round at ${r.name} has run out of battery, Captain. It is disabled and sinking.` : `The round missed ${r.name}, Captain. It is spent and sinking.`);
  sim.emit('round-spent', { id: r.id, why });
}
function resolve(r, v) {
  const p = hitChance(v, r.errLock == null ? 0.5 : r.errLock, r.air);
  if (rng.f() >= p) { spend(r, 'miss'); return; }
  const h = Math.max(0, healthOf(v) - DAMAGE[sizeOf(v)]); traffic.health.set(v.id, h); gameState.updateProperty('world.health', Object.fromEntries(traffic.health));
  d_remove(r);
  if (h > 0) { say('sensors', `Hit on ${r.name}, Captain. It is damaged: ${Math.round(h)} percent.`); sim.emit('round-hit', { id: v.id, health: h }); }
  else disable(v, r);
  sim.touch();
}
const d_remove = (r) => { const d = def(); d.rounds = d.rounds.filter((x) => x !== r); };
function disable(v, r) {
  const p = posAt(v, sim.s.clock);
  traffic.disabled.set(v.id, { lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5), hdg: Math.round(p.hdg || 0), name: v.name, label: v.label, faction: v.factionName, size: v.size, stance: v.stance, at: sim.s.clock, crew: Math.max(2, (sizeOf(v) + 1) * 4) });
  gameState.updateProperty('world.disabled', Object.fromEntries(traffic.disabled)); v.dyn = null;
  say('sensors', `${r.name} is out of action, Captain: dead in the water and silent. There will be crew aboard.`, 'mission', { notice: 'CONTACT OUT OF ACTION' });
  sim.emit('contact-disabled', { id: v.id, name: v.name });
}
/** For the plot: rounds away, the grey marks of spent ones, and the ships out of action (with their place). */
export const roundsAway = () => (sim.s.def ? sim.s.def.rounds.filter((r) => r.state === 'run') : []);
export const spentMarks = () => (sim.s.def ? sim.s.def.rounds.filter((r) => r.state === 'dead') : []);
export const disabledMarks = () => [...traffic.disabled.entries()].map(([id, m]) => ({ id, ...m }));
/** What a round away knows: seconds of battery left and the chance of meeting its contact now. */
export function roundInfo(r) { const v = findV(r.vid); return { left: Math.max(0, Math.ceil(r.left)), pk: v ? hitChance(v, r.lock ? r.errLock || 0 : r.aim ? r.aim.err : 0.5, r.air) : 0 }; }

// ---- rounds coming at the ship (owner, 2026-12-03, #76) ----
//   A hostile surface ship that has heard us (it is drawn to us) and is within IN_REACH_NM sends a round at the ship, then reloads (IN_RELOAD_S), up to IN_MAX of them each.
//   The round flies at ROUND_KT. It steers at the place the ship is taken to be: the nearest decoy in earshot, else the ship with a position error that a decoy makes worse (enemyFixError).
//   Inside SEEKER_NM it locks onto the loudest thing near it, the ship or a decoy. Meeting a decoy spends the round. Meeting the ship is not certain (IN_PK, less likely when the ship is fast) and costs IN_DAMAGE of hull.
//   Submarines are unarmed, so only surface ships send them. Nothing is sent while the ship is moored at a pier.
export const IN_REACH_NM = 6, IN_RELOAD_S = 240, IN_MAX = 3, IN_PK = 0.7, IN_DAMAGE = 15, IN_FIX_NM = 0.3, IN_RUN_S = 480;
const armed = (x) => x.stance === 'hostile' && !x.sub && !traffic.disabled.has(x.id) && !traffic.sunk.has(x.id);
/** For the plot and the strip: rounds coming at us. */
export const incomingNow = () => (sim.s.def && sim.s.def.incoming ? sim.s.def.incoming.filter((r) => r.state === 'run') : []);
export const incomingMarks = () => (sim.s.def && sim.s.def.incoming ? sim.s.def.incoming.filter((r) => r.state === 'dead') : []);
let lastIn = null;
function incomingStep() {
  const s = sim.s, d = s.def; if (!d) return;
  const now = s.clock, dt = lastIn == null ? 0 : Math.min(4000, now - lastIn); lastIn = now;
  if (!d.incoming) d.incoming = []; if (!d.reload) d.reload = {};
  d.incoming = d.incoming.filter((r) => r.state === 'run' || now - r.at < MARK_HOLD_S);
  // launch
  if (!s.docked && dt > 0) for (const x of allVessels()) {
    if (!armed(x)) continue;
    const p = posAt(x, now), nm = nmBetween(s, p), rl = d.reload[x.id] || { n: 0, next: 0 };
    if (nm > IN_REACH_NM || !(x.drawn || x.alerted || nm < 3) || rl.n >= IN_MAX || now < rl.next) continue;
    const tg = lure(p) || s, fe = enemyFixError(IN_FIX_NM), ang = rng.f() * 6.2832, rad = Math.sqrt(rng.f()) * fe, k = Math.cos((s.lat * Math.PI) / 180);
    const aim = { lat: tg.lat + (Math.cos(ang) * rad) / NM, lon: tg.lon + (Math.sin(ang) * rad) / (NM * k) };
    const hdg = (Math.atan2((aim.lon - p.lon) * k, aim.lat - p.lat) * 180 / Math.PI + 360) % 360;
    d.reload[x.id] = { n: rl.n + 1, next: now + IN_RELOAD_S };
    d.n = (d.n || 0) + 1;
    const r = { id: d.n, from: x.id, name: x.label || x.name || 'contact', lat: p.lat, lon: p.lon, hdg, left: IN_RUN_S, aim, lock: null, state: 'run', at: now };
    d.incoming.push(r);
    const bb = String(Math.round((Math.atan2((p.lon - s.lon) * k, p.lat - s.lat) * 180 / Math.PI + 360) % 360)).padStart(3, '0');
    say('sensors', `Round in the water, bearing ${bb}, Captain! Sent by ${r.name}, ${Math.round(nm * 10) / 10} miles off. About ${Math.round((nm / ROUND_KT) * 3600)} seconds. A decoy or a change of speed may help.`, 'mission', { notice: 'ROUND INCOMING' });
    sim.emit('round-incoming', { id: r.id, from: x.id, bearing: +bb });
    sim.touch();
  }
  // flight
  const live = d.incoming.filter((r) => r.state === 'run'); if (!live.length || dt <= 0) return;
  for (const r of live) {
    const n = Math.max(1, Math.ceil(dt)), h = dt / n, k = Math.cos((s.lat * Math.PI) / 180);
    for (let i = 0; i < n && r.state === 'run'; i++) {
      /* the loudest thing near it: a decoy, else the ship */
      let near = null, bd = SEEKER_NM; for (const x of decoysOut()) { const dd = nmBetween(r, x); if (dd <= bd) { near = x; bd = dd; } }
      if (!near && nmBetween(r, s) <= SEEKER_NM) near = s;
      if (near && !r.lock) r.lock = near === s ? 'ship' : near.id;
      const goal = r.lock ? (r.lock === 'ship' ? s : decoysOut().find((x) => x.id === r.lock) || null) : r.aim;
      if (r.lock && !goal) { r.lock = null; }   // the decoy went quiet: it runs on
      if (goal && (r.lock || nmBetween(r, goal) > 0.08)) r.hdg = (Math.atan2((goal.lon - r.lon) * k, goal.lat - r.lat) * 180 / Math.PI + 360) % 360;
      const nm = (ROUND_KT * h) / 3600, a = (r.hdg * Math.PI) / 180;
      r.lat += (Math.cos(a) * nm) / NM; r.lon += (Math.sin(a) * nm) / (NM * k); r.left -= h;
      const dx = decoysOut().find((q) => nmBetween(r, q) <= HIT_NM * 2);
      if (dx) { endIncoming(r, 'decoy'); break; }
      if (nmBetween(r, s) <= HIT_NM * 2) { meetShip(r); break; }
      if (r.left <= 0) { endIncoming(r, 'battery'); break; }
    }
  }
  sim.touch();
}
function endIncoming(r, why) {
  r.state = 'dead'; r.at = sim.s.clock; r.why = why;
  say('sensors', why === 'decoy' ? 'The round went for the decoy, Captain. It is spent.' : 'The round has run out of battery, Captain. It is disabled and sinking.', '', { notice: why === 'decoy' ? 'ROUND DECOYED' : 'ROUND SPENT' });
  sim.emit('round-incoming-end', { id: r.id, why });
}
function meetShip(r) {
  const s = sim.s, p = IN_PK * (1 - Math.min(0.4, s.speed / 50));
  if (rng.f() >= p) { endIncoming(r, 'miss'); return; }
  r.state = 'dead'; r.at = s.clock; r.why = 'hit'; s.damage = Math.min(100, s.damage + IN_DAMAGE);
  say('sensors', `We are hit, Captain! The hull has taken ${IN_DAMAGE} percent damage.`, 'mission', { notice: 'HIT' });
  sim.emit('ship-hit', { id: r.id, damage: IN_DAMAGE }); sim.touch();
}
sim.afterStep.push(incomingStep);

sim.afterStep.push(step);
/** What filling the racks would take: the cheapest rounds first (decoys, then counter-rounds, then long range), as far as `budget` goes. { items: [{ kind, n, cost }], rounds, cost, short }. */
export function restockQuote(budget = Infinity) {
  const d = def(), items = []; let left = budget, rounds = 0, cost = 0, short = false;
  for (const k of ['decoy', 'ctr', 'lrc']) {
    const want = STOCK_MAX[k] - d.stock[k]; if (want <= 0) continue;
    const n = Math.min(want, Math.floor(left / ROUND_PRICE[k])); if (n < want) short = true; if (n <= 0) continue;
    items.push({ kind: k, n, cost: n * ROUND_PRICE[k] }); left -= n * ROUND_PRICE[k]; rounds += n; cost += n * ROUND_PRICE[k];
  }
  return { items, rounds, cost, short };
}
/** Rounds come aboard (a port quote has been paid): n of this kind, up to the rack's limit. */
export function addRounds(kind, n) { const d = def(); d.stock[kind] = Math.min(STOCK_MAX[kind], d.stock[kind] + n); for (const t of CELLS) if (d.cells[t.id].state === 'empty' && d.stock[t.kind] > 0) d.cells[t.id].state = 'ready'; sim.touch(); }
/** Take on the rounds the quote names (alongside a friendly pier): returns the quote. The caller takes the money. */
export function restock(budget = Infinity) { const q = restockQuote(budget), d = def(); for (const it of q.items) d.stock[it.kind] += it.n; for (const t of CELLS) if (d.cells[t.id].state === 'empty' && d.stock[t.kind] > 0) d.cells[t.id].state = 'ready'; sim.touch(); return q; }
/** Save and load (persist.js keeps this under navigation.def). */
export const saveDef = () => { const d = sim.s.def; return d ? { stock: { ...d.stock }, n: d.n, cells: Object.fromEntries(CELLS.map((t) => [t.id, { state: d.cells[t.id].state, until: d.cells[t.id].until }])), rounds: d.rounds.map((r) => ({ ...r })), decoys: (d.decoys || []).map((x) => ({ ...x })), incoming: (d.incoming || []).map((x) => ({ ...x })), reload: { ...(d.reload || {}) } } : null; };
export function loadDef(o) {
  if (!o || !o.stock) { sim.s.def = null; return; }
  sim.s.def = null; const d = def(); Object.assign(d.stock, o.stock); d.n = o.n || 0; last = null;
  for (const t of CELLS) if (o.cells && o.cells[t.id]) Object.assign(d.cells[t.id], o.cells[t.id]);
  d.rounds = Array.isArray(o.rounds) ? o.rounds.map((r) => ({ ...r })) : [];
  d.decoys = Array.isArray(o.decoys) ? o.decoys.map((x) => ({ ...x })) : [];
  d.incoming = Array.isArray(o.incoming) ? o.incoming.map((x) => ({ ...x })) : []; d.reload = o.reload && typeof o.reload === 'object' ? { ...o.reload } : {}; lastIn = null;
}
