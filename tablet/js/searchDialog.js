// "Search pattern" dialog: one planner for the Aqua Nova, the AURAs and the Tern.
//   1. Pick the craft. 2. Pick the datum (here, lat/long, or a place with a bearing). 3. Pick the pattern and its numbers.
// The pattern itself comes from searchPattern.js. The craft follow it their own way: the ship plots it as its Route,
// an AURA follows it as its search order, and the Tern gets it by radio from Nicole.
import { tell } from './notify.js';
import { sim, auraName } from './sim.js';
import { seafloor } from './seafloor.js';
import { el, modal } from './util.js';
import { resolveTarget } from './plotmath.js';
import { shuttle } from './bayops.js';
import { selected as snrSelected } from './sonar.js';
import { orderTern } from './tern.js';
import { KINDS, DEFAULTS, normalize, build, project, lengthNm, describe } from './searchPattern.js';

const LABEL = { space: 'Track spacing nm', legs: 'Legs', radius: 'Radius nm', rounds: 'Rounds (1 to 3)', length: 'Length nm (along bearing)', width: 'Width nm (across bearing)' };
const env = () => ({ ship: sim.s, pois: sim.s.pois, inside: seafloor.inside, floorAt: seafloor.depthAt });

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

/** craft: which craft is picked at first ('ship', 'w1', 'wall', 'tern'). */
export function openSearchDialog({ craft = 'ship', spec = null } = {}) {
  const choices = craftChoices(); let who = choices.some((c) => c.id === craft) ? craft : choices[0].id, kind = (spec && spec.kind) || 'square', dMode = 'here';
  const val = { ...DEFAULTS, ...(spec || {}) }, ins = {};
  const row = (label, node) => el('label', { class: 'pc-row' }, el('span', { text: label }), node);
  const num = (k, v) => (ins[k] = el('input', { type: 'text', inputmode: 'decimal', value: String(v), autocomplete: 'off' }));
  for (const k of ['space', 'legs', 'radius', 'rounds', 'length', 'width']) num(k, val[k]);
  num('brg', val.brg);
  const sideSel = el('select', {}, el('option', { value: 'right', text: 'Starboard (right)' }), el('option', { value: 'left', text: 'Port (left)' })); sideSel.value = val.side;
  const lat = el('input', { type: 'text', placeholder: 'e.g. 39.45 or 39 27 N', autocomplete: 'off', autocapitalize: 'characters' });
  const lon = el('input', { type: 'text', placeholder: 'e.g. -72.25 or 72 15 W', autocomplete: 'off', autocapitalize: 'characters' });
  const place = el('select', {}, el('option', { value: 'ship', text: 'Own ship' }), sim.s.pois.map((p) => el('option', { value: String(p.id), text: p.name })));
  const pBrg = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'optional, 0 to 360', autocomplete: 'off' });
  const pDist = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'optional, nm', autocomplete: 'off' });
  // owner, 2026-11-30: search round a waypoint on the Route, or round the picked sonar contact
  const fixes = (sim.s.fixes || []).filter((f) => f && f.lat != null);
  const wptSel = el('select', {}, ...fixes.map((f, i) => el('option', { value: String(i), text: f.name || `Waypoint ${i + 1}` })));
  const contact = (() => { try { const c = snrSelected(); return c && c.pos ? { name: `${c.desig ? c.desig + ' · ' : ''}${c.name}`, lat: c.pos.lat, lon: c.pos.lon } : null; } catch (e) { return null; } })();
  const wpBox = el('div', { class: 'pc-box' }, row('Waypoint', wptSel));
  const msg = el('div', { class: 'pc-msg' });
  // a small chart of the pattern as planned (owner, 2026-12-02: see the predicted search): north up, the datum, the ship and the craft
  const pv = el('canvas', { class: 'sp-preview', width: 240, height: 120 });
  function drawPreview(pts, d) {
    const g = pv.getContext('2d'), W = pv.width, H = pv.height; g.fillStyle = '#071324'; g.fillRect(0, 0, W, H);
    if (!pts || pts.length < 2) return;
    const craft = who === 'ship' ? sim.s : who === 'tern' ? shuttle() : (sim.s.auras.find((w) => 'w' + w.n === who) || sim.s);
    const all = [...pts, d, sim.s, craft], k = Math.cos((d.lat * Math.PI) / 180);
    const xs = all.map((p) => p.lon * k), ys = all.map((p) => p.lat), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sc = Math.min((W - 16) / Math.max(1e-4, x1 - x0), (H - 16) / Math.max(1e-4, y1 - y0)), ox = (W - (x1 - x0) * sc) / 2, oy = (H - (y1 - y0) * sc) / 2;
    const at = (p) => ({ x: ox + (p.lon * k - x0) * sc, y: H - oy - (p.lat - y0) * sc });
    g.strokeStyle = '#FFA300'; g.lineWidth = 1; g.setLineDash([4, 3]); g.beginPath(); const c0 = at(craft); g.moveTo(c0.x, c0.y); for (const p of pts) { const q = at(p); g.lineTo(q.x, q.y); } g.stroke(); g.setLineDash([]);
    g.fillStyle = '#FFA300'; for (const p of pts) { const q = at(p); g.fillRect(q.x - 1, q.y - 1, 3, 3); }
    const dd = at(d); g.strokeStyle = '#D8E6F2'; g.beginPath(); g.moveTo(dd.x - 4, dd.y); g.lineTo(dd.x + 4, dd.y); g.moveTo(dd.x, dd.y - 4); g.lineTo(dd.x, dd.y + 4); g.stroke();   // the datum: a cross
    const sp = at(sim.s); g.fillStyle = '#59C3F7'; g.fillRect(sp.x - 2, sp.y - 2, 5, 5);   // the ship
    g.fillStyle = '#829BB3'; g.font = '9px monospace'; g.fillText('N', W - 10, 10);
  }
  const whoRow = el('div', { class: 'row sp-chips' }), kindRow = el('div', { class: 'row sp-chips' }), dRow = el('div', { class: 'row sp-chips' });
  const hint = el('p', { class: 'pc-hint' }), fields = el('div', { class: 'pc-box' });
  const llBox = el('div', { class: 'pc-box' }, row('Latitude', lat), row('Longitude', lon));
  const plBox = el('div', { class: 'pc-box' }, row('Place', place), row('Bearing °', pBrg), row('Distance nm', pDist));
  const chip = (text, on, fn, id) => el('button', { class: 'btn chip' + (on ? ' on' : ''), text, 'data-id': id, onclick: fn });

  const hereOf = () => { if (who === 'tern') { const sh = shuttle(); return { lat: sh.lat, lon: sh.lon }; } if (who[0] === 'w' && who !== 'wall') { const w = sim.s.auras.find((q) => 'w' + q.n === who); if (w) return { lat: w.lat, lon: w.lon }; } return { lat: sim.s.lat, lon: sim.s.lon }; };
  const datum = () => {
    if (dMode === 'here') return { ok: true, point: hereOf() };
    if (dMode === 'wpt') { const f = fixes[+wptSel.value]; return f ? { ok: true, point: { lat: f.lat, lon: f.lon } } : { ok: false, error: 'There is no waypoint on the Route.' }; }
    if (dMode === 'contact') return contact ? { ok: true, point: { lat: contact.lat, lon: contact.lon } } : { ok: false, error: 'Pick a sonar contact with a position first.' };
    return resolveTarget(dMode === 'latlon' ? { mode: 'latlon', lat: lat.value, lon: lon.value } : { mode: 'place', place: place.value, bearing: pBrg.value, distance: pDist.value }, env());
  };
  const specNow = () => ({ kind, brg: ins.brg.value, side: sideSel.value, ...Object.fromEntries(KINDS[kind].fields.map((k) => [k, ins[k].value])) });
  function preview() {
    const d = datum();
    if (!d.ok) { msg.textContent = d.error; msg.className = 'pc-msg bad'; return null; }
    const sp = normalize(specNow()), w = build(sp, d.point);
    if (w.length < 2) { msg.textContent = 'That pattern has no points.'; msg.className = 'pc-msg bad'; return null; }
    msg.textContent = `${describe(sp)}. ${w.length} waypoints, ${lengthNm(w, d.point).toFixed(1)} nm.`; msg.className = 'pc-msg ok';
    drawPreview(w, d.point);
    return { spec: sp, point: d.point };
  }
  function paint() {
    whoRow.replaceChildren(...choices.map((c) => chip(c.name, c.id === who, () => { who = c.id; paint(); }, c.id)));
    kindRow.replaceChildren(...Object.entries(KINDS).map(([k, v]) => chip(v.name, k === kind, () => { kind = k; paint(); }, k)));
    dRow.replaceChildren(chip('Here', dMode === 'here', () => { dMode = 'here'; paint(); }), chip('Lat / Long', dMode === 'latlon', () => { dMode = 'latlon'; paint(); }), ...(fixes.length ? [chip('Waypoint', dMode === 'wpt', () => { dMode = 'wpt'; paint(); })] : []), ...(contact ? [chip(`Contact ${contact.name}`, dMode === 'contact', () => { dMode = 'contact'; paint(); })] : []), chip('Place / Bearing', dMode === 'place', () => { dMode = 'place'; paint(); }));
    llBox.hidden = dMode !== 'latlon'; plBox.hidden = dMode !== 'place'; wpBox.hidden = dMode !== 'wpt';
    hint.textContent = KINDS[kind].use;
    fields.replaceChildren(...KINDS[kind].fields.map((k) => row(LABEL[k], ins[k])), row(kind === 'square' || kind === 'sector' ? 'First leg °' : 'Bearing °', ins.brg), row('Turns', sideSel));
    preview();
  }
  for (const n of [...Object.values(ins), sideSel, lat, lon, place, pBrg, pDist, wptSel]) { n.addEventListener('input', preview); n.addEventListener('change', preview); }
  let close = () => {};
  const go = el('button', { class: 'btn primary grow', text: 'Start search', onclick: () => {
    const p = preview(); if (!p) return;
    const r = assignPattern(who, p.spec, p.point);
    if (!r.ok) { msg.textContent = r.text; msg.className = 'pc-msg bad'; return; }
    close(); tell(who === 'ship' ? 'helm' : who === 'tern' ? 'comms' : 'sensors', r.text);
  } });
  const body = el('div', { class: 'pc sp' },
    el('div', { class: 'sp-scroll' }, el('div', { class: 'lbl', text: 'Craft' }), whoRow, el('div', { class: 'lbl', text: 'Pattern' }), kindRow, hint, fields, el('div', { class: 'lbl', text: 'Datum (the centre)' }), dRow, llBox, plBox, wpBox),
    el('div', { class: 'sp-foot' }, pv, msg, el('div', { class: 'row' }, go, el('button', { class: 'btn', text: 'Cancel', onclick: () => close() }))));
  close = modal({ title: 'Search pattern', body, actions: [] });
  paint();
}
