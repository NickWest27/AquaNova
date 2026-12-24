// The Comms console on the 320 x 240 grid (owner, 2026-12-08: one layout, two looks): LINKS, CONTROLS, CONTACTS and MAIL, the tabs drawn by pxMain.js.
// What each page says and does is in commsView.js; the two banks of keys are drawn by pxKeys.js (top: what you do, bottom: what you see).
// A letter fills the MAIL page; the transfer bar runs across the foot of every page while a report or a message is on the link.
import { sim } from './sim.js';
import { clockText } from './sim.js';
import { senderImage, radioImage, drawSender } from './senderPicture.js';
import { cm, LINKS, ANTS, linkState, DIAL, hailed, bandOpen, onCommon } from './commsModel.js';
import { keyBank } from './pxKeys.js';
import { fillPoly, chamfer, frame } from './pxFrame.js';
import { xferInfo, transferring } from './transfer.js';
import { canTransmit } from './commsModel.js';
import * as V from './commsView.js';
import { listening } from './esmView.js';
import { scrollBar } from './pxScroll.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', ringOut: '#36B0BA', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', yel: '#FFE066',
  ok: '#5CD1D4', bad: '#E04358', ink: '#071324', panel: '#12161F', line: '#2F8EC9', key: '#1D2B53', keyHi: '#263B59', green: '#3DDC84', mark: '#E8B894' };
export const KY = 196;   // the keys' top row, as the other pages
const tone = (t) => (t === 'ok' ? C.ok : t === 'warn' ? C.amber : C.bad);
/** an outlined panel with its title cut into the top edge */
function panel(scr, x, y, w, h, title, col = C.ring, tcol = C.lbl) {
  frame(scr, chamfer(x, y, w, h, [4, 4, 4, 4]), 1, col, C.bg);   // chamfered borders, as every console (owner, 2026-12-08)
  if (title) { const tw = scr.textW(title) + 4; scr.rect(x + 6, y, tw, 1, C.bg); scr.text(title, x + 8, y - 3, tcol); }
}
const lines = (scr, text, x, y, cols, col, max = 9, pitch = 8) => V.wrap(text, cols).slice(0, max).forEach((t, i) => scr.text(t, x, y + i * pitch, col));
const kv = (scr, k, v, x, y, w, kc = C.dim, vc = C.white) => { scr.text(k, x, y, kc); scr.text(scr.fit(v, Math.max(0, w - k.length * 6 - 6)), x + w, y, vc, 'right'); };

// ---- the map and the spectrum (the LINKS page) ----
const LAND = [
  [[-168, 66], [-141, 70], [-110, 73], [-95, 72], [-80, 73], [-62, 66], [-55, 52], [-66, 45], [-70, 41], [-76, 35], [-81, 25], [-97, 26], [-97, 19], [-87, 21], [-83, 10], [-78, 8], [-90, 14], [-105, 20], [-117, 32], [-124, 40], [-125, 49], [-140, 59], [-152, 60], [-165, 55]],
  [[-73, 78], [-20, 82], [-20, 70], [-43, 60], [-55, 68]],
  [[-78, 8], [-60, 10], [-50, 0], [-35, -6], [-40, -22], [-58, -38], [-66, -55], [-74, -50], [-72, -30], [-81, -5]],
  [[-10, 36], [-9, 43], [0, 50], [10, 55], [25, 70], [60, 70], [100, 78], [140, 72], [180, 68], [170, 60], [140, 52], [142, 40], [122, 30], [110, 20], [105, 10], [98, 16], [80, 8], [72, 20], [57, 25], [50, 12], [35, 30], [28, 36], [10, 38]],
  [[-17, 21], [-10, 35], [10, 37], [32, 31], [43, 12], [51, 11], [40, -15], [32, -28], [20, -35], [12, -18], [9, 4], [-8, 5], [-17, 14]],
  [[114, -22], [130, -12], [142, -11], [153, -27], [146, -39], [130, -32], [115, -34]],
  [[-180, -72], [180, -72], [180, -90], [-180, -90]],
];
function worldMap(scr, x, y, w, h, st) {
  const s = sim.s, mx = (lon) => x + ((lon + 180) / 360) * w, my = (lat) => y + ((90 - lat) / 180) * h;
  scr.rect(x, y, w, h, C.ink);
  for (let lo = -150; lo <= 150; lo += 30) scr.rect(Math.round(mx(lo)), y, 1, h, '#1D2B53');
  for (let la = -60; la <= 60; la += 30) scr.rect(x, Math.round(my(la)), w, 1, '#1D2B53');
  for (const poly of LAND) fillPoly(scr, poly.map(([lo, la]) => [mx(lo), my(la)]), C.line);
  const sel = V.ui.link, cur = st[sel - 1], t = cur.tgt, me = [mx(s.lon), my(s.lat)];
  scr.line(me[0], me[1], mx(t.lon), my(t.lat), cur.up ? C.yel : C.amber, (j) => (j % 4 < 2 ? (cur.up ? C.yel : C.amber) : null));
  for (const L of LINKS) { const p = L.relay || L.station, on = L.n === sel; scr.rect(Math.round(mx(p.lon)) - 1, Math.round(my(p.lat)) - 1, 3, 3, on ? C.yel : '#C98E68'); }
  scr.rect(Math.round(me[0]) - 1, Math.round(me[1]) - 1, 3, 3, C.ok);
}
function spectrum(scr, x, y, w, h, sts) {   // a grid of cells, columns rising and falling (the concept art's SCANNING block)
  const N = 18, R = 4, cw = Math.floor(w / N), ch = Math.floor(h / R), t = Date.now() / 420, live = sts[V.ui.link - 1], chan = Math.min(N - 3, 1 + (V.ui.link - 1) * 5);
  for (let i = 0; i < N; i++) {
    const lit = i >= chan && i < chan + 3, base = 0.12 + 0.18 * Math.abs(Math.sin(i * 1.7 + t * 0.9)) + 0.1 * Math.abs(Math.sin(i * 0.6 - t));
    const lvl = lit ? (live.up ? 0.55 + 0.4 * Math.abs(Math.sin(t * 2 + i)) : 0.15 + 0.1 * Math.abs(Math.sin(t * 2 + i))) : base, rows = Math.max(1, Math.round(lvl * R));
    for (let r = 0; r < R; r++) scr.rect(x + i * cw, y + (R - 1 - r) * ch, cw - 1, ch - 1, r < rows ? (lit ? (live.up ? C.yel : C.amber) : C.line) : '#1D2B53');
  }
}

// ---- LINKS ----
function pageLinks(scr) {
  const d = V.linkData(), sts = LINKS.map((L) => linkState(L, sim.s));
  // the four link cards as in the concept art: one big cut corner (top left), a tab for LINK n (top right), labels blue and values yellow, a bar under each
  LINKS.forEach((L, i) => {
    const x = 1 + i * 80, y = 19, w = 78, h = 45, s = sts[i], on = L.n === V.ui.link, line = on ? C.yel : C.ring;
    frame(scr, chamfer(x, y + 5, w, h - 5, [8, 0, 0, 0]), 1, line, C.panel);
    frame(scr, chamfer(x + w - 44, y, 44, 10, [4, 0, 0, 0]), 1, line, C.panel); scr.rect(x + w - 43, y + 9, 42, 1, C.panel);   // the tab opens into the body
    scr.text(`LINK ${L.n}`, x + w - 41, y + 2, C.lbl);
    scr.text('MC', x + 5, y + 11, C.lbl); scr.text(String(L.mcell), x + 20, y + 11, C.yel); if (V.txSource() === L.n) scr.text('TX', x + w - 5, y + 11, C.amber, 'right');
    scr.text(s.status, x + 5, y + 19, s.up ? C.yel : s.fading ? C.amber : C.bad);
    scr.text(L.label === L.band ? L.label : `${L.label} ${L.band.replace('BLUE-GREEN', 'B-G')}`.slice(0, 12), x + 5, y + 27, C.yel);
    scr.text(L.code, x + 5, y + 35, C.yel);
    scr.rect(x + 1, y + h + 1, w - 2, 3, s.up ? C.yel : s.fading ? C.amber : C.bad);
    scr.hit(x, y, w, h + 4, () => { V.ui.link = L.n; sim.touch(); }, false, 'link.' + L.n);
  });
  const my = 70;
  if (!V.ui.data) {
    panel(scr, 1, my, 158, 77, 'SIGNAL');
    d.sig.forEach(([k, v], i) => kv(scr, k, v, 6, my + 10 + i * 8, 149, C.lbl, C.yel));
    scr.text(d.banner[0], 6, my + 62, tone(d.banner[1]));
    panel(scr, 161, my, 158, 77, 'BANDS');
    V.bandRows().forEach((b, i) => { const y = my + 10 + i * 8; scr.rect(166, y + 2, 4, 4, b.ok ? C.ok : C.bad); scr.text(b.id, 173, y, C.white); scr.text(b.fr.toUpperCase(), 207, y, C.dim); scr.text(b.v, 313, y, b.ok ? C.ok : C.amber, 'right'); });
    panel(scr, 1, 150, 158, 42, 'SCANNING', C.ring, C.yel); spectrum(scr, 5, 156, 150, 32, sts);
    panel(scr, 161, 150, 158, 42, 'MAP'); worldMap(scr, 190, 155, 100, 33, sts);
  } else {
    panel(scr, 1, my, 158, 122, d.satLabel);
    d.sat.forEach(([k, v], i) => kv(scr, k, v, 6, my + 10 + i * 8, 149, C.lbl, C.yel));
    panel(scr, 161, my, 158, 122, 'SIGNAL');
    d.sig.forEach(([k, v], i) => kv(scr, k, v, 166, my + 10 + i * 8, 149, C.lbl, C.yel));
    scr.text(d.banner[0], 166, my + 62, tone(d.banner[1]));
  }
}

// ---- CONTROLS (owner, 2026-12-08): the three antennas and the ESM that listens through them, drawn as the links page is: tabbed cut-corner cards, blue labels, yellow
// values, a bar under each card in the state's colour. Nicole picks the link and aims the dish; the keys move the picked antenna. ----
const stCol = (t) => (t === 'ok' ? C.yel : t === 'warn' ? C.amber : C.bad);
/** a card: a cut corner top left, a tab with the name top right, an outline that is yellow when picked; returns the card's inner left, top */
function card(scr, x, y, w, h, name, on, col) {
  const line = on ? C.yel : C.ring, tw = scr.textW(name) + 10;
  frame(scr, chamfer(x, y + 5, w, h - 5, [8, 0, 0, 0]), 1, line, C.panel);
  frame(scr, chamfer(x + w - tw, y, tw, 10, [4, 0, 0, 0]), 1, line, C.panel); scr.rect(x + w - tw + 1, y + 9, tw - 2, 1, C.panel);
  scr.text(name, x + w - tw + 5, y + 2, on ? C.yel : C.lbl);
  scr.rect(x + 1, y + h + 1, w - 2, 3, col);
}
/** a band's chip: a dot (green when the band can be used at this depth, red when not) and its name */
function chips(scr, ids, x, y, k = 'esm') {
  ids.forEach((id) => {
    const open = V.carriedOpen(k, id), name = k === 'buoy' && id === 'UHF' ? 'UHF SAT-COM' : id, tw = scr.textW(name), w = tw + 12;   // the buoy's UHF is the satellite link (B-104)
    scr.rect(x, y, w, 9, '#1D2B53'); scr.rect(x, y, w, 1, open ? C.green : C.dim); scr.rect(x + 2, y + 2, 5, 5, open ? C.green : C.bad); scr.text(name, x + 10, y + 1, open ? C.white : C.dim);
    x += w + 3;
  });
}
/** the signal box: five rising bars and the strength in dB (the best link on this antenna), as the links page's reading */
function sigBox(scr, k, x, y) {
  const g = V.antSignal(k), lit = g.dB == null ? 0 : Math.max(1, Math.ceil(g.frac * 5)), col = g.frac > 0.6 ? C.yel : g.frac > 0.3 ? C.amber : C.bad;
  scr.rect(x, y, 32, 28, C.ink); scr.rect(x, y, 32, 1, C.ring); scr.rect(x, y + 27, 32, 1, C.ring); scr.rect(x, y, 1, 28, C.ring); scr.rect(x + 31, y, 1, 28, C.ring);
  for (let i = 0; i < 5; i++) { const h = 3 + i * 2; scr.rect(x + 4 + i * 5, y + 16 - h, 4, h, i < lit ? col : '#1D2B53'); }
  scr.text(g.dB == null ? '--' : `${g.dB}DB`, x + 16, y + 19, g.dB == null ? C.dim : C.white, 'center');
}
function pageCtl(scr) {
  Object.keys(ANTS).forEach((k, i) => {
    const a = V.antInfo(k), [st, tn] = V.antStatus(k), col = stCol(tn), x = 1, y = 20 + i * 46, w = 318, h = 42, on = V.ui.ant === k;
    card(scr, x, y, w, h, a.label, on, col);
    sigBox(scr, k, x + 5, y + 10);
    scr.text(st, x + 44, y + 11, col); scr.text(a.txt, x + w - 5, y + 11, C.yel, 'right');
    const N = 20, cw = 13, fill = Math.round(Math.max(0, Math.min(1, a.frac)) * N);   // the position as a row of cells
    for (let c = 0; c < N; c++) scr.rect(x + 44 + c * cw, y + 21, cw - 1, 4, c < fill ? C.ok : '#1D2B53');
    chips(scr, CARRIES_OF(k), x + 44, y + 29, k); scr.text(scr.fit(a.note, 120), x + w - 5, y + 30, C.dim, 'right');
    scr.hit(x, y, w, h + 4, () => { V.ui.ant = k; sim.touch(); }, false, 'ant.' + k);
  });
  { const x = 1, y = 160, w = 318, h = 30, [st, tn] = V.antStatus('esm'), col = stCol(tn);
    card(scr, x, y, w, h, 'ESM', false, col);
    scr.text(st, x + 8, y + 11, col); chips(scr, CARRIES_OF('esm'), x + 8, y + 20);
    scr.text(listening().length ? 'RADIO EMITTERS' : 'NO ANTENNA', x + w - 5, y + 11, listening().length ? C.lbl : C.amber, 'right'); }
}
const CARRIES_OF = (k) => V.CARRIES[k];

// ---- CONTACTS: the radio head (owner, 2026-12-14, B-056, mockup option B). Pick a radio along the top, pick a frequency in the list (or tune the STANDBY and FLIP), then HAIL.
// The strip at the foot shows the station on the ACTIVE frequency (its tight picture when it has one) and what was said on it. ----
const RB = { y: 21, w: 39, h: 17 }, LX = 3, LY = 41, LW = 166, LH = 98, HX = 172, HW = 146, FY = 142;
/** a button: a box with its label cut to fit (no text can protrude), tappable under id */
function rbtn(scr, x, y, w, h, label, { col = C.lbl, bg = C.key, edge = C.ring, id, fn, on = false }) {
  scr.rect(x, y, w, h, edge); scr.rect(x + 1, y + 1, w - 2, h - 2, on ? C.yel : bg);
  const t = scr.fit(label, w - 4); scr.text(t, x + (w >> 1), y + ((h - 8) >> 1), on ? C.ink : col, 'center');
  if (fn) scr.hit(x, y, w, h, fn, false, id);
}
function pageCon(scr) {
  const b = V.radioNow(), open = bandOpen(b), list = V.freqList(b), top = Math.min(V.ui.freqTop || 0, Math.max(0, list.length - V.FREQ_ROWS)), act = cm.mhz, sby = V.sbyOf(b), hp = V.headPanel();
  // the radios
  V.RADIOS.forEach(([band, label], i) => { const up = bandOpen(band); rbtn(scr, LX + i * 41, RB.y, RB.w, RB.h, label, { col: up ? C.lbl : C.dim, edge: band === b ? C.yel : C.ring, on: band === b, id: 'radio.' + band, fn: () => V.setRadio(band) }); });
  scr.text(scr.fit(open ? `${b} ANTENNA UP` : `${b} ANTENNA DOWN`, 148), 170, 26, open ? C.ok : C.bad);
  // the frequencies
  panel(scr, LX, LY, LW, LH, `FREQUENCIES ${b}`);
  if (!list.length) scr.text('NONE KNOWN. SCAN BAND.', 10, 56, C.dim);
  list.slice(top, top + V.FREQ_ROWS).forEach((r, i) => {
    const y = LY + 12 + i * 17, on = r.ship ? cm.target === r.c.id && onCommon(act) : Math.abs(r.mhz - act) < 1e-6;   // a ship is listed by NAME: she has no frequency of her own
    scr.rect(LX + 3, y, 150, 16, on ? C.yel : C.ring); scr.rect(LX + 4, y + 1, 148, 14, on ? C.key : '#0C213D');
    scr.text(r.ship ? 'SHIP' : V.freqStr(b, r.mhz), LX + 7, y + 4, on ? C.yel : r.ship ? C.lbl : C.white);
    scr.text(scr.fit(r.name || '--', 150 - 55), LX + 52, y + 4, r.c && r.near === false ? C.dim : on ? C.white : C.txt);
    scr.hit(LX + 3, y, 150, 16, () => (r.ship ? V.pickShip(r.c) : V.recall(r.mhz)), false, r.ship ? 'ship.' + r.c.id : 'freq.' + V.freqStr(b, r.mhz));
  });
  scrollBar(scr, { x: LX + 156, y: LY + 11, h: 85, total: list.length, view: V.FREQ_ROWS, pos: top, set: V.freqTo, id: 'freqbar', from: LX + 3 });
  // the head: ACTIVE, STANDBY, FLIP, the step buttons, SECURE and SCAN, HAIL
  frame(scr, chamfer(HX, LY, HW, LH, [0, 0, 0, 0]), 1, C.ring, '#0C213D');
  scr.text('ACT', HX + 4, LY + 8, C.dim); scr.text(V.freqStr(b, act), HX + 110, LY + 4, C.amber, 'right', 2);
  scr.text('STB', HX + 4, LY + 26, C.dim); scr.text(V.freqStr(b, sby), HX + 110, LY + 22, '#59C3F7', 'right', 2);
  rbtn(scr, HX + 114, LY + 3, 29, 34, 'FLIP', { col: C.yel, edge: C.ringOut, id: 'flip', fn: V.flip });
  V.tuneSteps(b).forEach(([l, d], i) => rbtn(scr, HX + 3 + i * 35, LY + 40, 34, 16, l, { id: 'step.' + l, fn: () => V.tuneSby(d) }));
  rbtn(scr, HX + 3, LY + 58, 68, 15, cm.secure ? 'SECURE ON' : 'SECURE OFF', { col: cm.secure ? C.ink : C.dim, bg: cm.secure ? C.ok : C.key, id: 'secure', fn: V.toggleSecure });
  rbtn(scr, HX + 73, LY + 58, 70, 15, 'SCAN BAND', { id: 'scan', fn: V.scanBand });
  rbtn(scr, HX + 3, LY + 76, 140, 19, 'HAIL', { col: C.ink, bg: C.green, edge: C.ok, id: 'hail', fn: V.hailNow });
  // the station and what was said
  panel(scr, 3, FY, 314, 50, '');
  const img = hp.name ? radioImage(hp.st, hp.name) : null; if (img) drawSender(scr, img, 6, FY + 4, 40, 42);
  const tx = img ? 50 : 8, tw = 312 - tx;
  scr.text(scr.fit(hp.name || 'NO STATION ON THIS FREQUENCY', tw - 70), tx, FY + 3, hp.name ? C.white : C.dim);
  if (hp.st) scr.text(V.distText({ id: hp.st.id, c: hp.st }), 313, FY + 3, C.yel, 'right');
  const cols = Math.floor((tw - 10) / 6), rows = []; for (const e of hp.log) V.wrap(`${e.who === 'out' ? '>' : '<'} ${e.text}`.toUpperCase(), cols).forEach((t, k) => rows.push([t, e.who]));
  const maxTop = Math.max(0, rows.length - 4), at = V.ui.talkTop == null ? maxTop : Math.min(V.ui.talkTop, maxTop);   // newest at the foot; a long reply scrolls (B-067: the top of it was cut off)
  if (!rows.length) scr.text(scr.fit(V.ui.msg ? V.ui.msg.toUpperCase() : 'NOTHING SAID YET. HAIL TO CALL.', tw), tx, FY + 14, C.dim);
  rows.slice(at, at + 4).forEach(([t, who], i) => scr.text(t, tx, FY + 14 + i * 9, who === 'out' ? C.txt : C.white));
  scrollBar(scr, { x: 306, y: FY + 12, h: 36, total: rows.length, view: 4, pos: at, set: (n) => V.talkTo(n, maxTop), id: 'talkbar', from: tx });
}

// ---- COMMS (owner, 2026-12-08): every message that comes or goes: from, date, time, the link it used, the subject and a blue dot for unread.
// A tap opens it with the 90s zoom and its sound (as the HD console did); the letter is laid out as the owner's concept art. ----
const lerp = (a, b, t) => a + (b - a) * t;
const BLUE = '#59C3F7';
/** four outline frames between a row and the page (p 0 = the row, 1 = the page) */
function zoomFrames(scr, r, p) {
  const to = { x: 1, y: 19, w: 318, h: 173 };
  const cols = [C.yel, C.lbl, C.ok, C.ring];   // the leading frame is bright, the ones behind it fade; each line is two pixels
  for (let k = cols.length - 1; k >= 0; k--) {
    const col = cols[k], q = Math.max(0, Math.min(1, p * 1.6 - k * 0.15)), e = 1 - (1 - q) * (1 - q);
    const x = Math.round(lerp(r.x, to.x, e)), y = Math.round(lerp(r.y, to.y, e)), w = Math.round(lerp(r.w, to.w, e)), h = Math.round(lerp(r.h, to.h, e));
    scr.rect(x, y, w, 2, col); scr.rect(x, y + h - 2, w, 2, col); scr.rect(x, y, 2, h, col); scr.rect(x + w - 2, y, 2, h, col);
  }
}
/** the IN / OUT badge, the same on the list and on the open message: IN blue with the arrow pointing in, OUT amber with it pointing out */
function dirBadge(scr, x, y, out, h = 19) {
  const col = out ? C.amber : BLUE;
  scr.rect(x, y, 25, h, col); scr.text(out ? 'OUT>' : '<IN', x + 12, y + (h >> 1) - 3, C.ink, 'center');
}
const VIA_COL = { SATELLITE: C.line, LASER: C.green, 'HF RADIO': C.amber, VLF: C.lbl };
function messageList(scr) {
  const msgs = V.messages(), un = V.unread(), t = canTransmit();
  panel(scr, 1, 19, 318, 173, 'COMMUNICATIONS');
  scr.text(`${msgs.length} MESSAGE${msgs.length === 1 ? '' : 'S'}${un ? `, ${un} NEW` : ''}`, 7, 27, un ? C.yel : C.dim);
  scr.text(t.ok ? `LINK UP ${t.L.label} ${t.st.dB} DB` : `NO LINK: ${t.L.label} ${t.st.status}`, 313, 27, t.ok ? C.ok : C.bad, 'right');
  [['', 6], ['WITH', 34], ['DATE', 128], ['TIME', 168], ['VIA', 204]].forEach(([l, x]) => scr.text(l, x, 36, C.lbl));
  scr.rect(4, 45, 304, 1, C.ring);
  if (!msgs.length) scr.text('NO MESSAGES YET.', 14, 54, C.dim);
  // one format for every message (owner, B-025): a badge says which way it went (IN, blue, arrow in; OUT, amber, arrow out), then who it is with, the date, the time, the link, and the subject under
  msgs.slice(V.ui.mailTop, V.ui.mailTop + V.MAIL_ROWS).forEach((m, i) => {
    const y = 49 + i * 23, unread = !m.out && !m.read, via = V.viaOf(m), edge = m.out ? C.amber : unread ? BLUE : C.line;
    frame(scr, chamfer(4, y, 300, 21, [5, 0, 0, 0]), 1, edge, C.panel);
    dirBadge(scr, 6, y + 1, !!m.out);
    const face = m.out ? null : senderImage(m.from);   // the sender at the right end of the card, when there is a picture (nothing there when there is none)
    if (face) drawSender(scr, face, 283, y + 2, 17, 17);
    if (unread) { scr.rect(face ? 276 : 296, y + 4, 5, 5, C.yel); }   // new: a yellow dot at the end of the card
    const who = m.out ? String(m.to || 'UOA').replace(/ operations$/i, '').toUpperCase() : String(m.from).toUpperCase();
    scr.text(scr.fit(who, 15 * 6), 34, y + 3, unread ? C.yel : m.out ? C.amber : C.white);
    scr.text(V.dateOf(m), 128, y + 3, C.lbl); scr.text(V.timeOf(m), 168, y + 3, C.white);
    if (via !== '--') { const vw = scr.textW(via) + 6; scr.rect(204, y + 2, vw, 9, VIA_COL[via] || C.lbl); scr.text(via, 207, y + 3, C.ink); }
    scr.text(scr.fit(String(V.fillText(m.subject)).toUpperCase(), 44 * 6), 34, y + 12, unread ? C.white : C.txt);
    scr.hit(4, y, 300, 22, () => V.openMessage(m.id, { x: 4, y, w: 300, h: 21 }), false, 'mail.' + m.id);
  });
  scrollBar(scr, { x: 308, y: 47, h: 138, total: msgs.length, view: V.MAIL_ROWS, pos: V.ui.mailTop, set: V.mailTo, id: 'mailbar' });
}
function pageMail(scr) {
  const z = V.ui.zoom, p = V.zoomP();
  if (V.ui.reading != null) {
    const L = V.letter(V.ui.reading);
    if (!L) V.ui.reading = null;
    else if (!z || p >= 1 || z.dir < 0) return letter(scr, L);
    else { messageList(scr); zoomFrames(scr, z.rect, p); scr.hit(1, 19, 318, 173, V.closeMessage, false, 'letter'); return; }   // growing: the list stays until the frames reach the page
  }
  messageList(scr);
  if (z && z.dir < 0 && p < 1) zoomFrames(scr, z.rect, 1 - p);
}
/** the open message, as the concept art: a big framed screen, the subject large, who and when, a rule, the text, the sender and the state at the foot, a MORE pill */
function letter(scr, L) {
  const [, to, date, subj] = L.fields.map((f) => f[1]), m = L.m, from = m.out ? 'AQUA NOVA' : String(m.from).toUpperCase(), X = 70, CX = 192;
  // the left column, shaped as the concept art's: a notched status box, a body that points at the message where the link is, and the buttons (ACCEPT, DECLINE)
  const lk = L.link, ls = linkState(lk), ok = ls.up, XR = 56, XP = 61;
  frame(scr, chamfer(1, 19, XR - 1, 31, [5, 0, 0, 0]), 1, C.amber, C.panel);
  scr.text(ok ? 'OPRTV' : ls.fading ? 'FADING' : 'NO LINK', 5, 23, ok ? C.yel : C.bad); scr.text(lk.label, 5, 31, C.yel); scr.text(lk.code, 5, 39, C.amber);
  frame(scr, [[1, 53], [XR, 53], [XR, 74], [XP, 80], [XP, 104], [XR, 110], [XR, 114], [9, 114], [1, 106]], 1, C.ring, C.panel);
  scr.text(lk.band.replace('BLUE-GREEN', 'B-G'), 5, 58, C.lbl); scr.text(`LINK ${lk.n}`, 5, 78, C.white);
  scr.text('MCELL', 5, 92, C.lbl); scr.text(String(lk.mcell), 5, 100, C.yel);
  const offer = L.mid && L.st === 'new';
  if (offer) {
    frame(scr, chamfer(1, 118, XR - 1, L.gen ? 38 : 74, [0, 12, 0, 0]), 1, C.amber, C.mark);   // ACCEPT: beige, the top right cut away (the concept's SEND)
    scr.text('ACCEPT', 28, L.gen ? 133 : 151, C.ink, 'center'); scr.hit(1, 118, XR - 1, L.gen ? 38 : 74, () => V.acceptLetter(L), false, 'letter.accept');
    if (L.gen) {
      frame(scr, chamfer(1, 159, XR - 1, 33, [0, 0, 8, 0]), 1, C.amber, C.panel);
      scr.text('DECLINE', 28, 172, C.amber, 'center'); scr.hit(1, 159, XR - 1, 33, () => V.declineLetter(L), false, 'letter.decline');
    }
  } else { frame(scr, chamfer(1, 118, XR - 1, 74, [0, 12, 8, 0]), 1, C.ring, C.panel); scr.text(L.st ? 'ANSWERED' : '', 28, 151, C.dim, 'center'); }
  // the message
  frame(scr, chamfer(64, 19, 255, 173, [10, 10, 10, 10]), 1, C.ringOut, C.bg);
  const words = String(m.from).replace(/[^A-Za-z. ]/g, '').split(/[ .]+/).filter(Boolean), seal = (m.out ? 'AQN' : /^[A-Z]{2,3}$/.test(words[0] || '') ? words[0] : words.map((w) => w[0]).join('').slice(0, 3) || '?').toUpperCase();
  frame(scr, chamfer(278, 26, 34, 28, [5, 5, 5, 5]), 1, C.ring, C.panel);
  const face = m.out ? null : senderImage(m.from);   // the sender's tight head and shoulders where there is one (senderPicture.js); else the seal
  if (face) drawSender(scr, face, 279, 27, 32, 26); else scr.text(seal, 295, 36, C.yel, 'center', seal.length > 2 ? 1 : 2);
  if (subj.length <= 16) scr.text(subj, X, 26, C.white, 'left', 2); else scr.text(scr.fit(subj, 204), X, 30, C.white);
  dirBadge(scr, X, 42, !!m.out, 11); scr.text(scr.fit(m.out ? `TO ${to}` : `FROM ${from.split(',')[0]}`, 176), X + 29, 44, m.out ? C.amber : C.white);   // the same badge as the list
  scr.text(scr.fit(`${date}  VIA ${L.via}`, 240), X, 53, m.compulsory || m.distress ? C.bad : C.lbl);
  scr.rect(68, 63, 247, 2, C.ringOut);
  const top = Math.min(V.ui.top, Math.max(0, L.lines.length - V.LPP));
  L.lines.slice(top, top + V.LPP).forEach((t, i) => scr.text(t, X, 70 + i * 9, C.txt));
  scrollBar(scr, { x: 306, y: 69, h: 84, total: L.lines.length, view: V.LPP, pos: top, set: V.letterTo, id: 'letterbar', from: 68 });
  scr.text(scr.fit(from, 230), CX, 160, C.white, 'center');
  const st = L.mid ? L.st : null;
  const [stT, stC] = st ? (st === 'new' ? [m.compulsory ? 'ORDERS: DECLINING COSTS STANDING' : L.gen ? 'OFFER: ACCEPT OR DECLINE' : 'MISSION: ACCEPT TO BEGIN', C.bad] : st === 'done' ? ['MISSION COMPLETE', C.ok] : st === 'closed' ? ['THIS OFFER IS CLOSED', C.dim] : ['MISSION ACCEPTED: SEE PED, MISSIONS', C.amber]) : m.out ? [`SENT VIA ${L.via}`, C.ok] : ['', C.dim];
  scr.text(scr.fit(stT, 230), CX, 172, stC, 'center');
  scr.hit(64, 19, 255, 173, V.closeMessage, false, 'letter');   // a tap on the message puts it away (owner, 2026-11-29)
}

// ---- the transfer bar ----
function bar(scr) {
  const x = xferInfo(); if (!x) return;
  scr.rect(1, 182, 318, 11, C.line); scr.rect(2, 183, 316, 9, C.ink);
  scr.rect(2, 183, Math.round(316 * x.p), 9, x.phase === 'fail' ? C.bad : x.stalled ? C.amber : x.phase === 'wait' ? C.key : C.ring);
  scr.text(scr.fit(x.title, 140), 5, 184, C.white); scr.text(scr.fit(x.note.toUpperCase(), 170), 316, 184, x.stalled || x.phase === 'fail' ? C.amber : C.lbl, 'right');
}

/** Draw the Comms page for the tab V.ui.tab. keys: false where the page draws its own. */
export function drawComms(scr, { keys = true } = {}) {
  V.init();
  const tab = V.ui.tab;
  if (tab === 'lnk') pageLinks(scr); else if (tab === 'ctl') pageCtl(scr); else if (tab === 'con') pageCon(scr); else pageMail(scr);
  bar(scr);
  if (keys) { const k = V.commands(); keyBank(scr, [k.top, k.bottom], KY); }
}
