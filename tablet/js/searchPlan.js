// Search planning for the Aqua Nova, the AURAs and the Tern. No dialog (owner, 2026-12-08): a search is three short choices,
// made on keys (AURA page) or in the communicator (Marcus, the Tern): the pattern, a size (small, medium, large), the datum.
// The datum is the craft itself ("here") or the picked sonar contact. The pattern itself comes from searchPattern.js. The craft follow it their own way: the ship plots it as its Route,
// an AURA follows it as its search order, and the Tern gets it by radio from Nicole.
import { sim, auraName } from './sim.js';
import { shuttle } from './bayops.js';
import { selected as snrSelected } from './sonar.js';
import { orderTern } from './tern.js';
import { KINDS, DEFAULTS, normalize, build, project, lengthNm, describe } from './searchPattern.js';


/** The craft a pattern can be given to now: [{ id, name }]. */
export function craftChoices() {
  const s = sim.s, live = s.auras.filter((w) => !w.dead), out = [{ id: 'ship', name: 'Aqua Nova' }];
  for (const w of live) out.push({ id: 'w' + w.n, name: auraName(w) });
  if (live.length > 1) out.push({ id: 'wall', name: 'All AURAs' });
  const sh = shuttle(); if (sh && sh.state === 'out') out.push({ id: 'tern', name: 'The Tern' });
  return out;
}
/** Split one pattern among several AURAs so they do not search the same water. Squares and sectors turn; tracks share the width. */
export function splitSpec(spec, datum, i, n) {
  const o = normalize(spec);
  if (n < 2) return { spec: o, datum };
  if (o.kind === 'square' || o.kind === 'sector') return { spec: { ...o, brg: (o.brg + (360 / n) * i) % 360 }, datum };
  const w = o.width / n, off = (i - (n - 1) / 2) * w;
  return { spec: { ...o, width: w }, datum: project(datum, o.brg + 90, off) };
}
/** Give a pattern to a craft. craft: 'ship' | 'w<n>' | 'wall' | 'tern'. Returns { ok, text }. */
export function assignPattern(craft, spec, datum) {
  const o = normalize(spec);
  if (craft === 'ship') {
    if (sim.s.docked) return { ok: false, text: 'The ship is docked. Undock first, then plot the search.' };
    const r = sim.plotSearch(o, datum);
    if (!r.ok) return { ok: false, text: r.why === 'blocked' ? 'No safe route round land to those points.' : 'Not enough open water in that pattern.' };
    return { ok: true, text: `Search plotted: ${describe(o)}. ${r.n} waypoints, ${r.nm.toFixed(1)} nm. ${sim.s.throttle > 0.01 ? 'Speed unchanged.' : 'We are not under way. Set a speed when you are ready.'}` };
  }
  if (craft === 'tern') { const r = orderTern({ kind: 'search', spec: o, datum }); return { ok: r.ok, text: r.text }; }
  const live = sim.s.auras.filter((w) => !w.dead), list = craft === 'wall' ? live : live.filter((w) => 'w' + w.n === craft);
  if (!list.length) return { ok: false, text: 'That AURA is not out.' };
  list.forEach((w, i) => { const p = splitSpec(o, datum, i, list.length); sim.orderAura(w.n, 'search', p); });
  return { ok: true, text: `${list.length > 1 ? 'All AURAs' : auraName(list[0])} starting a search. ${describe(o)}.` };
}

/** The three sizes. Each gives every number a pattern might need; normalize() keeps the ones the pattern uses. */
export const SIZES = {
  small: { name: 'SMALL', space: 0.25, legs: 10, radius: 1, rounds: 2, length: 2, width: 1 },
  medium: { name: 'MEDIUM', space: 0.5, legs: 12, radius: 2, rounds: 2, length: 4, width: 2 },
  large: { name: 'LARGE', space: 1, legs: 16, radius: 4, rounds: 2, length: 8, width: 4 },
};
export const SIZE_IDS = Object.keys(SIZES), KIND_IDS = Object.keys(KINDS);
/** Where a craft is now: the ship, an AURA ('w<n>'), all AURAs ('wall': the ship), the Tern. */
export function hereOf(craft) {
  if (craft === 'tern') { const sh = shuttle(); if (sh) return { lat: sh.lat, lon: sh.lon, hdg: sh.heading }; }
  if (craft && craft[0] === 'w' && craft !== 'wall') { const w = sim.s.auras.find((q) => 'w' + q.n === craft); if (w) return { lat: w.lat, lon: w.lon, hdg: w.heading }; }
  return { lat: sim.s.lat, lon: sim.s.lon, hdg: sim.s.heading };
}
/** The picked sonar contact as a datum, or null. */
export function contactDatum() {
  try { const c = snrSelected(); return c && c.pos ? { lat: c.pos.lat, lon: c.pos.lon, name: `${c.desig ? c.desig + ' ' : ''}${c.name}` } : null; } catch (e) { return null; }
}
/** The pattern for a kind and a size; the first leg runs on the craft's heading. */
export const presetSpec = (kind, size, brg = 0) => normalize({ ...SIZES[size] || SIZES.medium, kind, brg });
/** Plan and start a search. at: 'here' | 'contact'. Returns { ok, text }. */
export function startSearch(craft, kind, size = 'medium', at = 'here') {
  const h = hereOf(craft), c = at === 'contact' ? contactDatum() : null;
  if (at === 'contact' && !c) return { ok: false, text: 'Pick a sonar contact with a position first.' };
  const point = c ? { lat: c.lat, lon: c.lon } : { lat: h.lat, lon: h.lon };
  return assignPattern(craft, presetSpec(kind, size, Math.round(h.hdg || 0)), point);
}
/** A line that says what a choice will do (for the key bank's message line). */
export function planText(kind, size, at = 'here') {
  const sp = presetSpec(kind, size), w = build(sp, { lat: 0, lon: 0 });
  return `${describe(sp)}, ${SIZES[size].name.toLowerCase()}: ${w.length} waypoints, ${lengthNm(w, { lat: 0, lon: 0 }).toFixed(1)} nm, ${at === 'contact' ? 'round the picked contact' : 'round here'}.`;
}
