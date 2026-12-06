// The Main display as a native 320 x 240 pixel screen (Display > Consoles: Retro, owner 2026-12-06). docs/RETRO_SKIN_PLAN.md.
// One screen holds everything, as a 90s console would: the page tabs along the top, the page, and the page's keys along the bottom.
//   y 0-15: six tabs (53 px each)      y 17-193: the page      y 196-239: two rows of five keys (63 x 21)
// Readability rules for this screen (owner's call, 2026-12-06; the same rules go to the other consoles):
//   - the numbers that matter (speed, depth, heading) are drawn at 2x (12 px a digit); labels and scales at 1x
//   - one idea per box; short labels (SPD, DEP, HDG); orders in amber beside what the ship is doing
//   - a key or tap target is at least 15 art px high (about a fingertip on an iPad)
//   - what does not fit is left to the HD page (the HLM profile lives on the NAV chart)
// Pages drawn here so far: HLM. The other tabs open their HD page until they are redrawn (mainDisplay.js decides).
import { sim } from './sim.js';
import { W } from './pxcanvas.js';
import { helmModel, ballast } from './helmDisplay.js';
import { HELM_KEYS, toggleNav, toggleNoe } from './helmKeys.js';
import { part } from './engineering.js';

export const PX_PAGES = ['hlm'];
// palette (data/palette.json)
const C = { bg: '#0B0F1A', panel: '#12161F', line: '#2F8EC9', lbl: '#87DCFF', val: '#FFE066', ord: '#FFB838', dim: '#4A6582', ok: '#5CD1D4',
  sky: '#2673AD', sea: '#174575', bad: '#E04358', mark: '#E8B894', jet: '#3DDC84', white: '#D8E6F2', ink: '#071324', key: '#1D2B53', keyHi: '#263B59' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const MAX_DEFL = 30;
export const TAB_H = 16, KEY_Y = 196;

/** Draw the whole screen: tabs, the page, the keys. tabs: [[id, label]]; go(id) changes tab; onHeading(h) orders a heading. */
export function drawMain(scr, { tab, tabs, go, onHeading }) {
  scr.clear(C.bg);
  // ---- tabs ----
  const tw = Math.floor(W / tabs.length);
  tabs.forEach(([id, l], i) => {
    const x = i * tw, w = i === tabs.length - 1 ? W - x : tw - 1, on = id === tab;
    scr.rect(x, 0, w, TAB_H - 1, on ? C.line : C.key);
    scr.text(l, x + (w >> 1), 4, on ? C.ink : C.lbl, 'center');
    scr.hit(x, 0, w, TAB_H, () => go(id), false, 'tab.' + id);
  });
  scr.rect(0, TAB_H, W, 1, C.line);
  if (tab === 'hlm') { drawHelm(scr, onHeading); keys(scr, HELM_KEYS); }
}

// ---- the keys along the bottom: rows of [label, action, lit?] ----
function keys(scr, rows) {
  rows.forEach((row, r) => {
    const n = row.length, kw = Math.floor((W + 1) / n);
    row.forEach(([l, fn, lit], i) => {
      const x = i * kw, w = i === n - 1 ? W - x : kw - 1, y = KEY_Y + r * 22, on = lit && lit(), stop = l === 'STOP';
      scr.rect(x, y, w, 21, on ? C.ok : stop ? '#5C1622' : C.key);
      scr.rect(x, y, w, 1, on ? '#87DCFF' : stop ? '#8A1F31' : C.keyHi);   // a lit top edge: a key, not a box
      scr.text(l, x + (w >> 1), y + 7, on ? C.ink : stop ? '#FFB838' : C.white, 'center');
      scr.hit(x, y, w, 21, fn, false, 'key.' + l);
    });
  });
}

// ---- small parts ----
const frame = (scr, x, y, w, h, title) => {
  scr.box(x, y, w, h, C.line);
  if (title) { const tw = scr.textW(title) + 4; scr.rect(x + 4, y, tw, 1, C.bg); scr.text(title, x + 6, y - 3, C.lbl); }
};
/** a vertical deflection scale: ticks, a middle line, the marker (+ = below the middle) */
function scale(scr, x, y, w, h, deg, label) {
  scr.box(x, y, w, h, C.dim);
  const mid = y + (h >> 1);
  for (let i = 0; i <= 6; i++) { const yy = y + 2 + Math.round(((h - 5) * i) / 6); scr.rect(x + w - (i % 3 ? 3 : 5), yy, i % 3 ? 2 : 4, 1, C.lbl); }
  scr.rect(x + 1, mid, w - 2, 1, C.dim);
  const yy = Math.round(mid + clamp(deg / MAX_DEFL, -1, 1) * ((h >> 1) - 3));
  scr.rect(x + 2, yy - 1, w - 7, 3, C.mark); scr.rect(x + 3, yy, w - 9, 1, C.bg);
  if (label) scr.text(label, x + (w >> 1), y + h + 2, C.lbl, 'center');
}

// ---- HLM: the ship-control panel ----
// left: SPD / DEP / HDG read-outs, LNAV and NOE lamps, BOW PLANES      centre: heading box, compass card with the horizon, BALLAST
// right: AFT STEERING (1 L plane, 2 U rudder, 3 R plane, 4 L rudder), THRUST
function drawHelm(scr, onHeading) {
  const s = sim.s, m = helmModel(), top = TAB_H + 4;
  // read-outs: what she is doing (2x, yellow) and, when it differs, what is ordered (amber)
  frame(scr, 1, top + 2, 110, 64, '');
  const oSpd = s.throttle * sim.maxKt();
  const rows = [
    ['SPD', s.speed.toFixed(1), Math.abs(s.speed - oSpd) > 0.3 ? oSpd.toFixed(1) : null],
    ['DEP', String(Math.round(s.depth)), Math.abs(s.depth - s.targetDepth) > 2 ? String(Math.round(s.targetDepth)) : null],
    ['HDG', pad3(s.heading), Math.abs(m.dhd) > 1 ? pad3(s.targetHeading) : null],
  ];
  rows.forEach(([k, v, o], i) => {
    const y = top + 6 + i * 20;
    scr.text(k, 5, y + 5, C.lbl);
    scr.text(v, 77, y, C.val, 'right', 2);
    if (o) scr.text('>' + o, 108, y + 5, C.ord, 'right');
  });
  // LNAV and NOE: lit while on; tap to toggle
  [['LNAV', 1, toggleNav, !!s.wpt], ['NOE', 57, toggleNoe, !!s.hug]].forEach(([t, x, fn, on]) => {
    const y = top + 70;
    scr.rect(x, y, 54, 16, on ? C.ok : C.panel); scr.box(x, y, 54, 16, on ? C.ok : C.dim);
    scr.text(t, x + 27, y + 4, on ? C.ink : C.dim, 'center');
    scr.hit(x, y, 54, 16, fn, false, 'ann.' + t);
  });
  // bow planes
  const by = top + 94;
  frame(scr, 1, by, 110, KEY_Y - by - 3, 'BOW PLANES');
  m.bow.forEach((d, i) => scale(scr, 14 + i * 50, by + 7, 34, KEY_Y - by - 22, d, i ? 'S' : 'P'));

  // ---- compass card and artificial horizon ----
  const CX = 162, CY = top + 64, RC = 46, R = 26;
  // the horizon: sky over sea, moved by pitch, turned by roll, inside the inner circle; a pitch line every 5 degrees
  const PX = 1.6, ra = (-m.roll * Math.PI) / 180, cr = Math.cos(ra), sr = Math.sin(ra), off = m.pitch * PX;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    if (x * x + y * y > R * R) continue;
    const v = -x * sr + y * cr - off;   // the pixel's height in the turned, pitched world (+ = below the horizon)
    scr.px(CX + x, CY + y, Math.abs(v) < 0.5 ? C.white : v < 0 ? C.sky : C.sea);
  }
  const wl = (p, w) => {   // a pitch-ladder line, clipped to the circle
    const yy = -p * PX + off; let pts = [];
    for (let t = -w; t <= w; t++) { const x = Math.round(t * cr - yy * sr), y = Math.round(t * sr + yy * cr); if (x * x + y * y < (R - 1) * (R - 1)) pts.push([x, y]); }
    pts.forEach(([x, y], i) => { if (p > 0 || i % 3 !== 2) scr.px(CX + x, CY + y, C.white); });
  };
  [-10, -5, 5, 10].forEach((p) => wl(p, p % 10 ? 5 : 9));
  // the ship symbol
  scr.rect(CX - 16, CY, 10, 1, C.val); scr.rect(CX + 7, CY, 10, 1, C.val); scr.line(CX - 6, CY, CX, CY + 4, C.val); scr.line(CX + 6, CY, CX, CY + 4, C.val); scr.px(CX, CY, C.val);
  // the card: turns with the heading; ticks every 10 degrees, a number every 30; the ordered heading as an amber caret
  const hd = s.heading + m.ty;
  for (let r = R + 1; r <= R + 1; r++) for (let a = 0; a < 360; a += 2) { const q = (a * Math.PI) / 180; scr.px(Math.round(CX + Math.sin(q) * r), Math.round(CY - Math.cos(q) * r), C.lbl); }
  for (let d = 0; d < 360; d += 10) {
    const a = ((d - hd) * Math.PI) / 180, big = d % 30 === 0, r1 = RC - (big ? 4 : 2);
    scr.line(Math.round(CX + Math.sin(a) * RC), Math.round(CY - Math.cos(a) * RC), Math.round(CX + Math.sin(a) * r1), Math.round(CY - Math.cos(a) * r1), C.lbl);
    if (big) { const t = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] || String(d / 10), rr = RC - 10; scr.text(t, Math.round(CX + Math.sin(a) * rr) + 1, Math.round(CY - Math.cos(a) * rr) - 4, d % 90 ? C.lbl : C.val, 'center'); }
  }
  if (Math.abs(m.dhd) > 0.5) {   // the ordered heading: an amber wedge outside the card, tip on the rim
    const ta = ((s.targetHeading - hd) * Math.PI) / 180, ux = Math.sin(ta), uy = -Math.cos(ta);
    for (let r = 0; r <= 5; r += 0.5) for (let w = -r * 0.7; w <= r * 0.7; w += 0.5) scr.px(Math.round(CX + ux * (RC + 1 + r) - uy * w), Math.round(CY + uy * (RC + 1 + r) + ux * w), C.ord);
  }
  // heading box on top, with the lubber mark
  scr.rect(CX - 14, top + 2, 29, 12, C.bg); scr.box(CX - 14, top + 2, 29, 12, C.val); scr.text(pad3(s.heading), CX + 1, top + 4, C.val, 'center');
  scr.line(CX - 2, CY - RC - 3, CX + 2, CY - RC - 3, C.val); scr.px(CX, CY - RC - 2, C.val);
  // tap the card (not the horizon): order that heading
  scr.hit(CX - RC - 6, CY - RC - 6, 2 * RC + 13, 2 * RC + 13, (x, y) => {
    const dx = x - CX, dy = y - CY, d = Math.hypot(dx, dy); if (d < R + 2 || d > RC + 7) return;
    if (onHeading) onHeading(Math.round((s.heading + (Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360));
  }, false, 'card');

  // ---- ballast: four tanks ----
  const b = ballast(m), bx = 114, bY = CY + RC + 10;
  frame(scr, bx, bY, 96, KEY_Y - bY - 3, 'BALLAST');
  b.lvl.forEach((p, i) => {
    const x = bx + 6 + i * 15, y = bY + 6, h = KEY_Y - bY - 21;
    scr.box(x, y, 11, h, C.lbl); const f = Math.round((h - 4) * (p / 100)); scr.rect(x + 2, y + 2 + (h - 4 - f), 7, f, b.blow ? C.bad : C.line);
    scr.text(String(i + 1), x + 6, y + h + 1, C.lbl, 'center');
  });
  scr.text({ TRIMMED: 'TRIM', BLOWING: 'BLOW', SURFACED: 'SURF' }[b.word] || b.word, bx + 80, bY + 22, b.blow ? C.bad : C.dim, 'center');

  // ---- aft steering ----
  const ax = 214, ah = 100;
  frame(scr, ax, top + 2, W - ax - 1, ah + 22, 'AFT STEERING');
  m.aft.forEach((d, i) => scale(scr, ax + 6 + i * 25, top + 8, 21, ah, d, String(i + 1)));
  // ---- thrust: the two jets (green = what they give, amber caret = ordered), or the fusion drive in super cruise ----
  const ty0 = top + ah + 32;
  frame(scr, ax, ty0, W - ax - 1, KEY_Y - ty0 - 3, 'THRUST');
  const hT = KEY_Y - ty0 - 21;
  if (s.cruise) {
    const f = Math.round((hT - 4) * Math.min(1, s.speed / 100));
    scr.box(ax + 10, ty0 + 6, 40, hT, C.lbl); scr.rect(ax + 12, ty0 + 8 + (hT - 4 - f), 36, f, C.ok); scr.text('FUSION', ax + 54, ty0 + 10, C.ok);
  } else {
    const cmd = s.throttle, act = Math.min(1, s.speed / Math.max(1, sim.maxKt()));
    ['P', 'S'].forEach((n, i) => {
      const on = part(i ? 'prop.stbd' : 'prop.port'), x = ax + 10 + i * 46, y = ty0 + 6, f = Math.round((hT - 4) * (on ? act : 0));
      scr.box(x, y, 14, hT, on ? C.lbl : C.bad); scr.rect(x + 2, y + 2 + (hT - 4 - f), 10, f, C.jet);
      const cy = Math.round(y + 2 + (hT - 4) * (1 - cmd)); for (let k = 0; k < 4; k++) scr.rect(x + 15 + k, cy - (3 - k), 1, 7 - 2 * k, C.ord);
      scr.text(on ? n : 'OFF', x + 7, y + hT + 1, on ? C.lbl : C.bad, 'center');
    });
  }
}
