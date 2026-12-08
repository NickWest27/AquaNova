// The Main display page (owner, 2026-12-01): tap the bridge desk's centre display and this opens, as Marcus's monitors open the Helm.
// The bridge's main screen (the big window) is not a touch screen; this page is. Its tabs are the desk's pages: NAV, HLM, TAC, SNR, VW, SYS.
//   NAV: the chart, the same as the main screen's, with + and -. Tap a place or a ship for its information box; tap it again to close it.
//   HLM: the ship-control panel (tap the compass card for a heading, LNAV and NOE to toggle).   TAC: the tactical display.
//   SNR: the passive sonar page.   VW: the synthetic forward view.   SYS: the systems page.
import { pxFit } from '../pxFit.js';
import { sim, toward } from '../sim.js';
import { el } from '../util.js';
import { createND } from '../nd.js';
import { mapZoom } from '../mapZoom.js';
import { createHelmDisplay, shipView } from '../helmDisplay.js';
import { mountSnr, onSnrRange, setSnrRangeAll, snrRange } from '../sonarView.js';
import { mountTac } from '../tacView.js';
import { mountCraftView } from '../craftview.js';
import { shownName } from '../traffic.js';
import { seafloor } from '../seafloor.js';
import { createHelmKeys } from '../helmKeys.js';
import { tell } from '../notify.js';
import { retroConsole } from '../art.js';
import { createScreen, W, H } from '../pxcanvas.js';
import { drawMain, PX_PAGES } from '../pxMain.js';
import { RANGES, TYPES } from '../pxNav.js';

export { MAIN_TABS } from '../pxMain.js';
import { MAIN_TABS } from '../pxMain.js';
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');

let liveRange = null;   // the Main display on screen now: its range follows the master range
onSnrRange((r) => { if (liveRange) liveRange(r); });   // once, at load, so reopening the page does not stack listeners

export function mount(body, ctx = {}) {
  body.classList.add('main-st');
  let ctl = null;
  let tab = MAIN_TABS.some(([id]) => id === ctx.mainTab) ? ctx.mainTab : 'nav', page = null;
  const tabs = el('div', { class: 'tabs' }), view = el('div', { class: 'main-view' });
  body.append(tabs, view);
  // Display > Consoles: Retro (owner, 2026-12-06): the pages in PX_PAGES are one 320 x 240 pixel screen, tabs and keys included (pxMain.js);
  // the others still open their HD page, with the HTML tabs, until they are redrawn
  // one layout, two looks (owner, 2026-12-08): NAV, HLM and SNR are always the 320 x 240 layout (pxMain.js), drawn in HD at 1920 x 1440
  // unless the parked retro switch (PED > Settings > Developer) is on. The old HTML pages for them are no longer used here.
  const pixel = (t) => PX_PAGES.includes(t);
  const look = () => (retroConsole('main') ? 'retro' : 'hd');
  let lookNow = look();
  let px = null;
  function pxPage() {
    lookNow = look();
    const scr = createScreen(() => draw(), { hd: lookNow === 'hd' }), wrap = el('div', { class: 'main-fill px-wrap main-px' }); wrap.append(scr.canvas); view.append(wrap);
    const pf = pxFit(wrap, scr.canvas, { page: true }), fit = pf.fit;   // whole device pixels per art pixel, centred; Display > Monitor bezel fills the rest (pxFit.js)
    const nav = tab === 'nav' ? pxNavState(() => draw()) : null;
    const draw = () => drawMain(scr, { tab, tabs: MAIN_TABS, go, nav, onHeading: (h) => { sim.setHeading(h); sim.cancelCourse(); } });
    let raf = 0, last = 0;   // HLM: the horizon and card move smoothly, about 20 frames a second; SNR: the listen sweep and ripples, about 10; NAV follows the game's tick
    const gap = tab === 'hlm' ? 48 : 95, loop = (t) => { raf = requestAnimationFrame(loop); if (t - last > gap && wrap.isConnected) { last = t; draw(); } };
    if (tab === 'hlm' || tab === 'snr') raf = requestAnimationFrame(loop);
    draw();
    return { scr, update: draw, destroy() { cancelAnimationFrame(raf); pf.destroy(); if (nav) nav.destroy(); } };
  }
  function go(t) {
    if (page && page.destroy) page.destroy();
    tab = t; view.replaceChildren(); px = pixel(t);
    tabs.hidden = px;
    if (px) { page = pxPage(); ctl = null; return; }
    page = build(t); ctl = controlsFor(t, page); if (ctl) view.append(ctl.el);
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
  return { update() { if (pixel(tab) !== px || (px && look() !== lookNow)) return go(tab); if (page && page.update) page.update(); if (ctl) ctl.paint(); }, destroy() { if (page && page.destroy) page.destroy(); } };
}

// ---- the controls under a page (owner, 2026-12-03: "my main display doesn't have controls at the bottom for most of its child pages") ----
// SNR and TAC bring their own. NAV, HLM, VW and SYS get the desk's keys here: the same buttons the bridge desk shows for that page.
const bbtn = (text, onclick, cls = '') => el('button', { class: `bbtn ${cls}`, text, onclick });
const bar = (...kids) => el('div', { class: 'rowN', style: 'flex:none;height:64px' }, ...kids);
function controlsFor(t, page) {
  if (t === 'hlm') { const k = createHelmKeys(bbtn); return { el: el('div', { class: 'msc', style: 'flex:none;display:flex;flex-direction:column;gap:6px' }, bar(...k.c), bar(...k.v)), paint: () => k.paint() }; }
  if (t === 'nav' && page && page.nd) {
    const nd = page.nd, UPS = { north: 'N UP', hdg: 'HDG', trk: 'TRK' }; let pref = {}; try { pref = JSON.parse(localStorage.getItem('aquaNova_navView')) || {}; } catch (e) { /* optional */ }
    let up = UPS[pref.up] ? pref.up : 'north', ahead = !!pref.ahead;
    const save = () => { try { localStorage.setItem('aquaNova_navView', JSON.stringify({ ...JSON.parse(localStorage.getItem('aquaNova_navView') || '{}'), up, ahead })); } catch (e) { /* lasts until reload */ } };
    const ctrB = bbtn('CTR', () => { ahead = !ahead; nd.setAhead && nd.setAhead(ahead); save(); paint(); }), upB = bbtn('N UP', () => { up = { north: 'hdg', hdg: 'trk', trk: 'north' }[up]; nd.setUp && nd.setUp(up); save(); paint(); });
    const lnav = bbtn('LNAV', () => {
      const s = sim.s; if (s.docked) return tell('helm', 'We are docked, Captain. Undock first, then plot.');
      if (s.wpt) { sim.cancelCourse && sim.cancelCourse(); return; }
      const r = sim.engageNav(); if (!r.ok) tell('helm', r.why === 'empty' ? 'The route is empty, Captain. Set a destination on the NAV console first.' : 'No safe way there, Captain: land or shallows block every way round.');
    }, 'go');
    function paint() { ctrB.textContent = ahead ? 'AHD' : 'CTR'; upB.textContent = UPS[up]; ctrB.classList.toggle('on', ahead); lnav.classList.toggle('on', !!sim.s.wpt); }
    paint(); return { el: bar(ctrB, upB, lnav), paint };
  }
  if (t === 'vw' || t === 'sys') {
    const lights = bbtn('Lights', () => { sim.s.lights = !sim.s.lights; paint(); }), sonar = bbtn('Sonar', () => { sim.s.sonar = !sim.s.sonar; paint(); });
    function paint() { lights.classList.toggle('on', !!sim.s.lights); sonar.classList.toggle('on', !!sim.s.sonar); }
    lights.classList.add('tog'); sonar.classList.add('tog'); paint(); return { el: bar(...(t === 'sys' ? [lights, sonar] : [lights])), paint };
  }
  return null;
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
  // one master range with the bridge and SNR (owner, 2026-12-05): +/- here moves them, and theirs move this
  nd.setRange(snrRange());
  const z = mapZoom((d) => { nd.zoom(d); setSnrRangeAll(nd.range); }); z.label.textContent = `${nd.range} nm`;
  liveRange = (r) => { nd.setRange(r); z.label.textContent = `${r} nm`; };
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
  return { nd, update() { nd.redraw(); if (picked) fill(); }, destroy() { nd.destroy && nd.destroy(); } };
}

// ---- the pixel NAV page's state (pxNav.js draws it): range shared with the bridge and SNR, the desk's view settings, the tapped thing ----
function pxNavState(redraw) {
  let pref = {}; try { pref = JSON.parse(localStorage.getItem('aquaNova_navView')) || {}; } catch (e) { /* optional */ }
  const st = { range: snrRange(), up: ['north', 'hdg', 'trk'].includes(pref.up) ? pref.up : 'north', ahead: !!pref.ahead, log: pref.log !== false, picked: null, sel: null, menu: false,
    contours: pref.contours !== false, fill: !!pref.fill, grid: pref.grid !== false, names: pref.names !== false };   // SHOW menu choices (owner, 2026-12-06)
  const save = () => { try { localStorage.setItem('aquaNova_navView', JSON.stringify({ ...JSON.parse(localStorage.getItem('aquaNova_navView') || '{}'), up: st.up, ahead: st.ahead, log: st.log, contours: st.contours, fill: st.fill, grid: st.grid, names: st.names })); } catch (e) { /* lasts until reload */ } };
  liveRange = (r) => { st.range = r; redraw(); };
  const keyOf = (x) => (!x ? '' : x.kind === 'ship' ? 'ship:' + x.a.v.id : 'poi:' + x.p.id);
  const act = {
    zoom(d) { const i = RANGES.indexOf(st.range); st.range = RANGES[Math.max(0, Math.min(RANGES.length - 1, (i < 0 ? 4 : i) + d))]; setSnrRangeAll(st.range); },
    cycleUp() { st.up = { north: 'hdg', hdg: 'trk', trk: 'north' }[st.up]; save(); },
    toggleAhead() { st.ahead = !st.ahead; save(); },
    toggleLog() { st.log = !st.log; save(); },
    toggleMenu() { st.menu = !st.menu; },
    show(id) { if (id === 'up') st.up = { north: 'hdg', hdg: 'trk', trk: 'north' }[st.up]; else st[id] = !st[id]; save(); },   // a SHOW row: the menu stays open
    lnav() {
      const s = sim.s; if (s.docked) return tell('helm', 'We are docked, Captain. Undock first, then plot.');
      if (s.wpt) { sim.cancelCourse && sim.cancelCourse(); return; }
      const r = sim.engageNav(); if (!r.ok) tell('helm', r.why === 'empty' ? 'The route is empty, Captain. Set a destination on the NAV console first.' : 'No safe way there, Captain: land or shallows block every way round.');
    },
    pick(x) { if (st.menu) { st.menu = false; return; }   // the SHOW menu open: a chart tap only closes it
      // a second tap on the same one, or a tap on empty chart, closes the box
      const got = x ? (x.kind === 'ship' ? x : { kind: 'poi', p: x }) : null;
      st.picked = !got || keyOf(got) === keyOf(st.picked) ? null : got; st.sel = st.picked && st.picked.kind === 'poi' ? st.picked.p : null;
    },
  };
  return { st, act, destroy() { liveRange = null; } };
}
