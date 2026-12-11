// The Main display's SNR page as a native 320 x 240 pixel screen (Display > Consoles: Retro; owner, 2026-12-07). The same page as the HD one
// (sonarView.js), reskinned: what the controls do is shared with it (snrAct), so the two never differ.
//   y 17-193, x 0-183: the scope, track up, centred on the Source (the ship or an AURA), four range rings and a bearing scale. Every contact is a
//     bearing line from the listener that hears it: from the Source, or from another AURA's place (the other listeners' lines, owner 2026-12-06).
//     With a fix its mark (pxMarks.js: shape = what, colour = whose) sits at its place; without one a ? sits where the line meets the outer ring.
//   x 186-319: the sonar's state, then the contacts by range (a row: mark, track number and name, bearing and range); a picked contact's card in
//     their place; LOG shows the track log instead.
//   y 196-239: two banks of five keys (pxKeys.js). Top, the actions: MODE, BEAM, LISTEN, ID SCAN, SEND AURA. Bottom, the view: MAP, SOURCE, DESELECT, RNG.
//     Bottom: ID SCAN, SEND AURA, DESELECT, RNG -, RNG +.
// Taps: a mark or near a line picks the contact (with a focused beam it also turns the beam onto it); an AURA's diamond makes it the Source;
// with a focused beam, a tap on open water aims the beam there.
import { keyBank } from './pxKeys.js';
import { sim, toward, sonarMode, BEAM_HALF, LISTEN_DPS, MAP_SWEEP_NM, AURA_CODES, clockText } from './sim.js';
import { sources, source, setSource, sonarContacts, selected, snr, canScan, canInvestigate, trackLog, markContact, linkTracks, splitTrack } from './sonar.js';
import { snrAct, snrRange } from './sonarView.js';
import { surveying, surveySite, passiveRunning } from './survey.js';
import { drawCoast } from './pxCoast.js';
import { cbox } from './pxTac.js';
import { AFF, markShape, diamond, tri, ownShip, recordLook } from './pxMarks.js';
import { tone, strengthOf, fadeAlpha, auraAim, lateData } from './pxTrace.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', ringOut: '#36B0BA', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838',
  yel: '#FFE066', teal: '#5CD1D4', line: '#637387', lost: '#424E63', aura: '#008751', grey: '#A1B1C4', bad: '#E04358', key: '#1D2B53', keyHi: '#263B59',
  ink: '#071324', on: '#5CD1D4', panel: '#12161F', sep: '#2F8EC9' };
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const ageText = (s) => (s < 90 ? `${Math.round(s)} S` : `${Math.floor(s / 60)} MIN`);
const KIND = { surface: 'ship', sub: 'sub', installation: 'port' };
const SC0 = { x: 0, y: 17, w: 184, h: 177 };
export const SC = SC0, PN = { x: 186, y: 17, w: 134, h: 177 }, KY = 196;
const ui = { row: null, log: false, lines: true, link: null };   // lines: the bearing lines on the scope (a small switch on it; the picked contact's line always shows)   // which key row shows (null, 'mode', 'map', 'src'); the track log in the side panel

export function drawSnr(scr, { keys = true, extra = 0 } = {}) {   // keys: false on the bridge's screens (the desk pads are the controls); extra: width added to the scope on a wider screen
  const SC = { ...SC0, w: SC0.w + extra };
  const src = source(), cons = sonarContacts(src.id), st = snr(), E = snrAct.ear(src.id), range = snrRange();
  const cx = SC.x + (SC.w >> 1), cy = SC.y + (SC.h >> 1) + 1, R = (SC.h >> 1) - 12, hd = src.heading || 0;
  const at = (brg, nm) => { const a = ((brg - hd) * Math.PI) / 180, k = (nm / range) * R; return { x: cx + Math.sin(a) * k, y: cy - Math.cos(a) * k }; };
  const inS = (x, y) => x >= SC.x && x < SC.x + SC.w && y >= SC.y && y < SC.y + SC.h;
  const angOf = (x, y) => (((Math.atan2(x - cx, cy - y) * 180) / Math.PI + hd) % 360 + 360) % 360;   // the bearing of a screen point from the centre
  cbox(scr, SC.x, SC.y, SC.w, SC.h, [14, 14, 14, 14], 2, '#2F8EC9', C.bg);   // the same octagon frame as the TAC plot (owner, 2026-12-09)
  drawCoast(scr, { lat: src.lat, lon: src.lon, hd, cx, cy, ppn: R / range, ext: R, ok: (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= R * R });   // and the land, as on TAC

  // ---- the beam wedge (focused or directed), the listen sweep's swept sector: sparse dots so lines and marks stay clear ----
  const inArc = (b, a0, a1) => ((b - a0 + 360) % 360) <= ((a1 - a0 + 360) % 360);
  const fillSector = (a0, a1, col, step) => { for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) { if ((x + y * 2) % step) continue; const d2 = (x - cx) ** 2 + (y - cy) ** 2; if (d2 > R * R || d2 < 9) continue; if (inArc(angOf(x, y), a0, a1)) scr.px(x, y, col); } };
  const ray = (brg, col, r0 = 0) => { const p0 = at(brg, (r0 / R) * range), p1 = at(brg, range); scr.line(p0.x, p0.y, p1.x, p1.y, col); };
  if (E.sonar && E.beam != null) {
    fillSector(E.beam - BEAM_HALF, E.beam + BEAM_HALF, E.sonarActive ? '#1C7082' : '#145466', 3);
    const ec = E.sonarActive ? C.lbl : C.teal; ray(E.beam - BEAM_HALF, ec); ray(E.beam + BEAM_HALF, ec);
  }
  if (E.listen) { const az = Math.min(360, (sim.s.clock - E.listen.t0) * LISTEN_DPS); if (az > 2) fillSector(hd, hd + az, '#0E3B4A', 4); ray(hd + az, C.teal); }

  // ---- range rings (labelled) and the bearing scale ----
  const circ = (r, col, dash = 0) => { const n = Math.max(24, Math.ceil(r * 6.3)); for (let i = 0; i < n; i++) { if (dash && i % dash >= dash / 2) continue; const a = (i / n) * 6.2832; scr.px(Math.round(cx + Math.sin(a) * r), Math.round(cy - Math.cos(a) * r), col); } };
  for (let i = 1; i <= 4; i++) circ((R * i) / 4, i === 4 ? C.ringOut : C.ring, i === 4 ? 0 : 6);
  for (let i = 1; i < 4; i++) { const t = `${+((range * i) / 4).toFixed(2)}`; scr.text(t, cx + 2, cy - (R * i) / 4 + 2, C.dim); }
  for (let b = 0; b < 360; b += 10) {
    const a = ((b - hd) * Math.PI) / 180, major = b % 30 === 0, r0 = R - (major ? 4 : 2);
    scr.line(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0, cx + Math.sin(a) * R, cy - Math.cos(a) * R, C.ringOut);
    if (major) { const lx = cx + Math.sin(a) * (R + 7), ly = cy - Math.cos(a) * (R + 7), t = b === 0 ? 'N' : pad3(b); scr.text(t, lx, ly - 3, b === 0 ? C.yel : C.lbl, 'center'); }
  }

  // ---- the ping's ripple (active), the full map sweep's pulse ----
  const rip = sim.rippleNm(E);
  if (rip != null && rip < range * 1.6 && rip <= range) { const rr = (rip / range) * R; if (E.beam == null) circ(rr, C.lbl); else { const n = Math.max(12, Math.ceil(rr * 1.2)); for (let i = 0; i <= n; i++) { const b = E.beam - BEAM_HALF + (2 * BEAM_HALF * i) / n, p = at(b, rip); scr.px(Math.round(p.x), Math.round(p.y), C.lbl); } } }
  const sw = st.sweep; if (sw && sw.src === src.id) { const rr = Math.min(R, (((Math.min(360, sw.az) / 360) * MAP_SWEEP_NM) / range) * R); if (rr > 1) circ(rr, C.yel); }

  // ---- contacts: the bearing line, then the mark and its tag ----
  const hits = [], tags = [];
  for (const c of cons) {
    let o = { x: cx, y: cy }; if (c.remote) { const t = toward(src, c.from); o = at(t.brg, t.nm); }
    const ra = ((c.bearing - hd) * Math.PI) / 180, dx = Math.sin(ra), dy = -Math.cos(ra), ox = o.x - cx, oy = o.y - cy, bq = ox * dx + oy * dy, disc = bq * bq - (ox * ox + oy * oy - R * R);
    const tt = disc < 0 ? -1 : -bq + Math.sqrt(disc), picked = st.sel === c.id;
    if (!c.pos && tt <= 0) continue;   // heard by a listener off the scope, pointing away: nothing to draw at this range
    const edge = c.pos || tt > 0 ? { x: o.x + dx * Math.max(tt, 0), y: o.y + dy * Math.max(tt, 0) } : o;
    // the bearing line fades (owner, B-011): as bright as the contact is strong while it is heard, then it dies away; a line another AURA hears is in the AURAs' teal
    const lc = tone(fadeAlpha(strengthOf(c), c.lost ? sim.s.clock - c.last : 0), picked ? 'hot' : c.remote ? 'teal' : 'grey');
    if (lc && (ui.lines || picked)) scr.line(o.x, o.y, edge.x, edge.y, lc, (j, x, y) => (inS(x, y) && (!c.lost || j % 4 < 2) ? lc : null));
    const inside = c.pos && c.range <= range, p = c.pos ? at(c.bearing, inside ? c.range : range) : edge;
    if (!inS(p.x, p.y)) continue;
    const lk = recordLook(c, lateData(c) || (c.pos && !inside));   // the one look every page uses
    markShape(scr, p.x, p.y, lk.kind, lk.col, lk.faint);
    if (picked) { const n = 40; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; scr.px(Math.round(p.x + Math.sin(a) * 7), Math.round(p.y - Math.cos(a) * 7), C.yel); } }
    tags.push({ t: c.desig || '?',   // the track number alone (owner, 2026-12-09: range and bearing next to every mark were clutter; the list has them)
       x: p.x, y: p.y, col: c.lost ? C.dim : c.pos ? C.white : C.yel });
    hits.push({ id: c.id, x: p.x, y: p.y, x1: o.x, y1: o.y, x2: edge.x, y2: edge.y });
  }
  // ---- the AURAs out (not the Source): a diamond with its code; a tap makes it the Source ----
  for (const w of sim.s.auras || []) {
    if (w.dead || String(w.n) === String(src.id)) continue;
    const seen = sim.auraSeen(w), t = toward(src, seen); if (t.nm > range) continue;
    const p = at(t.brg, t.nm), lost = !seen.known, col = lost ? C.grey : w.mode === 'task' || w.mode === 'trail' ? C.amber : C.aura;
    const aim = auraAim(w); if (aim && !lost) { const a2 = ((aim.brg - hd) * Math.PI) / 180, L = Math.max(6, (aim.nm / range) * R), ex = p.x + Math.sin(a2) * L, ey = p.y - Math.cos(a2) * L;   // what it is doing: a heading line as long as its next 5 minutes (B-009)
      scr.line(p.x, p.y, ex, ey, col, (j, x, y) => (inS(x, y) ? col : null)); for (const sd of [-0.5, 0.5]) scr.line(ex, ey, ex - Math.sin(a2 + sd) * 3, ey + Math.cos(a2 + sd) * 3, col, (j, x, y) => (inS(x, y) ? col : null)); }
    diamond(scr, p.x, p.y, 3, col, inS); tags.push({ t: (AURA_CODES[w.n - 1] || 'A' + w.n) + (lost ? '?' : ''), x: p.x, y: p.y, col: lost ? C.grey : C.aura });
    hits.push({ aura: w.n, x: p.x, y: p.y, x1: p.x, y1: p.y, x2: p.x, y2: p.y });
  }
  // ---- the listener in the middle: the ship's dart, or the Source AURA's diamond and name (the ship then where she is) ----
  const dart = (x, y, a) => ownShip(scr, x, y, a, inS);
  if (src.id === 'ship') dart(cx, cy, 0, C.teal);
  else {
    diamond(scr, cx, cy, 4, C.aura, inS); scr.text(String(src.name || '').toUpperCase().slice(0, 10), cx, cy + 7, C.aura, 'center');
    hits.push({ aura: src.id, x: cx, y: cy, x1: cx, y1: cy, x2: cx, y2: cy });   // tap the Source AURA again: back to the ship (owner, 2026-12-09)
    const t = toward(src, sim.s); if (t.nm <= range) { const p = at(t.brg, t.nm); dart(p.x, p.y, ((sim.s.heading - hd) * Math.PI) / 180, C.teal); tags.push({ t: 'AQUA NOVA', x: p.x, y: p.y, col: C.teal }); hits.push({ ship: true, x: p.x, y: p.y, x1: p.x, y1: p.y, x2: p.x, y2: p.y }); }   // tap the ship's mark: she is the Source
  }
  // tags: to the right of the mark, or the left near the right edge; skipped where one would cover another
  const taken = [];
  for (const g of tags) {
    const w = scr.textW(g.t), left = g.x > cx + R * 0.4, x0 = Math.round(left ? g.x - w - 6 : g.x + 6), y0 = Math.round(g.y - 4), b = [x0 - 1, y0 - 1, x0 + w + 1, y0 + 8];
    if (b[0] < SC.x || b[2] > SC.x + SC.w || b[1] < SC.y || b[3] > SC.y + SC.h || taken.some((o) => o[0] < b[2] && b[0] < o[2] && o[1] < b[3] && b[1] < o[3])) continue;
    taken.push(b); scr.rect(b[0], b[1], b[2] - b[0], b[3] - b[1], C.bg); scr.text(g.t, x0, y0, g.col);
  }
  scr.text('HDG UP', SC.x + 2, SC.y + 2, C.lbl); scr.text(`${range} NM`, SC.x + SC.w - 2, SC.y + 2, C.yel, 'right');

  // a tap on the scope: the nearest mark, or a line it is near; with a focused beam, open water aims it
  scr.hit(SC.x, SC.y, SC.w, SC.h, (x, y) => {
    let best = null, bd = 1e9;
    for (const h of hits) {
      const dI = Math.hypot(x - h.x, y - h.y); if (dI <= 9 && dI < bd) { best = h; bd = dI; }
      const dx = h.x2 - h.x1, dy = h.y2 - h.y1, L = Math.hypot(dx, dy) || 1, t = ((x - h.x1) * dx + (y - h.y1) * dy) / (L * L), dl = Math.hypot(x - (h.x1 + dx * t), y - (h.y1 + dy * t));
      if (L > 1 && t > 0 && t <= 1.02 && dl < 5 && dl + 6 < bd) { best = h; bd = dl + 6; }
    }
    if (best && best.ship) { setSource('ship'); sim.touch(); return; }
    if (best && best.aura) { setSource(String(best.aura) === String(src.id) ? 'ship' : best.aura); sim.touch(); return; }
    if (!best && E.sonar && E.beam != null) { snrAct.aim(angOf(x, y)); return; }
    if (best) snrAct.pick(best.id); else if (st.sel) snrAct.deselect();
  }, false, 'scope');

  { const lw = scr.textW('LINES OFF') + 6, lx = SC.x + 17, ly = SC.y + SC.h - 18;   // the bearing lines on or off
    scr.rect(lx, ly, lw, 15, ui.lines ? C.on : C.key); scr.text(ui.lines ? 'LINES ON' : 'LINES OFF', lx + (lw >> 1), ly + 4, ui.lines ? C.ink : C.txt, 'center');
    scr.hit(lx, ly, lw, 15, () => { ui.lines = !ui.lines; sim.touch(); }, false, 'snr.lines'); }
  scr.rect(SC.x + SC.w + 1, SC.y, 1, SC.h, C.sep);
  if (extra) { scr.g.save(); scr.g.translate(extra, 0); }
  panel(scr, src, cons, st, E);
  if (extra) scr.g.restore();
  if (keys) keyRows(scr, src, st, E);
}

// ---- the side panel: the sonar's state, then the list, a picked contact's card, or the track log ----
function panel(scr, src, cons, st, E) {
  const { x, y, w } = PN, m = sonarMode(E), X = x + 2, right = x + w - 2;
  const mode = { off: 'SONAR OFF', passive: 'PASSIVE', active: 'ACTIVE' }[m];
  scr.text(mode, X, y + 3, m === 'active' ? C.amber : m === 'off' ? C.dim : C.teal);
  scr.text(scr.fit(String(src.name || '').toUpperCase() + (src.ok ? '' : ' NO LINK'), w - scr.textW(mode) - 10), right, y + 3, src.ok ? C.white : C.bad, 'right');
  const live = cons.filter((c) => !c.lost).length, sw = st.sweep;
  const stat = sw ? `PULSE ${((Math.min(360, sw.az) / 360) * MAP_SWEEP_NM).toFixed(1)} NM` : st.scan ? `SCANNING ${Math.max(0, Math.ceil(st.scan.until - sim.s.clock))} S` : `${live} CONTACT${live === 1 ? '' : 'S'}${cons.length > live ? ` ${cons.length - live} OLD` : ''}`;
  scr.text(stat, X, y + 17, sw || st.scan ? C.yel : C.txt);
  // LOG: the track log in place of the list
  const lw = 30, lx = right - lw; scr.rect(lx, y + 12, lw, 16, ui.log ? C.on : C.key); scr.rect(lx, y + 12, lw, 1, ui.log ? C.yel : C.keyHi);
  scr.text('LOG', lx + (lw >> 1), y + 16, ui.log ? C.ink : C.white, 'center'); scr.hit(lx, y + 12, lw, 16, () => { ui.log = !ui.log; }, false, 'snr.log');
  scr.rect(x, y + 30, w, 1, C.keyHi);
  const top = y + 33, bottom = y + PN.h - 1, sel = selected();
  if (sel && ui.link === sel.id) return linkPicker(scr, sel, X, top, w - 4, x, w);
  if (ui.link) ui.link = null;
  if (sel) return card(scr, sel, X, top, w - 4, x, w);
  if (ui.log) {
    const L = trackLog(); if (!L.length) { scr.text('NO TRACKS YET', X, top + 4, C.dim); return; }
    let yy = top;
    for (const r of L) {
      if (yy + 18 > bottom) break;
      const heard = sim.s.clock - r.last < 5;
      scr.text(scr.fit(`${r.d} ${String(r.name).toUpperCase()}`, w - 4), X, yy + 1, heard ? C.white : C.txt);
      scr.text(scr.fit(`${heard ? 'NOW' : clockText(r.last).replace(/^Day \d+ /, '')} ${pad3(r.brg)} ${r.fix ? 'FIX' : r.tma ? 'TMA ' + r.tma + '%' : 'BRG ONLY'}`, w - 4), X, yy + 9, C.dim);
      yy += 19;
    }
    return;
  }
  if (!cons.length) { scr.text('NO CONTACTS', X, top + 4, C.dim); return; }
  let yy = top;
  for (const c of cons) {
    if (yy + 18 > bottom) break;
    const lk = recordLook(c), col = lk.col, rg = c.range != null ? (c.pos && c.pos.tma ? '~' : '') + c.range.toFixed(1) : ageText(c.age);
    scr.rect(x, yy, w, 18, C.panel); scr.rect(x, yy, 1, 18, col);
    markShape(scr, x + 7, yy + 9, lk.kind, lk.col, lk.faint);
    scr.text(scr.fit(`${c.desig ? c.desig + ' ' : ''}${(c.pos ? c.name : 'UNKNOWN').toUpperCase()}`, w - 16), x + 14, yy + 1, c.lost ? C.dim : C.white);
    scr.text(`${pad3(c.bearing)}${c.lost ? ' LOST' : c.remote ? ' ' + String(c.byName || '').toUpperCase().slice(0, 6) : ''}`, x + 14, yy + 9, c.lost ? C.dim : C.txt);
    scr.text(rg, right, yy + 9, c.pos ? C.yel : C.dim, 'right');
    scr.hit(x, yy, w, 18, () => snrAct.pick(c.id), false, 'row.' + c.id);
    yy += 19;
  }
}
/** The picked contact's card: name, kind and side, six values, notes. A tap on it closes it (as on the HD page). */
function card(scr, c, X, y, w, bx, bw) {
  const col = recordLook(c).col;
  scr.text(scr.fit(`${c.desig ? c.desig + ' ' : ''}${String(c.name).toUpperCase()}`, w), X, y, col);
  const tag = c.lost ? `STALE ${Math.round(sim.s.clock - c.last)} S` : c.scanned ? 'SCANNED' : '';
  const rec = c.rec || {}, prob = rec.probable ? `PROBABLE: ${String(rec.probable.text).replace(/^Probable:\s*/i, '').toUpperCase()}` : rec.nature ? 'NATURAL SOUND' : '';   // a lost contact is a stale mark: how old
  scr.text(scr.fit([c.type, tag].filter(Boolean).join(' ').toUpperCase(), w), X, y + 10, C.txt);   // the side is the name's colour
  const vals = [['BRG', pad3(c.bearing)], ['RNG', c.range == null ? 'NO FIX' : (c.pos && c.pos.tma ? '~' : '') + c.range.toFixed(1)], ['SPD', String(c.speed ?? '-')], ['DEP', String(c.depth ?? '-')], ['CRS', c.course == null ? '-' : pad3(c.course)], ['AGE', ageText(c.age)]];
  vals.forEach(([k, v], i) => { const cx = X + (i % 2) * (w >> 1), cy = y + 23 + Math.floor(i / 2) * 18; scr.text(k, cx, cy, C.dim); scr.text(scr.fit(String(v).toUpperCase(), (w >> 1) - 4), cx, cy + 8, C.yel); });
  const notes = [...(c.lost && c.why ? [c.why] : []), ...viaAuras(c.rec), ...(prob ? [prob] : []), ...(c.notes || []), ...(c.rec && c.rec.mismatch ? ['AIS DOES NOT MATCH HER SCREW'] : []), ...(c.rec && c.rec.active ? ['ECHO RANGED'] : []), c.inv && c.inv.length ? `${c.inv.join(', ')} investigating` : c.remote ? `Heard by ${c.byName}` : ''].filter(Boolean).join(' ').toUpperCase();
  let yy = y + 79; const words = notes.split(/\s+/); let ln = '';
  for (const wd of words) { const t = ln ? ln + ' ' + wd : wd; if (scr.textW(t) > w) { if (yy > PN.y + PN.h - 26) break; scr.text(ln, X, yy, C.white); yy += 9; ln = wd; } else ln = t; }
  if (ln && yy <= PN.y + PN.h - 26) scr.text(ln, X, yy, C.white);
  cardButtons(scr, c, bx, bw);
  scr.hit(PN.x, y, PN.w, PN.y + PN.h - y - 17, () => snrAct.deselect(), false, 'snr.card');
}

/** who holds each source, when it is an AURA and not the ship: "AIS VIA AURA 2" (an AURA at the surface hears AIS and ESM a short way; T-20) */
export function viaAuras(rec) {
  const by = (rec && rec.srcBy) || {}, out = [];
  for (const [k, label] of [['A', 'AIS'], ['E', 'ESM'], ['C', 'CAMERA'], ['V', 'SIGHT']]) { const n = (by[k] || []).filter((x) => x !== 'ship'); if (n.length) out.push(`${label} VIA AURA ${n.join(', ')}`); }
  return out;
}
/** MARK (the player's own label: hostile, friendly, clear), LINK ("same ship as S3") and SPLIT: three touch keys along the foot of the card (owner, 2026-12-10, T-13) */
function cardButtons(scr, c, x, w) {
  if (c.kind !== 'ship' || (c.rec && c.rec.nature)) return;
  const y = PN.y + PN.h - 16, bw = Math.floor((w - 4) / 3), side = c.mark && c.mark.side;
  const btn = (i, label, on, fn, id) => { const bx = x + i * (bw + 2); scr.rect(bx, y, bw, 15, on ? C.on : C.key); scr.rect(bx, y, bw, 1, on ? C.yel : C.keyHi); scr.text(label, bx + (bw >> 1), y + 4, on ? C.ink : C.white, 'center'); scr.hit(bx, y, bw, 15, fn, false, id); };
  btn(0, side === 'hostile' ? 'HOST' : side === 'friendly' ? 'FRND' : 'MARK', !!side, () => markContact(c.id, side === 'hostile' ? 'friendly' : side === 'friendly' ? null : 'hostile'), 'snr.mark');
  btn(1, 'LINK', false, () => { ui.link = c.id; }, 'snr.link');
  btn(2, 'SPLIT', false, () => { splitTrack(c.id); }, 'snr.split');
}
/** LINK: pick the older track this one is the same ship as (the tracks nothing holds now), a row each */
function linkPicker(scr, c, X, y, w, x, bw) {
  scr.text('SAME SHIP AS...', X, y + 1, C.yel);
  const free = trackLog().filter((r) => r.id !== c.id && sim.s.clock - r.last >= 5 && r.d !== c.desig).slice(0, 7);
  if (!free.length) scr.text('NO OLDER TRACKS', X, y + 14, C.dim);
  free.forEach((r, i) => { const yy = y + 12 + i * 16; scr.rect(x, yy, bw, 15, C.key); scr.rect(x, yy, bw, 1, C.keyHi); scr.text(scr.fit(`${r.d} ${String(r.name || '').toUpperCase()}`, bw - 4), x + 3, yy + 4, C.white); scr.hit(x, yy, bw, 15, () => { linkTracks(c.id, 'S' + String(r.d).slice(1)); ui.link = null; }, false, 'snr.link.' + r.d); });
  scr.rect(x, PN.y + PN.h - 16, bw, 15, C.key); scr.text('BACK', x + (bw >> 1), PN.y + PN.h - 12, C.white, 'center'); scr.hit(x, PN.y + PN.h - 16, bw, 15, () => { ui.link = null; }, false, 'snr.link.back');
}


// ---- the keys: two banks of five (pxKeys.js). Top: the actions (MODE, BEAM, LISTEN, ID SCAN, SEND AURA). Bottom: the view (MAP, SOURCE, DESELECT, RNG).
// MODE's choices take the top row; MAP's and SOURCE's take the bottom row, where their keys are. ----
function keyRows(scr, src, st, E) {
  const s = sim.s, m = sonarMode(E), sel = selected(), ship = src.id === 'ship';
  const k = (l, v, fn, on, off) => ({ l, v, fn, on, off, warn: l === 'MODE' && v === 'ACTIVE' });
  const back = k('BACK', null, () => { ui.row = null; });
  let top = [k('MODE', { off: 'OFF', passive: 'PASSIVE', active: 'ACTIVE' }[m], () => { ui.row = 'mode'; }, m === 'active'),
    k('BEAM', E.beam == null ? '360' : pad3(E.beam), () => snrAct.beam(), E.sonar && E.beam != null, !E.sonar),
    k('LISTEN', E.listen ? 'SWEEP' : 'OFF', () => snrAct.listen(), !!E.listen, !E.sonar || E.sonarActive),
    k('ID SCAN', null, () => snrAct.scan(), !!st.scan, !canScan()),
    k(sel && sel.inv.length ? 'RECALL' : 'SEND AURA', null, () => snrAct.invest(), !!(sel && sel.inv.length), !canInvestigate())];
  let bottom = [k('MAP', st.sweep ? 'SWEEP' : s.mapping === false || !s.sonar ? 'OFF' : 'ON', () => { ui.row = 'map'; }, !!st.sweep),
    k('SOURCE', ship ? 'SHIP' : String(src.name || '').toUpperCase().slice(0, 9), () => { ui.row = 'src'; }),
    k('DESELECT', null, () => snrAct.deselect(), false, !sel),
    k('RNG -', null, () => snrAct.zoom(1)), k('RNG +', null, () => snrAct.zoom(-1))];
  if (ui.row === 'mode') top = [k('OFF', null, () => { snrAct.setMode('off'); ui.row = null; }, m === 'off'), k('PASSIVE', null, () => { snrAct.setMode('passive'); ui.row = null; }, m === 'passive'),
    k('ACTIVE', null, () => { snrAct.setMode('active'); ui.row = null; }, m === 'active'), back];
  else if (ui.row === 'map') {
    const sv = surveying();
    bottom = [k('MAPPING', s.mapping !== false && s.sonar ? 'ON' : 'OFF', () => snrAct.mapping(), s.mapping !== false && s.sonar, !s.sonar || !ship),
      k('MAP SWEEP', st.sweep ? 'STOP' : null, () => snrAct.sweep(), !!st.sweep, (!src.ok || (ship && !s.sonar)) && !st.sweep),
      ...(snrAct.atSite() ? [k('SITE SCAN', passiveRunning() ? `${Math.max(1, Math.ceil((passiveRunning().end - s.clock) / 60))} MIN` : null, () => snrAct.siteScan(), !!passiveRunning())] : []),
      ...(sv || surveySite() ? [k('SURVEY', sv ? `${Math.max(1, Math.ceil((sv.end - s.clock) / 60))} MIN` : null, () => snrAct.survey(), !!sv)] : []), back];
  } else if (ui.row === 'src') bottom = sources().slice(0, 5).map((x) => k(String(x.name).toUpperCase().slice(0, 9), x.ok ? null : 'NO LINK', () => { setSource(x.id); ui.row = null; sim.touch(); }, x.id === (st.src || 'ship'), !x.ok));
  keyBank(scr, [top, bottom], KY);
}
