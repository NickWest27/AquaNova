// economy.js: money, supplies and ship upgrades (owner, 2026-11-30).
//  - Funds ($): research grants for finished analyses and surveys, and contract money for missions (scaled by how well they went).
//  - Upgrades (the research topics in science.js) are bought with funds, then installed: most in the dry dock at the UOA base
//    (Woods Hole), which takes time alongside; some at sea by the engineering team, which takes time and supplies.
//    An upgrade works only once it is installed (science.js research.has).
//  - Supplies (%): days at sea, repairs, re-equipping the Remora and at-sea installs use them. A resupply costs money: at a friendly
//    dock, by the Tern's supply run, or by an away team.
// State lives in `mission.economy` so it is saved with the game.
import { sim, HULL_YARD_PH } from './sim.js';
import { gameState } from './persist.js';
import { say } from './notify.js';
import { restockQuote, restock, ROUND_PRICE } from './defense.js';
import { enemyDock } from './reputation.js';

const KEY = 'mission.economy';
export const START_FUNDS = 200000, START_SUPPLIES = 100;
export const SUPPLY_PER_DAY = 5;            // % used per day away from a dock
export const SUPPLY_PRICE = 1500;           // $ per % of supplies
export const REPAIR_SUPPLY = 3, REMORA_SUPPLY = 2;   // % for one finished repair; % to re-equip the Remora after a dive
export const GRANT_ANALYSIS = 10000, GRANT_REPEAT = 1000, GRANT_SURVEY = 30000;
// Related technology: one already bought makes the other cheaper (owner, 2026-11-30).
export const RELATED = { 'ship-quiet-cruise': 'aura-quiet-cruise', 'aura-quiet-cruise': 'ship-quiet-cruise', 'ship-fast-ears': 'aura-fast-ears', 'aura-fast-ears': 'ship-fast-ears',
  'aura-battery-12': 'shuttle-battery-3', 'shuttle-battery-3': 'aura-battery-12', 'aura-battery-24': 'shuttle-battery-6', 'shuttle-battery-6': 'aura-battery-24' };
export const RELATED_OFF = 0.4;

const st = () => {
  let e = gameState.getProperty(KEY);
  if (!e || e.funds == null) { e = { funds: START_FUNDS, supplies: START_SUPPLIES, log: [], installs: [], bought: [], res: [], researched: [], paid: [] }; gameState.updateProperty(KEY, e); }
  for (const k of ['installs', 'bought', 'log', 'res', 'researched', 'paid', 'pending']) if (!e[k]) e[k] = [];
  return e;
};
const save = (e) => gameState.updateProperty(KEY, e);
export const funds = () => st().funds;
export const supplies = () => st().supplies;
export const ledger = () => st().log;
export const installs = () => st().installs;
export const bought = (id) => st().bought.includes(id);
export const researching = () => st().res;
export const researched = (id) => st().researched.includes(id);
/** Grant for an analysis (owner, 2026-11-30, second pass): a new finding (a kind of sample from a place not analysed before) pays the
 *  full grant; a repeat pays little, so collecting the same mud again is not a business. Returns the amount. */
export function grantFor(key) { const e = st(); if (e.paid.includes(key)) return GRANT_REPEAT; e.paid = [...e.paid, key].slice(-400); save(e); return GRANT_ANALYSIS; }
/** Move a job up (-1) or down (+1) its priority list: 'res' (the lab's research) or 'installs' (Engineering's at-sea work). */
export function reorder(list, id, dir) {
  const e = st(), L = [...e[list]], i = L.findIndex((j) => j.id === id), k = i + dir; if (i < 0 || k < 0 || k >= L.length) return false;
  [L[i], L[k]] = [L[k], L[i]]; e[list] = L; save(e); sim.touch(); return true;
}
export const money = (n) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;

/** Money in (+) or out (-), with a line for the ledger. */
export function earn(amount, why) {
  const e = st(); e.funds = Math.round(e.funds + amount); e.log = [...e.log, { c: sim.s.clock, a: Math.round(amount), why }].slice(-150); save(e);
  document.dispatchEvent(new CustomEvent('funds-change', { detail: { amount, why } }));
  return e.funds;
}
/** Use supplies (%). Returns false (and uses none) if there are not enough. */
export function useSupplies(pct, force = false) {
  const e = st(); if (!force && e.supplies < pct) return false;
  const was = e.supplies; e.supplies = Math.max(0, e.supplies - pct); save(e);
  for (const mark of [25, 10, 0]) if (was > mark && e.supplies <= mark) sim.emit('supplies-low', { pct: e.supplies, mark });
  return true;
}
/** Top supplies up as far as the money goes. Returns { pct, cost }. */
export function resupply(where) {
  const e = st(), want = Math.ceil(100 - e.supplies - 0.001); if (want < 1) return { pct: 0, cost: 0 };   // whole percents
  const pct = Math.min(want, Math.max(0, Math.floor(e.funds / SUPPLY_PRICE))); if (pct <= 0) return { pct: 0, cost: 0, broke: true };
  const cost = Math.round(pct * SUPPLY_PRICE); e.supplies = Math.min(100, e.supplies + pct); save(e); earn(-cost, `Resupply at ${where}`);
  return { pct, cost, short: pct < want };
}

// ---- upgrades ----
/** Supplies an install uses (%) (owner, 2026-12-01: every upgrade uses supplies, in the dry dock too): its own figure, or about 1% for every 6 h of work. */
export const supOf = (t) => (t.install.sup != null ? t.install.sup : Math.max(2, Math.round(t.install.h / 6)));
/** Price of a topic now: its list price, less RELATED_OFF if the related technology has been bought. */
export const priceOf = (t) => Math.round(t.price * (RELATED[t.id] && bought(RELATED[t.id]) ? 1 - RELATED_OFF : 1));
export const atDryDock = () => { const s = sim.s, home = sim.dockPoi(); return !!(s.docked && home && s.at && s.at.id === home.id); };
// The pipeline (owner, 2026-11-30, second pass): fund it (money) -> the lab researches it (time; analysis comes first) -> unlocked ->
// installed: by the yard in the dry dock, or at sea by Engineering (one job at a time, after any repairs; it has its own priority list).
/** Fund a topic's research. Returns { ok, why, price }. */
export function buy(t, has) {
  const e = st(), p = priceOf(t);
  if (bought(t.id)) return { ok: false, why: 'bought' };
  if (t.requires && !has(t.requires) && !researched(t.requires)) return { ok: false, why: 'requires' };
  if (e.funds < p) return { ok: false, why: 'funds' };
  e.bought = [...e.bought, t.id]; e.res = [...e.res, { id: t.id, name: t.name, left: (t.rh || 6) * 3600, total: (t.rh || 6) * 3600, t: { id: t.id, name: t.name, install: t.install } }]; save(e);
  earn(-p, `Research funded: ${t.name}`);
  return { ok: true, price: p };
}
const engBusy = () => !!(sim.s.eng && sim.s.eng.repairs && sim.s.eng.repairs.length);   // damage control comes first
/** One step of dt game seconds: the lab's research (only while no analysis runs), then installs (the yard alongside at the UOA base;
 *  Engineering at sea, top of its list, only while no repair runs, using supplies). done(id) runs when an upgrade is in. */
export function tickInstalls(dtGame, done, labBusy = false) {
  const e = st(); let changed = false;
  if (e.res.length) {
    const r = e.res[0], was = r.waiting; r.waiting = labBusy;
    if (!labBusy) { r.left -= dtGame; changed = true; } else if (!was) changed = true;
    if (r.left <= 0) {
      e.res = e.res.slice(1); e.researched = [...e.researched, r.id];
      const t = r.t; e.installs = [...e.installs, { id: t.id, name: t.name, where: t.install.where, left: t.install.h * 3600, total: t.install.h * 3600, sup: supOf(t) }];
      save(e); sim.emit('research-done', { id: r.id, name: r.name, where: t.install.where }); changed = false;
    }
  }
  let sea = false;
  for (const j of e.installs) {
    if (j.where === 'dock') { if (!atDryDock()) continue; const use = (j.sup * dtGame) / j.total; e.supplies = Math.max(0, e.supplies - use); }   // the yard's materials come out of our supplies too (resupplied alongside)
    else {
      if (sea) continue; sea = true;
      const teams = sim.engFitTeams ? sim.engFitTeams() : engBusy() ? 0 : 1;   // engineering.js teamPlan: the teams left over from repairs
      if (!teams) { if (!j.paused) { j.paused = true; changed = true; } continue; } j.paused = false; j.teams = teams;
      const use = (j.sup * dtGame * teams) / j.total; if (j.sup && e.supplies < use) { if (!j.stalled) { j.stalled = true; changed = true; sim.emit('install-stalled', j); } continue; } e.supplies = Math.max(0, e.supplies - use); j.stalled = false;
      j.left -= dtGame * teams; changed = true; continue;   // two teams: half the time
    }
    j.left -= dtGame; changed = true;
  }
  const fin = e.installs.filter((j) => j.left <= 0);
  if (fin.length) e.installs = e.installs.filter((j) => j.left > 0);
  if (changed || fin.length) save(e);
  for (const j of fin) { done(j.id); sim.emit('upgrade-installed', j); }
}
/** Grants wait for the findings to reach UOA (owner, 2026-12-01: an analysis paid at once, before anything was sent). A grant earned in the
 *  lab is held here and paid, with UOA's letter, when a report goes out (Comms: Transmit report; transfer.js 'report-sent'). */
export function pendGrant(amount, why, letter) { const e = st(); e.pending = [...e.pending, { a: Math.round(amount), why, letter }]; save(e); document.dispatchEvent(new CustomEvent('funds-change', { detail: { pending: true } })); }
export const pendingGrants = () => st().pending.reduce((t, g) => t + g.a, 0);
document.addEventListener('report-sent', () => {
  const e = st(), due = e.pending; if (!due.length) return; e.pending = []; save(e);
  for (const g of due) earn(g.a, g.why);
  // one well-made letter (owner, 2026-12-01: no mail for every finding): a short list, grouped by kind, and the total
  const total = due.reduce((t, g) => t + g.a, 0), rows = due.map((g) => `  ${g.why.replace(/^Research grant: /, '')}  ${money(g.a)}`);
  grantBody = { n: due.length, total, text: `Your findings have reached the Science Directorate. Grants for ${due.length === 1 ? 'one finding' : `${due.length} findings`}:\n\n${rows.join('\n')}\n\nTotal: ${money(total)}.` };
  queueLetter('grants', `Research grants: ${money(total)}`, grantBody.text);
  document.dispatchEvent(new CustomEvent('grants-paid', { detail: { n: due.length, total } }));   // Dr. Patel explains the first time (app.js)
});
let grantBody = null;
/** UOA mail (owner, 2026-11-30, second pass; grouped 2026-12-01): payments that come together (a report pays the grants and closes a
 *  contract) arrive as ONE letter from UOA Finance, a section for each, the new balance at the end. */
const pend = []; let flushT = null;
function queueLetter(kind, subject, body) {
  pend.push({ kind, subject, body }); clearTimeout(flushT);
  flushT = setTimeout(() => {
    const L = pend.splice(0); if (!L.length) return;
    const subject = L.length === 1 ? L[0].subject : `Payments: ${L.map((x) => x.subject.replace(/:.*$/, '')).join(', ')}`;
    const text = `Captain,\n\n${L.map((x) => (L.length > 1 ? `${x.subject.toUpperCase()}\n${x.body}` : x.body)).join('\n\n')}\n\nYour funds now stand at ${money(funds())}.\n\nUOA Finance`;
    const msg = { id: `pay-${sim.s.clock | 0}-${Math.random().toString(36).slice(2, 6)}`, from: 'UOA Finance', subject, text };
    import('./transfer.js').then((t) => t.queueIncoming(msg, 20)).catch(() => {});   // UOA reads the report first, then the letter downloads (owner, 2026-12-02)
  }, 1500);
}
/** A payment letter: subject and the body (without the greeting and the balance: the letter adds them). */
export function payLetter(subject, text) { queueLetter('pay', subject, String(text).replace(/^Captain,\n\n/, '').replace(/\n\nYour funds st[^\n]*/, '').replace(/\n\nUOA Finance\s*$/, '')); }

// ---- supplies used by time at sea ----
let lastClock = null;
sim.hooks.push(() => {
  const s = sim.s; if (lastClock == null || s.clock < lastClock) { lastClock = s.clock; return; }
  const g = s.clock - lastClock; lastClock = s.clock; if (g <= 0 || g > 6 * 3600) return;
  if (!s.docked) { const e = st(), was = e.supplies; e.supplies = Math.max(0, e.supplies - (SUPPLY_PER_DAY * g) / 86400); if (Math.floor(was) !== Math.floor(e.supplies)) save(e);   // e is the live state; it is written out on whole percents
    for (const mark of [25, 10, 0]) if (was > mark && e.supplies <= mark) sim.emit('supplies-low', { pct: e.supplies, mark }); }
  if (installHook) installHook(g);
});
let installHook = null;
/** The yard's work order (owner, 2026-12-02: in the dry dock there was nothing to see and no word from Doyle): the hull and the dock installs, all worked at once. */
export function yardWork() {
  const s = sim.s, hullS = s.hull < 99.5 ? ((100 - s.hull) / HULL_YARD_PH) * 3600 : 0;
  const jobs = [...(hullS ? [{ name: `Hull (${Math.round(s.hull)}%)`, left: hullS }] : []), ...installs().filter((j) => j.where === 'dock').map((j) => ({ name: j.name, left: j.left }))];
  return { jobs, left: jobs.reduce((a, j) => Math.max(a, j.left), 0), here: atDryDock() };
}
// the yard finishing: Doyle says so (only while we are in the dry dock and there was work)
let yardWas = 0;
sim.hooks.push(() => { const y = atDryDock() ? yardWork().left : 0; if (yardWas > 0 && y <= 0 && atDryDock()) sim.emit('yard-done', {}); yardWas = y; });
export const setInstallHook = (f) => { installHook = f; };

// ---- what uses supplies, and what brings them ----
sim.on((type, data) => {
  if (type === 'eng-repaired' && !sim.s.docked) useSupplies(REPAIR_SUPPLY, true);   // spares and materials
  else if (type === 'remora-aboard') useSupplies(REMORA_SUPPLY, true);             // sample bags, drill bits, batteries
  else if (type === 'docked-resupply') {
    const s = sim.s, hullH = s.hull < 99.5 ? Math.ceil((100 - s.hull) / HULL_YARD_PH) : 0;
    const yard = atDryDock() ? [...installs().filter((j) => j.where === 'dock').map((j) => `${j.name}, ${Math.ceil(j.left / 3600)} h`), ...(hullH ? [`the hull (${Math.round(s.hull)}%), ${hullH} h`] : [])] : [];
    if (yard.length) {
      say('aria', `The yard is starting work, {captain}: ${yard.join('; ')}. We need to stay alongside until it is done.`, 'mission');
      const h = Math.max(1, Math.ceil(yardWork().left / 3600));
      setTimeout(() => say('engineering', `The yard crews are aboard, Captain: welders on the hull plates, fitters in the machinery spaces. I am keeping an eye on them. The work order is on the engineering computer, under Work list. About ${h} hour${h > 1 ? 's' : ''}. There is nothing for us to do but stay out of their way: a good time to sleep. I will have you called when they are done.`, 'mission'), 4000);
    }
    else if (hullH) say('aria', `The hull is at ${Math.round(s.hull)}%, {captain}. Only the dry dock at ${(sim.dockPoi() || {}).name || 'the UOA base'} can mend it: about ${hullH} h there.`, 'mission');
    offerResupply(data.where); offerOrdnance(data.where);
  }
  else if (type === 'undocked') import('./aria.js').then((A) => { A.withdrawDecisions('resupply_'); A.withdrawDecisions('ordnance_'); });   // the question is only good alongside
});
/** Alongside a friendly pier ARIA offers supplies and waits for the Captain's word (owner, 2026-12-01). */
const resupplyQuote = () => { const want = Math.ceil(100 - supplies() - 0.001); return { want, cost: Math.max(0, want) * SUPPLY_PRICE }; };
function offerResupply(where) {
  const q = resupplyQuote(); if (q.want < 1) return;
  if (funds() < SUPPLY_PRICE) { say('aria', `The pier at ${where} sells supplies, {captain}, but we cannot pay for any. We have ${money(funds())}.`, 'mission'); return; }
  import('./aria.js').then((A) => A.offerDecision({ id: `resupply_${Math.round(sim.s.clock)}`, where,
    text: `${where} can resupply us, {captain}. Supplies are at ${Math.round(supplies())}%: filling her up is ${q.want}% for ${money(q.cost)}${q.cost > funds() ? `, more than our ${money(funds())}, so I would buy what we can afford` : `, and we have ${money(funds())}`}. Shall I order them?`,
    options: [{ id: 'yes', label: 'Yes, resupply', reply: 'Ordering them now, {captain}.' }, { id: 'no', label: 'Not now', reply: 'Understood, {captain}. Tell me to resupply any time while we are alongside.' }] }));
}
/** Rounds and decoys (owner, 2026-12-03): sold at a friendly pier. Rounds are very dear, decoys are cheap (defense.js ROUND_PRICE). */
const NAME = { decoy: ['decoy', 'decoys'], ctr: ['counter-round', 'counter-rounds'], lrc: ['long range round', 'long range rounds'] };
const listOf = (q) => q.items.map((i) => `${i.n} ${NAME[i.kind][i.n === 1 ? 0 : 1]} at ${money(ROUND_PRICE[i.kind])} each`).join(', ');
function offerOrdnance(where) {
  const q = restockQuote(); if (!q.rounds) return;   // the racks are full
  const a = restockQuote(funds());
  import('./aria.js').then((A) => A.offerDecision({ id: `ordnance_${Math.round(sim.s.clock)}`, where,
    text: `${where} can restock our racks, {captain}: ${listOf(q)}, ${money(q.cost)} in all. We have ${money(funds())}${a.short ? `, so I would buy ${a.rounds ? listOf(a) : 'nothing'}, cheapest first` : ''}. Shall I order them?`,
    options: [{ id: 'yes', label: 'Yes, restock', reply: 'Ordering them now, {captain}.' }, { id: 'no', label: 'Not now', reply: 'Understood, {captain}. The RESTOCK key on the TAC page does it any time while we are alongside.' }] }));
}
/** The Captain's word: restock the racks at this pier, as far as the money goes. Returns ARIA's line. */
export function ordnanceNow() {
  const s = sim.s, where = (s.at && s.at.name) || 'the pier';
  if (!s.docked || !s.at || enemyDock(s.at)) return 'We can only restock alongside a friendly pier, {captain}.';
  const full = restockQuote(); if (!full.rounds) return 'The racks are full, {captain}.';
  const q = restock(funds()); if (!q.rounds) return `We cannot pay for any rounds, {captain}. We have ${money(funds())}.`;
  earn(-q.cost, `Rounds and decoys at ${where}`);
  return `Restocked at ${where}: ${listOf(q)}, ${money(q.cost)}. Funds ${money(funds())}.${q.short ? ' That is all we could afford.' : ''}`;
}
/** The Captain's word: buy supplies at this pier. Returns ARIA's line. */
export function resupplyNow() {
  const s = sim.s, where = (s.at && s.at.name) || 'the pier';
  if (!s.docked) return 'We need to be alongside a pier to take on supplies, {captain}.';
  const r = resupply(where);
  if (r.pct) return `Resupply at ${where}: ${Math.round(r.pct)}% for ${money(r.cost)}. Supplies are at ${Math.round(supplies())}%.${r.short ? ' That is all we could afford.' : ''}`;
  return r.broke ? `We cannot pay for a resupply, {captain}. We have ${money(funds())}.` : 'We are full, {captain}.';
}
document.addEventListener('aria-decided', (e) => { const d = e.detail || {}; if (String(d.id).startsWith('ordnance_') && d.optionId === 'yes') setTimeout(() => say('aria', ordnanceNow(), '', { hold: false }), 400); if (String(d.id).startsWith('resupply_') && d.optionId === 'yes') setTimeout(() => say('aria', resupplyNow(), '', { hold: false }), 400); });
/** Mission money: contract pay scaled by the outcome. */
export const OUTCOME_PAY = { assist: 1, assist_rescue: 1.2, document: 1, survey: 1, patrol: 1, warn_off: 0.75, patrol_partial: 0.5, withdraw: 0.4, too_late: 0.15, quit: 0, quit_optional: 0, quit_rescue: 0 };
export const QUIT_FINE = 15000;

// a story mission with a money reward pays on completion (missionManager's 'mission-completed'; data/missions/*.json rewards.money)
document.addEventListener('mission-completed', async (e) => {
  const mm = (await import('../../game/systems/missionManager.js')).default, m = mm.missions.get(e.detail.id);
  if (m && m.rewards && m.rewards.money) {
    earn(m.rewards.money, `Contract: ${m.name}`);
    payLetter(`Contract payment: ${m.name}`, `Captain,\n\nUOA has paid the contract for ${m.name}: ${money(m.rewards.money)}. It is in the ship's account now.\n\nYour funds stand at ${money(funds())}.\n\nUOA Finance`);
  }
});
