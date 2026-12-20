// ONE contact record (owner, 2026-12-10, B-012): the NAV, TAC, SNR and AURA pages share it, so a contact has the same icon, class, position and vector on every page.
// Pure functions of a traffic entry `a` (traffic.js: { v, pos, lines, opt, ais, sig, stale, ... }) and of the ship's identity state `v`; nothing here draws.
//
// The record `rec` (also on contacts from sonar.js `contactsFor()` and on `chartShips()` entries as `a.rec`):
//   src[]      the sources now holding it: S sonar (a bearing line), A AIS, V visual (the Aqua Nova's eyes), E ESM, C camera (an AURA's), R radar
//   srcBy      who holds each source: { S: ['ship', 1], A: ['ship'] or [an AURA's number], E: [..], C: [AURA numbers] } (T-20: an AURA at the surface hears AIS and ESM)
//   letter     S, A, V, E, C, R when one source holds it, M when more than one
//   hasSonar   sonar contributed (letter S, or M with an S in src): the SNR page lists only these
//   ident, prob, name, label, side, aff   the classification: who/what it is, and the side
//   icon       { type: 'unknown' | 'surface' | 'sub' | 'round' | 'decoy', aff, faint }: type is 'unknown' until it is identified (it could be a surface ship, a submarine or a structure);
//              faint: a stale mark or a rough fix (drawn dashed)
//   fix        'none' (nothing) | 'bearing' (a line only) | 'fix' (two bearings, a scan, AIS, sight, a camera) | 'tma' (target motion analysis)
//   pos        { lat, lon, err } or null: the same place on every page. Ranges and bearings differ by page (they are from the page's own centre).
//   vec        { hdg, kt, kind } or null: the vector line. Known only from a sensor that gives a course (AIS, sight, a camera, a scan), from TMA once it reaches course and speed (q 0.8),
//              or from the track of successive fixes once they are far enough apart (kind 'track'). A bearing-only contact has none.
//   probable   { text, p }: the crew's best guess while unconfirmed, a longer listen or a better source settles it (T-09); nature: 'whale' | 'squall' | 'ice' | 'seabed' for a natural sound once known
//   mismatch   AIS says one thing and the sound another: do not trust the AIS (T-10)
//   active     its place is an active echo: range and bearing from one listener (the ping gives you away)
//   ambiguous  its place is only an unconfirmed crossing of bearings (ghost fixes): `pos` is null and the crossings are in `ghostsFor()`
//   lines      [{ src, brg, from, sig }] the sonar bearing lines now: with no `pos` (fix 'bearing') NAV draws these, so a contact heard on the sonar display is on NAV too (B-032)
//   assist     { phase: 'coming' | 'alongside', etaS, until } when this is the ship that answered our distress call (NAV: an ASSIST tag with the ETA); null otherwise
//   esmLines   [{ src, brg, from }] the ESM bearings now (bearing only: no range, no place)
//   sig        0..1 signal strength; stale, ageS: how old (a stale track)
import { sim } from './sim.js';
import { affiliation } from './contactIcons.js';
const declared = (v) => (v.aisFake && !v.identReal ? v.aisFake : null);   // (traffic.js declaredAs: what AIS says while nothing real has identified her)

const esmHeld = (v) => (v.esmUntil || 0) > sim.s.clock;
/** The sources holding the contact, as letters. */
export function sourcesOf(a) {
  const k = [];
  if (a.lines && a.lines.some((l) => !l.esm)) k.push('S');
  if (a.opt === 'ship') k.push('V'); else if (a.opt != null) k.push('C');
  if (a.ais) k.push('A'); if (esmHeld(a.v) || (a.lines && a.lines.some((l) => l.esm))) k.push('E'); if (a.radar) k.push('R');
  return k;
}
export const letterOf = (k, last = 'S') => (k.length >= 2 ? 'M' : k.length === 1 ? k[0] : last);
/** Who holds each source (T-20: an AURA at the surface hears AIS and ESM): { S: ['ship', 1], A: ['ship'] or [AURA n], E: [...], C: [AURA n] }. */
export function sourcesBy(a) {
  const by = {}, add = (k, id) => { (by[k] || (by[k] = [])).includes(id) || by[k].push(id); };
  for (const l of a.lines || []) add(l.esm ? 'E' : 'S', l.src);
  if (a.opt === 'ship') add('V', 'ship'); else if (a.opt != null) add('C', a.opt);
  if (a.ais) add('A', a.aisBy != null ? a.aisBy : 'ship');
  return by;
}
/** What we know of what it is, from the track's identity state: unknown until identified. */
export function classOf(v) {
  const ident = !!v.ident, round = v.kind === 'round' || v.kind === 'decoy', d = ident ? declared(v) : null;
  if (v.falseContact) return { ident, aff: 'unknown', type: 'unknown' };   // not a ship: never a ship's mark
  return { ident, aff: round ? v.rcol || 'unknown' : d ? affiliation({ ident: true, stance: d.stance }) : affiliation(v), type: round ? v.kind : ident ? ((d || v).depth > 1 ? 'sub' : 'surface') : 'unknown' };
}
/** The vector, or null. `track` is the estimate from successive fixes, if any. */
export function vectorOf(a, pos, track = null) {
  if (pos && pos.hdg != null) return { hdg: pos.hdg, kt: pos.kt != null ? pos.kt : a.v.dyn ? a.v.kt * 1.2 : a.v.kt, kind: pos.tma != null ? 'tma' : 'sensor' };
  return track ? { hdg: track.hdg, kt: track.kt, kind: 'track' } : null;
}
/** The record for one traffic entry (live or stale). `pos` is the entry's best position (a.pos, or the TMA estimate written into it). */
export function recordOf(a, track = a.track || null, last = 'S') {
  const v = a.v, pos = a.pos || null, k = sourcesOf(a), c = classOf(v), rough = !!pos && !a.ais && pos.err > 0.05;
  return {
    id: 'ship:' + v.id, kind: 'ship', src: k, srcBy: sourcesBy(a), letter: letterOf(k, last), hasSonar: k.includes('S'),
    ident: c.ident, prob: !c.ident && v.prob ? v.prob : 0, icon: { type: c.type, aff: c.aff, faint: !!a.stale || rough },
    fix: !pos ? 'bearing' : pos.tma != null ? 'tma' : 'fix', pos: pos ? { lat: pos.lat, lon: pos.lon, err: pos.err } : null, vec: vectorOf(a, pos, track),
    active: !!a.active,   // its place is an active echo (range and bearing from one listener)
    probable: !v.ident && v.probText ? { text: v.probText, p: v.prob || v.natureP || 0 } : null,   // the crew's best guess, rarely wrong (T-09)
    nature: v.falseContact ? v.nature : null,
    mismatch: !!v.aisMismatch && !v.identReal,   // her AIS says one thing and her screw another (T-10)
    ambiguous: !!a.cand,   // a crossing of bearings that could be false (ghost fixes): no place until it is resolved
    sig: a.sig != null ? a.sig : 1, stale: !!a.stale, ageS: a.ageS || 0,
    esmLines: (a.lines || []).filter((l) => l.esm && l.from && l.brg != null).map((l) => ({ src: l.src, brg: l.brg, from: { lat: l.from.lat, lon: l.from.lon } })),   // ESM bearings (a radio or radar emitter): a bearing and nothing else
    lines: (a.lines || []).filter((l) => !l.esm && l.from && l.brg != null).map((l) => ({ src: l.src, brg: l.brg, from: { lat: l.from.lat, lon: l.from.lon }, sig: l.sig })),   // the bearing lines: a contact with no place (fix 'bearing') is drawn by NAV as these lines (owner B-032)
  };
}
