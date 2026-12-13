// One page, shown anywhere (owner, 2026-12-08: one layout, two looks). The Main display's NAV, HLM and SNR pages (pxMain.js) are also the
// bridge's main screen and centre display (pictures: the desk keys work them), the Helm station and the Sensors station's SONAR page
// (touchable, with a title strip in place of the tabs). Drawn in HD at 1920 x 1440 unless the parked retro switch is on.
import { isFast } from './pxAnim.js';
import { sim } from './sim.js';
import { el } from './util.js';
import { createScreen } from './pxcanvas.js';
import { pxFit } from './pxFit.js';
import { drawMain, MAIN_TABS } from './pxMain.js';
import { retroConsole } from './art.js';
import { snrRange } from './sonarView.js';

// the bridge desk's NAV view: its PAN centre (null: on the ship). The rest (up, look-ahead, the SHOW choices) is in localStorage
// aquaNova_navView, shared with the Main display's SHOW menu; the range is the master range (snrRange).
let navPan = null;
export const setNavPan = (p) => { navPan = p; };
export const getNavPan = () => navPan;
/** A PAN push moves the chart the way the arrow points on the screen (owner, B-002): with north up the up arrow is north; with heading up the up arrow
 *  is the ship's heading, so right is 90 degrees to starboard. dx right, dy up (screen); k: nm a push; up: 'north' | 'hdg'. Returns the new centre. */
export function panCentre(dx, dy, k, up) {
  const at = navPan || { lat: sim.s.lat, lon: sim.s.lon }, r = ((up === 'hdg' ? sim.s.heading : 0) * Math.PI) / 180, hc = Math.cos(r), hs = Math.sin(r);
  const e = (dx * hc + dy * hs) * k, n = (dy * hc - dx * hs) * k;   // east and north, nm (the same turn as pxNav.js rot/unrot)
  return { lat: at.lat + n / 60, lon: at.lon + e / (60 * Math.cos((at.lat * Math.PI) / 180)) };
}
// the desk's Dest and Route dialogs (bridge.js fills these in), so the Main display's NAV keys open the same ones (owner, 2026-12-08: same controls)
export const navDesk = { dest: null, route: null };
const NAV_KEY = 'aquaNova_navView';
export function navPrefs() { try { const p = JSON.parse(localStorage.getItem(NAV_KEY)) || {}; if (p.up !== 'north' && p.up !== 'hdg') p.up = p.up === 'trk' ? 'hdg' : 'north'; return p; } catch (e) { return { up: 'north' }; } }   // 'trk' (track up) was retired: it reads as heading up
export function setNavPrefs(obj) { try { localStorage.setItem(NAV_KEY, JSON.stringify({ ...navPrefs(), ...obj })); } catch (e) { /* the choice lasts until reload */ } }
export const setNavPref = (k, v) => setNavPrefs({ [k]: v });
/** the NAV page's state for a picture: read fresh each time it is drawn, so every screen shows the same chart */
function navPicture() {
  const p = navPrefs();
  const st = { range: snrRange(), up: p.up, ahead: !!p.ahead, log: p.log !== false, picked: null, sel: null, menu: false,
    contours: p.contours !== false, fill: !!p.fill, grid: p.grid !== false, names: p.names !== false, pan: navPan };   // panMode stays off: a picture is not touched
  const none = () => {};
  return { st, act: { zoom: none, cycleUp: none, toggleAhead: none, toggleLog: none, toggleMenu: none, show: none, lnav: none, pick: none } };
}

/** Mount a page in host. tab: 'nav' | 'hlm' | 'snr'. picture: not touchable (the bridge's screens: the desk works them).
 *  tab may also be 'vw' or 'sys'. page: fill the station picture (pxFit page mode). title: shown in place of the tabs; tabs: show the Main display's tabs (a picture of it). Returns { m, update, destroy }. */
export function mountPxPage(host, tab, { picture = false, page = false, title = '', tabs = false, bare = false, infoBars = false, go = () => {} } = {}) {   // bare: the chart alone (pxMain.js); tabs: true (the Main display's) or a list [[id, label]]; go(id): a tab was tapped
  const hd = !retroConsole('main');
  const scr = createScreen(() => draw(), { hd }), wrap = el('div', { class: 'px-wrap px-page' + (picture ? ' px-picture' : '') });
  scr.infoBars = infoBars;   // the bridge's main screen: the info bars lie over the chart's left and right corners (pxNav.js keeps its position log clear of them)
  wrap.append(scr.canvas); host.append(wrap);
  let redraw = () => {};
  const pf = pxFit(wrap, scr.canvas, { page, bezel: false, flex: picture && bare && tab === 'nav', onResize: () => redraw() });   // the bridge's NAV screens fill their boxes whatever their shape
  const onHeading = (h) => { sim.setHeading(h); sim.cancelCourse(); };
  const draw = () => { if (wrap.isConnected) drawMain(scr, { tab, tabs: tabs ? (Array.isArray(tabs) ? tabs : MAIN_TABS) : null, title, bare, go, onHeading, nav: tab === 'nav' ? navPicture() : null }); };
  redraw = draw; scr.again = draw;   // a door still swinging asks for the next frame (bayDiagram.js)
  let raf = 0, last = 0;
  const GAPS = { hlm: 48, tac: 95, snr: 95, vw: 40, sys: 250, aur: 95, rem: 95, bay: 95, esm: 250, wtr: 500, lnk: 95, ctl: 190, con: 190, mal: 190 };   // the horizon, the sweep and the snow move smoothly; the chart follows the game's tick
  const loop = (t) => { raf = requestAnimationFrame(loop); const gap = isFast() ? 16 : GAPS[tab] || 0; if (gap && t - last > gap && wrap.offsetParent) { last = t; draw(); } };
  raf = requestAnimationFrame(loop);
  draw();
  return { m: wrap, scr, look: hd ? 'hd' : 'retro', update: draw, setTab(t) { tab = t; draw(); }, destroy() { cancelAnimationFrame(raf); pf.destroy(); } };
}
