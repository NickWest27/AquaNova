// The TAC page's controller (owner, 2026-12-03; one 320 x 240 layout, owner 2026-12-08). The picture is pxTac.js, on the bridge and the Main display.
// This file holds what the page does: the picked contact, the range, the cell pick, the guarded SEND switch (tap to lift the cover, press and
// hold 3 s to send), the decoy keys, Destruct round and Deselect. The bridge desk's TAC pads are built here too; they run the same actions (tacAct).
import { sim } from './sim.js';
import { el } from './util.js';
import { contactsFor, selectFromTac } from './sonar.js';
import { CELLS, def, cellLabel, stockOf, cycleLeft, pickCell, whyNot, whyTrack, send, roundsAway, destructRound, readyDecoy } from './defense.js';
import { tell } from './notify.js';

const RANGES = [1, 2, 4, 8, 16, 32];
export const view = { range: 8, sel: null, byTac: true, top: 0 };   // top: the first row the list shows   // byTac: the pick was made on TAC itself (the Listening lesson asks for that)
sim.tacFollow = (id, was) => { if (id) { view.sel = id; view.byTac = false; } else if (view.sel === was) view.sel = null; };   // a pick on the sonar display or the waterfall (B-101)
export const MAXR = { ctr: 6, lrc: 4, decoy: 6 };   // the pips a rounds row can show
export const ROWS = CELLS.filter((t) => t.kind !== 'decoy');   // the guarded rounds: CTR 1, CTR 2, LRC 1, LRC 2
export const DECOYS = CELLS.filter((t) => t.kind === 'decoy');
const SEND_HOLD_MS = 3000;   // owner (2026-12-05): with the cover lifted, press and hold 3 seconds to send
const set = (node, v) => { if (node._v !== v) { node._v = v; node.textContent = v; } };
const zoom = (d) => { const i = Math.max(0, Math.min(RANGES.length - 1, RANGES.indexOf(view.range) + d)); view.range = RANGES[i]; sim.touch(); };
export const list = () => contactsFor('ship').filter((c) => !c.lost);
/** The TAC list (owner B-134): the live contacts only, hostile first, then unknown, then all others; each group nearest first, those with no range last in their group. */
const rank = (c) => (c.icon.aff === 'hostile' ? 0 : c.icon.aff === 'unknown' ? 1 : 2);
export const roster = () => list().sort((a, b) => rank(a) - rank(b) || (a.range ?? Infinity) - (b.range ?? Infinity));
export const current = () => (view.sel ? list().find((c) => c.id === view.sel) || null : null);
/** the picked contact, if one of our MAKOs is hunting it: the only target DESTRUCT has (owner, 2026-12-08) */
export const destructTarget = () => { const c = current(); return c && roundsAway().some((r) => String(r.vid) === String(c.ref.id)) ? c : null; };

/** Launch the picked cell at the picked contact (the card's LAUNCH switch and the desk's). */
export function sendNow() {
  const d = def(), c = current(); if (!d.cell) { tell('sensors', 'Pick a cell first, Captain.', 'error'); return false; }
  const spec = CELLS.find((t) => t.id === d.cell), r = send(d.cell, spec.kind === 'decoy' ? null : c);
  if (!r.ok) tell('sensors', `${cellLabel(spec)}: ${r.why.toLowerCase()}.`, 'error'); return r.ok;
}
export const canSend = () => { const d = def(); if (!d.cell) return false; const spec = CELLS.find((t) => t.id === d.cell); return !whyNot(d.cell) && (spec.kind === 'decoy' || !whyTrack(current(), spec.kind)); };

/** a rounds row's status: READY, RELOAD n S, or why not (red) */
export function rowStatus(c, t) {
  const why = whyNot(t.id) || whyTrack(c, t.kind);
  return { text: why ? (why.startsWith('RELOADING') ? 'RELOAD ' + cycleLeft(t.id) + ' S' : why.replace('ALREADY ', '').replace('MAKO ONLY', 'MAKO ONLY').replace('OUT OF RANGE', 'RANGE')) : 'READY', bad: !!why };
}

// ---- the guarded SEND switch: a tap lifts the cover; with it up, a press and hold of 3 s sends; a release early drops nothing ----
const sw = { armed: false, key: '', tm: 0, hold: 0 };
export function swDisarm() { sw.armed = false; clearTimeout(sw.tm); clearTimeout(sw.hold); sw.hold = 0; }
/** the switch as it stands now (it drops its cover when the picks have changed) */
export function swState() {
  const ok = canSend(); if (sw.armed && (!ok || sw.key !== def().cell + '|' + view.sel)) swDisarm();
  return { armed: sw.armed, holding: !!sw.hold, enabled: ok, cell: !!def().cell };
}
function swTap() { if (!canSend() || sw.armed) return; sw.armed = true; sw.key = def().cell + '|' + view.sel; clearTimeout(sw.tm); sw.tm = setTimeout(() => { swDisarm(); sim.touch(); }, 6000); sim.touch(); }
function swDown() {
  if (!sw.armed) return swTap();   // a press on a closed guard lifts it
  if (sw.hold || !canSend()) return;
  clearTimeout(sw.tm); sw.hold = setTimeout(() => { sw.hold = 0; swDisarm(); sendNow(); sim.touch(); }, SEND_HOLD_MS); sim.touch();
}
function swUp() { if (!sw.hold) return; clearTimeout(sw.hold); sw.hold = 0; sw.tm = setTimeout(() => { swDisarm(); sim.touch(); }, 6000); sim.touch(); }

// ---- Destruct round: two presses, the first asks (owner, 2026-12-05). It takes the round on the picked contact, else the last one fired ----
const ds = { arm: false, tm: 0 };
function destructPress() {
  const c = destructTarget();
  if (!c) { ds.arm = false; tell('sensors', 'Pick one of our MAKOs first, Captain: tap its triangle or the contact it is hunting.', 'error'); sim.touch(); return; }
  if (!ds.arm) { ds.arm = true; clearTimeout(ds.tm); ds.tm = setTimeout(() => { ds.arm = false; sim.touch(); }, 4000); sim.touch(); return; }
  ds.arm = false; clearTimeout(ds.tm); destructRound(c.ref.id); sim.touch();
}
/** the one DCY key: the first decoy tube that is ready */
export function decoyReady() { const id = readyDecoy(); if (id) decoyPress(CELLS.find((t) => t.id === id)); else tell('sensors', 'No decoy tube is ready, Captain.', 'error'); sim.touch(); }
function decoyPress(t) { const r = send(t.id, null); if (!r.ok) tell('sensors', `${cellLabel(t)}: ${r.why.toLowerCase()}.`, 'error'); sim.touch(); }

/** the page's actions: the Main display's keys and taps, the bridge's keys and the picture all call these */
export const tacAct = {
  zoom,
  range: () => view.range,
  mark(id) { const was = view.sel; view.sel = was === id && view.byTac ? null : id; view.byTac = true; selectFromTac(view.sel, was); sim.touch(); },   // a tap on the plot: the contact, or none
  pick(id) { view.sel = id; view.byTac = true; selectFromTac(id, id); sim.touch(); },                            // a tap on a list row
  deselect() { swDisarm(); const was = view.sel; view.sel = null; selectFromTac(null, was); sim.touch(); },
  row(id) { pickCell(id); swDisarm(); sim.touch(); },                 // a rounds row
  swDown, swUp,
  decoy: decoyPress,
  decoyReady,
  destruct: destructPress,
  destructArmed: () => ds.arm,
  destructable: () => !!destructTarget(),
};

/** the bridge desk's TAC pads, the same controls as the TAC page: the top bank (LAUNCH, DCY, DESTRUCT) and the range keys (RNG - and +, with the range shown) */
export function createTacView({ bbtn }) {
  const rangeTxt = el('span', { class: 'rng' });
  const rng = [bbtn('RNG -', () => zoom(1), 'sym'), el('div', { class: 'rngbox' }, el('small', { text: 'RANGE' }), rangeTxt), bbtn('RNG +', () => zoom(-1), 'sym')];
  // LAUNCH is the guarded hold key, as on the page: a tap lifts the guard, press and hold 3 s launches; letting go or sliding off drops it
  const lnK = el('button', { class: 'bbtn warn', text: 'LAUNCH', onpointerdown: () => tacAct.swDown(), onpointerup: () => tacAct.swUp(), onpointerleave: () => tacAct.swUp(), onpointercancel: () => tacAct.swUp() });
  const dcyK = bbtn('DCY', decoyReady, 'warn');
  const dsK = bbtn('DESTRUCT', destructPress, 'warn');
  const c = el('div', { class: 'bc' }, el('div', { class: 'rowN' }, ...rng));
  function side() {
    set(rangeTxt, view.range + ' NM');
    const sw = swState();
    set(lnK, sw.armed ? 'HOLD 3 S' : 'LAUNCH'); lnK.disabled = !sw.enabled && !sw.armed; lnK.classList.toggle('on', sw.armed);
    dcyK.disabled = !readyDecoy();
    set(dsK, ds.arm ? 'CONFIRM' : 'DESTRUCT'); dsK.disabled = !destructTarget(); if (dsK.disabled) ds.arm = false;
  }
  return { c, v: [lnK, dcyK, dsK], rng, expand: null, side, zoom };
}
