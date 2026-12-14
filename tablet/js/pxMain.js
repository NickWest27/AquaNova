// The Main display as a native 320 x 240 pixel screen (Display > Consoles: Retro, owner 2026-12-06). docs/RETRO_SKIN_PLAN.md.
// One screen holds everything, as a 90s console would: the page tabs along the top, the page, and the page's keys along the bottom.
//   y 0-15: six tabs (53 px each)      y 17-193: the page      y 196-239: two rows of five keys (63 x 21)
// Readability rules for this screen (owner's call, 2026-12-06; the same rules go to the other consoles):
//   - the numbers that matter (speed, depth, heading) are drawn at 2x (12 px a digit); labels and scales at 1x
//   - one idea per box; short labels (SPD, DEP, HDG); orders in amber beside what the ship is doing
//   - a key or tap target is at least 15 art px high (about a fingertip on an iPad)
// The HLM layout follows the owner's reference photo (2026-12-06), with the vertical profile where the photo has a video window.
// Pages drawn here: HLM; NAV is in pxNav.js, SNR in pxSnr.js, VW in pxVw.js, SYS in pxSys.js. TAC still opens its older page (mainDisplay.js decides).
import { sim } from './sim.js';
import { W } from './pxcanvas.js';
import { helmModel, ballast } from './helmDisplay.js';
import { HELM_KEYS, toggleNav, toggleNoe } from './helmKeys.js';
import { part } from './engineering.js';
import { profileSamples } from './profile.js';
import { drawNav } from './pxNav.js';
import { drawSnr } from './pxSnr.js';
import { drawTac } from './pxTac.js';
import { drawEsm } from './pxEsm.js';
import { drawWtrfl } from './pxWtrfl.js';
import { drawAura } from './pxAura.js';
import { drawRemora } from './pxRemora.js';
import { drawBayPage } from './pxBay.js';
import { drawComms } from './pxComms.js';
import { drawVw, vwKeys } from './pxVw.js';
import { keyBank } from './pxKeys.js';
import { drawDisplay } from './pxDisplay.js';
import { drawSys } from './pxSys.js';
import { diveRate } from './sim.js';

export const PX_PAGES = ['nav', 'hlm', 'tac', 'snr', 'vw', 'sys'];
export const MAIN_TABS = [['nav', 'NAV'], ['hlm', 'HLM'], ['tac', 'TAC'], ['snr', 'SNR'], ['vw', 'VW'], ['sys', 'SYS']];   // the Main display's tabs
export const SENS_TABS = [['snr', 'SONAR'], ['wtr', 'WTRFL'], ['aur', 'AURA'], ['esm', 'ESM']];   // Alex's Sensors station: three pages in one picture
// palette (data/palette.json)
const C = { bg: '#0B0F1A', panel: '#12161F', line: '#2F8EC9', lbl: '#87DCFF', val: '#FFE066', ord: '#FFB838', dim: '#4A6582', ok: '#5CD1D4',
  sky: '#2673AD', sea: '#174575', bad: '#E04358', mark: '#E8B894', jet: '#3DDC84', white: '#D8E6F2', ink: '#071324', key: '#1D2B53', keyHi: '#263B59' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const MAX_DEFL = 30;
export const TAB_H = 16, KEY_Y = 196;

/** Draw the whole screen: tabs, the page, the keys. tabs: [[id, label]]; go(id) changes tab; onHeading(h) orders a heading. */
export function drawMain(scr, { tab, tabs, go, onHeading, nav, title, bare }) {
  scr.clear(C.bg);
  // bare (owner, 2026-12-08): the bridge's main screen and centre display show the chart alone, the whole screen, no tabs or keys: the desk pads are its controls
  // (2026-12-08, owner: "do the same for the other bridge pages"): VW fills the screen too; HLM, SNR and SYS keep their layout, centred where the tabs and keys were
  if (bare && scr.display) { drawDisplay(scr, { tab, nav }); return; }
  if (bare && scr.picFit) {   // the page's picture only, at its own aspect (pxPage.js FIT_ART): the chart, the plot and panel, the view, the ship schematic
    const g = scr.g, w = scr.w, h = scr.h;
    if (tab === 'nav' && nav) drawNav(scr, nav.st, nav.act, { x: 0, y: 0, w, h }, { keys: false });
    else if (tab === 'vw') drawVw(scr, { x: 0, y: 0, w, h });
    else { g.save(); g.translate(0, tab === 'sys' ? 3 : -17); if (tab === 'hlm') drawHelm(scr, onHeading); if (tab === 'tac') drawTac(scr, { keys: false }); if (tab === 'snr') drawSnr(scr, { keys: false }); if (tab === 'sys') drawSys(scr, {}); g.restore(); }
    return;
  }
  if (bare) {
    // The bridge's main screen is a box of its own shape (pxFit flex): 320 x 240 art tall, as wide as the box is. The NAV chart fills all of it; every other page lays out in the opening
    // between the info bar (left) and the vertical profile / bars (right), which lie over the corners: x from `ins` to `aw - ins`, the whole height (owner, 2026-12-14: one fit rule).
    const aw = scr.w || W, ah = scr.h || 240, ins = scr.infoBars ? Math.round((aw * 240) / 1430) : 0, cw = aw - 2 * ins;
    if (tab === 'nav' && nav) drawNav(scr, nav.st, nav.act, { x: 0, y: 0, w: aw, h: ah }, { keys: false });   // the whole screen, whatever its shape
    else if (tab === 'vw') drawVw(scr, { x: ins, y: 0, w: cw, h: ah });
    else {   // the rest keep their 320 x 240 layout, with the extra width of the opening shared out: the plot or scope grows, the HLM groups spread, SYS centres
      const g = scr.g, ex = Math.max(0, cw - W), ey = Math.max(0, (ah - 240) >> 1);
      g.save(); g.translate(ins + (tab === 'sys' ? ex >> 1 : 0), (tab === 'sys' ? 3 : 15) + ey);
      if (tab === 'hlm') drawHelm(scr, onHeading, ex); if (tab === 'tac') drawTac(scr, { keys: false, extra: ex }); if (tab === 'snr') drawSnr(scr, { keys: false, extra: ex }); if (tab === 'sys') drawSys(scr, { extra: ex });
      g.restore();
    }
    return;
  }
  // ---- tabs (or, on a station that shows one page, its title: the helm, the sensors station) ----
  if (!tabs) scr.text(title || '', 36, 4, C.lbl);   // clear of the corner buttons
  // the tabs run between the corner buttons (art x 30 to 276: back and ? left, the PED and pin right; owner, 2026-12-08)
  const T0 = 30, T1 = 276, tw = tabs ? Math.floor((T1 - T0 + 1) / tabs.length) : 0;
  (tabs || []).forEach(([id, l], i) => {
    const x = T0 + i * tw, w = i === tabs.length - 1 ? T1 - x : tw - 1, on = id === tab;
    scr.rect(x, 0, w, TAB_H - 1, on ? C.line : C.key);
    scr.text(l, x + (w >> 1), 4, on ? C.ink : C.lbl, 'center');
    scr.hit(x, 0, w, TAB_H, () => go(id), false, 'tab.' + id);
  });
  scr.rect(0, TAB_H, W, 1, C.line);
  if (tab === 'hlm') { drawHelm(scr, onHeading); keyBank(scr, HELM_KEYS.map((row) => row.map(([l, fn, on, off]) => ({ l, fn, on, off, stop: l === 'STOP' }))), KEY_Y); }
  if (tab === 'nav' && nav) drawNav(scr, nav.st, nav.act);
  if (tab === 'tac') drawTac(scr);
  if (tab === 'snr') drawSnr(scr);
  if (tab === 'wtr') drawWtrfl(scr);
  if (tab === 'esm') drawEsm(scr);
  if (tab === 'aur') drawAura(scr);
  if (tab === 'rem') drawRemora(scr);
  if (tab === 'bay') drawBayPage(scr, () => scr.again && scr.again());
  if (tab === 'lnk' || tab === 'ctl' || tab === 'con' || tab === 'mal') drawComms(scr);
  if (tab === 'vw') { drawVw(scr, { x: 0, y: 17, w: W, h: 177 }); keyBank(scr, vwKeys(), KEY_Y); }   // the view stops above the key banks
  if (tab === 'sys') { const g = scr.g; g.save(); g.translate(0, 11); drawSys(scr); g.restore(); }   // no keys (owner, 2026-12-08): centred in the page
}

// ---- small parts ----
const frame = (scr, x, y, w, h, title) => {
  scr.box(x, y, w, h, C.line);
  if (title) { const tw = scr.textW(title) + 4; scr.rect(x + 4, y, tw, 1, C.bg); scr.text(title, x + 6, y - 3, C.lbl); }
};
// ---- the owner's reference panel (photo, 2026-12-06): bracket scales with a ringed marker, oval tanks and lamps ----
/** a deflection scale: open bracket, ticks on the right pointing in, label inside the top, a ringed marker (-o-) at the deflection (+ = below the middle) */
function scale(scr, x, y, w, h, deg, label) {
  scr.rect(x, y, w, 1, C.lbl); scr.rect(x, y, 1, 4, C.lbl); scr.rect(x + w - 1, y, 1, h, C.lbl); scr.rect(x + w - 6, y + h - 1, 6, 1, C.lbl);
  const y0 = y + 12, y1 = y + h - 4, mid = (y0 + y1) >> 1;
  for (let k = 0, yy = mid; yy >= y0; yy -= 5, k++) { scr.rect(x + w - (k % 3 ? 3 : 5), yy, k % 3 ? 2 : 4, 1, C.lbl); scr.rect(x + w - (k % 3 ? 3 : 5), 2 * mid - yy, k % 3 ? 2 : 4, 1, C.lbl); }
  scr.rect(x + 1, mid, w - 7, 1, C.dim);
  scr.text(label, x + 3, y + 3, C.lbl);
  const yy = Math.round(mid + clamp(deg / MAX_DEFL, -1, 1) * ((y1 - y0) >> 1)), cx = x + ((w - 5) >> 1);
  scr.rect(x + 2, yy, w - 8, 1, C.mark);
  [' ### ', '#   #', '#####', '#   #', ' ### '].forEach((r, j) => { for (let q = 0; q < 5; q++) if (r[q] === '#') scr.px(cx - 2 + q, yy - 2 + j, C.mark); });
}
/** a box with its corner pixels cut (an oval at this size) */
function oval(scr, x, y, w, h, c, fill) {
  if (fill) scr.rect(x + 1, y + 1, w - 2, h - 2, fill);
  scr.rect(x + 2, y, w - 4, 1, c); scr.rect(x + 2, y + h - 1, w - 4, 1, c); scr.rect(x, y + 2, 1, h - 4, c); scr.rect(x + w - 1, y + 2, 1, h - 4, c);
  scr.px(x + 1, y + 1, c); scr.px(x + w - 2, y + 1, c); scr.px(x + 1, y + h - 2, c); scr.px(x + w - 2, y + h - 2, c);
}
/** bracket corners round a box: ( ... ) */
function brackets(scr, x, y, w, h, c) {
  for (const [cx, sx] of [[x, 1], [x + w - 1, -1]]) {
    scr.rect(sx > 0 ? cx + 2 : cx - 9, y, 8, 1, c); scr.rect(sx > 0 ? cx + 2 : cx - 9, y + h - 1, 8, 1, c);
    scr.px(cx + sx, y + 1, c); scr.px(cx + sx, y + h - 2, c); scr.rect(cx, y + 2, 1, h - 4, c);
  }
}

// ---- HLM: the ship-control panel, laid out after the owner's reference photo ----
// left: SPD / DEP / HDG in brackets, BOW PLANES (P, S), the LNAV and NOE lamps, THRUST
// centre: BALLAST (four tanks) over the horizon and compass ring (the triangle was tried and dropped, owner 2026-12-06)       right: AFT STEERING (1-4), the vertical profile
function drawHelm(scr, onHeading, dx = 0) {   // dx: extra width on a wider screen (the bridge's): the centre moves half of it, the right group all of it
  const g = scr.g, s = sim.s, m = helmModel(), PB = KEY_Y - 4;   // PB: the page's bottom line
  // read-outs: what she is doing (2x, yellow) and, when it differs, what is ordered (amber)
  brackets(scr, 1, 19, 103, 60, C.lbl);
  const oSpd = s.throttle * sim.maxKt();
  [['SPD', s.speed.toFixed(1), Math.abs(s.speed - oSpd) > 0.3 ? oSpd.toFixed(1) : null],
    ['DEP', String(Math.round(s.depth)), Math.abs(s.depth - s.targetDepth) > 2 ? String(Math.round(s.targetDepth)) : null],
    ['HDG', pad3(s.heading), Math.abs(m.dhd) > 1 ? pad3(s.targetHeading) : null]].forEach(([k, v, o], i) => {
    const y = 23 + i * 19;
    scr.text(k, 5, y + 5, C.lbl); scr.text(v, 69, y, C.val, 'right', 2);
    if (o) scr.text('>' + o, 101, y + 5, C.ord, 'right');
  });
  // bow planes
  scr.text('BOW PLANES', 4, 83, C.lbl);
  m.bow.forEach((d, i) => scale(scr, 3 + i * 22, 93, 18, 64, d, i ? 'S' : 'P'));
  // LNAV and NOE lamps: lit while on; tap to toggle
  [['LNAV', 94, toggleNav, !!s.wpt, C.ord], ['NOE', 112, toggleNoe, !!s.hug, C.ok]].forEach(([t, y, fn, on, lit]) => {
    oval(scr, 48, y, 47, 16, on ? lit : C.dim, on ? lit : C.panel);
    scr.text(t, 72, y + 4, on ? C.ink : C.dim, 'center');
    scr.hit(48, y, 47, 16, fn, false, 'ann.' + t);
  });
  // thrust, under the lamps: the two jets (green = what they give, amber caret = ordered), or the fusion drive in super cruise
  scr.text('THRUST', 50, 134, C.lbl);
  const tY = 144, tH = 38;
  if (s.cruise) {
    const f = Math.round((tH - 4) * Math.min(1, s.speed / 100));
    scr.box(54, tY, 20, tH, C.lbl); scr.rect(56, tY + 2 + (tH - 4 - f), 16, f, C.ok); scr.text('FUS', 64, tY + tH + 2, C.ok, 'center');
  } else {
    const cmd = s.throttle, act = Math.min(1, s.speed / Math.max(1, sim.maxKt()));
    ['P', 'S'].forEach((n, i) => {
      const on = part(i ? 'prop.stbd' : 'prop.port'), x = 54 + i * 20, f = Math.round((tH - 4) * (on ? act : 0));
      scr.box(x, tY, 11, tH, on ? C.lbl : C.bad); scr.rect(x + 2, tY + 2 + (tH - 4 - f), 7, f, C.jet);
      const cy = Math.round(tY + 2 + (tH - 4) * (1 - cmd)); for (let k = 0; k < 3; k++) scr.rect(x + 12 + k, cy - (2 - k), 1, 5 - 2 * k, C.ord);
      scr.text(on ? n : 'X', x + 5, tY + tH + 2, on ? C.lbl : C.bad, 'center');
    });
  }

  g.save(); g.translate(dx >> 1, 0);
  // ---- ballast: four oval tanks over the horizon ----
  const b = ballast(m);
  scr.text('BALLAST', 162, 19, C.lbl, 'center');
  b.lvl.forEach((p, i) => {
    const x = 132 + i * 16, y = 29, h = 32, f = Math.round((h - 4) * (p / 100));
    oval(scr, x, y, 12, h, C.lbl, null);
    if (f > 0) scr.rect(x + 2, y + 2 + (h - 4 - f), 8, f, b.blow ? C.bad : C.line);
    scr.text(String(i + 1), x + 6, y + h + 2, C.lbl, 'center');
  });

  // ---- the horizon in its compass ring ----
  const CX = 162, CY = 148, RC = 44, R = 26;
  const PX = 1.6, ra = (-m.roll * Math.PI) / 180, cr = Math.cos(ra), sr = Math.sin(ra), off = m.pitch * PX;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    if (x * x + y * y > R * R) continue;
    const v = -x * sr + y * cr - off;   // the pixel's height in the turned, pitched world (+ = below the horizon)
    scr.px(CX + x, CY + y, Math.abs(v) < 0.5 ? C.white : v < 0 ? C.sky : C.sea);
  }
  const wl = (p, w) => {   // a pitch-ladder line, clipped to the circle
    const yy = -p * PX + off;
    for (let t = -w, i = 0; t <= w; t++, i++) { const x = Math.round(t * cr - yy * sr), y = Math.round(t * sr + yy * cr); if (x * x + y * y < (R - 1) * (R - 1) && (p > 0 || i % 3 !== 2)) scr.px(CX + x, CY + y, C.white); }
  };
  // a rung every 5 degrees to 30 up and down (owner, 2026-12-06: dives of 20 degrees are common; the model allows 25); long rungs on the tens.
  // Numbers on the rungs do not fit a horizon this small, so the pitch is read out at the bottom of the horizon: up or down, in degrees.
  for (let p = -30; p <= 30; p += 5) if (p) wl(p, p % 10 ? 5 : 9);
  const pa = Math.round(m.pitch);
  if (pa) { const t = String(Math.abs(pa)) + (pa > 0 ? '▲' : '▼'), tw = scr.textW(t); scr.rect(CX - (tw >> 1) - 1, CY + R - 11, tw + 2, 9, C.bg); scr.text(t, CX, CY + R - 11, C.white, 'center'); }
  scr.rect(CX - 15, CY, 9, 1, C.val); scr.rect(CX + 7, CY, 9, 1, C.val); scr.line(CX - 6, CY, CX, CY + 4, C.val); scr.line(CX + 6, CY, CX, CY + 4, C.val); scr.px(CX, CY, C.val);
  // the compass bezel (owner, 2026-12-06: "like we had before"): a ring round the horizon, ticks every 10 degrees, a number every 30
  // (N, E, S, W in yellow), turning with the heading
  const hd = s.heading + m.ty;
  for (let a = 0; a < 360; a += 2) { const q = (a * Math.PI) / 180; scr.px(Math.round(CX + Math.sin(q) * (R + 1)), Math.round(CY - Math.cos(q) * (R + 1)), C.lbl); }
  for (let d = 0; d < 360; d += 10) {
    const a = ((d - hd) * Math.PI) / 180, big = d % 30 === 0, r1 = RC - (big ? 4 : 2);
    scr.line(Math.round(CX + Math.sin(a) * RC), Math.round(CY - Math.cos(a) * RC), Math.round(CX + Math.sin(a) * r1), Math.round(CY - Math.cos(a) * r1), C.lbl);
    if (big) { const t = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] || String(d / 10), rr = RC - 10; scr.text(t, Math.round(CX + Math.sin(a) * rr) + 1, Math.round(CY - Math.cos(a) * rr) - 4, d % 90 ? C.lbl : C.val, 'center'); }
  }
  if (Math.abs(m.dhd) > 0.5) {   // the ordered heading: an amber wedge outside the ring, tip on the rim
    const ta = ((s.targetHeading - hd) * Math.PI) / 180, ux = Math.sin(ta), uy = -Math.cos(ta);
    for (let r = 0; r <= 4; r += 0.5) for (let w = -r * 0.7; w <= r * 0.7; w += 0.5) scr.px(Math.round(CX + ux * (RC + 1 + r) - uy * w), Math.round(CY + uy * (RC + 1 + r) + ux * w), C.ord);
  }
  // the heading box on top, with the lubber mark: straight ahead
  scr.rect(CX - 14, CY - RC - 17, 29, 12, C.bg); scr.box(CX - 14, CY - RC - 17, 29, 12, C.val); scr.text(pad3(s.heading), CX + 1, CY - RC - 15, C.val, 'center');
  scr.line(CX - 2, CY - RC - 3, CX + 2, CY - RC - 3, C.val); scr.px(CX, CY - RC - 2, C.val);
  scr.hit(CX - RC - 6, CY - RC - 6, 2 * RC + 13, 2 * RC + 13, (x, y) => {   // tap the ring (not the horizon): order that heading
    const dx = x - CX, dy = y - CY, d = Math.hypot(dx, dy); if (d < R + 2 || d > RC + 7) return;
    if (onHeading) onHeading(Math.round((s.heading + (Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360));
  }, false, 'card');

  g.restore(); g.save(); g.translate(dx, 0);
  // ---- aft steering ----
  scr.text('AFT STEERING', Math.min(271, 318 - (scr.textW('AFT STEERING') >> 1)), 19, C.lbl, 'center');   // kept inside the group when the text is larger
  m.aft.forEach((d, i) => scale(scr, 226 + i * 24, 29, 18, 62, d, String(i + 1)));
  // ---- the vertical profile (in place of the reference's video window) ----
  profile(scr, 222, 98, 97, PB - 98 + 1);
  g.restore();
}

// ---- the vertical profile along the heading, 4 nm ahead: the floor, the ship, her path and the ordered depth ----
const PROF_NM = 4, KEEL = 8, WARN_M = 40;
let prof = { at: 0, key: '', pts: [] };
function profile(scr, x, y, w, h) {
  const s = sim.s, now = Date.now(), key = [s.lat.toFixed(4), s.lon.toFixed(4), Math.round(s.heading)].join();
  if (key !== prof.key && now - prof.at > 1000) prof = { at: now, key, pts: profileSamples(s, PROF_NM) };
  // the frame: its top-left corner cut, as the reference's window
  scr.rect(x + 6, y, w - 6, 1, C.lbl); scr.line(x, y + 6, x + 6, y, C.lbl); scr.rect(x, y + 6, 1, h - 6, C.lbl); scr.rect(x, y + h - 1, w, 1, C.lbl); scr.rect(x + w - 1, y, 1, h, C.lbl);
  const L = x + 3, R = x + w - 27, T = y + 4, B = y + h - 12, pts = prof.pts, N = pts.length - 1;
  const want = s.wantDepth == null ? s.targetDepth : s.wantDepth, known = pts.filter((v) => v != null);
  const need = Math.max(known.length ? Math.max(...known) : 0, s.depth + KEEL + 10, s.targetDepth + 10, 30) * 1.05, mag = 10 ** Math.floor(Math.log10(need));
  const bot = [1, 1.5, 2, 3, 5, 10].map((k) => k * mag).find((v) => v >= need);
  const px = (i) => Math.round(L + ((R - L) * i) / N), py = (mm) => Math.round(T + ((B - T) * Math.max(0, mm)) / bot);
  // the depth scale on the right, as the HD nav screen's profile (profile.js): faint lines across, the metres beside them
  const step = [10, 20, 50, 100, 200, 500, 1000, 2000].find((v) => bot / v <= 5) || 2000;
  for (let m = step; m < bot; m += step) { const yy = py(m); for (let xx = L; xx <= R; xx += 2) scr.px(xx, yy, '#263B59'); scr.text(String(m), x + w - 3, yy - 3, '#8A9BB0', 'right'); }
  const mPerNm = s.speed > 0.3 ? (diveRate(s.speed, s.cruise) * 3600) / s.speed : Infinity;
  const pathAt = (i) => { const dz = want - s.depth; return s.speed > 0.3 ? s.depth + Math.sign(dz) * Math.min(Math.abs(dz), mPerNm * ((PROF_NM * i) / N)) : s.depth; };
  let worst = 'ok';
  for (let i = 0; i < N; i++) {   // the floor: filled columns, the top edge light; amber or red where it comes close under the path
    const v = pts[i]; if (v == null) continue;
    const g = v - pathAt(i), lvl = g < KEEL ? 'bad' : g < KEEL + WARN_M ? 'warn' : 'ok';
    if (lvl === 'bad') worst = 'bad'; else if (lvl === 'warn' && worst === 'ok') worst = 'warn';
    const yt = Math.min(B, py(v));
    for (let xx = px(i); xx < px(i + 1); xx++) { scr.rect(xx, yt, 1, B - yt + 1, '#113259'); scr.px(xx, yt, lvl === 'bad' ? C.bad : lvl === 'warn' ? C.ord : C.lbl); }
  }
  {   // the commanded depth: an orange dashed line (owner, 2026-12-07), its depth written on the line's right end until she gets there
    const yo = py(s.targetDepth), cd = String(Math.round(s.targetDepth)), tw = scr.textW(cd) + 2, show = Math.abs(s.depth - s.targetDepth) >= 2;
    for (let xx = L; xx <= R; xx++) if ((xx - L) % 5 < 3 && !(show && xx > R - tw)) scr.px(xx, yo, '#FFA300');
    if (show) scr.text(cd, R, Math.min(pts[0] != null ? B - 15 : B - 7, Math.max(T - 3, yo - 4)), '#FFA300', 'right');
  }
  const pc = worst === 'bad' ? C.bad : worst === 'warn' ? C.ord : C.ok;
  for (let i = 0; i <= N; i++) if (i % 4 < 2 && px(i) > L + 7) scr.px(px(i), py(pathAt(i)), pc);   // her path: dashed
  const ys = py(s.depth); for (let k = 0; k < 7; k++) scr.rect(L + k, ys - Math.floor((7 - k) / 3), 1, 1 + 2 * Math.floor((7 - k) / 3), C.white);   // the ship
  if (pts[0] != null) scr.text(String(Math.round(pts[0])), R, B - 7, C.lbl, 'right');   // the floor under her now, bottom right above the range scale
  scr.text('0', L, B + 2, '#829BB3'); scr.text(String(PROF_NM / 2), Math.round((L + R) / 2), B + 2, '#829BB3', 'center'); scr.text(PROF_NM + 'NM', R, B + 2, '#829BB3', 'right'); scr.text('M', x + w - 3, B + 2, '#829BB3', 'right');
}
