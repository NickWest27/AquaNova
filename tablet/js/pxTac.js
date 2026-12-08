// The TAC page as a native 320 x 240 pixel screen (owner, 2026-12-08: one layout everywhere). The same page as the HD one, in the same places,
// on the art-pixel grid: the controls are tacView.js (the same ones the bridge desk uses).
//   x 0-183, y 17-193: the plot in its octagon frame, the ship in the middle, four range rings. The range and the map's - and + at the top right.
//     range at the top left, the map's - and + at the top right. Contacts, decoys, out-of-action marks, spent rounds, rounds in flight.
//   x 186-319, y 17-193: the panel in its frame. TACTICAL and the count, the away line, then the contacts by range, or a picked contact's card:
//     name, type, four values in a row, TMA, the rounds box (a row per cell with its status and rounds left; a tap picks a cell) and the guarded
//     SEND switch beside it (a tap lifts the cover; a press and hold of 3 s with the cover up sends). PORT QUOTE at the foot when docked.
//   y 196-216: the TAC keys in two banks (pxKeys.js). Top: DCY 1, DCY 2, DESTRUCT, DESELECT. Bottom: RNG - and +.
import { keyBank } from './pxKeys.js';
import { sim, toward } from './sim.js';
import { traffic } from './traffic.js';
import { depthText } from './sonar.js';
import { crewStatus } from './crewRescue.js';
import { def, cellLabel, stockOf, whyNot, roundsAway, decoysOut, spentMarks, disabledMarks, roundInfo } from './defense.js';
import { ordnanceMarks, incomingNow } from './arms.js';
import { AFF, markShape, tri } from './pxMarks.js';
import { tacAct, view, list, current, MAXR, ROWS, DECOYS, rowStatus, swState } from './tacView.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', ringOut: '#36B0BA', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838',
  yel: '#FFE066', teal: '#5CD1D4', line: '#2F8EC9', grey: '#A1B1C4', bad: '#E04358', key: '#1D2B53', keyHi: '#263B59',
  ink: '#071324', on: '#5CD1D4', panel: '#12161F', fire: '#5C1622' };
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const KIND = { surface: 'ship', sub: 'sub', installation: 'port' };
const CUT = 14;   // the frames' chamfers: big, as on the HD page
// the plot's octagon, and the panel beside it: its left edge is the plot's right edge, its top and bottom start where the plot's chamfers end
const TC0 = { x: 0, y: 17, w: 184, h: 177 };
export const TC = TC0,  TP = { x: 184, y: 17 + CUT, w: 135, h: 193 - CUT - (17 + CUT) }, TKY = 196;
const R = 84;   // the range ring's radius in art pixels: the biggest ring that fits whole in the plot (it is the set range)

/** the corner points of a box with cut corners; cut = [top-left, top-right, bottom-right, bottom-left] in art pixels */
function corners(x, y, w, h, [tl, tr, br, bl]) {
  const x2 = x + w, y2 = y + h;
  return [[x + tl, y], [x2 - tr, y], [x2, y + tr], [x2, y2 - br], [x2 - br, y2], [x + bl, y2], [x, y2 - bl], [x, y + tl]];
}
/** a box with cut corners, a line t px wide, and a fill inside. Both shapes are polygons, so the frame and any small box inside it join at the corners. */
function cbox(scr, x, y, w, h, cut, t, line, fill) {
  const g = scr.g, inner = cut.map((c) => Math.max(0, c - t));
  for (const [pts, col] of [[corners(x, y, w, h, cut), line], [corners(x + t, y + t, w - 2 * t, h - 2 * t, inner), fill]]) {
    g.fillStyle = col; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fill();
  }
}

/** the page: plot and panel. keys: the desk's TAC keys along the bottom (not on the bridge's pictures). */
export function drawTac(scr, { keys = true, extra = 0 } = {}) {   // extra: width added to the plot on a wider screen (the bridge's); the panel moves right by it
  const TC = { ...TC0, w: TC0.w + extra };
  const range = view.range, cons = list(), sel = current(), s = sim.s;
  const cx = TC.x + (TC.w >> 1), cy = TC.y + (TC.h >> 1), hd = (s.heading * Math.PI) / 180;
  const at = (brg, nm) => { const a = (brg * Math.PI) / 180 - hd, k = (nm / range) * R; return { x: cx + Math.sin(a) * k, y: cy - Math.cos(a) * k }; };
  const inS = (x, y) => x >= TC.x && x < TC.x + TC.w && y >= TC.y && y < TC.y + TC.h;
  const xs = (x, y, k, col) => { scr.line(x - k, y - k, x + k, y + k, col); scr.line(x + k, y - k, x - k, y + k, col); };
  const ringAt = (x, y, r, col, dash = 0, ok = null) => { const n = Math.max(12, Math.ceil(r * 6.3)); for (let i = 0; i < n; i++) { if (dash && i % dash >= dash / 2) continue; const a = (i / n) * 6.2832, px = Math.round(x + Math.sin(a) * r), py = Math.round(y - Math.cos(a) * r); if (ok && !ok(px, py)) continue; scr.px(px, py, col); } };
  const mark = (lat, lon, fn) => { const t = toward(s, { lat, lon }); if (t.nm > range) return; const p = at(t.brg, t.nm); fn(p.x, p.y); };
  const btn = (x, y, w, h, label, fn, id, col = C.key) => { scr.rect(x, y, w, h, col); scr.rect(x, y, w, 1, C.keyHi); scr.text(label, x + (w >> 1), y + ((h - 8) >> 1) + 1, C.white, 'center'); scr.hit(x, y, w, h, fn, false, id); };

  // ---- the plot: its frame, rings, the cross lines, the labels ----
  cbox(scr, TC.x, TC.y, TC.w, TC.h, [CUT, CUT, CUT, CUT], 2, C.line, C.bg);
  // dotted rings: one every quarter of the range, so the 4th is the set range (the last whole ring, its number in yellow), and more beyond it,
  // too big to see whole: the plot's chamfered edge cuts them off (inPlot), so they never cross the frame. A pulse runs out from the ship over them.
  const ph = (Date.now() / 4000) % 1, m = 3, x0 = TC.x + m, x1 = TC.x + TC.w - m, y0 = TC.y + m, y1 = TC.y + TC.h - m, cut = CUT + m;
  const inPlot = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1 && (x - x0) + (y - y0) >= cut && (x1 - x) + (y - y0) >= cut && (x - x0) + (y1 - y) >= cut && (x1 - x) + (y1 - y) >= cut;
  for (let i = 1; i <= 8; i++) ringAt(cx, cy, (R * i) / 4, C.ring, 6, inPlot);
  for (const q of [ph, (ph + 0.5) % 1]) if (q * 2 * R > 3) ringAt(cx, cy, q * 2 * R, C.ring, 6, inPlot);
  for (let i = 1; i <= 4; i++) scr.text(`${+((range * i) / 4).toFixed(2)}`, cx + 2, cy - (R * i) / 4 + 2, i === 4 ? C.yel : C.dim);
  // the cross lines run to the inner edge of the frame (fwd, aft, port, stbd)
  scr.line(cx, y0, cx, y1, C.line); scr.line(x0, cy, x1, cy, C.line);

  // ---- the marks on the plot: out of action, decoys, spent rounds, the rounds in flight ----
  for (const m of disabledMarks().filter((x) => x.kind !== 'aircraft')) mark(m.lat, m.lon, (x, y) => { ringAt(x, y, 4, C.bad); xs(x, y, 2, C.bad); });
  for (const x of decoysOut()) mark(x.lat, x.lon, (px, py) => { ringAt(px, py, 5, C.yel, 4); scr.text('D', px + 6, py - 4, C.yel); });
  for (const r of spentMarks()) mark(r.lat, r.lon, (x, y) => xs(x, y, 2, C.grey));
  for (const r of ordnanceMarks()) mark(r.dyn.lat, r.dyn.lon, (x, y) => xs(x, y, 3, r.rcol === 'hostile' ? C.bad : C.amber));
  for (const r of roundsAway()) {
    if (r.from) { const t0 = toward(s, r.from), t1 = toward(s, r), p0 = at(t0.brg, t0.nm), p1 = at(t1.brg, t1.nm); scr.line(p0.x, p0.y, p1.x, p1.y, C.yel, (j) => (j % 4 < 2 ? C.yel : null)); }
    mark(r.lat, r.lon, (x, y) => {   // ours: a yellow T in a ring, with a short beam where it is looking
      const a = (r.hdg * Math.PI) / 180 - hd; scr.line(x, y, x + Math.sin(a) * 9, y - Math.cos(a) * 9, C.yel);
      scr.rect(x - 5, y - 5, 11, 11, C.bg); ringAt(x, y, 5, C.yel); scr.text('T', x - 2, y - 3, C.yel);
    });
  }

  // a contact is drawn where it is, anywhere in the box, even past the rings; only one beyond the box's edge is drawn on the edge
  const atBox = (brg, nm) => { let p = at(brg, nm); for (let k = nm; k > 0 && !inPlot(Math.round(p.x), Math.round(p.y)); k *= 0.97) p = at(brg, k); return p; };
  // ---- the contacts: a bearing line for one heard by bearing only, else the mark at its range ----
  const hits = [], tags = [];
  for (const c of cons) {
    const picked = !!sel && sel.id === c.id;
    if (!c.pos || c.range == null) {
      const e = at(c.bearing, range);
      scr.line(cx, cy, e.x, e.y, picked ? C.yel : C.dim);
      markShape(scr, e.x, e.y, 'unid', AFF.unknown, true);
      tags.push({ t: `${c.desig || ''}`, x: e.x, y: e.y, col: C.yel });
      hits.push({ id: c.id, x: e.x, y: e.y, x1: cx, y1: cy, x2: e.x, y2: e.y });
      continue;
    }
    const inside = c.range <= range, p = atBox(c.bearing, c.range);
    if (picked) ringAt(p.x, p.y, 7, C.yel);
    markShape(scr, p.x, p.y, KIND[c.icon.type] || 'unid', AFF[c.icon.aff] || AFF.unknown, c.lost || !inside);
    tags.push({ t: `${c.desig || ''}`.trim(), x: p.x, y: p.y, col: C.white });
    hits.push({ id: c.id, x: p.x, y: p.y });
  }
  // tags: to the right of the mark, or the left near the right edge; a tag that would cover another is left off
  const taken = [];
  for (const g of tags) {
    const w = scr.textW(g.t), left = g.x > cx + R * 0.4, x0 = Math.round(left ? g.x - w - 6 : g.x + 6), y0 = Math.round(g.y - 4), b = [x0 - 1, y0 - 1, x0 + w + 1, y0 + 8];
    if (b[0] < TC.x + 2 || b[2] > TC.x + TC.w - 2 || b[1] < TC.y + 14 || b[3] > TC.y + TC.h - 2 || taken.some((o) => o[0] < b[2] && b[0] < o[2] && o[1] < b[3] && b[1] < o[3])) continue;
    taken.push(b); scr.rect(b[0], b[1], b[2] - b[0], b[3] - b[1], C.bg); scr.text(g.t, x0, y0, g.col);
  }
  tri(scr, cx, cy - 5, cx - 4, cy + 4, cx + 4, cy + 4, C.teal, inS);   // the ship: a teal arrowhead in the middle
  // a tap on the plot: the nearest mark, or a bearing line it is near (the smaller boxes above win)
  scr.hit(TC.x, TC.y, TC.w, TC.h, (x, y) => {
    let best = null, bd = 1e9;
    for (const h of hits) {
      const dI = Math.hypot(x - h.x, y - h.y); if (dI <= 7 && dI < bd) { best = h; bd = dI; }
      if (h.x2 != null) { const dx = h.x2 - h.x1, dy = h.y2 - h.y1, L = Math.hypot(dx, dy) || 1, t = ((x - h.x1) * dx + (y - h.y1) * dy) / (L * L), dl = Math.hypot(x - (h.x1 + dx * t), y - (h.y1 + dy * t)); if (t > 0 && t <= 1.02 && dl < 5 && dl + 6 < bd) { best = h; bd = dl + 6; } }
    }
    if (best) tacAct.mark(best.id);
  }, false, 'tac.plot');

  if (extra) { scr.g.save(); scr.g.translate(extra, 0); }
  cbox(scr, TP.x, TP.y, TP.w, TP.h, [0, CUT, 0, 0], 2, C.line, C.bg);
  panel(scr, cons, sel);
  if (extra) scr.g.restore();
  if (keys) keyRow(scr, sel);
}

/** the rounds and the away line: what is in the water, the decoys and what is coming in */
function awayLines() {
  const ra = roundsAway(), dx = decoysOut(), inc = incomingNow(), out = [];
  if (ra.length) out.push(ra.map((r) => { const i = roundInfo(r); return `${r.cell} ${Math.floor(i.left / 60)}:${String(i.left % 60).padStart(2, '0')} ${Math.round(i.pk * 100)}%`; }).join('  '));
  const b = []; if (dx.length) b.push('DECOY ' + dx.map((x) => Math.ceil(x.left) + 'S').join(' ')); if (inc.length) b.push('INCOMING ' + inc.length);
  if (b.length) out.push(b.join('  '));
  return out;
}

// ---- the panel: the header, the away line, then the list or the picked contact's card ----
function panel(scr, cons, sel) {
  const X = TP.x + 3, w = TP.w - 6, right = X + w;
  scr.text('TACTICAL', X, TC.y + 3, C.yel);   // above the box, as the HD page's title
  scr.text(`${cons.length} CONTACT${cons.length === 1 ? '' : 'S'}`, right, TC.y + 3, C.txt, 'right');
  const away = awayLines();
  away.slice(0, 2).forEach((t, i) => scr.text(scr.fit(t, w), X, TP.y + 11 + i * 8, i === 0 && roundsAway().length ? C.yel : C.amber));
  const top = TP.y + 4 + Math.min(2, away.length) * 8 + 2;
  const quote = tacAct.portQuote();
  const bottom = TP.y + TP.h - 4 - (quote ? 14 : 0);
  if (sel) card(scr, sel, X, top, w);
  else contactList(scr, cons, X, top, bottom, w);
  if (quote) btn(X, TP.y + TP.h - 14, w, 12, 'PORT QUOTE', () => tacAct.openPortQuote(), 'tac.quote');
  function btn(bx, by, bw, bh, label, fn, id) { scr.rect(bx, by, bw, bh, C.key); scr.rect(bx, by, bw, 1, C.keyHi); scr.text(label, bx + (bw >> 1), by + 3, C.white, 'center'); scr.hit(bx, by, bw, bh, fn, false, id); }
}

/** the contacts by range: a row each (mark, desig and name, bearing, range); a tap picks the contact */
function contactList(scr, cons, X, top, bottom, w) {
  if (!cons.length) { scr.text('NO CONTACTS', X, top + 4, C.dim); return; }
  let yy = top;
  for (const c of cons) {
    if (yy + 22 > bottom) break;
    const col = c.pos ? AFF[c.icon.aff] || AFF.unknown : AFF.unknown, off = traffic.disabled.has(c.ref.id);
    cbox(scr, X, yy, w, 22, [0, 3, 0, 0], 1, C.line, C.panel); scr.rect(X, yy, 2, 22, col);
    markShape(scr, X + 8, yy + 11, c.pos ? KIND[c.icon.type] || 'unid' : 'unid', col, false);
    scr.text(scr.fit(`${c.desig ? c.desig + ' ' : ''}${(c.pos ? c.name : 'UNKNOWN').toUpperCase()}`, w - 22), X + 18, yy + 4, C.white);
    scr.text(off ? 'OUT OF ACTION' : `BRG ${pad3(c.bearing)}`, X + 18, yy + 13, off ? C.bad : C.txt);
    scr.text(c.range != null ? c.range.toFixed(1) + ' NM' : '-', X + w - 4, yy + 13, c.pos ? C.yel : C.dim, 'right');
    scr.hit(X, yy, w, 22, () => tacAct.pick(c.id), false, 'tac.list.' + c.id);
    yy += 25;
  }
}

/** short status for a rounds row (fits the box): RDY, RLD 45, RANGE, CTR, SURF */
function shortStatus(st) {
  if (!st.bad) return 'RDY';
  const t = st.text;
  if (t.startsWith('RELOAD')) return 'RLD';
  if (t.startsWith('CTR')) return 'CTR';
  if (t.startsWith('RANGE')) return 'RANGE';
  if (t.startsWith('SURFACE')) return 'SURF';
  return t.slice(0, 6);
}

/** the HLT and VLT names on this page (the cells keep their codes elsewhere) */
const rowLabel = (cell) => `${cell.kind === 'ctr' ? 'HLT' : 'VLT'} ${cell.n}`;

/** a round in the rack: a bullet, full (amber) or empty (outline) */
function bullet(scr, x, y, full) { if (full) { scr.rect(x, y + 2, 3, 5, C.amber); scr.px(x + 1, y + 1, C.amber); } else { scr.box(x, y + 2, 3, 5, C.dim); } }

/** the SEND switch: a round button, yellow and black hazard stripes under a red ring (grey when it cannot send; amber when the cover is up) */
function hazardButton(scr, cx, cy, r, s) {
  const on = s.enabled || s.armed, A = s.armed ? C.amber : C.yel;
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    const d2 = (x - cx) ** 2 + (y - cy) ** 2; if (d2 > r * r) continue;
    const col = d2 > (r - 1.6) ** 2 ? (on ? C.bad : C.keyHi) : !on ? C.panel : ((x + y) >> 2) & 1 ? A : C.ink;
    scr.px(x, y, col);
  }
}
/** a short word on a dark plate, so it reads over the stripes */
function textPlate(scr, cx, cy, t) { const w = scr.textW(t) + 4; scr.rect(cx - (w >> 1), cy - 4, w, 9, C.ink); scr.text(t, cx, cy - 2, C.white, 'center'); }

/** the picked contact's card: name, type, four values in a row, the TMA line, the rounds box, and the SEND switch beside it */
function card(scr, c, X, t, w) {
  const col = c.pos ? AFF[c.icon.aff] || AFF.unknown : AFF.unknown;
  scr.hit(X - 2, t - 2, w + 4, 100, () => tacAct.deselect(), false, 'tac.card');   // a tap on the card's space drops the contact (the boxes inside are smaller)
  scr.text(scr.fit(`${c.desig ? c.desig + ' ' : ''}${c.pos ? String(c.name).toUpperCase() : 'UNKNOWN'}`, w), X, t, c.hostile ? C.bad : C.white);
  const side = c.side === 'Unknown' ? '' : String(c.side).split(' · ')[0];
  scr.text(scr.fit([c.type, side, depthText(c)].filter(Boolean).join(' · ').toUpperCase(), w), X, t + 9, col);
  // four values in a row, as on the HD card: BRG, RNG, SPD, CRS
  const vals = [['BRG', pad3(c.bearing)], ['RNG', c.range == null ? 'NO FIX' : c.range.toFixed(1)], ['SPD', traffic.disabled.has(c.ref.id) ? 'OUT' : String(c.speed ?? '-').replace(' kt', '')], ['CRS', c.course == null ? '-' : pad3(c.course)]];
  vals.forEach(([k, v], i) => { const vx = X + i * 33; scr.text(k, vx, t + 19, C.dim); scr.text(scr.fit(String(v), 27), vx, t + 27, C.yel); });
  const cs = crewStatus(c.ref.id), e = c.pos && c.pos.err != null ? c.pos.err : null;
  scr.text(scr.fit(cs || (e == null ? 'TMA SOLUTION NONE' : `TMA +/-${e.toFixed(1)} NM ${e < 0.3 ? 'GOOD' : e < 1 ? 'FAIR' : 'POOR'}`), w), X, t + 37, C.txt);
  // the rounds box: a row per cell, its status and its rounds left (a tap picks the cell); the SEND switch beside it
  const bx = X, by = t + 47, bw = 96, bh = 58, d = def();
  cbox(scr, bx, by, bw, bh, [0, 4, 0, 0], 1, C.line, C.panel);
  scr.text('PUMPKINS', bx + 3, by + 2, C.lbl);
  ROWS.forEach((cell, i) => {
    const ry = by + 14 + i * 11, st = rowStatus(c, cell), picked = d.cell === cell.id, n = stockOf(cell.kind);
    if (picked) cbox(scr, bx + 1, ry - 3, bw - 2, 12, [0, 2, 0, 0], 1, C.yel, C.keyHi);
    scr.text(rowLabel(cell), bx + 4, ry, picked ? C.yel : C.white);
    const pill = shortStatus(st), pw = 27, px0 = bx + 41;   // a status box: dark green and bright edge when it can send, dark red when it cannot
    scr.rect(px0, ry - 1, pw, 9, st.bad ? C.fire : '#008751'); scr.box(px0, ry - 1, pw, 9, st.bad ? C.bad : '#3DDC84');
    scr.text(pill, px0 + (pw >> 1), ry, C.white, 'center');
    for (let k = 0; k < MAXR[cell.kind]; k++) bullet(scr, bx + 71 + k * 4, ry - 1, k < n);
    scr.hit(bx + 1, ry - 2, bw - 2, 9, () => tacAct.row(cell.id), false, 'tac.row.' + cell.id);
  });
  // the guarded SEND switch: a tap lifts the cover; press and hold 3 s with the cover up
  const sx = bx + bw + 3, sw = w - bw - 3, s = swState(), cx2 = sx + (sw >> 1), cy2 = by + (bh >> 1), r = 15;
  hazardButton(scr, cx2, cy2, r, s);
  if (!d.cell) { textPlate(scr, cx2, cy2 - 4, 'PICK'); textPlate(scr, cx2, cy2 + 4, 'PUMPKIN'); }
  else if (s.armed) { textPlate(scr, cx2, cy2 - 4, s.holding ? 'HOLD' : 'HOLD'); textPlate(scr, cx2, cy2 + 4, '3 S'); }
  else textPlate(scr, cx2, cy2, 'SEND');
  scr.holdHit(cx2 - r, cy2 - r, 2 * r, 2 * r, { down: () => tacAct.swDown(), up: () => tacAct.swUp() }, 'tac.send');
}

// ---- the TAC keys (pxKeys.js banks). Top: the actions (DCY 1, DCY 2, DESTRUCT, DESELECT). Bottom: the view (RNG - and +) ----
function keyRow(scr, sel) {
  const armed = tacAct.destructArmed();
  const top = [...DECOYS.map((t) => { const w = whyNot(t.id); return { l: cellLabel(t), v: w ? shortStatus({ bad: true, text: w }) : `${stockOf('decoy')} LEFT`, fn: () => tacAct.decoy(t), off: !!w }; }),
    { l: 'DESTRUCT', v: armed ? 'CONFIRM' : 'PUMPKIN', fn: () => tacAct.destruct(), off: !roundsAway().length, on: armed, warn: true },
    { l: 'DESELECT', v: null, fn: () => tacAct.deselect(), off: !sel }];
  const bottom = [{ l: 'RNG -', fn: () => tacAct.zoom(1) }, { l: 'RNG +', fn: () => tacAct.zoom(-1) }];
  keyBank(scr, [top, bottom], TKY);
}
