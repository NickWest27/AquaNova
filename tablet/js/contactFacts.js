// What the contact card says (owner, B-045: "the box is confusing and sometimes contradictory: a mechanical winch and fishing nets, then a whale or a squall"). One clear picture from the one
// record (contactRecord.js `rec`): a NATURAL sound is only that, with no machinery noted; an identified ship is its name, class and sound; a stranger is UNIDENTIFIED, with the crew's guess (the
// percentage) and only the size of its noise; a lost contact says it is stale and why. Both cards (the SONAR page and TAC) print these lines.
import { sim } from './sim.js';

export function contactFacts(c) {
  const rec = c.rec || {}, lost = !!c.lost, age = Math.max(0, Math.round(sim.s.clock - (c.last == null ? sim.s.clock : c.last)));
  const guess = rec.probable ? String(rec.probable.text).replace(/^Probable:\s*/i, '').toUpperCase() : '';
  const head = c.desig ? c.desig + ' ' : '';
  const stale = lost ? `STALE ${age} S` : c.scanned ? 'SCANNED' : '';
  const flags = [...(lost && c.why ? [c.why] : []), ...viaAuras(c.rec), ...(rec.mismatch ? ['AIS DOES NOT MATCH HER SCREW'] : []), ...(rec.active ? ['ECHO RANGED'] : [])];
  const inv = c.inv && c.inv.length ? [`${c.inv.join(', ')} investigating`.toUpperCase()] : c.remote ? [`Heard by ${c.byName}`.toUpperCase()] : [];
  let kind, title, line2, sound;
  if (rec.nature) {   // a natural sound: never a ship, so none of a ship's noises
    kind = 'natural'; title = `${head}NATURAL SOUND`; line2 = guess || String(rec.nature).toUpperCase(); sound = [];
  } else if (c.ident || (rec.ident && !guess)) {
    kind = 'ident'; title = `${head}${String(c.name).toUpperCase()}`; line2 = String(c.type || '').toUpperCase(); sound = c.notes || [];
  } else {   // a stranger: what we think it is, and only how big its noise is
    kind = guess ? 'probable' : 'unknown'; title = `${head}UNIDENTIFIED`; line2 = guess ? `PROBABLE ${guess}` : String(c.type || 'UNCLASSIFIED CONTACT').toUpperCase(); sound = c.notes || [];
  }
  return { kind, title, line2: [line2, stale].filter(Boolean).join(' '), notes: [...flags, ...sound.map((t) => String(t).toUpperCase()), ...inv] };
}

/** who holds each source, when it is an AURA and not the ship: "AIS VIA AURA 2" (an AURA at the surface hears AIS and ESM a short way; T-20) */
export function viaAuras(rec) {
  const by = (rec && rec.srcBy) || {}, out = [];
  for (const [k, label] of [['A', 'AIS'], ['E', 'ESM'], ['C', 'CAMERA'], ['V', 'SIGHT']]) { const n = (by[k] || []).filter((x) => x !== 'ship'); if (n.length) out.push(`${label} VIA AURA ${n.join(', ')}`); }
  return out;
}
