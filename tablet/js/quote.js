// The port quote (owner, 2026-12-03): when the Aqua Nova docks at a friendly port, or the Tern arrives there on a supply run, a pop-up looks like a quote.
//   The port's name; the things the ship needs, each with its price; tap an item to cross it out (tap again to bring it back); the total follows.
//   ACCEPT pays the total, a cha-ching plays, the supplies and rounds come aboard and the repair timers start. DECLINE buys nothing.
// What can be on it: supplies (food, science equipment, mail, engineering stock), rounds and decoys, and, alongside the dry dock at the UOA base, the hull repair by contract workers.
//   Work the yard already holds (funded upgrades) is listed but is not for sale again.
import { sim, HULL_YARD_PH, DOOR_YARD_PH, clockText } from './sim.js';
import { getPlayer } from './player.js';
import { el, TAP_GUARD_MS } from './util.js';
import { say } from './notify.js';
import { gameState } from './persist.js';
import { funds, supplies, earn, money, addSupplies, atDryDock, installs, SUPPLY_PRICE } from './economy.js';
import { restockQuote, addRounds, ROUND_PRICE } from './defense.js';
import { enemyDock } from './reputation.js';

export const DOOR_PRICE = 500;   // $ for each % of door damage the yard mends
export const HULL_PRICE = 1000;   // $ for each % of hull the yard mends (contract workers)
const NAME = { decoy: ['decoy', 'decoys'], ctr: ['MAKO', 'MAKOs'], lrc: ['MAKO-V', 'MAKO-Vs'] };
const ORDER = { sup: 0, 'rk-decoy': 1, 'rk-ctr': 2, 'rk-lrc': 3, hull: 4, doors: 5, sys: 6 };

/** The items a port can quote now. kind: 'ship' (the Aqua Nova alongside) or 'tern' (the Tern at the pier: supplies and rounds only). */
export function quoteItems(kind = 'ship') {
  const s = sim.s, items = [], want = Math.ceil(100 - supplies() - 0.001);
  if (want >= 1) items.push({ id: 'sup', label: 'Supplies', detail: `Food, science equipment, mail, engineering stock · ${want}% at ${money(SUPPLY_PRICE)}`, amount: want * SUPPLY_PRICE, n: want });
  for (const it of restockQuote().items) {
    const nm = it.kind === 'decoy' ? (it.n === 1 ? 'Decoy' : 'Decoys') : NAME[it.kind][it.n === 1 ? 0 : 1];
    items.push({ id: 'rk-' + it.kind, label: nm, detail: `${it.n} × ${money(ROUND_PRICE[it.kind])}`, amount: it.cost, kind: it.kind, n: it.n });
  }
  if (kind === 'ship' && atDryDock()) {
    const free = !gameState.getProperty('progress.dockBillPaid'), uoa = free ? ' · UOA pays this first visit' : '';   // the Directorate pays the first yard bill (owner, 2026-12-09)
    const pct = s.hull < 99.5 && !s.yardHull ? Math.ceil(100 - s.hull) : 0;
    if (pct) items.push({ id: 'hull', label: 'Dry dock: hull repair', detail: `${pct}% by contract workers · about ${Math.max(1, Math.ceil(pct / HULL_YARD_PH))} h${uoa}`, amount: free ? 0 : pct * HULL_PRICE, n: pct, uoa: free });
    const dd = (s.bay && s.bay.broken) ? 100 : Math.ceil((s.bay && s.bay.doorDmg) || 0);   // wrecked doors are a full job
    if (dd && !s.yardDoors) items.push({ id: 'doors', label: 'Dry dock: bay doors', detail: `${dd}% damage · about ${Math.max(1, Math.ceil(dd / DOOR_YARD_PH))} h${uoa}`, amount: free ? 0 : dd * DOOR_PRICE, n: dd, uoa: free });
    const sy = free && !s.yardSystems && sim.damagedSystems ? sim.damagedSystems() : [];   // the first visit sets right the systems too (owner, 2026-12-09); later the crew's own repair teams do it
    if (sy.length) items.push({ id: 'sys', label: 'Dry dock: ship systems', detail: `${sy.map((x) => x.name).join(', ')} · about 1 h${uoa}`, amount: 0, n: sy.length, uoa: true });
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
  if (total) earn(-total, `${where}: ${on.map((i) => i.label.toLowerCase()).join(', ')}`);
  if (on.some((i) => i.uoa)) gameState.updateProperty('progress.dockBillPaid', true);   // the first yard visit is on the UOA, once
  const lines = [], cargo = { sup: 0, rounds: {} };
  for (const i of on) {
    if (i.id === 'sup') { if (kind === 'tern') cargo.sup += i.n; else addSupplies(i.n); lines.push(`${i.n}% supplies`); }
    else if (i.id.startsWith('rk-')) { if (kind === 'tern') cargo.rounds[i.kind] = (cargo.rounds[i.kind] || 0) + i.n; else addRounds(i.kind, i.n); lines.push(`${i.n} ${i.kind === 'decoy' ? 'decoy' : NAME[i.kind][0]}${i.n === 1 ? '' : 's'}`); }
    else if (i.id === 'doors') { sim.s.yardDoors = true; sim.touch(); lines.push(`bay doors (${i.n}%)`); }
    else if (i.id === 'sys') { sim.s.yardSystems = true; sim.touch(); lines.push(`ship systems (${i.n})`); }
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
  for (const [k, n] of Object.entries(c.rounds || {})) { addRounds(k, n); lines.push(`${n} ${k === 'decoy' ? 'decoy' : NAME[k][0]}${n === 1 ? '' : 's'}`); }
  sim.touch(); return lines;
}

// ---- the pop-up: an old paper quote pad (owner, 2026-12-03): printed headings, hand-written items and totals, a tick box and a signature ----
let open = null;
export const quoteOpen = () => !!open;
const SIGN_MIN_PX = 25;   // a stroke at least this long is a drawn signature; a plain tap writes the Captain's name
/** Show the quote for this port. Does nothing if one is open, the port is an enemy's, or there is nothing to sell. */
export function openQuote({ where, kind = 'ship' } = {}) {
  if (open) return false;
  const s = sim.s, port = where || (s.at && s.at.name) || 'the pier';
  if (kind === 'ship' && s.at && enemyDock(s.at)) return false;
  const items = quoteItems(kind); if (!items.some((i) => !i.locked)) return false;
  const off = new Set(), root = document.getElementById('modal-root'), opened = Date.now();
  let choice = null, signed = false;
  const rows = new Map(), list = el('div', { class: 'qt-list' }), tot = el('b', { class: 'qt-total' }), fundsEl = el('span', { class: 'qt-funds' }), hint = el('div', { class: 'qt-hint' });
  const pl = getPlayer(), who = pl ? `Capt. ${pl.surname}` : 'The Captain';
  let no = 100; for (const c of port) no = (no * 31 + c.charCodeAt(0)) % 9000;
  for (const it of items) {
    const row = el('button', { class: 'qt-row' + (it.locked ? ' locked' : ''), 'data-item': it.id, onclick: () => { if (it.locked || signed) return; if (off.has(it.id)) off.delete(it.id); else off.add(it.id); sync(); } },
      el('span', { class: 'qt-name' }, el('b', { text: it.label }), el('small', { text: it.detail })), el('span', { class: 'qt-amt', text: it.locked ? 'PAID' : money(it.amount) }));
    rows.set(it.id, row); list.append(row);
  }
  const tickA = el('button', { class: 'qt-tick', 'data-d': 'accept', onclick: () => pick('accept') }, el('span', { class: 'qt-sq' }), el('span', { class: 'qt-lab', text: 'ACCEPT' }));
  const tickD = el('button', { class: 'qt-tick', 'data-d': 'decline', onclick: () => pick('decline') }, el('span', { class: 'qt-sq' }), el('span', { class: 'qt-lab', text: 'DECLINE' }));
  const canvas = el('canvas', { class: 'qt-pen', width: 480, height: 90 }), signName = el('span', { class: 'qt-signed' }), signTip = el('span', { class: 'qt-signtip', text: 'sign here' });
  const signBox = el('button', { class: 'qt-sign', 'aria-label': 'Sign here' }, signTip, canvas, signName);
  const card = el('div', { class: 'qt-card qt-pad', role: 'dialog' },
    el('div', { class: 'qt-bind' }, ...Array.from({ length: 9 }, () => el('i'))),
    el('div', { class: 'qt-print' },
      el('div', { class: 'qt-co', text: kind === 'tern' ? 'PORT SUPPLY & CHANDLERY · TERN RUN' : 'PORT SUPPLY & CHANDLERY' }), el('div', { class: 'qt-title', text: 'QUOTATION' }),
      el('div', { class: 'qt-no' }, el('span', { text: 'No. ' }), el('b', { text: String(no).padStart(4, '0') }))),
    el('div', { class: 'qt-meta' }, el('span', { class: 'qt-pr', text: 'PORT' }), el('span', { class: 'qt-hw qt-port', text: port }), el('span', { class: 'qt-pr', text: 'DATE' }), el('span', { class: 'qt-hw', text: clockText() }),
      el('span', { class: 'qt-pr', text: 'VESSEL' }), el('span', { class: 'qt-hw', text: kind === 'tern' ? 'for the Aqua Nova (by Tern)' : 'Aqua Nova' })),
    el('div', { class: 'qt-cols' }, el('span', { text: 'DESCRIPTION' }), el('span', { text: 'AMOUNT' })), list,
    el('div', { class: 'qt-sum' }, el('span', { class: 'qt-pr', text: 'TOTAL' }), tot), el('div', { class: 'qt-sum qt-f' }, el('span', { class: 'qt-pr', text: 'FUNDS ON ACCOUNT' }), fundsEl), hint,
    el('div', { class: 'qt-tip', text: 'Tap a line to strike it out. Tap again to put it back.' }),
    el('div', { class: 'qt-ticks' }, tickA, tickD),
    el('div', { class: 'qt-signrow' }, el('span', { class: 'qt-pr', text: 'SIGNED' }), signBox, el('span', { class: 'qt-pr qt-who', text: who.toUpperCase() })));
  const back = el('div', { class: 'modal-back qt-back' }, card);
  back.addEventListener('click', (e) => { if (e.target === back && Date.now() - opened >= TAP_GUARD_MS) finish(false); });   // a tap outside the pad declines at once (not the tap that opened it)
  function sync() {
    for (const [id, row] of rows) row.classList.toggle('off', off.has(id));
    const t = totalOf(items, off), f = funds(), short = t > f, none = items.every((i) => i.locked || off.has(i.id));
    tot.textContent = money(t); fundsEl.textContent = money(f); fundsEl.classList.toggle('bad', short); tot.classList.toggle('bad', short);
    tickA.classList.toggle('on', choice === 'accept'); tickD.classList.toggle('on', choice === 'decline');
    hint.textContent = short ? `Over our funds by ${money(t - f)}. Strike something out.` : none ? 'Everything is struck out. Nothing to accept.' : '';
  }
  function pick(c) { if (signed) return; choice = c; sync(); }
  function finish(ok, r) {
    back.remove(); open = null;
    if (ok) say('aria', `Quote accepted at ${port}, {captain}: ${r.lines.join(', ')}, ${money(r.total)}. ${r.lines.some((l) => l.startsWith('hull')) ? 'The yard crews are starting on the hull; we stay alongside until they finish. ' : ''}${kind === 'tern' ? 'It comes aboard with the Tern.' : 'Everything is coming aboard.'} Funds ${money(funds())}.`, '', { hold: false });
    else say('aria', `Quote declined, {captain}. Nothing bought at ${port}. Say the word while we are alongside, Captain, and I will bring it back.`, '', { hold: false });
  }
  /** The signature is made: do what the ticked box says. */
  function sign() {
    if (signed) return;
    if (!choice) { hint.textContent = 'Tick ACCEPT or DECLINE first.'; return false; }
    if (Date.now() - opened < TAP_GUARD_MS) return false;
    if (choice === 'accept') { const r = acceptQuote(items, off, { where: port, kind }); if (!r.ok) { sync(); return false; } signed = r; } else signed = true;
    signBox.classList.add('done'); card.classList.add('stamped'); const res = signed;
    setTimeout(() => { if (open) finish(choice === 'accept', res); }, 650);   // a moment to see the signature, then the pad goes
    return true;
  }
  // the pen: a drawn stroke is the signature; a plain tap writes the name in the same hand
  const g = canvas.getContext('2d'); let pen = null, len = 0;
  g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1E5B91';
  const at = (e) => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * canvas.width / b.width, (e.clientY - b.top) * canvas.height / b.height]; };
  canvas.addEventListener('pointerdown', (e) => { if (signed) return; if (!choice) { hint.textContent = 'Tick ACCEPT or DECLINE first.'; return; } pen = at(e); len = 0; try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* no capture: fine */ } });
  canvas.addEventListener('pointermove', (e) => { if (!pen) return; const p = at(e); g.beginPath(); g.moveTo(pen[0], pen[1]); g.lineTo(p[0], p[1]); g.stroke(); len += Math.hypot(p[0] - pen[0], p[1] - pen[1]); pen = p; signTip.hidden = true; });
  canvas.addEventListener('pointerup', () => { if (pen && len >= SIGN_MIN_PX) { pen = null; sign(); } else if (pen) { pen = null; len = 0; g.clearRect(0, 0, canvas.width, canvas.height); } });
  signBox.addEventListener('click', () => { if (signed || len >= SIGN_MIN_PX) return; if (!choice) { hint.textContent = 'Tick ACCEPT or DECLINE first.'; return; } if (Date.now() - opened < TAP_GUARD_MS) return; signName.textContent = pl ? `${pl.first[0]}. ${pl.surname}` : 'Captain'; signTip.hidden = true; sign(); });
  root.append(back); open = { items, off, close: () => { back.remove(); open = null; }, decline: () => finish(false) }; sync();
  return true;
}
/** Close the quote without deciding (leaving the pier). */
export function closeQuote() { if (open) open.close(); }
/** For tests: the live state. */
export const quoteState = () => (open ? { items: open.items, off: [...open.off], total: totalOf(open.items, open.off) } : null);

sim.on((type) => { if (type === 'undocked') { sim.s.yardHull = false; sim.s.yardDoors = false; closeQuote(); } });   // the hull repair stops when we leave the dry dock; a quote left open goes
