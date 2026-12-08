// The engineering computer's ship schematic (owner, 2026-12-06): the Aqua Nova's top and side views from the owner's blueprint, drawn
// in pixels on the 320 x 240 screen, with the chosen system's pumps, valves, tanks and pipes where they sit in the hull.
// Tap a part to switch it; the model (engineering.js) decides what that does. Pipes carry their medium's colour and flow when live.
// Views: bow to the right, the same scale along the hull in both, so a frame in one lines up with the other.
import { sim } from './sim.js';
import { drawLayer } from './pxScale.js';
import { ROOMS, rows } from './shipLayout.js';
import { eng, part, togglePart, setRelay, setOn, setArmed, setBulkhead, setCabin, discharge, blow, fusionOk, o2Making, desalMaking, hvacRunning, airCharging, working, fireIntensity, BLOW_AIR } from './engineering.js';

export const TOP = { x: 10, y: 12, w: 300, h: 96 }, SIDE = { x: 10, y: 111, w: 300, h: 32 };
// The ship's layout (docs/SHIP_LAYOUT.md, owner 2026-12-06): one level; bridge forward, a centre corridor, Medical, Science and Engineering
// to port, Quarters to starboard, the launch bay midships, the AURA bay at the base of the tail boom. The two bulkheads close off the
// launch bay (aft) and the forward rooms (Medical, Quarters, bridge).
// the bulkheads stand in the walls between rooms (shipLayout.js, owner 2026-12-06): the midship bulkhead (key 'aft') between Engineering and the
// Science lab, the forward one between the bridge and Medical / Quarters. A leak floods the aft end (stern to the midship bulkhead) or the bow (the bridge).
export const FRAMES = { aft: 219, fwd: 280 };   // the two watertight bulkheads (x along the hull), across the pressure hull (core)
export const COMP_X = { aft: [40, 219], mid: [219, 280], fwd: [280, 297] };
export const BULK_NAME = { aft: 'MIDSHIP', fwd: 'FORWARD' };
export const REACTOR = { x: 190, y: 38, w: 22, h: 12 };   // in the Engineering room (port, by the hub), inboard of the port engine
export const FLOOR = 20;   // the one level's floor in the side view: tanks, pumps and the battery sit under it, the air plant overhead

// palette (data/palette.json)
export const C = {
  bg: '#0B0F1A', hull: '#162033', hullHi: '#1D2B53', edge: '#829BB3', glow: '#263B59', frame: '#354F6B', deck: '#263B59',
  text: '#D8E6F2', dim: '#829BB3', faint: '#4A6582', lead: '#354F6B', white: '#FFFDF5',
  ok: '#3DDC84', warn: '#F28E2B', bad: '#E04358', amber: '#FFB838', cyan: '#5CD1D4', dark: '#1D2B53',
};
// medium: [live, dead, flow highlight]
const MED = {
  power: ['#FFE066', '#5E2A19', '#FFFDF5'], sea: ['#2F8EC9', '#174575', '#87DCFF'], water: ['#59C3F7', '#1E5B91', '#FFFDF5'],
  air: ['#D8E6F2', '#526075', '#FFFDF5'], o2: ['#5CD1D4', '#1C7082', '#FFFDF5'], co2: ['#A1B1C4', '#424E63', '#FFFDF5'],
  coolant: ['#F28E2B', '#873B1E', '#FFE066'], agent: ['#E04358', '#5C1622', '#FFB838'], gas: ['#BAC8D9', '#424E63', '#FFFDF5'],
};

// ---------- the two conformal hydro-jet engines (owner, 2026-12-06) ----------
// Built into the join between the underside of each wing and the body: intake facing forward (seen in the blueprint's front view),
// the engine along the wing root, the exhaust angled aft. Side view: the near (port) engine hides the starboard one. Measured off the
// blueprint (side view x 48-1026 = 0-299, y 407-509 = 0-31).
export const ENGINE = {
  nacelle: [[126, 18], [136, 28], [196, 28], [204, 18]],     // side view
  exhaust: [[132, 20], [139, 20], [148, 26], [141, 26]],
  intake: [[194, 20], [201, 20], [195, 26], [188, 26]],
  blade: [134, 247, 17],   // the wing seen edge-on: x0, x1, y. Lined up with the top view's wing root (owner, 2026-12-06): trailing edge leaves the hull at 137 m, leading edge joins at 254 m
  fairing: [[136, 17], [144, 13], [150, 12], [180, 12], [187, 14], [192, 17]],   // where the wing root blends over it
  port: [[200, 25], [133, 35]], stbd: [[200, 70], [133, 60]],   // top view: the engine axis under each wing root (intake, exhaust)
};
export function fillPoly(put, pts, c) {   // whole-pixel scanline fill (no blended edge pixels)
  const ys = pts.map((p) => p[1]);
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
    const yc = y + 0.5, xs = [];
    for (let i = 0; i < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]; if ((y0 <= yc) !== (y1 <= yc)) xs.push(x0 + (yc - y0) * (x1 - x0) / (y1 - y0)); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k] - 0.5); x <= Math.floor(xs[k + 1] - 0.5); x++) put(x, y, c);
  }
}
function strokePoly(put, pts, c, closed = true) {
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    let [x0, y0] = pts[i]; const [x1, y1] = pts[(i + 1) % pts.length];
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy;
    for (;;) { put(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
}

// ---------- the hull pictures (tablet/assets/eng/hull.json, made by tools/make_eng_hull.py) ----------
let HULL = null;
export async function loadHull() {
  if (HULL) return HULL;
  const d = await (await fetch(new URL('../assets/eng/hull.json', import.meta.url))).json();
  const pic = (v, at, add = []) => {   // an offscreen layer: fill, a bright edge, a soft glow outside it
    const m = v.runs.map((r) => { const row = new Uint8Array(v.w); for (let i = 0; i < r.length; i += 2) row.fill(1, r[i], r[i] + r[i + 1]); return row; });
    for (const poly of add) fillPoly((x, y) => { if (y >= 0 && y < v.h && x >= 0 && x < v.w) m[y][x] = 1; }, poly);   // shapes the blueprint mask misses
    const inH = (x, y) => y >= 0 && y < v.h && x >= 0 && x < v.w && m[y][x] === 1;
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 240; const g = cv.getContext('2d');
    const put = (x, y, c) => { g.fillStyle = c; g.fillRect(at.x + x, at.y + y, 1, 1); };
    for (let y = -1; y <= v.h; y++) for (let x = -1; x <= v.w; x++) {
      const n4 = [inH(x + 1, y), inH(x - 1, y), inH(x, y + 1), inH(x, y - 1)];
      if (inH(x, y)) put(x, y, n4.every(Boolean) ? C.hull : C.edge);
      else if (n4.some(Boolean)) put(x, y, C.glow);
    }
    return { cv, m, inH };
  };
  HULL = { top: pic(d.top, TOP), side: pic(d.side, SIDE, [ENGINE.nacelle]) };
  // the engines on the side view: nacelle under the wing blade, dark intake and exhaust openings, the wing-root fairing over it
  const sg = HULL.side.cv.getContext('2d'), sput = (x, y, c) => { sg.fillStyle = c; sg.fillRect(SIDE.x + x, SIDE.y + y, 1, 1); };
  const [b0, b1, by] = ENGINE.blade; for (let x = b0; x <= b1; x++) sput(x, by, C.edge);
  // ... and hidden under the wing roots on the top view (dashed): a layer of its own, drawn only on the systems the engines belong to
  // (owner, 2026-12-06), with the wing-root fairing over the side view's nacelle
  const ecv = document.createElement('canvas'); ecv.width = 320; ecv.height = 240; HULL.engines = ecv;
  const tg = ecv.getContext('2d');
  { const eput = (x, y, c) => { tg.fillStyle = c; tg.fillRect(SIDE.x + x, SIDE.y + y, 1, 1); };
    for (const o of [ENGINE.exhaust, ENGINE.intake]) { fillPoly(eput, o, C.bg); strokePoly(eput, o, C.faint); }   // the intake and exhaust openings
    strokePoly(eput, ENGINE.fairing, C.faint, false); }
  const tput = (x, y, c) => { if ((x + y) % 2) return; tg.fillStyle = c; tg.fillRect(TOP.x + x, TOP.y + y, 1, 1); };
  for (const [[ax, ay], [bx, by2]] of [ENGINE.port, ENGINE.stbd]) for (const d of [-2, 2]) strokePoly(tput, [[ax, ay + d], [bx, by2 + d]], C.faint, false);
  for (const [[ax, ay]] of [ENGINE.port, ENGINE.stbd]) strokePoly((x, y, c) => { tg.fillStyle = c; tg.fillRect(TOP.x + x, TOP.y + y, 1, 1); }, [[ax, ay - 2], [ax, ay + 2]], C.faint, false);
  // the room plan under every page (owner, 2026-12-06: the systems are drawn over the rooms): each room's outline, dim; fires and floods fill rooms
  HULL.rooms = ROOMS.map((r) => { const cols = rows(r, core), at = new Map(cols.map(([x, a, b]) => [x, [a, b]])), has = (x, y) => { const c = at.get(x); return !!c && y >= c[0] && y <= c[1]; };
    const edge = []; for (const [x, a, b] of cols) for (let y = a; y <= b; y++) if (!has(x - 1, y) || !has(x + 1, y) || !has(x, y - 1) || !has(x, y + 1)) edge.push([x, y]);
    const mx = (r.x[0] + r.x[1]) / 2; return { r, cols, edge, comp: mx < COMP_X.aft[1] ? 'aft' : mx < COMP_X.mid[1] ? 'mid' : 'fwd' }; });
  const rcv = document.createElement('canvas'); rcv.width = 320; rcv.height = 240; const rg = rcv.getContext('2d'); rg.fillStyle = C.frame;
  for (const q of HULL.rooms) for (const [x, y] of q.edge) if (!q.r.unused || (x + y) % 2 === 0) rg.fillRect(TOP.x + x, TOP.y + y, 1, 1);
  HULL.roomLayer = rcv;
  return HULL;
}
// ---------- HD (owner, 2026-12-08): the hull traced from the blueprint at 6 x (tools/make_eng_hull.py -> hull_hd.json) ----------
// Drawn on 1920 x 1440 layers in the same colours: the hull, a fine bright edge and a soft glow outside it. Room outlines are smooth paths.
const ZH = 6;
let HULLHD = null, hdLoading = null;
export function loadHullHD() {
  if (HULLHD) return Promise.resolve(HULLHD);
  return (hdLoading ||= (async () => {
    await loadHull();
    const d = await (await fetch(new URL('../assets/eng/hull_hd.json', import.meta.url))).json();
    const layer = (v, at, add = []) => {
      const w = v.w, h = v.h, m = new Uint8Array(w * h);
      v.runs.forEach((r, y) => { for (let i = 0; i < r.length; i += 2) m.fill(1, y * w + r[i], y * w + r[i] + r[i + 1]); });
      if (add.length) {   // shapes the blueprint mask misses (the engine nacelle), filled smooth at the same scale
        const pc = Object.assign(document.createElement('canvas'), { width: w, height: h }), pg = pc.getContext('2d');
        pg.fillStyle = '#fff'; for (const poly of add) { pg.beginPath(); poly.forEach(([x, y], i) => pg[i ? 'lineTo' : 'moveTo']((x + 0.5) * ZH, (y + 0.5) * ZH)); pg.closePath(); pg.fill(); }
        const a = pg.getImageData(0, 0, w, h).data; for (let i = 0; i < w * h; i++) if (a[i * 4 + 3] > 127) m[i] = 1;
      }
      const inM = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1, R = 3;
      const cv = Object.assign(document.createElement('canvas'), { width: 320 * ZH, height: 240 * ZH }), g = cv.getContext('2d');
      const img = g.createImageData(w + 2 * R, h + 2 * R), px = img.data, rgb = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
      const HUL = rgb(C.hull), EDG = rgb(C.edge), GLO = rgb(C.glow);
      for (let y = -R; y < h + R; y++) for (let x = -R; x < w + R; x++) {
        const i = m[y * w + x] === 1 && inM(x, y), near = inM(x + R, y) || inM(x - R, y) || inM(x, y + R) || inM(x, y - R) || inM(x + 2, y + 2) || inM(x - 2, y - 2) || inM(x + 2, y - 2) || inM(x - 2, y + 2);
        const far = !inM(x + R, y) || !inM(x - R, y) || !inM(x, y + R) || !inM(x, y - R) || !inM(x + 2, y + 2) || !inM(x - 2, y - 2) || !inM(x + 2, y - 2) || !inM(x - 2, y + 2);
        const c = i ? (far ? EDG : HUL) : near ? GLO : null; if (!c) continue;
        const q = ((y + R) * (w + 2 * R) + x + R) * 4; px[q] = c[0]; px[q + 1] = c[1]; px[q + 2] = c[2]; px[q + 3] = 255;
      }
      g.putImageData(img, at.x * ZH - R, at.y * ZH - R);
      return cv;
    };
    HULLHD = { top: layer(d.top, TOP), side: layer(d.side, SIDE, [ENGINE.nacelle]) };
    const sg = HULLHD.side.getContext('2d'), [b0, b1, by] = ENGINE.blade; sg.fillStyle = C.edge; sg.fillRect((SIDE.x + b0) * ZH, (SIDE.y + by) * ZH + 2, (b1 - b0 + 1) * ZH, 2);   // the wing edge-on
    return HULLHD;
  })());
}
/** the hull's two views on a screen: the HD layers on an HD screen once loaded, else the pixel ones */
export function drawHull(scr, h = HULL) {
  if (scr.hd && HULLHD) { scr.g.drawImage(HULLHD.top, 0, 0, 320, 240); scr.g.drawImage(HULLHD.side, 0, 0, 320, 240); return; }
  if (h) { drawLayer(scr, h.top.cv); drawLayer(scr, h.side.cv); }
}
/** a room's outline as a smooth path (HD): through the middle of its edge pixels, small steps along the hull's curve smoothed out */
export function roomPath(g, cols, ox, oy) {
  // each point averaged with up to 3 neighbours a side while they stay within 2 pixels of it (a curve), so real corners stay sharp
  const n = cols.length, sm = (k) => cols.map((c, i) => { if (i === 0 || i === n - 1) return c[k]; let s = c[k], w = 1; for (let d = 1; d <= 3; d++) for (const j of [i - d, i + d]) if (j > 0 && j < n - 1 && Math.abs(cols[j][k] - c[k]) <= 2) { s += cols[j][k]; w++; } return s / w; });
  const top = sm(1), bot = sm(2);
  g.beginPath(); g.moveTo(ox + cols[0][0] + 0.5, oy + bot[0] + 0.5);
  for (let i = 0; i < n; i++) g.lineTo(ox + cols[i][0] + 0.5, oy + top[i] + 0.5);
  for (let i = n - 1; i >= 0; i--) g.lineTo(ox + cols[i][0] + 0.5, oy + bot[i] + 0.5);
  g.closePath();
}
/** top and bottom of the hull at x in a view (for doors and flood levels) */
export function span(view, x) {
  const h = HULL && HULL[view]; if (!h) return [0, 0];
  let a = -1, b = -1; for (let y = 0; y < h.m.length; y++) if (h.m[y][x]) { if (a < 0) a = y; b = y; }
  return [a, b];
}
// the pressure hull in the top view without the wings (doors stop at it)
export const core = (x) => (x <= 140 ? span('top', x) : x >= 232 ? span('top', x) : [Math.round(30 - (x - 140) * 16 / 92), Math.round(65 + (x - 140) * 17 / 92)]);

// ---------- the parts kit ----------
const L = (view, pts, medium, live, w = 1) => ({ t: 'L', view, pts, medium, live: !!live, w });
const N = (view, kind, x, y, o = {}) => ({ t: 'N', view, kind, x, y, ...o });
/** a switchable component from engineering.js PARTS */
const P = (view, k, x, y, kind, label, lx, ly, name) => N(view, kind, x, y, { on: part(k), tap: () => togglePart(k), label, lx, ly, id: k, name: name || label });
const T = (view, x, y, s, c = C.dim) => N(view, 'text', x, y, { s, c });

const SPRITE = {
  ring: ['..###..', '.#...#.', '#.....#', '#.....#', '#.....#', '.#...#.', '..###..'],
  valve: ['#.....#', '##...##', '###.###', '##...##', '#.....#'],
};
function sprite(scr, rows, x, y, c) { for (let r = 0; r < rows.length; r++) for (let q = 0; q < rows[r].length; q++) if (rows[r][q] === '#') scr.px(x + q, y + r, c); }

function drawLink(scr, l, f) {
  const o = l.view === 'top' ? TOP : SIDE, [live, dead, hi] = MED[l.medium] || MED.gas;
  let i0 = 0;
  for (let k = 0; k + 1 < l.pts.length; k++) {
    const [x0, y0] = l.pts[k], [x1, y1] = l.pts[k + 1];
    const pick = l.live ? (i) => ((i + i0 - f) % 6 === 0 ? hi : live) : (i) => ((i + i0) % 2 ? dead : (l.w > 1 ? dead : null) || dead);
    const n = scr.line(o.x + x0, o.y + y0, o.x + x1, o.y + y1, null, pick);
    if (l.w > 1) { const hz = Math.abs(x1 - x0) >= Math.abs(y1 - y0); scr.line(o.x + x0 + (hz ? 0 : 1), o.y + y0 + (hz ? 1 : 0), o.x + x1 + (hz ? 0 : 1), o.y + y1 + (hz ? 1 : 0), null, pick); }
    i0 += n - 1;
  }
}

function drawNode(scr, n, f, sel) {
  const o = n.view === 'top' ? TOP : SIDE, X = o.x + n.x, Y = o.y + n.y, on = !!n.on, blink = (f >> 2) % 2 === 0;
  let bw = 7, bh = 7;
  switch (n.kind) {
    case 'pump': case 'fan': {
      if (scr.hd) {   // a ring with a turning impeller (pump: a triangle, fan: a cross)
        const g = scr.g, cx = X + 0.5, cy = Y + 0.5, c = on ? C.white : C.faint, a = on ? f * 0.35 : 0;
        g.lineWidth = 0.7; g.strokeStyle = on ? C.ok : C.bad; g.beginPath(); g.arc(cx, cy, 3, 0, Math.PI * 2); g.stroke();
        g.fillStyle = c; g.strokeStyle = c; g.beginPath();
        if (n.kind === 'pump') { for (let k = 0; k < 3; k++) { const t = a + (k * Math.PI * 2) / 3 - Math.PI / 2; g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(t) * 1.7, cy + Math.sin(t) * 1.7); } g.closePath(); g.fill(); }
        else { for (let k = 0; k < 2; k++) { const t = a + (k * Math.PI) / 2; g.moveTo(cx - Math.cos(t) * 1.8, cy - Math.sin(t) * 1.8); g.lineTo(cx + Math.cos(t) * 1.8, cy + Math.sin(t) * 1.8); } g.lineWidth = 0.6; g.stroke(); }
        break;
      }
      sprite(scr, SPRITE.ring, X - 3, Y - 3, on ? C.ok : C.bad);
      const c = on ? C.white : C.faint, ph = on ? (f >> 1) % 2 : 0;
      if (n.kind === 'pump') { if (ph) { scr.px(X, Y - 1, c); scr.px(X - 1, Y + 1, c); scr.px(X + 1, Y + 1, c); scr.px(X, Y, c); } else { scr.px(X, Y + 1, c); scr.px(X - 1, Y - 1, c); scr.px(X + 1, Y - 1, c); scr.px(X, Y, c); } }
      else if (ph) { scr.rect(X - 1, Y, 3, 1, c); scr.rect(X, Y - 1, 1, 3, c); } else { scr.px(X - 1, Y - 1, c); scr.px(X + 1, Y + 1, c); scr.px(X + 1, Y - 1, c); scr.px(X - 1, Y + 1, c); scr.px(X, Y, c); }
      break;
    }
    case 'valve': bh = 5;
      if (scr.hd) { const g = scr.g, cx = X + 0.5, cy = Y + 0.5; g.fillStyle = on ? C.ok : C.bad; g.beginPath(); g.moveTo(cx - 3, cy - 2.5); g.lineTo(cx, cy); g.lineTo(cx - 3, cy + 2.5); g.closePath(); g.moveTo(cx + 3, cy - 2.5); g.lineTo(cx, cy); g.lineTo(cx + 3, cy + 2.5); g.closePath(); g.fill(); break; }
      sprite(scr, SPRITE.valve, X - 3, Y - 2, on ? C.ok : C.bad); break;
    case 'breaker': {   // two contacts and an arm: closed = level and yellow, open = lifted and red
      bw = 11; bh = 7;
      scr.rect(X - 5, Y, 2, 2, C.dim); scr.rect(X + 4, Y, 2, 2, C.dim);
      if (on) scr.rect(X - 3, Y, 7, 1, MED.power[0]); else scr.line(X - 3, Y, X + 2, Y - 3, C.bad);
      break;
    }
    case 'tank': {
      bw = n.w; bh = n.h; const x0 = X - (n.w >> 1), y0 = Y - (n.h >> 1), lv = Math.max(0, Math.min(1, n.level ?? 0)), fh = Math.round((n.h - 2) * lv);
      scr.rect(x0 + 1, y0 + 1, n.w - 2, n.h - 2, C.bg); scr.rect(x0 + 1, y0 + n.h - 1 - fh, n.w - 2, fh, n.color || MED.water[0]); scr.box(x0, y0, n.w, n.h, n.alarm && blink ? C.bad : C.dim);
      break;
    }
    case 'unit': case 'reactor': {
      bw = n.w; bh = n.h; const x0 = X - (n.w >> 1), y0 = Y - (n.h >> 1);
      scr.rect(x0 + 1, y0 + 1, n.w - 2, n.h - 2, C.bg); scr.box(x0, y0, n.w, n.h, n.fault ? (blink ? C.bad : C.faint) : on ? (n.edge || C.cyan) : C.faint);
      if (n.kind === 'reactor') {   // one quantum fusion drive, twin containment cores (the two power cores in the Engineering room)
        const cc = n.fault ? ((f % 3) ? C.bad : C.bg) : on ? ((f >> 2) % 2 ? C.cyan : '#87DCFF') : C.amber;
        for (const cx of [x0 + 4, x0 + n.w - 8]) { scr.rect(cx, y0 + (n.h >> 1) - 2, 4, 4, cc); }
      } else if (n.inner) scr.text(n.inner, X, y0 + (n.h >> 1) - 4, on ? C.text : C.faint, 'center');
      break;
    }
    case 'nozzle': {
      bw = 5; bh = 4; const c = n.alarm ? (blink ? C.bad : C.amber) : on ? (n.c || MED.agent[0]) : C.faint;
      scr.rect(X - 2, Y - 1, 5, 1, c); scr.rect(X - 1, Y, 3, 1, c); scr.px(X, Y + 1, c);
      if (n.alarm) { const fc = blink ? C.amber : C.bad; scr.px(X - 2, Y - 3, fc); scr.px(X, Y - 4, fc); scr.px(X + 2, Y - 3, fc); scr.px(X - 1, Y - 2, fc); scr.px(X + 1, Y - 2, fc); }
      break;
    }
    case 'door': {   // a watertight door across the hull: shut = solid white, open = a dashed green gap
      const [a, b] = n.span; bw = 5; bh = b - a + 1;
      for (let y = a; y <= b; y++) { const c = n.alarm && blink ? C.bad : on ? ((y % 3) ? null : C.ok) : C.white; if (c) { scr.px(o.x + n.x, o.y + y, c); scr.px(o.x + n.x + 1, o.y + y, c); } }
      if (n.tap) scr.hit(o.x + n.x - 5, o.y + a, 12, b - a + 1, n.tap, true, n.id || '');
      return drawLabel(scr, n, o, X, Y);
    }
    case 'btn': {   // a pixel button with a word on it
      bw = n.w; bh = 11; const x0 = X - (n.w >> 1), y0 = Y - 5, c = n.alarm ? (blink ? C.bad : '#8A1F31') : n.off ? C.faint : n.c || C.cyan;
      scr.rect(x0, y0, n.w, 11, n.alarm || n.fill ? c : C.dark); scr.box(x0, y0, n.w, 11, c); scr.text(n.s, X, y0 + 1, n.alarm || n.fill ? C.white : n.off ? C.faint : C.text, 'center');
      break;
    }
    case 'text': scr.text(n.s, X, Y, n.c, n.align || 'left'); return;
    case 'mark': scr.rect(X - 1, Y - 1, 3, 3, n.c || C.dim); return;   // where a pipe leaves the hull
    default: return;
  }
  if (n.tap && !n.off) scr.hit(X - (bw >> 1) - 2, Y - (bh >> 1) - 2, bw + 4, bh + 4, n.tap, true, n.id || '');
  if (sel && n.id && sel === n.id) scr.box(X - (bw >> 1) - 2, Y - (bh >> 1) - 2, bw + 4, bh + 4, C.white);
  drawLabel(scr, n, o, X, Y);
}
function drawLabel(scr, n, o, X, Y) {
  if (!n.label) return;
  const tx = o.x + n.lx, ty = o.y + n.ly, w = scr.textW(n.label);
  const ax = tx + w < X ? tx + w + 1 : tx > X ? tx - 2 : X, ay = ty + 4;   // the end of the leader next to the text
  if (Math.abs(ax - X) + Math.abs(ay - Y) > 8) scr.line(ax, ay, X + Math.sign(ax - X) * 4, Y + (Math.abs(ax - X) < 5 ? Math.sign(ay - Y) * 4 : 0), C.lead);
  scr.text(n.label, tx, ty, n.on === false ? C.bad : C.dim);
}

// ---------- the ten systems on the ship ----------
// the drive's heat to the two jet pumps: port straight down from Engineering, starboard across under the hub
const heat = (on) => [L('top', [[178, 36], [166, 36], [166, 34]], 'coolant', on), L('top', [[186, 44], [186, 58], [166, 58], [166, 61]], 'coolant', on)];
const sea = (view, x, y) => N(view, 'mark', x, y, { c: MED.sea[0] });
const fusion = (o = {}) => { const e = eng(); return N('top', 'reactor', REACTOR.x, REACTOR.y, { w: REACTOR.w, h: REACTOR.h, on: fusionOk(), fault: e.on.fusion && !fusionOk(), tap: () => setOn('fusion', !e.on.fusion), id: 'fusion', name: 'FUSION DRIVE', ...o }); };

export const SHIP = {
  relays: () => {
    const e = eng(), s = sim.s, bus = s.battery > 0 && e.health.relays > 0, ys = { A: 28, B: 40, C: 56, D: 68 };
    const load = { A: 'A PROPULSION', B: 'B LIFE SUPPORT', C: 'C SENSORS', D: 'D HOTEL' };
    return [
      fusion({ label: 'FUSION DRIVE', lx: 96, ly: 14 }),
      L('top', [[201, 36], [202, 36]], 'power', fusionOk(), 2), L('top', [[202, 26], [202, 70]], 'power', bus, 2),
      ...Object.keys(ys).flatMap((r) => [
        L('top', [[204, ys[r]], [205, ys[r]]], 'power', bus), L('top', [[216, ys[r]], [218, ys[r]]], 'power', bus && e.relays[r]),
        N('top', 'breaker', 210, ys[r], { on: e.relays[r], tap: () => setRelay(r, !e.relays[r]), id: 'relay' + r, name: 'RELAY ' + r }),
        T('top', 220, ys[r] - 4, load[r], bus && e.relays[r] ? MED.power[0] : C.faint)]),
      T('top', 176, 76, 'MAIN BUS', C.dim),
      N('side', 'tank', 190, 23, { w: 18, h: 5, level: s.battery / 100, color: MED.power[0] }), { ...T('side', 178, 21, `BATTERY ${Math.round(s.battery)}%`, C.dim), align: 'right' },
    ];
  },
  propulsion: () => {
    const e = eng(), on = working('propulsion'), intake = on && part('prop.intake'), cool = part('prop.coolant') && e.on.fusion;
    const port = intake && part('prop.port'), stbd = intake && part('prop.stbd');
    return [
      fusion({ label: 'FUSION DRIVE', lx: 206, ly: 40 }),
      // the fusion drive heats the water in both engines (aqua return jets)
      ...heat(fusionOk()),
      // each conformal engine: intake forward under the wing root, the jet pump, the exhaust aft
      L('top', [[199, 25], [170, 30]], 'sea', intake, 2), L('top', [[162, 31], [136, 35]], 'sea', port, 2),
      L('top', [[199, 70], [170, 65]], 'sea', intake, 2), L('top', [[162, 64], [136, 60]], 'sea', stbd, 2),
      P('top', 'prop.port', 166, 30, 'pump', 'PORT JET', 98, 8, 'PORT JET PUMP'), P('top', 'prop.stbd', 166, 65, 'pump', 'STBD JET', 98, 82, 'STBD JET PUMP'),
      N('top', 'nozzle', 133, 35, { on: port, c: MED.sea[2] }), N('top', 'nozzle', 133, 60, { on: stbd, c: MED.sea[2] }),
      T('top', 206, 20, 'INTAKES', C.dim), T('top', 206, 68, 'INTAKES', C.dim),
      // side: water in at the intake, through the engine, out of the exhaust as a jet
      P('side', 'prop.intake', 203, 23, 'valve', 'INTAKE', 210, 6, 'SEA INTAKES'),
      L('side', [[191, 23], [146, 23]], 'sea', intake), L('side', [[136, 25], [112, 27]], 'sea', port || stbd),
      T('side', 56, 23, 'EXHAUST', C.dim),
    ];
  },
  // the Reactor page (owner, 2026-12-06): the quantum fusion drive (twin cores), its coolant loop, the heat it gives the two engines,
  // and the battery it charges. Its health is the Propulsion system's (one plant in the model).
  reactor: () => {
    const e = eng(), s = sim.s, cool = part('prop.coolant') && e.on.fusion, ok = fusionOk(), chg = ok && !s.docked && s.battery < 100;
    return [
      fusion({ label: `FUSION DRIVE ${ok ? 'ONLINE' : e.on.fusion ? 'FAULT' : 'STANDBY'}`, lx: 40, ly: 2 }),
      P('top', 'prop.coolant', 212, 38, 'pump', 'COOLANT PUMP', 226, 52, 'COOLANT PUMP'),
      L('top', [[201, 33], [212, 33], [212, 34]], 'coolant', cool), L('top', [[212, 42], [212, 46], [196, 46], [196, 44]], 'coolant', cool),
      ...heat(ok), T('top', 90, 22, 'HEAT TO JETS', C.dim), T('top', 90, 66, 'HEAT TO JETS', C.dim),
      L('top', [[182, 44], [182, 48], [176, 48]], 'power', ok, 2), T('top', 128, 44, 'MAIN BUS', C.dim),
      N('side', 'tank', 190, 23, { w: 18, h: 5, level: s.battery / 100, color: MED.power[0] }),
      { ...T('side', 178, 21, `BATTERY ${Math.round(s.battery)}% ${s.docked ? 'SHORE' : chg ? 'CHARGING' : ok ? 'FULL' : 'DRAWING'}`, C.dim), align: 'right' },
    ];
  },
  scrubbers: () => {
    const s = sim.s, fan = working('scrubbers') && part('scrub.fan'), lv = (s.scrubbers ?? 100) / 100, a = fan && part('scrub.a'), b = fan && part('scrub.b');
    return [
      L('top', [[262, 48], [246, 48]], 'co2', fan, 2), T('top', 266, 44, 'CABIN', C.dim),
      P('top', 'scrub.fan', 242, 48, 'fan', 'FAN', 236, 84, 'SCRUBBER FAN'),
      L('top', [[238, 48], [233, 48], [233, 38], [232, 38]], 'co2', fan), L('top', [[233, 48], [233, 58], [232, 58]], 'co2', fan),
      P('top', 'scrub.a', 228, 38, 'valve', 'BANK A', 150, 4, 'BANK A VALVE'), P('top', 'scrub.b', 228, 58, 'valve', 'BANK B', 150, 84, 'BANK B VALVE'),
      L('top', [[224, 38], [221, 38]], 'co2', a), L('top', [[224, 58], [221, 58]], 'co2', b),
      N('top', 'tank', 216, 38, { w: 10, h: 8, level: lv, color: MED.co2[0] }), N('top', 'tank', 216, 58, { w: 10, h: 8, level: lv, color: MED.co2[0] }),
      L('top', [[210, 38], [206, 38], [206, 28], [262, 28]], 'air', a), L('top', [[210, 58], [206, 58], [206, 68], [262, 68]], 'air', b),
      T('top', 266, 24, 'CABIN', C.dim), T('top', 266, 64, 'CABIN', C.dim), T('top', 40, 76, `CANISTERS ${Math.round(lv * 100)}%`, C.dim),
    ];
  },
  o2: () => {
    const e = eng(), s = sim.s, mk = o2Making(), feed = working('o2') && part('o2.feed'), backup = !mk && part('o2.tank') && e.o2tank > 0 && s.depth >= 3;
    return [
      L('top', [[262, 40], [246, 40]], 'water', feed), T('top', 266, 37, 'WATER', C.dim),
      P('top', 'o2.feed', 242, 40, 'pump', 'FEED PUMP', 236, 3, 'FEED PUMP'),
      L('top', [[238, 40], [231, 40]], 'water', feed),
      { ...P('top', 'o2.cell', 220, 40, 'unit', 'ELECTROLYSER', 74, 22, 'ELECTROLYSER'), w: 20, h: 10, edge: MED.o2[0] },
      L('top', [[220, 46], [220, 53]], 'o2', mk && part('o2.tank')), L('top', [[226, 40], [226, 30], [262, 30]], 'o2', mk),
      P('top', 'o2.tank', 220, 56, 'valve', 'TANK VALVE', 120, 84, 'O2 TANK VALVE'),
      L('top', [[220, 59], [220, 63]], 'o2', (mk || backup) && part('o2.tank')),
      N('top', 'tank', 220, 68, { w: 14, h: 9, level: e.o2tank / 100, color: MED.o2[0] }),
      L('top', [[228, 68], [256, 68], [256, 31]], 'o2', backup), T('top', 234, 74, `TANK ${Math.round(e.o2tank)}%`, C.dim), T('top', 266, 26, 'CABIN', C.dim),
    ];
  },
  water: () => {
    const e = eng(), mk = desalMaking(), intake = working('water') && part('water.intake'), dist = part('water.dist') && e.water > 0;
    return [
      sea('top', 246, 78), P('top', 'water.intake', 246, 72, 'valve', 'INTAKE', 180, 86, 'SEA INTAKE'),
      L('top', [[246, 69], [246, 64], [251, 64]], 'sea', intake), P('top', 'water.hp', 255, 64, 'pump', 'HP PUMP', 222, 86, 'HP PUMP'),
      L('top', [[259, 64], [262, 64]], 'sea', mk), { ...N('top', 'unit', 270, 64, { w: 14, h: 8, on: mk, edge: MED.water[0] }), label: 'RO UNIT', lx: 268, ly: 76 },
      L('top', [[270, 60], [270, 52]], 'water', mk), N('top', 'tank', 270, 46, { w: 14, h: 11, level: e.water / 100, color: MED.water[0] }),
      L('top', [[277, 66], [284, 66], [284, 68]], 'sea', mk), sea('top', 284, 69),
      L('top', [[263, 46], [255, 46], [255, 41]], 'water', dist), P('top', 'water.dist', 255, 37, 'pump', 'DISTRIBUTION', 190, 2, 'DISTRIBUTION PUMP'),
      L('top', [[255, 33], [255, 28], [290, 28]], 'water', dist), L('top', [[251, 37], [236, 37], [236, 22]], 'water', dist),
      T('top', 280, 43, `${Math.round(e.water)}%`, C.dim), T('top', 40, 14, 'TO GALLEY, SHOWERS, HEADS', C.faint),
    ];
  },
  hvac: () => {
    const e = eng(), s = sim.s, run = hvacRunning(), seaOn = working('hvac') && part('hvac.sea');
    return [
      sea('top', 250, 78), L('top', [[250, 77], [250, 70]], 'sea', seaOn), P('top', 'hvac.sea', 250, 66, 'pump', 'SEA PUMP', 238, 86, 'SEA PUMP'),
      L('top', [[254, 66], [261, 66]], 'sea', seaOn), N('top', 'unit', 268, 66, { w: 12, h: 8, on: seaOn, edge: MED.sea[0] }), L('top', [[274, 66], [280, 66], [280, 70]], 'sea', seaOn), sea('top', 280, 71),
      L('top', [[268, 62], [268, 55], [262, 55]], 'coolant', run), P('top', 'hvac.comp', 258, 55, 'pump', 'HEAT PUMP', 180, 84, 'HEAT PUMP'),
      L('top', [[258, 51], [258, 40]], 'coolant', run), P('top', 'hvac.fan', 258, 36, 'fan', 'CABIN FAN', 200, 2, 'CABIN FAN'),
      L('top', [[254, 36], [206, 36]], 'air', run, 2), L('top', [[262, 36], [290, 36]], 'air', run, 2),
      T('top', 40, 14, `CABIN ${e.cabin.toFixed(1)}°C`, C.text), T('top', 40, 24, `SEA ${s.temp.toFixed(1)}°C`, C.dim),
      N('top', 'btn', 50, 74, { w: 18, s: '−', tap: () => setCabin(e.set - 1), id: 'cooler', name: 'COOLER', off: e.set <= 18 }),
      T('top', 62, 70, `SET ${e.set}°C`, C.text),
      N('top', 'btn', 124, 74, { w: 18, s: '+', tap: () => setCabin(e.set + 1), id: 'warmer', name: 'WARMER', off: e.set >= 24 }),
    ];
  },
  fire: () => {
    const e = eng(), main = working('fire') && part('fire.main'), xs = { aft: 186, mid: 250, fwd: 287 };   // a nozzle in each compartment: the hub, the corridor, the bridge
    return [
      N('top', 'tank', 236, 66, { w: 8, h: 14, level: e.agent / 100, color: MED.agent[0], label: `AGENT ${Math.round(e.agent)}%`, lx: 250, ly: 86 }),
      L('top', [[236, 58], [236, 55]], 'agent', main), P('top', 'fire.main', 236, 52, 'valve', 'MASTER VALVE', 150, 84, 'MASTER VALVE'),
      L('top', [[236, 49], [236, 48]], 'agent', main), L('top', [[186, 48], [287, 48]], 'agent', main),
      ...Object.entries(xs).map(([c, x]) => {
        const burn = e.fire && e.fire.comp === c;
        return N('top', 'nozzle', x, 45, { on: main, alarm: burn, tap: burn ? () => discharge() : null, id: 'nozzle.' + c, name: burn ? 'DISCHARGE' : '', label: burn ? 'FIRE: TAP' : null, lx: x - 20, ly: 22 });
      }),
      N('top', 'btn', 70, 74, { w: 50, s: e.armed ? 'AUTO' : 'MANUAL', c: e.armed ? C.ok : C.amber, tap: () => setArmed(!e.armed), id: 'fire.auto', name: e.armed ? 'AUTO: ARMED' : 'AUTO: MANUAL' }),
      T('top', 40, 14, `${Math.floor(e.agent / 25)} SHOTS LEFT`, C.dim),
    ];
  },
  bulkheads: () => {
    const e = eng();
    const door = (c) => { const x = FRAMES[c]; return N('top', 'door', x, 48, { span: core(x), on: e.bulk[c], alarm: e.leak[c], tap: () => setBulkhead(c, !e.bulk[c]), id: 'door.' + c, name: `${BULK_NAME[c]} BULKHEAD`, label: `${c === 'fwd' ? 'FWD' : 'MID'} DOOR ${e.bulk[c] ? 'OPEN' : 'SHUT'}`, lx: c === 'fwd' ? 230 : 134, ly: 2 }); };
    const bilge = (c, x) => { const fl = part('bulk.pump.' + c) && e.flood[c] > 0, b = span('side', x)[1]; return [P('side', 'bulk.pump.' + c, x, FLOOR + 1, 'pump', null, 0, 0, `${c === 'fwd' ? 'FORWARD' : 'AFT'} BILGE PUMP`), L('side', [[x, FLOOR + 5], [x, b]], 'sea', fl)]; };
    return [door('aft'), door('fwd'), ...bilge('aft', 150), ...bilge('fwd', 284),
      T('top', 40, 66, `FLOOD AFT ${Math.round(e.flood.aft)}%${e.leak.aft ? ' LEAK' : ''}`, e.leak.aft ? C.bad : C.dim),
      T('top', 40, 76, `FLOOD FWD ${Math.round(e.flood.fwd)}%${e.leak.fwd ? ' LEAK' : ''}`, e.leak.fwd ? C.bad : C.dim)];
  },
  ballast: () => {
    const e = eng(), s = sim.s, fill = Math.min(1, s.depth / 600), hp = working('ballast') && part('air.bank') && e.air > 0, bl = !!e.blowing, lv = bl ? fill * 0.3 : fill;
    return [
      N('side', 'tank', 160, 9, { w: 16, h: 7, level: e.air / 100, color: MED.air[0] }), P('side', 'air.bank', 176, 9, 'valve', 'BANK VALVE', 136, 21, 'AIR BANK VALVE'),
      L('side', [[180, 9], [250, 9], [250, 19]], 'air', hp && bl), L('side', [[152, 9], [118, 9], [118, 19]], 'air', hp && bl),
      N('side', 'tank', 250, 22, { w: 18, h: 5, level: lv, color: MED.sea[0] }), N('side', 'tank', 118, 22, { w: 18, h: 5, level: lv, color: MED.sea[0] }),
      T('top', 230, 86, 'FORE TANK', C.dim), T('top', 90, 86, 'AFT TANK', C.dim), T('top', 226, 2, `AIR BANK ${Math.round(e.air)}%`, C.dim),
      N('top', 'btn', 70, 8, { w: 56, s: bl ? 'BLOWING' : 'BLOW', alarm: true, tap: e.air >= BLOW_AIR && s.depth >= 1 ? () => blow() : null, off: !(e.air >= BLOW_AIR && s.depth >= 1), id: 'blow', name: 'EMERGENCY BLOW' }),
      T('top', 40, 16, 'EMERGENCY BLOW', C.dim), T('top', 40, 26, `NEEDS ${BLOW_AIR}% AIR`, C.faint),
    ];
  },
  air: () => {
    const e = eng(), s = sim.s, ch = airCharging(), intake = working('air') && part('air.intake') && s.depth < 20;
    return [
      L('side', [[214, -1], [214, 4]], 'air', intake), P('side', 'air.intake', 214, 7, 'valve', 'SNORKEL', 222, 5, 'SNORKEL INTAKE'),
      L('side', [[210, 7], [204, 7]], 'air', intake), P('side', 'air.comp', 200, 9, 'pump', 'COMPRESSOR', 60, 23, 'COMPRESSOR'),
      L('side', [[196, 9], [190, 9]], 'air', ch), N('side', 'unit', 184, 9, { w: 10, h: 7, on: ch, edge: MED.air[0] }),
      L('side', [[179, 9], [176, 9]], 'air', ch), P('side', 'air.bank', 172, 9, 'valve', 'BANK VALVE', 136, 21, 'AIR BANK VALVE'),
      L('side', [[168, 9], [164, 9]], 'air', ch && part('air.bank')), N('side', 'tank', 156, 10, { w: 14, h: 8, level: e.air / 100, color: MED.air[0] }),
      T('top', 40, 14, `AIR BANK ${Math.round(e.air * 2.5)} BAR`, C.text), T('top', 40, 24, s.depth < 20 ? 'NEAR THE SURFACE' : 'SNORKEL BELOW 20 M', s.depth < 20 ? C.dim : C.amber),
    ];
  },
};

/** Draw the ship (both views), the casualties on it, and the chosen system. Returns the tappable parts (for the strip's last-tapped line). */
export function drawShip(scr, id, f, sel, onPart) {
  if (!HULL) return;
  drawHull(scr);
  const e = eng(), blink = (f >> 2) % 2 === 0, casualty = !!e.fire || e.flood.aft > 0 || e.flood.fwd > 0;
  // the engines (dashed) only on the systems they belong to; the bulkheads only where the compartments matter (owner, 2026-12-06)
  if (scr.hd) { const g = scr.g; g.strokeStyle = C.frame; g.lineWidth = 0.5; g.lineJoin = 'round'; for (const q of HULL.rooms) { g.setLineDash(q.r.unused ? [1, 1] : []); roomPath(g, q.cols, TOP.x, TOP.y); g.stroke(); } g.setLineDash([]); }
  else drawLayer(scr, HULL.roomLayer);   // the rooms, dim, under every system
  if (id === 'propulsion' || id === 'reactor') drawLayer(scr, HULL.engines);
  // the floor of the one level in the side view
  for (let x = 40; x < 290; x += 2) { const [a, b] = span('side', x); if (a >= 0 && FLOOR > a + 1 && FLOOR < b) scr.px(SIDE.x + x, SIDE.y + FLOOR, C.deck); }
  if (id === 'bulkheads' || id === 'fire' || casualty) for (const c of ['aft', 'fwd']) {
    const x = FRAMES[c], [a, b] = core(x), [sa, sb] = span('side', x);
    for (let y = a + 1; y < b; y += 2) scr.px(TOP.x + x, TOP.y + y, C.frame);
    for (let y = sa + 1; y < sb; y += 2) scr.px(SIDE.x + x, SIDE.y + y, C.frame);
  }
  // flooding: water fills the compartment's rooms (top view, thicker as it rises) and rises in the side view; fire: its rooms flash red
  for (const q of HULL.rooms) {
    const fl = q.comp !== 'mid' ? e.flood[q.comp] || 0 : 0, burn = e.fire && e.fire.comp === q.comp;
    if (fl > 0) for (const [x, a, b] of q.cols) for (let y = a; y <= b; y++) { const h = (x * 37 + y * 61) % 100; if (h < 70) scr.px(TOP.x + x, TOP.y + y, MED.sea[(x + y + (f >> 1)) % 5 ? 0 : 2]); }   // water: the same intensity whatever the level; the level is the side view's (owner, 2026-12-08)
    if (burn && blink) { const fi = fireIntensity(); for (const [x, a, b] of q.cols) for (let y = a; y <= b; y++) if ((x + 2 * y) % 4 === 0 && ((x * 37 + y * 61) % 100) < fi * 100) scr.px(TOP.x + x, TOP.y + y, C.bad); }   // fire: the intensity falls as it is put out, the area stays
  }
  for (const c of ['aft', 'fwd']) {
    if (!(e.flood[c] > 0)) continue;
    const [x0, x1] = COMP_X[c];
    for (let x = x0; x < x1; x++) { const [a, b] = span('side', x); if (a < 0) continue; const top = Math.round(b - (b - a) * e.flood[c] / 100); for (let y = Math.max(a + 1, top); y < b; y++) scr.px(SIDE.x + x, SIDE.y + y, y === Math.max(a + 1, top) ? C.white : MED.sea[(x + y + (f >> 1)) % 4 ? 0 : 2]); }   // a bright waterline: the level is what moves
  }
  if (e.fire && blink) {
    const [x0, x1] = COMP_X[e.fire.comp];
    { const fi = fireIntensity(); for (let x = x0 + 1; x < x1; x += 2) { const [sa, sb] = span('side', x); for (let y = sa + 2; y < sb - 1; y += 3) if (((x * 37 + y * 61) % 100) < fi * 100) scr.px(SIDE.x + x, SIDE.y + y, C.bad); } }
  }
  if (!SHIP[id]) return [];
  const items = SHIP[id]();
  for (const it of items) if (it.tap) { const t = it.tap; it.tap = () => { const r = t(); if (onPart) onPart(it, r); }; }
  for (const it of items) if (it.t === 'L') drawLink(scr, it, f);
  for (const it of items) if (it.t === 'N') drawNode(scr, it, f, sel);
  return items.filter((it) => it.t === 'N' && it.tap);
}
