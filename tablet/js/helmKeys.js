// helmKeys.js: the helm's ten keys, the same on the bridge desk (HLM page) and on the Helm station (owner, 2026-11-30: "keep the main console keys").
//   steering: Port, Stbd, Stop, Slow, Fast      depth and drive: Up, Dn, Srfc, NOE, Cruise
// btn(text, onclick, cls) makes one key, so each place keeps its own look.
import { sim, cruiseWhy, HUG_ALT, HUG_MIN_FLOOR } from './sim.js';
import { tell, ack } from './notify.js';

export const thr = (d) => sim.orderSpeed(Math.round(Math.min(1, Math.max(0, sim.s.throttle + d)) * 20) / 20);
export const dep = (d) => sim.setDepth(Math.min(6000, Math.max(0, Math.round((sim.s.targetDepth + d) / 10) * 10)));
export const turn = (d) => { sim.setHeading(sim.s.targetHeading + d); sim.cancelCourse(); };   // steering by hand: NAV off; the Route stays plotted
export function toggleNoe() {
  if (sim.s.hug) { sim.setHug(false); return ack('helm', `Leaving the floor, Captain. Holding ${Math.round(sim.s.depth)} metres.`, 'NOE OFF'); }
  const r = sim.setHug(true);
  if (r.ok) return ack('helm', `Nap of the earth, Captain. ${HUG_ALT} metres under the keel.`, 'NOE ENGAGED');
  tell('helm', r.ok ? `Nap of the earth, Captain. ${HUG_ALT} metres under the keel.` : r.why === 'docked' ? 'We are docked, Captain.' : `Not enough water to follow the floor, Captain. I need ${HUG_MIN_FLOOR} metres${sim.s.floor != null ? `; we have ${Math.round(sim.s.floor)}` : ''}.`, r.ok ? '' : 'error');
}
/** NAV: steer the plotted Route, or stop steering it (the Route stays plotted). */
export function toggleNav() {
  if (sim.s.wpt) { sim.cancelCourse(); return ack('helm', `LNAV off, Captain. Holding ${String(Math.round(sim.s.targetHeading)).padStart(3, '0')}.`, 'LNAV OFF'); }
  const r = sim.engageNav();
  if (r.ok && sim.s.throttle > 0.01) return ack('helm', `LNAV on, Captain: navigating the route. Next ${r.route.length > 1 && r.route[0].tp ? 'a turn point, then ' : ''}${sim.s.wpt.name}.`, 'LNAV ENGAGED');   // the lamp shows it; only 'give me a speed' needs saying
  tell('helm', r.ok ? `LNAV on, Captain: navigating the route. Next ${r.route.length > 1 && r.route[0].tp ? 'a turn point, then ' : ''}${sim.s.wpt.name}.${sim.s.throttle > 0.01 ? '' : ' Give me a speed.'}` : r.why === 'empty' ? 'There is no route to navigate, Captain. Give me a course and I will steer it.' : r.why === 'docked' ? 'We are docked, Captain.' : `No safe way to ${r.fix.name}, Captain.`, r.ok ? '' : 'error');
}
export function toggleCruise() { const r = sim.setCruise(!sim.s.cruise); tell('helm', r.ok ? (sim.s.cruise ? 'Spooling up the drive, Captain.' : 'Out of super cruise. Easing back.') : cruiseWhy(r.why)); }
/** the ten keys as data, for the pixel screens: [label, action, lit?] */
export const HELM_KEYS = [   // the owner's order (2026-12-06), left to right, top to bottom
  [['PORT', () => turn(-10)], ['STBD', () => turn(10)], ['STOP', () => sim.stop()], ['FAST', () => thr(0.1)], ['UP', () => dep(-50)]],
  [['SRFC', () => sim.setDepth(0)], ['NOE', toggleNoe, () => !!sim.s.hug], ['CRUISE', toggleCruise, () => !!sim.s.cruise], ['SLOW', () => thr(-0.1)], ['DN', () => dep(50)]],
];
export function createHelmKeys(btn) {
  const noe = btn('NOE', toggleNoe);
  const cruise = btn('Cruise', toggleCruise);
  const c = [btn('Port', () => turn(-10)), btn('Stbd', () => turn(10)), btn('Stop', () => sim.stop(), 'stop'), btn('Slow', () => thr(-0.1)), btn('Fast', () => thr(0.1))];
  const v = [btn('Up', () => dep(-50)), btn('Dn', () => dep(50)), btn('Srfc', () => sim.setDepth(0)), noe, cruise];
  return { c, v, paint() { noe.classList.toggle('on', !!sim.s.hug); cruise.classList.toggle('on', !!sim.s.cruise); } };
}
