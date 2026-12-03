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
  let m = 0;   // surface ships with a usable position (AIS, a fix, or seen by eye): T1, T2, ...
  return sites.concat(plotted().map((a) => { m++; const nm = shownName(a), t = desigOf('ship:' + a.v.id) || 'T' + m; return { id: 'ship:' + a.v.id, tag: t, name: nm, label: `${t} ${nm}`,   // its sonar track number, as on the SONAR page (owner, 2026-12-03)
    lat: a.pos.lat, lon: a.pos.lon, hdg: a.pos.hdg, source: 'sonar', type: 'ship', vessel: a.v }; }));
};
export const selectedContact = () => { const id = sim.s.selContact; return id ? contactList().find((c) => c.id === id) || null : null; };
/** Select a contact by id; selecting the one already selected clears it. Returns the new selection id (or null). */
export const selectContact = (id) => { sim.s.selContact = sim.s.selContact === id ? null : id; sim.touch(); return sim.s.selContact; };
/** A contact as a readout target (readout.js): a ship sits on the surface at its speed; a site is on the sea floor, still. */
export const targetOf = (c) => c && { name: c.label, lat: c.lat, lon: c.lon, depth: c.vessel ? 'surface' : (seafloor.ready ? seafloor.depthAt(c.lat, c.lon) : null), kt: c.vessel ? (c.vessel.ident ? c.vessel.kt : null) : 0 };
