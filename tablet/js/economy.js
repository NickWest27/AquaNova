// economy.js: money, supplies and ship upgrades (owner, 2026-11-30).
//  - Funds ($): research grants for finished analyses and surveys, and contract money for missions (scaled by how well they went).
//  - Upgrades (the research topics in science.js) are bought with funds, then installed: most in the dry dock at the UOA base
//    (Woods Hole), which takes time alongside; some at sea by the engineering team, which takes time and supplies.
//    An upgrade works only once it is installed (science.js research.has).
//  - Supplies (%): days at sea, repairs, re-equipping the Remora and at-sea installs use them. A resupply costs money: at a friendly
//    dock, by the Tern's supply run, or by an away team.
// State lives in `mission.economy` so it is saved with the game.
import { sim } from './sim.js';
import { gameState } from './persist.js';
import { say } from './notify.js';

const KEY = 'mission.economy';
export const START_FUNDS = 200000, START_SUPPLIES = 100;
export const SUPPLY_PER_DAY = 5;            // % used per day away from a dock
export const SUPPLY_PRICE = 1500;           // $ per % of supplies
export const REPAIR_SUPPLY = 3, REMORA_SUPPLY = 2;   // % for one finished repair; % to re-equip the Remora after a dive
export const GRANT_ANALYSIS = 10000, GRANT_SURVEY = 30000;
// Related technology: one already bought makes the other cheaper (owner, 2026-11-30).
export const RELATED = { 'ship-quiet-cruise': 'aura-quiet-cruise', 'aura-quiet-cruise': 'ship-quiet-cruise', 'ship-fast-ears': 'aura-fast-ears', 'aura-fast-ears': 'ship-fast-ears',
  'aura-battery-12': 'shuttle-battery-3', 'shuttle-battery-3': 'aura-battery-12', 'aura-battery-24': 'shuttle-battery-6', 'shuttle-battery-6': 'aura-battery-24' };
export const RELATED_OFF = 0.4;

const st = () => {
  let e = gameState.getProperty(KEY);
  if (!e || e.funds == null) { e = { funds: START_FUNDS, supplies: START_SUPPLIES, log: [], installs: [], bought: [] }; gameState.updateProperty(KEY, e); }
  if (!e.installs) e.installs = []; if (!e.bought) e.bought = []; if (!e.log) e.log = [];
  return e;
};
const save = (e) => gameState.updateProperty(KEY, e);
export const funds = () => st().funds;
export const supplies = () => st().supplies;
export const ledger = () => st().log;
export const installs = () => st().installs;
export const bought = (id) => st().bought.includes(id);
export const money = (n) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;

/** Money in (+) or out (-), with a line for the ledger. */
export function earn(amount, why) {
  const e = st(); e.funds = Math.round(e.funds + amount); e.log = [...e.log, { c: sim.s.clock, a: Math.round(amount), why }].slice(-60); save(e);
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
/** Price of a topic now: its list price, less RELATED_OFF if the related technology has been bought. */
export const priceOf = (t) => Math.round(t.price * (RELATED[t.id] && bought(RELATED[t.id]) ? 1 - RELATED_OFF : 1));
export const atDryDock = () => { const s = sim.s, home = sim.dockPoi(); return !!(s.docked && home && s.at && s.at.id === home.id); };
/** Buy a topic: pay, then queue its installation. Returns { ok, why }. */
export function buy(t, has) {
  const e = st(), p = priceOf(t);
  if (bought(t.id)) return { ok: false, why: 'bought' };
  if (t.requires && !has(t.requires)) return { ok: false, why: 'requires' };
  if (e.funds < p) return { ok: false, why: 'funds' };
  e.bought = [...e.bought, t.id]; e.installs = [...e.installs, { id: t.id, name: t.name, where: t.install.where, left: t.install.h * 3600, total: t.install.h * 3600, sup: t.install.sup || 0 }]; save(e);
  earn(-p, `Bought: ${t.name}`);
  return { ok: true, price: p };
}
/** Install progress for one step of dt game seconds. Dry-dock work runs only alongside at the UOA base; at-sea work runs one job at a
 *  time, using its supplies as it goes. Calls done(id) when an upgrade is in. */
export function tickInstalls(dtGame, done) {
  const e = st(); if (!e.installs.length) return;
  let sea = false, changed = false;
  for (const j of e.installs) {
    if (j.where === 'dock') { if (!atDryDock()) continue; }
    else { if (sea) continue; sea = true; const use = (j.sup * dtGame) / j.total; if (j.sup && e.supplies < use) { if (!j.stalled) { j.stalled = true; changed = true; sim.emit('install-stalled', j); } continue; } e.supplies = Math.max(0, e.supplies - use); j.stalled = false; }
    j.left -= dtGame; changed = true;
  }
  const fin = e.installs.filter((j) => j.left <= 0);
  if (fin.length) e.installs = e.installs.filter((j) => j.left > 0);
  if (changed) save(e);
  for (const j of fin) { done(j.id); sim.emit('upgrade-installed', j); }
}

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
export const setInstallHook = (f) => { installHook = f; };

// ---- what uses supplies, and what brings them ----
sim.on((type, data) => {
  if (type === 'eng-repaired' && !sim.s.docked) useSupplies(REPAIR_SUPPLY, true);   // spares and materials
  else if (type === 'remora-aboard') useSupplies(REMORA_SUPPLY, true);             // sample bags, drill bits, batteries
  else if (type === 'docked-resupply') {
    const yard = atDryDock() ? installs().filter((j) => j.where === 'dock') : [];
    if (yard.length) say('aria', `The yard is starting work, {captain}: ${yard.map((j) => `${j.name}, ${Math.ceil(j.left / 3600)} h`).join('; ')}. We need to stay alongside until it is done.`, 'mission');
    const r = resupply(data.where);
    if (r.pct) say('aria', `Resupply at ${data.where}: ${Math.round(r.pct)}% for ${money(r.cost)}. Supplies are at ${Math.round(supplies())}%.${r.short ? ' That is all we could afford.' : ''}`, '', { hold: false });
    else if (r.broke) say('aria', `We cannot pay for a resupply at ${data.where}, {captain}. We have ${money(funds())}.`, 'mission');
  }
});
/** Mission money: contract pay scaled by the outcome. */
export const OUTCOME_PAY = { assist: 1, assist_rescue: 1.2, document: 1, survey: 1, patrol: 1, warn_off: 0.75, patrol_partial: 0.5, withdraw: 0.4, too_late: 0.15, quit: 0, quit_optional: 0, quit_rescue: 0 };
export const QUIT_FINE = 15000;

// a story mission with a money reward pays on completion (missionManager's 'mission-completed'; data/missions/*.json rewards.money)
document.addEventListener('mission-completed', async (e) => {
  const mm = (await import('../../game/systems/missionManager.js')).default, m = mm.missions.get(e.detail.id);
  if (m && m.rewards && m.rewards.money) { earn(m.rewards.money, `Contract: ${m.name}`); say('comms', `UOA has paid the contract for ${m.name}, Captain: ${money(m.rewards.money)}.`, '', { hold: false }); }
});
