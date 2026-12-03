// The port quote (owner, 2026-12-03): when the Aqua Nova docks at a friendly port, or the Tern arrives there on a supply run, a pop-up looks like a quote.
//   The port's name; the things the ship needs, each with its price; tap an item to cross it out (tap again to bring it back); the total follows.
//   ACCEPT pays the total, a cha-ching plays, the supplies and rounds come aboard and the repair timers start. DECLINE buys nothing.
// What can be on it: supplies (food, science equipment, mail, engineering stock), rounds and decoys, and, alongside the dry dock at the UOA base, the hull repair by contract workers.
//   Work the yard already holds (funded upgrades) is listed but is not for sale again.
import { sim, HULL_YARD_PH } from './sim.js';
import { el, TAP_GUARD_MS } from './util.js';
import { say } from './notify.js';
import { funds, supplies, earn, money, addSupplies, atDryDock, installs, SUPPLY_PRICE } from './economy.js';
import { restockQuote, addRounds, ROUND_PRICE } from './defense.js';
import { enemyDock } from './reputation.js';

export const HULL_PRICE = 1000;   // $ for each % of hull the yard mends (contract workers)
const NAME = { decoy: ['decoy', 'decoys'], ctr: ['Counter-round', 'Counter-rounds'], lrc: ['Long range round', 'Long range rounds'] };
const ORDER = { sup: 0, 'rk-decoy': 1, 'rk-ctr': 2, 'rk-lrc': 3, hull: 4 };

/** The items a port can quote now. kind: 'ship' (the Aqua Nova alongside) or 'tern' (the Tern at the pier: supplies and rounds only). */
export function quoteItems(kind = 'ship') {
  const s = sim.s, items = [], want = Math.ceil(100 - supplies() - 0.001);
  if (want >= 1) items.push({ id: 'sup', label: 'Supplies', detail: `Food, science equipment, mail, engineering stock · ${want}% at ${money(SUPPLY_PRICE)}`, amount: want * SUPPLY_PRICE, n: want });
  for (const it of restockQuote().items) {
    const nm = it.kind === 'decoy' ? (it.n === 1 ? 'Decoy' : 'Decoys') : NAME[it.kind][it.n === 1 ? 0 : 1];
    items.push({ id: 'rk-' + it.kind, label: nm, detail: `${it.n} × ${money(ROUND_PRICE[it.kind])}`, amount: it.cost, kind: it.kind, n: it.n });
  }
  if (kind === 'ship' && atDryDock()) {
    const pct = s.hull < 99.5 && !s.yardHull ? Math.ceil(100 - s.hull) : 0;
    if (pct) items.push({ id: 'hull', label: 'Dry dock: hull repair', detail: `${pct}% by contract workers · about ${Math.max(1, Math.ceil(pct / HULL_YARD_PH))} h`, amount: pct * HULL_PRICE, n: pct });
    for (const j of installs().filter((q) => q.where === 'dock')) items.push({ id: 'yard-' + j.id, label: `Yard fit: ${j.name}`, detail: `Already funded · ${Math.ceil(j.left / 3600)} h`, amount: 0, locked: true });
  }
  return items.sort((a, b) => (ORDER[a.id] ?? 9) - (ORDER[b.id] ?? 9));
}
/** The total of the items that are not crossed out (`off` is the set of ids crossed out). */
export const totalOf = (items, off) => items.filter((i) => !i.locked && !off.has(i.id)).reduce((t, i) => t + i.amount, 0);

/** Pay for the chosen items and take them aboard. Returns { ok, why, total, lines }. A Tern order is paid now and comes aboard when she is home (takeCargo). */
export function acceptQuote(items, off, { where = 'the pier', kind = 'ship' } = {}) {
  const on = items.filter((i) => !i.locked && !off.has(i.id)), total = totalOf(items, off);
  if (!on.length) return { ok: false, why: 'nothing' };
  if (total > funds()) return { ok: false, why: 'funds', total };
  earn(-total, `${where}: ${on.map((i) => i.label.toLowerCase()).join(', ')}`);
  const lines = [], cargo = { sup: 0, rounds: {} };
  for (const i of on) {
    if (i.id === 'sup') { if (kind === 'tern') cargo.sup += i.n; else addSupplies(i.n); lines.push(`${i.n}% supplies`); }
    else if (i.id.startsWith('rk-')) { if (kind === 'tern') cargo.rounds[i.kind] = (cargo.rounds[i.kind] || 0) + i.n; else addRounds(i.kind, i.n); lines.push(`${i.n} ${i.kind === 'decoy' ? 'decoy' : NAME[i.kind][0].toLowerCase()}${i.n === 1 ? '' : 's'}`); }
    else if (i.id === 'hull') { sim.s.yardHull = true; sim.touch(); lines.push(`hull repair (${i.n}%)`); }
  }
  if (kind === 'tern' && (cargo.sup || Object.keys(cargo.rounds).length)) sim.s.cargo = cargo;
  sim.emit('quote-accepted', { where, total, kind, lines });
  return { ok: true, total, lines };
}
/** What the Tern brought home (paid for at the pier): puts it aboard. Returns the lines, or null if she carried nothing. */
export function takeCargo() {
  const c = sim.s.cargo; if (!c) return null; sim.s.cargo = null;
  const lines = []; if (c.sup) { addSupplies(c.sup); lines.push(`${c.sup}% supplies`); }
  for (const [k, n] of Object.entries(c.rounds || {})) { addRounds(k, n); lines.push(`${n} ${k === 'decoy' ? 'decoy' : NAME[k][0].toLowerCase()}${n === 1 ? '' : 's'}`); }
  sim.touch(); return lines;
}

// ---- the pop-up ----
let open = null;
export const quoteOpen = () => !!open;
/** Show the quote for this port. Does nothing if one is open, the port is an enemy's, or there is nothing to sell. */
export function openQuote({ where, kind = 'ship' } = {}) {
  if (open) return false;
  const s = sim.s, port = where || (s.at && s.at.name) || 'the pier';
  if (kind === 'ship' && s.at && enemyDock(s.at)) return false;
  const items = quoteItems(kind); if (!items.some((i) => !i.locked)) return false;
  const off = new Set(), root = document.getElementById('modal-root'), opened = Date.now();
  const rows = new Map(), list = el('div', { class: 'qt-list' }), tot = el('b', { class: 'qt-total' }), fundsEl = el('span', { class: 'qt-funds' }), hint = el('div', { class: 'qt-hint' });
  const accept = el('button', { class: 'btn primary qt-accept', onclick: () => go() }), decline = el('button', { class: 'btn qt-decline', text: 'DECLINE', onclick: () => finish(false) });
  for (const it of items) {
    const row = el('button', { class: 'qt-row' + (it.locked ? ' locked' : ''), 'data-item': it.id, onclick: () => { if (it.locked) return; if (off.has(it.id)) off.delete(it.id); else off.add(it.id); sync(); } },
      el('span', { class: 'qt-box' }), el('span', { class: 'qt-name' }, el('b', { text: it.label }), el('small', { text: it.detail })), el('span', { class: 'qt-amt', text: it.locked ? 'PAID' : money(it.amount) }));
    rows.set(it.id, row); list.append(row);
  }
  const card = el('div', { class: 'qt-card', role: 'dialog' },
    el('div', { class: 'qt-head' }, el('small', { text: kind === 'tern' ? 'SUPPLY RUN · QUOTE' : 'PORT QUOTE' }), el('h3', { text: port })),
    el('div', { class: 'qt-tip', text: 'Tap an item to cross it out. Tap it again to bring it back.' }), list,
    el('div', { class: 'qt-sum' }, el('span', { text: 'TOTAL' }), tot), el('div', { class: 'qt-sum qt-f' }, el('span', { text: 'FUNDS' }), fundsEl), hint,
    el('div', { class: 'qt-act' }, decline, accept));
  const back = el('div', { class: 'modal-back qt-back' }, card);
  function sync() {
    for (const [id, row] of rows) row.classList.toggle('off', off.has(id));
    const t = totalOf(items, off), f = funds(), short = t > f, none = items.every((i) => i.locked || off.has(i.id));
    tot.textContent = money(t); fundsEl.textContent = money(f); fundsEl.classList.toggle('bad', short); tot.classList.toggle('bad', short);
    accept.textContent = none ? 'NOTHING SELECTED' : `ACCEPT ${money(t)}`; accept.disabled = short || none;
    hint.textContent = short ? `More than our funds by ${money(t - f)}. Cross something out.` : '';
  }
  function finish(ok, r) {
    back.remove(); open = null;
    if (ok) say('aria', `Quote accepted at ${port}, {captain}: ${r.lines.join(', ')}, ${money(r.total)}. ${r.lines.some((l) => l.startsWith('hull')) ? 'The yard crews are starting on the hull; we stay alongside until they finish. ' : ''}${kind === 'tern' ? 'It comes aboard with the Tern.' : 'Everything is coming aboard.'} Funds ${money(funds())}.`, '', { hold: false });
    else say('aria', `Quote declined, {captain}. Nothing bought at ${port}. The PORT QUOTE key on the TAC page opens it again while we are alongside.`, '', { hold: false });
  }
  function go() { if (Date.now() - opened < TAP_GUARD_MS) return; const r = acceptQuote(items, off, { where: port, kind }); if (r.ok) finish(true, r); else sync(); }
  decline.onclick = () => { if (Date.now() - opened < TAP_GUARD_MS) return; finish(false); };   // a tap meant for what was underneath does not decide it
  root.append(back); open = { items, off, close: () => { back.remove(); open = null; } }; sync();
  return true;
}
/** Close the quote without deciding (leaving the pier). */
export function closeQuote() { if (open) open.close(); }
/** For tests: tap an item, and the live state. */
export const quoteState = () => (open ? { items: open.items, off: [...open.off], total: totalOf(open.items, open.off) } : null);

sim.on((type) => { if (type === 'undocked') { sim.s.yardHull = false; closeQuote(); } });   // the hull repair stops when we leave the dry dock; a quote left open goes
