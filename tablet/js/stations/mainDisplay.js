// The Main display page (owner, 2026-12-01): tap the bridge desk's centre display and this opens, as Marcus's monitors open the Helm.
// The bridge's main screen (the big window) is not a touch screen; this page is. Its tabs are the desk's pages: NAV, HLM, TAC, SNR, VW, SYS.
//   NAV: the chart, the same as the main screen's, with + and -. Tap a place or a ship for its information box; tap it again to close it.
//   HLM: the ship-control panel (tap the compass card for a heading, LNAV and NOE to toggle).   TAC: the tactical display.
//   SNR: the passive sonar page.   VW: the synthetic forward view.   SYS: the systems page.
import { sim, toward } from '../sim.js';
import { el } from '../util.js';
import { createND } from '../nd.js';
import { mapZoom } from '../mapZoom.js';
import { createHelmDisplay, shipView } from '../helmDisplay.js';
import { mountSnr } from '../sonarView.js';
import { mountTac } from '../tacView.js';
import { mountCraftView } from '../craftview.js';
import { shownName } from '../traffic.js';
import { seafloor } from '../seafloor.js';

export const MAIN_TABS = [['nav', 'NAV'], ['hlm', 'HLM'], ['tac', 'TAC'], ['snr', 'SNR'], ['vw', 'VW'], ['sys', 'SYS']];
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const TYPES = { reef: 'Reef', wreck: 'Wreck', vent: 'Hydrothermal vent', dock: 'Port', base: 'Base', colony: 'Undersea colony', mine: 'Mine', platform: 'Platform', canyon: 'Canyon', seamount: 'Seamount' };

export function mount(body, ctx = {}) {
  body.classList.add('main-st');
  let tab = MAIN_TABS.some(([id]) => id === ctx.mainTab) ? ctx.mainTab : 'nav', page = null;
  const tabs = el('div', { class: 'tabs' }), view = el('div', { class: 'main-view' });
  body.append(tabs, view);
  function go(t) {
    if (page && page.destroy) page.destroy();
    tab = t; view.replaceChildren(); page = build(t);
    tabs.replaceChildren(...MAIN_TABS.map(([id, l]) => el('button', { class: 'btn chip' + (id === tab ? ' on' : ''), text: l, onclick: () => go(id) })));
  }
  function build(t) {
    if (t === 'nav') return navPage(view);
    if (t === 'hlm') { const p = createHelmDisplay({ onHeading: (h) => { sim.setHeading(h); sim.cancelCourse(); } }); view.append(el('div', { class: 'helm-panel main-fill' }, p.m)); return p; }
    if (t === 'snr') return mountSnr(view);
    if (t === 'tac') return mountTac(view);
    if (t === 'vw') return mountCraftView(view, { only: 'synth', title: 'AQUA NOVA', getCraft: () => shipView() });
    if (t === 'sys') { const box = el('div', { class: 'main-fill main-sys' }); view.append(box); let api = null; import('./systems.js').then((m) => { if (tab === 'sys') api = m.mount(box, ctx); }); return { update() { api && api.update && api.update(); }, destroy() { api && api.destroy && api.destroy(); } }; }
    view.append(el('div', { class: 'card main-stub' }, el('b', { text: 'TAC' }), el('p', { text: 'The tactical display is not installed.' })));
    return null;
  }
  go(tab);
  return { update() { if (page && page.update) page.update(); }, destroy() { if (page && page.destroy) page.destroy(); } };
}

// ---- NAV: the chart with an information box for a tapped place or ship ----
function navPage(view) {
  const wrap = el('div', { class: 'main-map main-fill' }), info = el('div', { class: 'main-info', hidden: true });
  view.append(wrap);
  let picked = null;   // { kind: 'poi', p } | { kind: 'ship', a }
  const keyOf = (x) => (!x ? '' : x.kind === 'ship' ? 'ship:' + x.a.v.id : 'poi:' + x.p.id);
  const nd = createND(wrap, { stage: false, units: 1, contours: true, rings: false, pickShips: true, onPick: (x) => {
    const got = x ? (x.kind === 'ship' ? x : { kind: 'poi', p: x }) : null;
    picked = !got || keyOf(got) === keyOf(picked) ? null : got;   // a second tap on the same one closes the box
    nd.sel = picked && picked.kind === 'poi' ? picked.p : null; fill(); nd.draw();
  } });
  try { const pref = JSON.parse(localStorage.getItem('aquaNova_navView')) || {}; if (nd.setUp && pref.up) nd.setUp(pref.up); if (nd.setAhead) nd.setAhead(!!pref.ahead); } catch (e) { /* the desk's view settings are optional */ }
  nd.setRange(8);
  const z = mapZoom((d) => { nd.zoom(d); z.label.textContent = `${nd.range} nm`; }); z.label.textContent = '8 nm';
  wrap.append(z.box, info);
  info.addEventListener('click', () => { picked = null; nd.sel = null; fill(); nd.draw(); });
  const row = (k, v) => el('div', { class: 'in-r' }, el('small', { text: k }), el('b', { text: v }));
  function fill() {
    info.hidden = !picked; if (!picked) return;
    const s = sim.s;
    if (picked.kind === 'poi') {
      const p = picked.p, t = toward(s, p), fl = seafloor.ready ? seafloor.depthAt(p.lat, p.lon) : null;
      info.replaceChildren(el('b', { class: 'in-name', text: p.name }), el('div', { class: 'in-type', text: TYPES[p.type] || p.type || '' }),
        el('div', { class: 'in-rows' }, row('BRG', pad3(t.brg) + '°'), row('RNG', t.nm.toFixed(1) + ' nm'), row('FLOOR', fl != null ? Math.round(fl) + ' m' : '—')),
        p.text ? el('div', { class: 'in-notes', text: p.text }) : null);
    } else {
      const a = picked.a, v = a.v, at = a.pos || a, t = toward(s, at);
      info.replaceChildren(el('b', { class: 'in-name', text: shownName(a) }), el('div', { class: 'in-type', text: v.ident ? [v.label, v.factionName].filter(Boolean).join(' · ') : 'Surface contact' }),
        el('div', { class: 'in-rows' }, row('BRG', pad3(t.brg) + '°'), row('RNG', t.nm.toFixed(1) + ' nm'), row('SPEED', v.ident && v.kt != null ? v.kt.toFixed(0) + ' kt' : '—'), row('AIS', a.ais ? 'ON' : 'OFF')));
    }
  }
  return { update() { nd.redraw(); if (picked) fill(); }, destroy() { nd.destroy && nd.destroy(); } };
}
