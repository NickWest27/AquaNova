// The ship's contact list: anything the Captain can select as the current target. For now it is built from the sonar list
// (charted points of interest, by name; ships by their track number S1, O2, M3 ...). Later other sources (radar, comms, AURAs) add their own tags to the same list.
// A contact is { id, tag, name, label, lat, lon, source, type }. The selection is kept in sim.s.selContact (saved by persist.js).
import { sim } from './sim.js';
import { plotted, shownName } from './traffic.js';
import { seafloor } from './seafloor.js';
import { desigOf } from './sonar.js';

export const contactList = () => {
  const s = sim.s; let n = 0;
  const sites = s.pois.map((p) => { n++; return { id: 'poi:' + p.id, tag: '', name: p.name, label: p.name,   // a charted place has no track letter: S, O and M are for sensor contacts (owner, 2026-12-03)
    lat: p.lat, lon: p.lon, source: 'sonar', type: p.type, poi: p }; });
  // Ships with a usable position that the Aqua Nova holds on a sensor. A ship nothing has detected has no track, and for the player it does not exist (owner, 2026-12-08):
  // there is no made-up label. The track number and letter are the same as on the SONAR page: S sonar, O optical, A AIS, E ESM, M more than one.
  return sites.concat(plotted().flatMap((a) => { const t = desigOf('ship:' + a.v.id); if (!t) return []; const nm = shownName(a); return [{ id: 'ship:' + a.v.id, tag: t, name: nm, label: `${t} ${nm}`,
    lat: a.pos.lat, lon: a.pos.lon, hdg: a.pos.hdg, source: 'sonar', type: 'ship', vessel: a.v }]; }));
};
export const selectedContact = () => { const id = sim.s.selContact; return id ? contactList().find((c) => c.id === id) || null : null; };
/** Select a contact by id; selecting the one already selected clears it. Returns the new selection id (or null). */
export const selectContact = (id) => { sim.s.selContact = sim.s.selContact === id ? null : id; sim.touch(); return sim.s.selContact; };
/** A contact as a readout target (readout.js): a ship sits on the surface at its speed; a site is on the sea floor, still. */
export const targetOf = (c) => c && { name: c.label, lat: c.lat, lon: c.lon, depth: c.vessel ? 'surface' : (seafloor.ready ? seafloor.depthAt(c.lat, c.lon) : null), kt: c.vessel ? (c.vessel.ident ? c.vessel.kt : null) : 0 };
