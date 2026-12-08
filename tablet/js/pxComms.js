// The Comms console on the 320 x 240 grid (owner, 2026-12-08: one layout, two looks): LINKS, CONTROLS, CONTACTS and MAIL, the tabs drawn by pxMain.js.
// What each page says and does is in commsView.js; the two banks of keys are drawn by pxKeys.js (top: what you do, bottom: what you see).
// A letter fills the MAIL page; the transfer bar runs across the foot of every page while a report or a message is on the link.
import { sim } from './sim.js';
import { clockText } from './sim.js';
import { cm, LINKS, ANTS, linkState, DIAL, hailed } from './commsModel.js';
import { keyBank } from './pxKeys.js';
import { fillPoly, chamfer, frame } from './pxFrame.js';
import { xferInfo, transferring } from './transfer.js';
import { canTransmit } from './commsModel.js';
import * as V from './commsView.js';

const C = { bg: '#0B0F1A', ring: '#1C7082', ringOut: '#36B0BA', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', yel: '#FFE066',
  ok: '#5CD1D4', bad: '#E04358', ink: '#071324', panel: '#12161F', line: '#2F8EC9', key: '#1D2B53', keyHi: '#263B59', green: '#3DDC84' };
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

// ---- CONTROLS ----
function pageCtl(scr) {
  const cv = V.ui.cview;
  panel(scr, 1, 19, 158, 100, 'ANTENNAS', cv === 'ant' ? C.yel : C.ring);
  Object.keys(ANTS).forEach((k, i) => {
    const a = V.antInfo(k), y = 27 + i * 30, on = cv === 'ant' && V.ui.ant === k;
    if (on) scr.rect(2, y - 2, 2, 27, C.yel);
    scr.text(a.label, 6, y, C.white); scr.text(scr.fit(a.txt, 80), 155, y, C.ok, 'right');
    scr.rect(6, y + 9, 148, 4, C.panel); scr.rect(6, y + 9, Math.round(148 * Math.max(0, Math.min(1, a.frac))), 4, C.ok);
    scr.text(scr.fit(a.note, 148), 6, y + 15, C.dim);
    scr.hit(2, y - 3, 156, 29, () => { V.ui.ant = k; V.ui.cview = 'ant'; sim.touch(); }, false, 'ant.' + k);
  });
  panel(scr, 1, 122, 158, 70, 'NOTES');
  lines(scr, `THE MAST AND THE WIRE TAKE TIME TO MOVE AND ARE PULLED IN IF THE SHIP GOES TOO FAST. THE BUOY RIDES A 1,100 M TETHER: SPEED STREAMS IT BACK, AND OVER ${V.BUOY} KT IT PARTS.`, 6, 131, 25, C.dim, 8);
  panel(scr, 161, 19, 158, 72, 'SOURCE AND DISH', cv === 'src' || cv === 'dish' ? C.yel : C.ring);
  V.sourceRows().forEach((r, i) => {
    const y = 27 + i * 10; if (r.on) scr.rect(163, y - 1, 154, 10, C.keyHi);
    scr.text(r.label, 166, y, r.on ? C.yel : C.white); scr.text(r.status, 314, y, r.status === 'OPERATIVE' || r.status === 'RX ONLY' ? C.ok : r.status === 'FADING' ? C.amber : C.bad, 'right');
    scr.hit(163, y - 1, 154, 10, () => { cm.source = r.id; V.ui.cview = 'src'; sim.touch(); }, false, 'src.' + r.id);
  });
  const di = V.dishInfo(); scr.text(di.aim, 166, 59, C.white); lines(scr, di.note, 166, 67, 25, C.txt, 2);
  panel(scr, 161, 94, 158, 30, 'REPORT'); lines(scr, V.reportState(), 166, 104, 25, canTransmit().ok ? C.ok : C.amber, 2);
  const e = V.emfInfo();
  panel(scr, 161, 127, 158, 65, 'EMF DETECTOR', cv === 'emf' ? C.yel : C.ring);
  scr.text(e ? String(e.uT) : '--', 166, 135, C.white, 'left', 2); scr.text('UT', 166, 152, C.dim);
  const cx = 288, cy = 148, r = 15;
  for (let a = 0; a < 360; a += 8) scr.px(Math.round(cx + Math.sin((a * Math.PI) / 180) * r), Math.round(cy - Math.cos((a * Math.PI) / 180) * r), C.ring);
  if (e && e.rel != null) { const a = (e.rel * Math.PI) / 180; scr.line(cx, cy, cx + Math.sin(a) * (r - 2), cy - Math.cos(a) * (r - 2), C.yel); }
  scr.rect(166, 166, 148, 4, C.panel); if (e) scr.rect(166, 166, Math.round(148 * e.bar), 4, C.ok);
  lines(scr, e ? e.note : 'DETECTOR OFF.', 166, 174, 25, C.dim, 2);
}

// ---- CONTACTS (owner, 2026-12-08): four tuning heads, and a box for the conversations on the links ----
function btn(scr, x, y, w, h, label, fn, id, on = false) {
  scr.rect(x, y, w, h, on ? C.keyHi : C.key); scr.rect(x, y, w, 1, C.keyHi); scr.text(label, x + Math.floor(w / 2), y + Math.floor((h - 7) / 2), on ? C.yel : C.white, 'center'); scr.hit(x, y, w, h, fn, false, id);
}
function pageCon(scr) {
  // the four heads as cards, as on the links page: tap one to pick it
  V.HEADS.forEach((b, i) => {
    const h = V.headInfo(b), x = 1 + i * 80, y = 19, w = 78, ht = 45, line = h.on ? C.yel : C.ring, st = h.open ? (h.who || (h.carrier ? 'CARRIER' : 'OPEN')) : 'ANT DOWN';
    frame(scr, chamfer(x, y + 5, w, ht - 5, [8, 0, 0, 0]), 1, line, C.panel);
    frame(scr, chamfer(x + w - 44, y, 44, 10, [4, 0, 0, 0]), 1, line, C.panel); scr.rect(x + w - 43, y + 9, 42, 1, C.panel);
    scr.text(`HEAD ${i + 1}`, x + w - 41, y + 2, C.lbl);
    scr.text(b, x + 5, y + 11, C.lbl); scr.text(h.mode, x + w - 5, y + 11, C.dim, 'right');
    scr.text(`${h.freq}`, x + 5, y + 19, C.yel); scr.text(h.unit, x + w - 5, y + 19, C.dim, 'right');
    scr.text(scr.fit(st, 66), x + 5, y + 27, h.open ? (h.who ? C.ok : C.yel) : C.amber);
    scr.text(scr.fit(h.ant.short, 66), x + 5, y + 35, C.yel);
    scr.rect(x + 1, y + ht + 1, w - 2, 3, h.open ? C.yel : C.bad);
    scr.hit(x, y, w, ht + 4, () => V.pickHead(b), false, 'head.' + b);
  });
  // the picked head: its antenna (raise and lower, or stream and retract) and its tuning
  { const h = V.headInfo(V.HEADS.includes(cm.band) ? cm.band : 'HF'), b = h.b, A = h.ant, py = 72, ph = 52;
    panel(scr, 1, py, 318, ph, `${b} HEAD ON ${A.title}`, C.yel, C.yel);
    scr.text('ANTENNA', 6, py + 8, C.lbl); scr.text(scr.fit(A.txt, 80), 155, py + 8, C.ok, 'right');
    scr.rect(6, py + 17, 148, 4, C.panel); scr.rect(6, py + 17, Math.round(148 * Math.max(0, Math.min(1, A.frac))), 4, C.ok);
    scr.text(scr.fit(A.note, 148), 6, py + 24, C.dim);
    if (A.k === 'hull') scr.text('NOTHING TO RAISE', 6, py + 40, C.dim);
    else if (A.k === 'buoy') { btn(scr, 6, py + 38, 72, 12, 'RETRACT', () => V.headSet(b, 0), 'ant.retract'); btn(scr, 82, py + 38, 72, 12, 'STREAM', () => V.headSet(b, 1), 'ant.stream'); }
    else { [['LOWER', () => V.headMove(b, -1)], ['RAISE', () => V.headMove(b, 1)], ['STOW', () => V.headSet(b, 0)], ['MAX', () => V.headSet(b, 1)]].forEach(([l, fn], k) => btn(scr, 6 + k * 38, py + 38, 36, 12, l, fn, 'ant.' + l.toLowerCase())); }
    scr.rect(159, py + 6, 1, ph - 10, C.ring);
    scr.text('FREQUENCY', 165, py + 8, C.lbl);
    scr.text(h.freq, 165, py + 16, C.yel, 'left', 2); scr.text(h.unit, 165 + h.freq.length * 12 + 3, py + 24, C.dim);
    for (const [k, lbl, dx] of [['dn', '<', 276], ['up', '>', 297]]) btn(scr, dx, py + 12, 17, 15, lbl, () => V.nudgeHead(b, k === 'up' ? 1 : -1), `head.${b}.${k}`);
    const sx = 165, sw = 148; scr.rect(sx, py + 36, sw, 1, C.dim); for (let t = 0; t <= 10; t++) scr.rect(sx + Math.round(((sw - 1) * t) / 10), py + 34, 1, t % 5 ? 2 : 3, C.dim);
    scr.rect(sx + Math.round((sw - 2) * h.frac) - 1, py + 32, 3, 7, C.yel);
    btn(scr, 165, py + 40, 46, 10, 'HAIL', V.doHail, 'hail'); btn(scr, 215, py + 40, 46, 10, V.ui.fine ? 'FINE' : 'COARSE', V.stepToggle, 'step', V.ui.fine); btn(scr, 265, py + 40, 48, 10, 'MONITOR', V.monitorNow, 'monitor');
  }
  const id = V.viewId(), bx = 1, by = 128, bw = 318, bh = 64;
  panel(scr, bx, by, bw, bh, V.VIEWS[V.ui.cmode][1]);
  scr.text(`SECURE ${cm.secure ? 'ON' : 'OFF'}`, 313, by - 3, cm.secure ? C.ok : C.dim, 'right'); scr.hit(246, by - 5, 68, 10, V.toggleSecure, false, 'secure');
  const rows = 6, y0 = by + 6;
  if (id === 'log') {
    const all = V.transcriptLines(50), ls = all.slice(Math.max(0, all.length - rows));
    if (!ls.length) lines(scr, 'NO CALLS YET. PICK A HEAD, TUNE IT TO A STATION AND HAIL.', 6, y0 + 2, 50, C.dim, 2);
    ls.forEach((l, i) => { const y = y0 + i * 8; scr.text(l.t, 6, y, l.col === 'bad' ? C.bad : l.col === 'lbl' ? C.lbl : l.col === 'yel' ? C.yel : C.white); if (l.fix) scr.hit(3, y - 1, 312, 9, () => V.courseToFix(l.fix), false, 'fix.' + l.id); });
  } else if (id === 'guard') {
    let y = y0;
    V.guardRows().forEach(({ g: gg, on, open }) => {
      scr.rect(4, y - 1, 22, 9, on ? C.ok : C.key); scr.text(on ? 'ON' : 'OFF', 15, y, on ? C.ink : C.lbl, 'center');
      scr.text(scr.fit(gg.name.toUpperCase(), 150), 30, y, C.white); scr.text(open ? 'LISTEN' : 'ANT DOWN', 314, y, open ? C.ok : C.amber, 'right');
      scr.hit(4, y - 1, 22, 9, () => V.guardToggle(gg.id), false, 'guard.' + gg.id); scr.hit(28, y - 1, 286, 9, () => V.guardTune(gg), false, 'gtune.' + gg.id); y += 10;
    });
    V.watchRows().slice(0, 3).forEach((w) => {
      scr.rect(4, y - 1, 10, 9, C.key); scr.text('X', 9, y, C.lbl, 'center'); scr.text(scr.fit(`MONITOR ${w.band} ${V.freqText(w.band, w.mhz)}`, 280), 18, y, C.txt);
      scr.hit(4, y - 1, 14, 9, () => V.watchRemove(w), false, 'unwatch.' + w.band + w.mhz); y += 10;
    });
  } else {
    const list = V.dirList(), n = Math.max(1, Math.ceil(list.length / V.DIR_ROWS)), pg = Math.min(V.ui.dirPage, n - 1), D = DIAL[cm.band];
    if (n > 1) { scr.text(`${pg + 1}/${n} MORE`, 313 - 72, by - 3, C.yel, 'right'); scr.hit(190, by - 5, 50, 10, V.dirMore, false, 'dirmore'); }
    if (!list.length) scr.text('NO CONTACTS OF THIS KIND.', 6, y0 + 2, C.dim);
    list.slice(pg * V.DIR_ROWS, (pg + 1) * V.DIR_ROWS).forEach((c, i) => {
      const y = y0 + i * 8, on = c.band === cm.band && Math.abs(c.mhz - cm.mhz) < D.fine * 0.6;
      if (on) scr.rect(3, y - 1, 312, 9, C.keyHi);
      scr.text(scr.fit(c.name.toUpperCase(), 150), 6, y, on ? C.yel : C.white);
      scr.text(scr.fit(c.band === 'LPI' ? `LPI ${c.mhz.toFixed(1)} KHZ` : `${c.band} ${c.mhz.toFixed(3)} ${c.range > 9999 ? 'VIA SAT' : c.range + ' NM'}`, 150), 313, y, C.dim, 'right');
      scr.hit(3, y - 1, 312, 9, () => V.tuneTo(c), false, 'dir.' + c.id);
    });
  }
  if (V.ui.msg) scr.text(scr.fit(V.ui.msg.toUpperCase(), 304), 6, by + bh - 10, C.amber);
}

// ---- MAIL (owner, 2026-12-08): an email client: folders, the message list, a preview; a letter fills the page, and opens and shuts with the four-frame zoom ----
const lerp = (a, b, t) => a + (b - a) * t;
/** the 90s zoom: four outline frames between a row and the page (p 0 = the row, 1 = the page) */
function zoomFrames(scr, r, p) {
  const to = { x: 1, y: 19, w: 318, h: 173 };
  [C.lbl, C.ok, C.ring, C.dim].forEach((col, k) => {
    const q = Math.max(0, Math.min(1, p * 1.5 - k * 0.14)), e = 1 - (1 - q) * (1 - q);
    const x = Math.round(lerp(r.x, to.x, e)), y = Math.round(lerp(r.y, to.y, e)), w = Math.round(lerp(r.w, to.w, e)), h = Math.round(lerp(r.h, to.h, e));
    scr.rect(x, y, w, 1, col); scr.rect(x, y + h - 1, w, 1, col); scr.rect(x, y, 1, h, col); scr.rect(x + w - 1, y, 1, h, col);
  });
}
function mailClient(scr) {
  const msgs = [...V.inbox()].reverse(), un = V.unread(), t = canTransmit(), o = V.ordersState(), f = V.ui.folder;
  scr.text(`${msgs.length} MESSAGE${msgs.length === 1 ? '' : 'S'}${un ? `, ${un} NEW` : ''}`, 5, 21, un ? C.yel : C.dim);
  scr.text(t.ok ? `LINK UP ${t.L.label} ${t.st.dB} DB` : `NO LINK: ${t.L.label} ${t.st.status}`, 316, 21, t.ok ? C.ok : C.bad, 'right');
  scr.rect(1, 30, 318, 1, C.ring);
  // the folders
  frame(scr, chamfer(1, 32, 56, 160, [4, 4, 4, 4]), 1, C.ring, C.bg);
  [['in', 'INBOX', un ? String(un) : ''], ['out', 'OUTBOX', transferring() ? '1' : ''], ['ord', 'ORDERS', o.off ? '!' : o.act ? '*' : '']].forEach(([id, name, badge], i) => {
    const y = 37 + i * 14;
    if (f === id) scr.rect(3, y - 2, 52, 12, C.keyHi);
    scr.text(name, 6, y, f === id ? C.yel : C.white); if (badge) scr.text(badge, 53, y, C.yel, 'right');
    scr.hit(3, y - 2, 52, 12, () => V.folderPick(id), false, 'folder.' + id);
  });
  if (f === 'in') {
    frame(scr, chamfer(58, 32, 134, 160, [4, 4, 4, 4]), 1, C.ring, C.bg);
    if (!msgs.length) scr.text('NO MESSAGES YET.', 64, 38, C.dim);
    msgs.slice(V.ui.mailTop, V.ui.mailTop + V.MAIL_ROWS).forEach((m, i) => {
      const y = 35 + i * 19, sel = m.id === V.ui.sel;
      if (sel) scr.rect(60, y - 1, 130, 18, C.keyHi); else if (i) scr.rect(62, y - 2, 126, 1, '#1D2B53');
      if (!m.read) scr.rect(62, y + 2, 3, 3, C.yel);
      scr.text(scr.fit(String(m.from).toUpperCase(), 14 * 6), 68, y, m.read ? C.white : C.yel); scr.text(V.shortTime(m), 189, y, C.dim, 'right');
      scr.text(scr.fit(String(m.subject).toUpperCase(), 21 * 6), 62, y + 9, C.txt);
      scr.hit(60, y - 1, 130, 18, () => V.openMessage(m.id, { x: 60, y: y - 1, w: 130, h: 18 }), false, 'mail.' + m.id);
    });
    frame(scr, chamfer(194, 32, 125, 160, [4, 4, 4, 4]), 1, C.ring, C.bg);
    const pv = V.previewOf();
    if (!pv) scr.text('NOTHING TO READ.', 200, 38, C.dim);
    else {
      pv.fields.forEach(([k, v], i) => { scr.text(k, 199, 37 + i * 18, C.lbl); scr.text(scr.fit(v, 19 * 6), 199, 45 + i * 18, i === 2 ? C.yel : C.white); });
      scr.rect(197, 91, 119, 1, C.ring);
      pv.lines.slice(0, 9).forEach((l, i) => scr.text(l, 199, 95 + i * 8, C.txt));
      scr.hit(194, 32, 125, 160, () => V.openMessage(pv.m.id, { x: 194, y: 32, w: 125, h: 160 }), false, 'preview');
    }
  } else {
    frame(scr, chamfer(58, 32, 261, 160, [4, 4, 4, 4]), 1, C.ring, C.bg);
    if (f === 'out') {
      scr.text('OUTBOX', 64, 37, C.lbl);
      lines(scr, 'SEND A STATUS REPORT AND YOUR FINDINGS TO UOA. THE TRANSMIT KEY SENDS IT ON THE LINK ABOVE.', 64, 49, 40, C.txt, 3);
      scr.text(transferring() ? 'TRANSMITTING' : V.reportState(), 64, 80, transferring() || !t.ok ? C.amber : C.ok);
    } else {
      scr.text('ORDERS', 64, 37, C.lbl);
      const txt = V.ui.quitArmed ? 'TAP ORDERS AGAIN TO QUIT.' : o.act ? `ACTIVE: ${o.act.name}${o.act.gen && o.act.gen.compulsory ? ' (ORDERED)' : ''}` : o.off ? (o.off.delivered ? 'AN OFFER IS WAITING IN THE INBOX.' : 'TRAFFIC FROM UOA IS WAITING FOR A LINK.') : 'NO ORDERS. ASK UOA FOR WORK.';
      lines(scr, txt.toUpperCase(), 64, 49, 40, V.ui.quitArmed ? C.amber : o.act ? C.white : C.dim, 6);
    }
  }
}
function pageMail(scr) {
  const z = V.ui.zoom, p = V.zoomP();
  if (V.ui.reading != null) {
    const L = V.letter(V.ui.reading);
    if (!L) V.ui.reading = null;
    else if (!z || p >= 1 || z.dir < 0) return letter(scr, L);
    else { mailClient(scr); zoomFrames(scr, z.rect, p); scr.hit(1, 19, 318, 173, V.closeMessage, false, 'letter'); return; }   // growing: the list stays until the frames reach the page
  }
  mailClient(scr);
  if (z && z.dir < 0 && p < 1) zoomFrames(scr, z.rect, 1 - p);
}
/** the new-mail toast: slides down from the top edge of the page, waits, slides up (taps open the message) */
function toast(scr) {
  const k = V.toastP(); if (k == null) return;
  const t = V.ui.toast, w = 226, x = 93, y = Math.round(lerp(-14, 21, 1 - Math.pow(1 - k, 3)));
  frame(scr, chamfer(x, y, w, 22, [4, 4, 4, 4]), 1, C.yel, C.panel);
  scr.text('NEW MAIL', x + 7, y + 4, C.yel); scr.text(scr.fit(String(t.from).toUpperCase(), 130), x + w - 6, y + 4, C.white, 'right');
  scr.text(scr.fit(String(t.subject).toUpperCase(), w - 14), x + 7, y + 13, C.txt);
  scr.hit(x, Math.max(1, y), w, 22, V.toastOpen, false, 'toast.mail');
}
function letter(scr, L) {
  panel(scr, 1, 19, 318, 173, 'LETTER');
  L.fields.forEach(([k, v], i) => { scr.text(k, 6, 27 + i * 9, C.dim); scr.text(scr.fit(v, 262), 56, 27 + i * 9, i === 3 ? C.yel : C.white); });
  scr.rect(4, 64, 312, 1, C.ring);
  const n = Math.max(1, Math.ceil(L.lines.length / V.LPP)), pg = Math.min(V.ui.page, n - 1);
  L.lines.slice(pg * V.LPP, (pg + 1) * V.LPP).forEach((t, i) => scr.text(t, 6, 68 + i * 9, C.txt));
  if (n > 1) scr.text(`PAGE ${pg + 1}/${n}`, 314, 181, C.dim, 'right');
  const st = L.mid ? L.st : null;
  if (st) scr.text(st === 'new' ? 'ACCEPT OR DECLINE WITH THE KEYS.' : st === 'done' ? 'MISSION COMPLETE' : st === 'closed' ? 'THIS OFFER IS CLOSED.' : 'MISSION ACCEPTED. SEE PED > MISSIONS.', 6, 181, st === 'done' ? C.ok : st === 'new' ? C.yel : C.amber);
  scr.hit(1, 19, 318, 173, V.closeMessage, false, 'letter');   // a tap on the letter puts it away (owner, 2026-11-29)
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
  V.init(); V.watchMail();
  const tab = V.ui.tab;
  if (tab === 'lnk') pageLinks(scr); else if (tab === 'ctl') pageCtl(scr); else if (tab === 'con') pageCon(scr); else pageMail(scr);
  bar(scr); toast(scr);
  if (keys) { const k = V.commands(); keyBank(scr, [k.top, k.bottom], KY); }
}
