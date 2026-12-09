// The target box's logic, shared by the AURA page (auraView.js) and the Remora page (remoraView.js).
// ui is the page's own state: { tgt (picked contact id or null), tmenu (menu open), tTop (menu scroll) }.
import { sim } from './sim.js';
import { contactList, targetOf } from './contacts.js';
import { targetChoices } from './pxTargetMenu.js';

/** A known contact (or Aqua Nova) as a view target: { name, lat, lon, kt, depth, hdg }. */
export function asTarget(id) {
  const s = sim.s;
  if (id === 'ship') return { name: 'AQUA NOVA', lat: s.lat, lon: s.lon, kt: s.speed, depth: s.depth, hdg: s.heading };
  const c = contactList().find((x) => x.id === id); if (!c) return null;
  const t = targetOf(c); return { ...t, name: String(c.label).toUpperCase(), hdg: c.vessel && c.vessel.ident && c.hdg != null ? c.hdg : null };
}
/** The target menu's state for pxTargetMenu.js: craft is where the list is measured from (null: nothing to list), nm how far to list. */
export const targetMenuFor = (ui, craft, nm) => ({ open: ui.tmenu, items: ui.tmenu && craft ? targetChoices(craft, nm) : [], sel: ui.tgt, top: ui.tTop, setTop: (n) => { ui.tTop = n; }, pick: (id) => { ui.tgt = id; sim.touch(); }, close: () => { ui.tmenu = false; sim.touch(); } });
/** A tap on the target box: open or close the menu. */
export function toggleMenu(ui) { ui.tmenu = !ui.tmenu; ui.tTop = 0; sim.touch(); }
