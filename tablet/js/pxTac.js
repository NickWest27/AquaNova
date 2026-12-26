// The TAC page as a native 320 x 240 pixel screen (owner, 2026-12-08: one layout everywhere). The same page as the HD one, in the same places,
// on the art-pixel grid: the controls are tacView.js (the same ones the bridge desk uses).
//   x 0-183, y 17-193: the plot in its octagon frame, the ship in the middle, four range rings. The range and the map's - and + at the top right.
//     range at the top left, the map's - and + at the top right. Contacts, decoys, out-of-action marks, spent rounds, rounds in flight.
//   x 186-319, y 17-193: the panel in its frame. TACTICAL and the count, the away line, then the contacts by range, or a picked contact's card:
//     name, type, four values in a row, TMA, the rounds box (a row per cell with its status and rounds left; a tap picks a cell) and the guarded
//     SEND switch beside it (a tap lifts the cover; a press and hold of 3 s with the cover up sends).
//   y 196-216: the TAC keys in two banks (pxKeys.js). Top: LAUNCH (hold), DCY, DESTRUCT. Bottom: RNG - and +. Tapping elsewhere drops the contact.
import { keyBank } from './pxKeys.js';
import { sim, toward, auraName } from './sim.js';
import { traffic } from './traffic.js';
import { depthText, ghostsFor } from './sonar.js';
import { viaAuras, contactFacts } from './contactFacts.js';
import { crewStatus } from './crewRescue.js';
import { def, CELLS, stockOf, whyNot, roundsAway, decoysOut, spentMarks, disabledMarks, roundInfo, readyDecoy } from './defense.js';
import { ordnanceMarks, incomingNow } from './arms.js';
import { drawCoast } from './pxCoast.js';
import { AFF, markShape, recordLook, ghostMark, beaconMark, ageShort, tri, weapon, ownShip } from './pxMarks.js';
import { tacAct, view, list, roster, current, MAXR, ROWS, DECOYS, rowStatus, swState, destructTarget } from './tacView.js';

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
export function cbox(scr, x, y, w, h, cut, t, line, fill) {
  const g = scr.g, inner = cut.map((c) => Math.max(0, c - t));
  for (const [pts, col] of [[corners(x, y, w, h, cut), line], [corners(x + t, y + t, w - 2 * t, h - 2 * t, inner), fill]]) {
    g.fillStyle = col; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fill();
  }
}

/** the page: plot and panel. keys: the desk's TAC keys along the bottom (not on the bridge's pictures). */
let beaconPick = null;   // the AURA beacon whose information is open on the plot (B-046)
export function drawTac(scr, { keys = true, extra = 0 } = {}) {   // extra: width added to the plot on a wider screen (the bridge's); the panel moves right by it
  const TC = { ...TC0, w: TC0.w + extra };
  const range = view.range, cons = list(), sel = current(), s = sim.s;
  scr.hit(0, 0, 320, 240, () => tacAct.deselect(), false, 'tac.bg');   // tapping anywhere else drops the contact (every other hit is smaller and wins)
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
  // too big to see whole: the plot's chamfered edge cuts them off (inPlot), so they never cross the frame.
  const m = 3, x0 = TC.x + m, x1 = TC.x + TC.w - m, y0 = TC.y + m, y1 = TC.y + TC.h - m, cut = CUT + m;
  const inPlot = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1 && (x - x0) + (y - y0) >= cut && (x1 - x) + (y - y0) >= cut && (x - x0) + (y1 - y) >= cut && (x1 - x) + (y1 - y) >= cut;
  drawCoast(scr, { lat: s.lat, lon: s.lon, hd: s.heading, cx, cy, ppn: R / range, ext: 100, ok: inPlot });   // the land, under the rings and marks
  for (let i = 1; i <= 8; i++) ringAt(cx, cy, (R * i) / 4, C.ring, 6, inPlot);
  for (let i = 1; i <= 4; i++) scr.text(`${+((range * i) / 4).toFixed(2)}`, cx + 2, cy - (R * i) / 4 + 2, i === 4 ? C.yel : C.dim);
  // the cross lines run to the inner edge of the frame (fwd, aft, port, stbd)
  scr.line(cx, y0, cx, y1, C.line); scr.line(x0, cy, x1, cy, C.line);

  // ---- the marks on the plot: out of action, decoys, spent rounds, the rounds in flight ----
  for (const m of disabledMarks().filter((x) => x.kind !== 'aircraft')) mark(m.lat, m.lon, (x, y) => { ringAt(x, y, 4, C.bad); xs(x, y, 2, C.bad); });
  for (const x of decoysOut()) mark(x.lat, x.lon, (px, py) => { ringAt(px, py, 5, AFF.friendly, 4); scr.text('D', px + 6, py - 4, AFF.friendly); });
  for (const r of spentMarks()) mark(r.lat, r.lon, (x, y) => xs(x, y, 2, C.grey));
  for (const r of ordnanceMarks()) mark(r.dyn.lat, r.dyn.lon, (x, y) => weapon(scr, x, y, r.rcol === 'hostile' ? AFF.hostile : AFF.unknown, inS));
  for (const r of roundsAway()) {
    if (r.from) { const t0 = toward(s, r.from), t1 = toward(s, r), p0 = at(t0.brg, t0.nm), p1 = at(t1.brg, t1.nm); scr.line(p0.x, p0.y, p1.x, p1.y, AFF.friendly, (j) => (j % 4 < 2 ? AFF.friendly : null)); }
    mark(r.lat, r.lon, (x, y) => {   // ours: a blue triangle (friendly), with a short beam where it is looking
      const a = (r.hdg * Math.PI) / 180 - hd; scr.line(x, y, x + Math.sin(a) * 9, y - Math.cos(a) * 9, AFF.friendly);
      weapon(scr, x, y, AFF.friendly, inS);
      scr.hit(x - 4, y - 4, 9, 9, () => tacAct.pick('ship:' + r.vid), false, 'tac.mako.' + r.id);   // tap our MAKO: selects the contact it hunts (DESTRUCT then acts on it)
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
    { const lk = recordLook(c, !inside); markShape(scr, p.x, p.y, lk.kind, lk.col, lk.faint); }   // the one look every page uses
    tags.push({ t: `${c.desig || ''}`.trim(), x: p.x, y: p.y, col: C.white });
    hits.push({ id: c.id, x: p.x, y: p.y });
  }
  for (const w of s.auras || []) {   // an AURA's recovery beacon (B-046): where it was last heard, ELT and the age of the position
    if (!(w.elt || (w.known && w.known.beacon))) continue;
    const seen = sim.auraSeen(w), tw = toward(s, seen); if (tw.nm > range) continue;
    const p = atBox(tw.brg, tw.nm), age = Math.max(0, s.clock - (seen.at != null ? seen.at : s.clock));
    beaconMark(scr, p.x, p.y, age > 600, inPlot); scr.text(`ELT ${ageShort(age)}`, Math.round(p.x) + 8, Math.round(p.y) - 3, '#FF004D');
    scr.hit(Math.round(p.x) - 8, Math.round(p.y) - 8, 17, 17, () => { beaconPick = beaconPick === w.n ? null : w.n; }, true, 'beacon.' + w.n);   // a tap: its information (a second tap closes it)
    if (beaconPick === w.n) {
      const rows = [['RNG', tw.nm.toFixed(1) + ' NM'], ['BATTERY', Math.round(w.bat == null ? 0 : w.bat) + '%'], ['HEARD', ageShort(age) + ' AGO']], bw = 118, bh = 24 + rows.length * 9, bx = TC.x + 14, by = TC.y + 14;
      scr.rect(bx, by, bw, bh, C.panel); scr.box(bx, by, bw, bh, '#FF004D');
      scr.text(auraName(w).toUpperCase().slice(0, 18), bx + 4, by + 3, C.white); scr.text('AURA BEACON (ELT)', bx + 4, by + 12, C.dim);
      rows.forEach(([k, v], i) => { scr.text(k, bx + 4, by + 22 + i * 9, C.lbl); scr.text(v, bx + bw - 4, by + 22 + i * 9, C.yel, 'right'); });
      scr.hit(bx, by, bw, bh, () => { beaconPick = null; }, false, 'beacon.info');
    }
  }
  for (const g of ghostsFor()) { const tw = toward(s, g.pos); if (tw.nm > range) continue; const p = atBox(tw.brg, tw.nm); ghostMark(scr, p.x, p.y, (g.pos.err / range) * R, inPlot); }   // unconfirmed fixes: faint, never a contact
  // tags: to the right of the mark, or the left near the right edge; a tag that would cover another is left off
  const taken = [];
  for (const g of tags) {
    const w = scr.textW(g.t), left = g.x > cx + R * 0.4, x0 = Math.round(left ? g.x - w - 6 : g.x + 6), y0 = Math.round(g.y - 4), b = [x0 - 1, y0 - 1, x0 + w + 1, y0 + 8];
    if (b[0] < TC.x + 2 || b[2] > TC.x + TC.w - 2 || b[1] < TC.y + 14 || b[3] > TC.y + TC.h - 2 || taken.some((o) => o[0] < b[2] && b[0] < o[2] && o[1] < b[3] && b[1] < o[3])) continue;
    taken.push(b); scr.rect(b[0], b[1], b[2] - b[0], b[3] - b[1], C.bg); scr.text(g.t, x0, y0, g.col);
  }
  ownShip(scr, cx, cy, 0, inS);   // the ship: the shared Aqua Nova dart, in the middle
  // a tap on the plot: the nearest mark, or a bearing line it is near (the smaller boxes above win)
  scr.hit(TC.x, TC.y, TC.w, TC.h, (x, y) => {
    let best = null, bd = 1e9;
    for (const h of hits) {
      const dI = Math.hypot(x - h.x, y - h.y); if (dI <= 7 && dI < bd) { best = h; bd = dI; }
      if (h.x2 != null) { const dx = h.x2 - h.x1, dy = h.y2 - h.y1, L = Math.hypot(dx, dy) || 1, t = ((x - h.x1) * dx + (y - h.y1) * dy) / (L * L), dl = Math.hypot(x - (h.x1 + dx * t), y - (h.y1 + dy * t)); if (t > 0 && t <= 1.02 && dl < 5 && dl + 6 < bd) { best = h; bd = dl + 6; } }
    }
    if (best) tacAct.mark(best.id); else tacAct.deselect();   // a tap on the plot's empty water drops the contact
  }, false, 'tac.plot');

  if (extra) { scr.g.save(); scr.g.translate(extra, 0); }
  cbox(scr, TP.x, TP.y, TP.w, TP.h, [0, CUT, 0, 0], 2, C.line, C.bg);
  panel(scr, cons, sel);
  if (extra) scr.g.restore();
  if (keys) keyRow(scr);
}

/** the rounds and the away line: what is in the water, the decoys and what is coming in */
function awayLines() {
  const ra = roundsAway(), dx = decoysOut(), inc = incomingNow(), out = [];
  if (ra.length) out.push(`MAKO AWAY ${ra.map((r) => { const i = roundInfo(r); return `${Math.floor(i.left / 60)}:${String(i.left % 60).padStart(2, '0')} ${Math.round(i.pk * 100)}%`; }).join('  ')}`);
  const b = []; if (dx.length) b.push('DECOY ' + dx.map((x) => Math.ceil(x.left) + 'S').join(' ')); if (inc.length) b.push('INCOMING ' + inc.length);
  if (b.length) out.push(b.join('  '));
  return out;
}

// ---- the panel: the header, the away line, then the list or the picked contact's card ----
function panel(scr, cons, sel) {
  const X = TP.x + 3, w = TP.w - 6, right = X + w;
  const big = (scr.tz || 1) > 1;   // larger text (the bridge): the shorter words
  scr.text(big ? 'TAC' : 'TACTICAL', X, TC.y + 3, C.yel);   // above the box, as the HD page's title
  scr.text(big ? `${cons.length} CONT` : `${cons.length} CONTACT${cons.length === 1 ? '' : 'S'}`, right, TC.y + 3, C.txt, 'right');
  const away = awayLines();
  away.slice(0, 2).forEach((t, i) => scr.text(scr.fit(t, w), X, TP.y + 11 + i * 8, i === 0 && roundsAway().length ? C.yel : C.amber));
  const top = away.length ? TP.y + 11 + away.length * 8 + 1 : TP.y + 6;   // below the away lines (each 8 px)
  const bottom = TP.y + TP.h - 4;
  if (sel) card(scr, sel, X, top, w);
  else contactList(scr, roster(), X, top, bottom, w);
  function btn(bx, by, bw, bh, label, fn, id) { scr.rect(bx, by, bw, bh, C.key); scr.rect(bx, by, bw, 1, C.keyHi); scr.text(label, bx + (bw >> 1), by + 3, C.white, 'center'); scr.hit(bx, by, bw, bh, fn, false, id); }
}

/** the contacts by range: a row each (mark, desig and name, bearing, range); a tap picks the contact */
function contactList(scr, cons, X, top, bottom, w) {
  if (!cons.length) { scr.text('NO CONTACTS', X, top + 4, C.dim); return; }
  // as many rows as fit; when there are more, a row of two keys under them pages through the rest (owner B-120: contacts were cut off without a sign)
  const all = Math.floor((bottom - top + 3) / 25), paged = cons.length > all, per = Math.max(1, paged ? Math.floor((bottom - top - 12) / 25) : all), last = Math.max(0, cons.length - per);
  view.top = Math.max(0, Math.min(view.top, last));
  let yy = top;
  if (paged) {
    const by = bottom - 12, half = (w - 2) >> 1, key = (x, label, on, to, id) => { scr.rect(x, by, half, 12, C.key); scr.text(label, x + (half >> 1), by + 2, on ? C.white : C.dim, 'center'); if (on) scr.hit(x, by, half, 12, () => { view.top = to; sim.touch(); }, false, id); };
    key(X, `UP ${view.top}`, view.top > 0, view.top - per, 'tac.list.up'); key(X + half + 2, `MORE ${last - view.top}`, view.top < last, view.top + per, 'tac.list.down');
  }
  for (const c of cons.slice(view.top, view.top + per)) {
    const col = c.pos ? AFF[c.icon.aff] || AFF.unknown : AFF.unknown, off = traffic.disabled.has(c.ref.id);
    cbox(scr, X, yy, w, 22, [0, 3, 0, 0], 1, C.line, C.panel); scr.rect(X, yy, 2, 22, col);
    { const lk = recordLook(c); markShape(scr, X + 8, yy + 11, lk.kind, lk.col, lk.faint); }
    scr.text(scr.fit(`${c.desig ? c.desig + ' ' : ''}${(c.pos ? c.name : 'UNKNOWN').toUpperCase()}`, w - 22), X + 18, yy + 4, C.white);
    scr.text(off ? 'OUT OF ACTION' : `BRG ${pad3(c.bearing)}`, X + 18, yy + 13, off ? C.bad : C.txt);
    scr.text(c.lost ? 'LOST' : c.range != null ? c.range.toFixed(1) + ' NM' : '-', X + w - 4, yy + 13, c.lost ? C.dim : c.pos ? C.yel : C.dim, 'right');
    if (view.sel === c.id) scr.box(X, yy, w, 22, C.yel);
    scr.hit(X, yy, w, 22, () => tacAct.pick(c.id), false, 'tac.list.' + c.id);
    yy += 25;
  }
}

/** short status for a rounds row (fits the box): RDY, RLD 45, RANGE, MAKO, SURF */
function shortStatus(st) {
  if (!st.bad) return 'RDY';
  const t = st.text;
  if (t.startsWith('RELOAD')) return 'RLD';
  if (t.startsWith('MAKO')) return 'MAKO';
  if (t.startsWith('RANGE')) return 'RANGE';
  if (t.startsWith('SURFACE')) return 'SURF';
  return t.slice(0, 6);
}

/** the HLT and VLT names on this page (the cells keep their codes elsewhere) */
const rowLabel = (cell) => (cell.kind === 'decoy' ? 'DCY' : `${cell.kind === 'ctr' ? 'HLT' : 'VLT'} ${cell.n}`);

/** a round in the rack: a bullet, full (amber) or empty (outline) */
function bullet(scr, x, y, full) { if (full) { scr.rect(x, y + 2, 3, 5, C.amber); scr.px(x + 1, y + 1, C.amber); } else { scr.box(x, y + 2, 3, 5, C.dim); } }

/** the decoy row: READY when a decoy tube can fire now, else why not (the count is the pips) */
function decoyStatus() {
  if (readyDecoy()) return { bad: false, text: 'READY' };
  if (!stockOf('decoy')) return { bad: true, text: 'EMPTY' };
  return { bad: true, text: DECOYS.map((t) => whyNot(t.id)).find(Boolean) || 'WAIT' };
}

/** the picked contact's card: name, type, four values in a row, the TMA line, the rounds box, and the LAUNCH switch beside it */
function card(scr, c, X, t, w) {
  const col = recordLook(c).col;
  scr.hit(X - 2, t - 2, w + 4, 100, () => tacAct.deselect(), false, 'tac.card');   // a tap on the card's space drops the contact (the boxes inside are smaller)
  const F = contactFacts(c);   // the same words as the SONAR page's card (B-045)
  scr.text(scr.fit(F.title, w), X, t, c.hostile ? C.bad : C.white);
  const side = c.side === 'Unknown' ? '' : String(c.side).split(' · ')[0];
  scr.text(scr.fit(F.kind === 'natural' || F.kind === 'probable' ? F.line2 : [c.type, side, depthText(c)].filter(Boolean).join(' · ').toUpperCase(), w), X, t + 9, col);
  // four values in a row, as on the HD card: BRG, RNG, SPD, CRS
  const vals = [['BRG', pad3(c.bearing)], ['RNG', c.range == null ? 'NO FIX' : c.range.toFixed(1)], ['SPD', traffic.disabled.has(c.ref.id) ? 'OUT' : String(c.speed ?? '-').replace(' kt', '')], ['CRS', c.course == null ? '-' : pad3(c.course)]];
  vals.forEach(([k, v], i) => { const vx = X + i * 33; scr.text(k, vx, t + 19, C.dim); scr.text(scr.fit(String(v), 27), vx, t + 27, C.yel); });
  const cs = crewStatus(c.ref.id), e = c.pos && c.pos.err != null ? c.pos.err : null;
  scr.text(scr.fit(cs || viaAuras(c.rec)[0] || (e == null ? 'TMA SOLUTION NONE' : `TMA +/-${e.toFixed(1)} NM ${e < 0.3 ? 'GOOD' : e < 1 ? 'FAIR' : 'POOR'}`), w), X, t + 37, C.txt);
  // the rounds box: a row per cell, its status and its rounds left (a tap picks the cell); the SEND switch beside it
  const bx = X, by = t + 47, bw = w, bh = 70, d = def();
  cbox(scr, bx, by, bw, bh, [0, 4, 0, 0], 1, C.line, C.panel);
  scr.text('MAKO', bx + 3, by + 2, C.lbl);
  [...ROWS, DECOYS[0]].forEach((cell, i) => {   // the four tubes, then one row for the decoys (their count is the pips)
    const ry = by + 14 + i * 11, st = cell.kind === 'decoy' ? decoyStatus() : rowStatus(c, cell), picked = d.cell === cell.id, n = stockOf(cell.kind);
    if (picked) cbox(scr, bx + 1, ry - 3, bw - 2, 12, [0, 2, 0, 0], 1, C.yel, C.keyHi);
    scr.text(rowLabel(cell), bx + 4, ry, picked ? C.yel : C.white);
    const pill = shortStatus(st), pw = 27, px0 = bx + 41;   // a status box: dark green and bright edge when it can send, dark red when it cannot
    scr.rect(px0, ry - 1, pw, 9, st.bad ? C.fire : '#008751'); scr.box(px0, ry - 1, pw, 9, st.bad ? C.bad : '#3DDC84');
    scr.text(pill, px0 + (pw >> 1), ry, C.white, 'center');
    for (let k = 0; k < MAXR[cell.kind]; k++) bullet(scr, bx + 70 + k * 3, ry - 1, k < n);
    if (cell.kind !== 'decoy') scr.hit(bx + 1, ry - 2, bw - 2, 9, () => tacAct.row(cell.id), false, 'tac.row.' + cell.id);   // decoys need no pick
  });
}

// ---- the TAC keys (pxKeys.js banks). Top: the actions (LAUNCH, DCY, DESTRUCT). Bottom: the view (RNG - and +) ----
// LAUNCH is the guarded switch as a hold key: a tap lifts the cover, then press and hold 3 s. DCY is one key: the first decoy tube that is ready.
function keyRow(scr) {
  const armed = tacAct.destructArmed(), sw = swState(), cell = CELLS.find((t) => t.id === def().cell);
  const launch = { l: 'LAUNCH', v: sw.armed ? 'HOLD 3 S' : cell ? rowLabel(cell) : 'PICK', warn: true, on: sw.armed,
    off: !sw.enabled && !sw.armed, hold: { down: tacAct.swDown, up: tacAct.swUp } };
  const dcy = { l: 'DCY', v: null, fn: () => tacAct.decoyReady(), off: !readyDecoy() };
  const top = [launch, dcy, { l: 'DESTRUCT', v: armed ? 'CONFIRM' : 'MAKO', fn: () => tacAct.destruct(), off: !destructTarget(), on: armed, warn: true }];
  const bottom = [{ l: 'RNG -', fn: () => tacAct.zoom(1) }, { l: 'RNG +', fn: () => tacAct.zoom(-1) }];
  keyBank(scr, [top, bottom], TKY);
}
