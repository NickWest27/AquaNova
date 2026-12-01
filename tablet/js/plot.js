// The waypoint dialog (owner, 2026-11-27). Three ways to say where: a known Place, a Lat / Long, or a Place + bearing + distance.
// On the bridge (onFix) it only makes the waypoint, Done or Cancel, with no name and no depth; the Route editor and Plot do the rest. Used by the Navigation station (one destination, plotted at once) and by the
//   bridge NAV page (onFix: the dialog only makes a fix, with an optional name and depth, and the page adds it to the Route).
import { tell } from './notify.js';
import { sim, toward } from './sim.js';
import { seafloor } from './seafloor.js';
import { el, modal, pad, toast } from './util.js';
import { resolveTarget, DEFAULT_LEG_NM } from './plotmath.js';

/** Degrees and minutes, the way a chart writes it: 39°54.0'N. */
const dm = (v, pos, neg, w) => { const a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60; return `${String(d).padStart(w, '0')}°${m.toFixed(1).padStart(4, '0')}′${v >= 0 ? pos : neg}`; };
const env = () => ({ ship: sim.s, pois: sim.s.pois, inside: seafloor.inside, floorAt: seafloor.depthAt });

/** preselect: a marker already picked on the map. onPlotted runs after the course is set.
 *  onFix(fix): make a fix instead of plotting. title and action name the dialog and its button; initial is a waypoint being edited. */
export function openPlotDialog({ preselect = null, onPlotted, onFix = null, title = 'Plot a course', action = 'Plot course', initial = null, taken = [] } = {}) {
  let mode = preselect ? 'poi' : 'latlon';
  const known = el('select', { id: 'pc-known' }, sim.s.pois.map((p) => el('option', { value: String(p.id), text: p.name })));
  if (preselect) known.value = String(preselect.id);
  const lat = el('input', { type: 'text', id: 'pc-lat', placeholder: '39 54 N (deg min) or 39.9 (decimal)', autocomplete: 'off', autocapitalize: 'characters' });
  const lon = el('input', { type: 'text', id: 'pc-lon', placeholder: '071 00 W (deg min) or -71.0', autocomplete: 'off', autocapitalize: 'characters' });
  const place = el('select', { id: 'pc-place' }, el('option', { value: 'ship', text: 'Own ship' }), sim.s.pois.map((p) => el('option', { value: String(p.id), text: p.name })));
  place.value = preselect ? String(preselect.id) : 'ship';
  const brg = el('input', { type: 'text', id: 'pc-brg', inputmode: 'decimal', placeholder: 'optional, 0 to 360', autocomplete: 'off' });
  const dist = el('input', { type: 'text', id: 'pc-dist', inputmode: 'decimal', placeholder: `optional, default ${DEFAULT_LEG_NM} nm`, autocomplete: 'off' });
  const fixName = el('input', { type: 'text', id: 'pc-name', placeholder: 'optional, e.g. Rendezvous', autocomplete: 'off' });
  const fixDepth = el('input', { type: 'text', id: 'pc-depth', inputmode: 'decimal', placeholder: 'optional, metres', autocomplete: 'off' });
  if (initial) { const dmIn = (v, pos, neg) => { const x = Math.abs(v), d = Math.floor(x); return `${d} ${((x - d) * 60).toFixed(2)} ${v >= 0 ? pos : neg}`; }; lat.value = dmIn(initial.lat, 'N', 'S'); lon.value = dmIn(initial.lon, 'E', 'W'); fixName.value = initial.name; if (initial.depth != null) fixDepth.value = String(initial.depth); }
  const row = (label, node) => el('label', { class: 'pc-row' }, el('span', { text: label }), node);
  const msg = el('div', { class: 'pc-msg' });
  const llBox = el('div', { class: 'pc-box' }, row('Latitude', lat), row('Longitude', lon));
  const kBox = el('div', { class: 'pc-box' }, row('Place', known));
  const plBox = el('div', { class: 'pc-box' }, row('From', place), row('Bearing °', brg), row('Distance nm', dist));
  const tabK = el('button', { class: 'btn chip', text: 'Place', onclick: () => setMode('poi') });
  const tabLL = el('button', { class: 'btn chip', text: 'Lat / Long', onclick: () => setMode('latlon') });
  const tabPl = el('button', { class: 'btn chip', text: 'Bearing / Distance', onclick: () => setMode('place') });
  let close = () => {};
  const fail = (text) => { msg.textContent = text; msg.className = 'pc-msg bad'; };
  // A fix for the Route: the place itself when nothing is added to it, otherwise a waypoint.
  function makeFix(r) {
    const poi = r.poi && r.poi !== sim.s ? r.poi : null;
    if (onFix && mode === 'poi') return { fix: poi };                                                   // a known place is its own fix
    if (onFix) return { fix: initial ? { ...initial, lat: r.point.lat, lon: r.point.lon } : sim.newFix({ lat: r.point.lat, lon: r.point.lon }, taken) };   // a waypoint: no name, no depth
    const depth = fixDepth.value.trim() === '' ? null : Number(fixDepth.value), name = fixName.value.trim();
    if (depth !== null && !(depth >= 0)) return { error: 'Depth must be a number of metres, 0 or more.' };
    if (initial) return { fix: { ...initial, lat: r.point.lat, lon: r.point.lon, depth, name: name || initial.name } };
    if (poi && !name && depth === null) return { fix: poi };
    return { fix: sim.newFix({ lat: r.point.lat, lon: r.point.lon, depth, name: name || (poi ? poi.name : '') }) };
  }
  const go = el('button', { class: 'btn primary grow', text: action, onclick: () => {
    const r = current(); if (!r.ok) return fail(r.error);
    if (onFix) { const f = makeFix(r); if (f.error) return fail(f.error); close(); onFix(f.fix); return; }
    if (sim.s.docked) return fail('The ship is docked. Undock first, then plot the course.');
    const wp = (r.poi !== sim.s && r.poi) || sim.newFix({ lat: r.point.lat, lon: r.point.lon });
    const route = sim.routeTo(wp);
    if (route === null) return fail('No safe route there: land or shallows block every way round.');
    const on = !!sim.s.wpt; sim.s.fixes = [wp]; if (on) sim.plotRoute(); else sim.plotOnly(); close();   // Plot draws the course; NAV steers it (owner, 2026-11-30). Speed stays as the Helm has it
    const legs = route.length ? `, round land in ${route.length} leg${route.length === 1 ? '' : 's'}` : '';
    tell('helm', `Course plotted to ${wp.name}${legs}. ${on ? 'Steering it now.' : 'Press NAV, or tell me to navigate the route, and I will steer it.'}`);
    onPlotted && onPlotted(wp);
  } });
  const cancel = el('button', { class: 'btn', text: 'Cancel', onclick: () => close() });
  const input = () => (mode === 'latlon' ? { mode, lat: lat.value, lon: lon.value } : mode === 'poi' ? { mode: 'place', place: known.value, bearing: '', distance: '' } : { mode, place: place.value, bearing: brg.value, distance: dist.value });
  const current = () => resolveTarget(input(), env());
  function preview() {
    const empty = mode === 'latlon' ? !lat.value.trim() && !lon.value.trim() : false;
    const r = current();
    if (empty) { msg.textContent = ''; msg.className = 'pc-msg'; return; }
    if (r.ok) { const t = toward(sim.s, r.point); msg.textContent = `${dm(r.point.lat, 'N', 'S', 2)}  ${dm(r.point.lon, 'E', 'W', 3)}  ·  from the ship ${pad(t.brg)}°, ${t.nm.toFixed(1)} nm`; msg.className = 'pc-msg ok'; }   // read back in degrees and minutes: 39.54 is 39°32.4', not 39°54'
    else { msg.textContent = r.error; msg.className = 'pc-msg bad'; }
  }
  function setMode(m) { mode = m; kBox.hidden = m !== 'poi'; llBox.hidden = m !== 'latlon'; plBox.hidden = m !== 'place'; tabK.classList.toggle('on', m === 'poi'); tabLL.classList.toggle('on', m === 'latlon'); tabPl.classList.toggle('on', m === 'place'); preview(); }
  for (const n of [lat, lon, brg, dist, place, known]) { n.addEventListener('input', preview); n.addEventListener('change', preview); }
  const body = el('div', { class: 'pc' }, el('div', { class: 'row' }, tabK, tabLL, tabPl), kBox, llBox, plBox, msg, el('div', { class: 'row' }, go, cancel));
  close = modal({ title, body, actions: [] });
  setMode(mode);
}
