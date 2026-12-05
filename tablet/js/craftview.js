// The craft page: profile on the left, synthetic forward view in the middle, contour map on the right.
// Shared by Remora and the AURAs. getCraft() returns { lat, lon, heading, depth, kt }.
// The target box (owner, 2026-12-02): yellow, on the right of the view: the target's name, speed, depth and heading, and an arrow
// pointing to it. Tap it to pick any known contact, Aqua Nova included. readouts().target is the default until one is picked.
// fill: the view fills its box (the AURA page's frame), and setMode('map') swaps it for a nav map of the same size with the same
// speed, depth and heading tapes and target box over it.
import { sim, toward } from './sim.js';
import { createProfile } from './profile.js';
import { createSynth, instruments } from './synth.js';
import { createSnow } from './snow.js';
import { createND } from './nd.js';
import { el, modal } from './util.js';
import { mapZoom } from './mapZoom.js';
import { contactList, targetOf } from './contacts.js';
import { fmtNm } from './readout.js';

const RANGES = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];   // out to 64 nm (owner, 2026-12-03: 4 nm was not far enough)
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360) % 360).padStart(3, '0');

// a known contact (or Aqua Nova) as a view target: { name, lat, lon, kt, depth, hdg }
function asTarget(id) {
  const s = sim.s;
  if (id === 'ship') return { name: 'AQUA NOVA', lat: s.lat, lon: s.lon, kt: s.speed, depth: s.depth, hdg: s.heading };
  const c = contactList().find((x) => x.id === id); if (!c) return null;
  const t = targetOf(c); return { ...t, name: c.label.toUpperCase(), hdg: c.vessel && c.vessel.ident && c.hdg != null ? c.hdg : null };
}

// The yellow target box. onPick(id): the box was tapped and a contact chosen.
function targetBox(onPick) {
  const name = el('b', { class: 'tg-name' }), row = (k) => { const v = el('span'); return { row: el('div', { class: 'tg-row' }, el('i', { text: k }), v), v }; };
  const spd = row('SPD'), dep = row('DEP'), hdg = row('HDG');
  const arrow = el('span', { class: 'tg-arrow' }); arrow.innerHTML = '<svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true"><path d="M8 1 L13 7 H9.6 V15 H6.4 V7 H3 Z" fill="currentColor"/></svg>';
  const rng = el('span', { class: 'tg-rng' });
  const box = el('button', { class: 'tg', 'aria-label': 'Choose the target', onclick: () => {
    const list = el('div', { class: 'tg-list' }); let close = null;
    const choice = (id, label) => el('button', { class: 'btn', text: label, onclick: () => { close(); onPick(id); } });
    list.append(choice('ship', 'Aqua Nova'), ...contactList().map((c) => choice(c.id, c.label)));
    close = modal({ title: 'Target', body: list, actions: [{ label: 'Cancel' }] });
  } }, name, spd.row, dep.row, hdg.row, el('div', { class: 'tg-ptr' }, arrow, rng));
  return {
    box,
    set(t, c) {   // t: target or null; c: the craft we look from
      box.classList.toggle('empty', !t);
      if (!t) { name.textContent = 'NO TARGET'; spd.v.textContent = dep.v.textContent = hdg.v.textContent = '—'; rng.textContent = 'TAP TO PICK'; arrow.style.visibility = 'hidden'; return; }
      name.textContent = t.name;
      spd.v.textContent = t.kt != null ? t.kt.toFixed(1) + ' kt' : '—';
      dep.v.textContent = t.depth == null ? '—' : t.depth === 'surface' ? 'SURFACE' : Math.round(t.depth) + ' m';
      hdg.v.textContent = t.hdg != null ? pad3(t.hdg) + '°' : '—';
      const w = toward(c, t); arrow.style.visibility = 'visible'; arrow.style.transform = `rotate(${w.brg - c.heading}deg)`; rng.textContent = fmtNm(w.nm) + ' nm';
    },
  };
}

export function mountCraftView(parent, { getCraft, title, range = 0.5, readouts, only = null, fill = false, onPick = null }) {
  let rng = range, last = 0, sig = '', pick = null, mode = 'synth', tries = 0;
  const prof = el('div', { class: 'cv-prof' }), synth = el('div', { class: 'cv-synth' }), map = el('div', { class: 'cv-map' });
  const row = el('div', { class: 'cv-row' + (fill ? ' fill' : '') }, ...(only === 'synth' ? [synth] : [prof, synth, map]));
  const tb = readouts ? targetBox((id) => { pick = id; onPick && onPick(id); sig = ''; draw(); }) : null;
  const step = (d) => { const i = RANGES.indexOf(rng); rng = RANGES[Math.max(0, Math.min(RANGES.length - 1, i + d))]; nd.setRange(rng); if (fm) fm.nd.setRange(rng); sig = ''; draw(); };
  const zc = mapZoom(step), rangeLbl = zc.label;   // on the contour map; it sets the profile range too
  parent.append(row); if (!only) map.append(zc.box);
  const none = { draw() {}, setRange() {}, destroy() {} };
  const snow = document.createElement('canvas'); snow.className = 'snow'; synth.append(snow);   // the camera picture beneath the synthetic view: water, marine snow and the floor, as on the bridge
  createSnow(snow, () => { const c = getCraft(); return c ? { ...c, speed: c.kt || 0, lights: true } : { lat: 0, lon: 0, heading: 0, depth: 0, speed: 0, lights: false }; });
  const pr = only ? none : createProfile(prof), sy = createSynth(synth, { overlay: true }), nd = only ? none : createND(map, { stage: false, units: 1, contours: true, rings: false, craft: getCraft });
  nd.range = rng;
  // fill: the nav map view, the same size as the synthetic view, with the instruments drawn over it
  let fm = null;
  if (fill) {
    const box = el('div', { class: 'cv-fmap' }), over = document.createElement('canvas'); over.className = 'cv-over';
    synth.append(box);
    const fnd = createND(box, { contours: true, rings: false, trackUp: true, craft: getCraft, bigAura: true, chrome: false }); fnd.range = rng;
    const z = mapZoom(step); z.box.classList.add('cv-zoom'); box.append(over, z.box);
    fm = { box, over, nd: fnd, label: z.label, st: {} };
    const fit = () => { const r = synth.getBoundingClientRect(); if (r.width > 10 && r.height > 10) { sy.setAspect(r.width / r.height); sig = ''; draw(); } };
    fm.ro = new ResizeObserver(fit); fm.ro.observe(synth);
  }
  if (tb) synth.append(tb.box);
  function target(c) { const o = readouts ? readouts() || {} : {}; return pick ? asTarget(pick) : o.target ? { ...o.target, name: (o.target.name || 'TARGET').toUpperCase() } : null; }
  function draw() {
    const c = getCraft(); if (!c) return;
    if (tb) tb.set(target(c), c);
    if (!row.offsetParent) { if (tries++ < 30) requestAnimationFrame(draw); return; }   // not on screen (yet): draw nothing. A page is built before it is attached, so look again for half a second
    tries = 0;
    if (fm && mode === 'map') {   // the map and its instruments
      fm.nd.draw(); fm.label.textContent = `${rng} nm`;
      const r = fm.box.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2), a = r.width / Math.max(1, r.height), Wv = Math.round(Math.max(400, 360 * a)), Hv = Math.round(Wv / a);   // the same view units as the synthetic view, so the tapes match
      if (fm.over.width !== Math.round(r.width * dpr)) { fm.over.width = Math.round(r.width * dpr); fm.over.height = Math.round(r.height * dpr); }
      const g = fm.over.getContext('2d'), k = fm.over.width / Wv; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, Wv, Hv);
      instruments(g, Wv, Hv, { ...c, speed: c.kt || 0 }, fm.st, { reticle: false });
      return;
    }
    const key = [typeof title === 'function' ? title() : title, c.lat.toFixed(4), c.lon.toFixed(4), Math.round(c.heading), Math.round(c.depth), rng, Math.round((c.pitch || 0) * 2), Math.round((c.roll || 0) * 2), Math.round((c.kt || 0) * 4)].join();   // the ship's attitude and speed redraw it too
    const now = Date.now(); if (key === sig && now - last < 1000) return; sig = key; last = now;
    pr.draw({ ...c, sonar: true }, rng);
    sy.draw({ ...c, speed: c.kt || 0 });   // a window: fixed field of view and distance (the range buttons set the profile and map)
    nd.draw(); rangeLbl.textContent = `${rng} nm`;
  }
  draw();
  return {
    update: draw,
    setMode(m) { mode = m; synth.classList.toggle('map', m === 'map'); sig = ''; draw(); },
    getMode: () => mode,
    destroy() { nd.destroy(); if (fm) { fm.ro.disconnect(); fm.nd.destroy(); } },
  };
}
