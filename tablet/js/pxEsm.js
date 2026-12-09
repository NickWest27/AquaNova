// The ESM page of Alex's Sensors station as a 320 x 240 pixel screen (owner, 2026-12-08: one layout everywhere). The same page as the HD one,
// laid out as the SONAR page is: a track-up scope on the left (x 0-183), the emitters in a list on the right (x 186-319), two banks of keys under them.
//   The scope: four range rings (the outer one bright), a bearing scale, own ship in the middle. Every emitter is a bearing line from the ship out to
//   the rim and a mark (a strong signal near the centre, a weak one near the rim: ESM never gives a range). The named and the picked carry their name.
//   The panel: ESM and the ship, how many emitters and when the last sweep was; the list (a row: mark, name, band and frequency, bearing), or a
//   picked emitter's card in its place (tap it to close).
//   Keys: top (actions) SWEEP, AUTO, TUNE; bottom (view) BAND, LISTEN (what the antennas hear: not a key), DESELECT.
import { sim, clockText } from './sim.js';
import { keyBank } from './pxKeys.js';
import { esmState, esmAct, emitters, picked, sweepAt, closedBands, listening, BANDS, staleness, fade, sweepProgress } from './esmView.js';
import { ESM_BANDS } from './commsModel.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', ringOut: '#36B0BA', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838',
  yel: '#FFE066', teal: '#5CD1D4', green: '#3DDC84', bad: '#E04358', key: '#1D2B53', keyHi: '#263B59', panel: '#12161F', sep: '#2F8EC9' };
const COL = { ship: C.yel, sub: C.yel, base: C.lbl, org: C.lbl, aircraft: C.green, other: C.lbl };
const KIND = { ship: 'SHIP', sub: 'SUBMARINE', base: 'SHORE STATION', org: 'ORGANISATION', aircraft: 'AIRCRAFT', other: 'EMITTER' };
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const BAND_COL = { HF: '#FFB838', VHF: '#59C3F7', UHF: '#3DDC84' };   // a colour for each band (owner, 2026-12-09)
const colOf = (r) => (fade(r) > 0.5 ? C.dim : r.distress ? C.bad : BAND_COL[r.band] || C.lbl);   // dim once the sweep is stale (they fade off the scope)
const ESM_BANDS_L = ['HF', 'VHF', 'UHF'];
const SC = { x: 0, y: 17, w: 184, h: 177 }, PN = { x: 186, y: 17, w: 134, h: 177 }, KY = 196;
const rr = (r, R) => R * (0.12 + 0.88 * Math.max(0, Math.min(1, (46 - r.dB) / 40)));   // signal level to radius

export function drawEsm(scr, { keys = true } = {}) {
  esmAct.tick();
  const list = emitters(), sel = picked(), hd = sim.s.heading;
  const cx = SC.x + (SC.w >> 1), cy = SC.y + (SC.h >> 1) + 1, R = (SC.h >> 1) - 12;
  const at = (brg, k) => { const a = ((brg - hd) * Math.PI) / 180; return { x: cx + Math.sin(a) * k, y: cy - Math.cos(a) * k }; };
  const inS = (x, y) => x >= SC.x && x < SC.x + SC.w && y >= SC.y && y < SC.y + SC.h;
  scr.rect(SC.x, SC.y, SC.w, SC.h, C.bg);
  const circ = (x, y, r, col, dash = 0) => { const n = Math.max(12, Math.ceil(r * 6.3)); for (let i = 0; i < n; i++) { if (dash && i % dash >= dash / 2) continue; const a = (i / n) * 6.2832; scr.px(Math.round(x + Math.sin(a) * r), Math.round(y - Math.cos(a) * r), col); } };
  // ---- rings and the bearing scale ----
  for (let i = 1; i <= 4; i++) circ(cx, cy, (R * i) / 4, i === 4 ? C.ringOut : C.ring, i === 4 ? 0 : 4);
  for (let b = 0; b < 360; b += 10) {
    const a = ((b - hd) * Math.PI) / 180, major = b % 30 === 0, r0 = R - (major ? 4 : 2);
    scr.line(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0, cx + Math.sin(a) * R, cy - Math.cos(a) * R, C.ringOut);
    if (major) { const lx = cx + Math.sin(a) * (R + 7), ly = cy - Math.cos(a) * (R + 7); scr.text(b === 0 ? 'N' : pad3(b), lx, ly - 3, b === 0 ? C.yel : C.lbl, 'center'); }
  }
  // ---- the emitters: a bearing line to the rim, then the mark and its tag ----
  const hits = [], tags = [];
  for (const r of list) {
    const on = esmState.sel === r.id, col = colOf(r), e = at(r.brg, R), p = at(r.brg, rr(r, R));
    const showLine = esmState.lines || on;
    if (showLine) scr.line(cx, cy, e.x, e.y, on ? col : C.dim);
    const d = on ? 3 : 2; scr.rect(p.x - d, p.y - d, 2 * d + 1, 2 * d + 1, col);
    if (on) circ(p.x, p.y, 6, C.yel);
    if (on || r.name) tags.push({ t: `${String(r.name || 'UNIDENTIFIED').toUpperCase()} ${r.dB}DB`, x: p.x, y: p.y, col: on ? C.white : C.txt });
    hits.push({ id: r.id, x: p.x, y: p.y, x1: showLine ? cx : p.x, y1: showLine ? cy : p.y, x2: showLine ? e.x : p.x, y2: showLine ? e.y : p.y });
  }
  // ---- a sweep in progress: an arm turns round the scope (once for a band, once per band for all of them), with a fading trail ----
  { const sp = sweepProgress(), sw = esmState.sweeping;
    if (sp != null && sw) {
      const turns = sw.bands.length, one = sw.bands.length === 1, arm = (sp * turns * 360) % 360, ac = one ? BAND_COL[sw.bands[0]] : C.white, trail = (sw.bands.length === 1 ? 60 : 50);
      const tc = (sw.bands[Math.min(turns - 1, Math.floor(sp * turns))]); const trailCol = BAND_COL[tc] || C.teal;
      for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
        if ((x + y * 2) % 3) continue; const d2 = (x - cx) ** 2 + (y - cy) ** 2; if (d2 > R * R || d2 < 9) continue;
        const b = (((Math.atan2(x - cx, cy - y) * 180) / Math.PI + hd) % 360 + 360) % 360, back = ((arm - b) % 360 + 360) % 360;
        if (back > 0 && back <= trail && (back < 12 || (x + y) % 2 === 0)) scr.px(x, y, back < 25 ? trailCol : C.ring);
      }
      const e = at(arm, R); scr.line(cx, cy, e.x, e.y, ac);
    } }
  // the ship in the middle, heading up: a teal dart
  scr.rect(cx - 1, cy - 4, 3, 9, C.teal); scr.rect(cx - 3, cy + 1, 7, 3, C.teal); scr.rect(cx, cy - 6, 1, 2, C.teal);
  // tags: to the right of the mark, or the left near the right edge; skipped where one would cover another
  const taken = [];
  for (const g of tags) {
    const w = scr.textW(g.t), left = g.x > cx + R * 0.2, x0 = Math.round(left ? g.x - w - 6 : g.x + 6), y0 = Math.round(g.y - 4), b = [x0 - 1, y0 - 1, x0 + w + 1, y0 + 8];
    if (b[0] < SC.x || b[2] > SC.x + SC.w || b[1] < SC.y || b[3] > SC.y + SC.h || taken.some((o) => o[0] < b[2] && b[0] < o[2] && o[1] < b[3] && b[1] < o[3])) continue;
    taken.push(b); scr.rect(b[0], b[1], b[2] - b[0], b[3] - b[1], C.bg); scr.text(g.t, x0, y0, g.col);
  }
  scr.text('HDG UP', SC.x + 2, SC.y + 2, C.lbl); scr.text(`BAND ${esmState.band}`, SC.x + 2, SC.y + 10, C.lbl);
  ESM_BANDS_L.forEach((b, i) => scr.text(b, SC.x + 2 + i * 6 * 4, SC.y + SC.h - 10, BAND_COL[b]));   // which colour is which band
  // a tap on the scope: the nearest mark, or a bearing line it is near; open water closes the card
  scr.hit(SC.x, SC.y, SC.w, SC.h, (x, y) => {
    let best = null, bd = 1e9;
    for (const h of hits) {
      const dI = Math.hypot(x - h.x, y - h.y); if (dI <= 9 && dI < bd) { best = h; bd = dI; }
      const dx = h.x2 - h.x1, dy = h.y2 - h.y1, L = Math.hypot(dx, dy) || 1, t = ((x - h.x1) * dx + (y - h.y1) * dy) / (L * L), dl = Math.hypot(x - (h.x1 + dx * t), y - (h.y1 + dy * t));
      if (L > 1 && t > 0 && t <= 1.02 && dl < 5 && dl + 6 < bd) { best = h; bd = dl + 6; }
    }
    if (best) esmAct.pick(best.id); else esmAct.deselect();
  }, false, 'scope');
  scr.rect(SC.x + SC.w + 1, SC.y, 1, SC.h, C.sep);
  panel(scr, list, sel);
  if (keys) keyRows(scr, sel);
}

function panel(scr, list, sel) {
  const { x, y, w } = PN, X = x + 2, right = x + w - 2, closed = closedBands(), at = sweepAt();
  scr.text('ESM', X, y + 3, C.teal);
  scr.text(closed.length === ESM_BANDS.length ? 'NO ANTENNA' : 'AQUA NOVA', right, y + 3, closed.length === ESM_BANDS.length ? C.bad : C.white, 'right');
  scr.text(`${list.length} EMITTER${list.length === 1 ? '' : 'S'}`, X, y + 14, C.txt);
  const sp = sweepProgress();
  scr.text(sp != null ? `SWP ${Math.round(sp * 100)}%` : at == null ? 'NO SWEEP' : `SWP ${clockText(at).slice(-5)}`, right, y + 14, sp != null ? C.amber : C.dim, 'right');
  scr.rect(x, y + 24, w, 1, C.keyHi);
  const top = y + 27, bottom = y + PN.h - 1;
  if (sel) return card(scr, sel, X, top, w - 4);
  if (!list.length) { scr.text(sp != null ? 'SWEEPING…' : at == null ? 'NO SWEEP YET' : staleness() >= 1 ? 'SWEEP AGAIN' : 'NO EMITTERS', X, top + 4, C.dim); return; }
  let yy = top;
  for (const r of list) {
    if (yy + 18 > bottom) break;
    const col = colOf(r);
    scr.rect(x, yy, w, 18, C.panel); scr.rect(x, yy, 1, 18, col);
    scr.rect(x + 5, yy + 6, 5, 5, col);
    scr.text(scr.fit(String(r.name || 'UNIDENTIFIED').toUpperCase(), w - 16), x + 14, yy + 1, C.white);
    scr.text(`${r.band} ${r.mhz.toFixed(3)}`, x + 14, yy + 9, C.txt);
    scr.text(pad3(r.brg), right, yy + 9, C.yel, 'right');
    scr.hit(x, yy, w, 18, () => esmAct.pick(r.id), false, 'row.' + r.id);
    yy += 19;
  }
}
/** the picked emitter's card: its name, what it is, six values. A tap on it closes it. */
function card(scr, r, X, y, w) {
  scr.text(scr.fit(String(r.name || 'UNIDENTIFIED EMITTER').toUpperCase(), w), X, y, colOf(r));
  scr.text(scr.fit(`${KIND[r.kind] || 'EMITTER'}${r.distress ? ' · DISTRESS' : ''}`, w), X, y + 10, r.distress ? C.bad : C.txt);
  const e = sweepAt(), vals = [['BAND', r.band], ['FREQ MHZ', r.mhz.toFixed(3)], ['BRG', pad3(r.brg)], ['SIGNAL', `${r.dB} DB`], ['RNG', '--'], ['AGE', e == null ? '--' : `${Math.max(0, Math.round((sim.s.clock - e) / 60))} MIN`]];
  vals.forEach(([k, v], i) => { const cx = X + (i % 2) * (w >> 1), cy = y + 23 + Math.floor(i / 2) * 18; scr.text(k, cx, cy, C.dim); scr.text(scr.fit(String(v), (w >> 1) - 4), cx, cy + 8, C.yel); });
  scr.hit(PN.x, y, PN.w, PN.y + PN.h - y, () => esmAct.deselect(), false, 'esm.card');
}

// ---- the keys: two banks of five (pxKeys.js). Top, the actions: SWEEP, AUTO, TUNE. Bottom, the view: BAND, LISTEN (information), DESELECT. ----
function keyRows(scr, sel) {
  const closed = closedBands(), hear = listening();
  keyBank(scr, [
    [{ l: 'SWEEP', v: 'NOW', fn: () => esmAct.sweep() }, { l: 'AUTO', v: esmState.auto ? 'ON' : 'OFF', fn: () => esmAct.auto(), on: esmState.auto }, { l: 'TUNE', v: 'RADIO', fn: () => esmAct.tune(), off: !sel }],
    [{ l: 'BAND', v: esmState.band === 'ALL' ? 'ALL' : esmState.band, fn: () => esmAct.band() }, { l: 'LISTEN', v: closed.length ? hear.join(' ') || 'NONE' : 'ALL', fn: () => {}, off: true }, { l: 'DESELECT', fn: () => esmAct.deselect(), off: !sel }, { l: 'LINES', v: esmState.lines ? 'ON' : 'OFF', fn: () => esmAct.lines(), on: esmState.lines }],
  ], KY);
}
