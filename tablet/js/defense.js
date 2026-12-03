// The ship's defence kit (owner, 2026-12-03): six cells. Bookkeeping first: which cells are loaded, how many spare rounds, what is cycling.
//   Two counter-round cells (C1, C2), two vertical launch cells (L1, L2: long range, fly, splash down, dive) and two decoy cells (D1, D2).
//   Spare rounds are limited; they are restocked alongside a friendly pier (restock below).
// This module holds the state and the rules for loading. What a round does once it is away is added in later steps.
import { sim } from './sim.js';

export const KINDS = { ctr: { label: 'COUNTER', short: 'CTR', reload: 45 }, lrc: { label: 'LONG RANGE', short: 'LRC', reload: 90 }, decoy: { label: 'DECOY', short: 'DCY', reload: 30 } };
export const CELLS = [{ id: 'C1', kind: 'ctr', n: 1 }, { id: 'C2', kind: 'ctr', n: 2 }, { id: 'L1', kind: 'lrc', n: 1 }, { id: 'L2', kind: 'lrc', n: 2 }, { id: 'D1', kind: 'decoy', n: 1 }, { id: 'D2', kind: 'decoy', n: 2 }];
export const STOCK_MAX = { ctr: 6, lrc: 4, decoy: 6 };
export const ROUND_PRICE = { ctr: 40000, lrc: 90000, decoy: 8000 };   // $ per round, at a friendly pier
export const cellLabel = (t) => `${KINDS[t.kind].short} ${t.n}`;

/** The defence state, made on first use. cells[id]: { state: 'ready' | 'cycling' | 'empty', until } */
export function def() {
  const s = sim.s;
  if (!s.def) s.def = { stock: { ...STOCK_MAX }, cells: Object.fromEntries(CELLS.map((t) => [t.id, { state: 'ready' }])), pick: null, cell: null };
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
  if (t.state === 'cycling') return `RELOADING ${cycleLeft(id)} S`;
  if (t.state === 'empty') return 'EMPTY';
  return '';
}
/** Fire a cell at a track id (or null for a noise maker). Bookkeeping only for now: it uses the loaded round and starts the reload. */
export function send(id, track = null) {
  const d = def(), t = d.cells[id], spec = CELLS.find((x) => x.id === id), why = whyNot(id); if (why) return { ok: false, why };
  const k = KINDS[spec.kind]; t.track = track; t.sentAt = sim.s.clock;
  if (d.stock[spec.kind] > 0) { d.stock[spec.kind]--; t.state = 'cycling'; t.until = sim.s.clock + k.reload; } else { t.state = 'empty'; }
  sim.emit('rack-send', { cell: id, kind: spec.kind, track }); sim.touch();
  return { ok: true };
}
/** Reload: a cycling cell becomes ready when its time is up. */
function step() {
  const d = sim.s.def; if (!d) return;
  for (const t of CELLS) { const x = d.cells[t.id]; if (x.state === 'cycling' && sim.s.clock >= x.until) { x.state = 'ready'; x.track = null; sim.touch(); } }
}
sim.afterStep.push(step);
/** The cost of filling the racks: { rounds, cost }. */
export function restockQuote() { const d = def(); let rounds = 0, cost = 0; for (const k of Object.keys(STOCK_MAX)) { const n = STOCK_MAX[k] - d.stock[k]; rounds += n; cost += n * ROUND_PRICE[k]; } return { rounds, cost }; }
/** Fill the racks (alongside a pier): returns the quote it paid. The caller takes the money. */
export function restock() { const q = restockQuote(), d = def(); for (const k of Object.keys(STOCK_MAX)) d.stock[k] = STOCK_MAX[k]; for (const t of CELLS) if (d.cells[t.id].state === 'empty') d.cells[t.id].state = 'ready'; sim.touch(); return q; }
/** Save and load (persist.js keeps this under navigation.def). */
export const saveDef = () => { const d = sim.s.def; return d ? { stock: { ...d.stock }, cells: Object.fromEntries(CELLS.map((t) => [t.id, { state: d.cells[t.id].state, until: d.cells[t.id].until }])) } : null; };
export function loadDef(o) { if (!o || !o.stock) { sim.s.def = null; return; } const d = (sim.s.def = null, def()); Object.assign(d.stock, o.stock); for (const t of CELLS) if (o.cells && o.cells[t.id]) Object.assign(d.cells[t.id], o.cells[t.id]); }
