// The launch bay computer's port diagram (owner, 2026-12-03, from a reference screen of the show's docking computer):
// the hull as a ring, seen from above; six docking ports round it, each a ladder-like track from the hub out to the hull.
// Owner, 2026-12-06: turned a quarter turn so the bow points right like the other ship pictures (the Tern's port 2 on top, Remora's
// port 5 at the bottom: docs/SHIP_LAYOUT.md), and drawn in pixels on a native 320 x 240 screen (pxcanvas.js) like the engineering computer.
// Ports 1, 3, 4 and 6 are the AURAs', port 2 is the Tern's, port 5 is Remora's. Each docking port has an inner door and outer doors (owner, 2026-12-03).
// The craft are drawn like the navigation map's icons, in palette colours: AURA a yellow diamond with its code, Remora a violet-grey box 'Rm',
// the Tern a T in a square on skids (craftIcons.js), and (no ship icon at the hub).
// A craft sits on its track: at the inner end in its cradle, moving out as it launches and in as it is recovered. The outer doors are two
// thick lines at the hull: white shut, red open. The picked port's track is red, its craft yellow. Colours from data/palette.json only.
import { sim, AURA_CODES } from './sim.js';
import { bay, shuttle, opStep, tubeStatus, stepNames } from './bayops.js';
import { fillPoly } from './engShip.js';
import { drawTern } from './craftIcons.js';

/** Port -> craft. */
export const PORTS = { 1: { aura: 1 }, 2: { craft: 'shuttle' }, 3: { aura: 2 }, 4: { aura: 3 }, 5: { craft: 'rov' }, 6: { aura: 4 } };
export const portOfAura = (n) => +Object.keys(PORTS).find((p) => PORTS[p].aura === n);
const ANG = { 1: 235, 2: 270, 3: 305, 4: 125, 5: 90, 6: 55 };   // degrees clockwise from the bow (drawn to the right): numbered left to right, top row then bottom (owner, 2026-12-06)
const C = { bg: '#0B0F1A', hull: '#2673AD', hullHi: '#3DA8E3', track: '#5CD1D4', dim: '#354F6B', red: '#E04358', open: '#FF004D', yel: '#FFB838', white: '#D8E6F2', craft: '#5CD1D4', violet: '#A1B1C4', aura: '#FFE066', auraIn: '#145466', dead: '#8A1F31', tern: '#5C1622', rm: '#544F63', rmHi: '#D4E0ED', ink: '#FFFDF5' };

/** What a port is doing now: { t (position on the track, 0 inner door .. 1 outer doors, >1 outside; null when the craft is away), open (outer doors),
 *  inner (the inner door), lock, step, kind, out, label }. */
const REST = 0.3, at0 = (launch, f) => (launch ? REST + 0.95 * f : 1.25 - 0.95 * f);
export function portState(p) {
  const s = sim.s, b = bay(), P = PORTS[p];
  if (P.aura) {   // an AURA's docking port has no inner door step: it stays shut
    const n = P.aura, w = s.auras.find((q) => q.n === n), tb = b.tubes[n], ts = tubeStatus(n);
    if (tb) { const f = Math.min(1, tb.t / (tb.dur || 1)), launch = tb.kind === 'launch', open = launch ? f >= 0.5 : f < 0.5;
      return { t: at0(launch, f), open, inner: false, lock: launch ? (f < 0.25 ? 'DRY' : 'FLOODED') : (f < 0.5 ? 'FLOODED' : f < 0.75 ? 'PUMPING' : 'DRY'), step: ts && ts.step, kind: tb.kind, label: launch ? 'LAUNCHING' : 'RECOVERING' }; }
    if (w) return { t: w.arrived ? 1.2 : null, open: false, inner: false, lock: 'DRY', out: true, label: w.arrived ? 'ALONGSIDE' : 'OUT' };
    return { t: REST, open: false, inner: false, lock: 'DRY', label: 'IN CRADLE' };
  }
  const op = b.ops[P.craft] || null;
  if (op) {
    const f = Math.min(1, op.t / ((op.dur + (op.air || 0)) || 1)), step = opStep(op) || '', launch = op.kind === 'launch';
    const L = stepNames(op), i = L.indexOf(step), ci = L.indexOf('Closing the inner doors'), oi = L.indexOf('Opening the inner doors');
    const inner = launch ? ci >= 0 && i < ci : oi >= 0 && i >= oi;   // Remora is hoisted in through the inner door before it shuts; recoveries open it once the airlock is dry
    const open = /Opening the outer|Away|Guiding/.test(step), lock = /Flooding/.test(step) ? 'FLOODING' : /Pumping/.test(step) ? 'PUMPING' : open || (!launch && i < oi) ? 'FLOODED' : 'DRY';
    return { t: at0(launch, f), open, inner, lock, step, kind: op.kind, label: launch ? 'LAUNCHING' : 'RECOVERING' };
  }
  if (P.craft === 'rov') { const r = s.rov; if (r) return { t: null, open: !r.lost, inner: false, lock: r.lost ? 'DRY' : 'FLOODED', out: true, tether: !r.lost, label: r.lost ? 'LOST' : 'OUT · TETHER' };
    return { t: REST, open: false, inner: false, lock: 'DRY', label: 'IN CRADLE' }; }
  const sh = shuttle(); if (sh.state !== 'bay') return { t: null, open: false, inner: false, lock: 'DRY', out: true, label: 'OUT' };
  return { t: REST, open: false, inner: false, lock: 'DRY', label: 'IN CRADLE' };
}

// door positions 0 (shut) .. 1 (open), eased in real time; drawBay asks for another frame while any door is still moving
const DOOR_S = 0.9, doorPos = {}; let doorT = 0, frameDt = 0, moving = false;
function ease(key, target) {
  const dt = frameDt, v = doorPos[key] == null ? target : doorPos[key];
  const nv = v < target ? Math.min(target, v + dt / DOOR_S) : Math.max(target, v - dt / DOOR_S);
  doorPos[key] = nv; if (nv !== target) moving = true;
  return nv * nv * (3 - 2 * nv);   // smooth start and stop
}
let CX = 160, CY = 120, R = 96, U = R / 200;   // the ring's centre and radius in art pixels; U: one unit of the old diagram
/** a point at angle a (degrees clockwise from the bow) and radius r; the bow is to the right */
const P = (a, r) => { const t = ((a + 90) * Math.PI) / 180; return [Math.round(CX + Math.sin(t) * r), Math.round(CY - Math.cos(t) * r)]; };
const ring = (scr, r, c, gap) => {   // a circle of pixels, open for gap degrees round the bow and the stern
  for (let i = 0; i < 720; i++) { const a = i / 2, d = Math.min(a % 180, 180 - (a % 180)); if (d < gap) continue; const [x, y] = P(a, r); scr.px(x, y, c); }
};
const thick = (scr, x0, y0, x1, y1, c) => { scr.line(x0, y0, x1, y1, c); scr.line(x0 + 1, y0, x1 + 1, y1, c); scr.line(x0, y0 + 1, x1, y1 + 1, c); };

/** Draw the diagram on the pixel screen; onPick(p) when a port is tapped; redraw() is called for the next frame while a door swings. */
export function drawBay(scr, sel, onPick, redraw, geom = null) {   // geom: { cx, cy, r } the ring's place and size (the Launch Bay page's left half), and the screen is not cleared
  if (geom) { CX = geom.cx; CY = geom.cy; R = geom.r; } else { CX = 160; CY = 120; R = 96; } U = R / 200;
  { const now = Date.now(); frameDt = doorT && now - doorT < 1000 ? (now - doorT) / 1000 : 0.016; doorT = now; moving = false; }
  if (!geom) scr.clear(C.bg);
  // the hull: a double ring, open at the bow and the stern, and a scatter of radial ticks outside
  for (let a = 0; a < 360; a += 15) { if ([0, 180, ...Object.values(ANG)].includes(a)) continue; const [x1, y1] = P(a, R + 4), [x2, y2] = P(a, R + (a % 45 ? 7 : 12)); scr.line(x1, y1, x2, y2, C.dim); }
  for (const r of [R, R - 1, R - 2]) ring(scr, r, C.hull, 16);
  ring(scr, R - 5, C.hullHi, 16);
  for (const a of [0, 180]) {   // bow and stern notches with a T mark
    const pts = [P(a - 16, R - 1), P(a - 7, R - 16), P(a + 7, R - 16), P(a + 16, R - 1)];
    for (let i = 0; i < 3; i++) thick(scr, ...pts[i], ...pts[i + 1], C.hull);
    const [tx, ty] = P(a, R + 4), [bx, by] = P(a, R + 16), [l1x, l1y] = P(a - 7, R + 16), [l2x, l2y] = P(a + 7, R + 16);
    scr.line(tx, ty, bx, by, C.white); scr.line(l1x, l1y, l2x, l2y, C.white);
  }
  // the spine: the keel tube bow to stern, with the hub's two round hatches
  const r0 = R * 0.3, sp = Math.round(9 * U);
  for (const d of [-sp, 0, sp]) { scr.line(CX - R + 17, CY + d, CX - Math.round(r0 * 0.75), CY + d, C.hullHi); scr.line(CX + Math.round(r0 * 0.75), CY + d, CX + R - 17, CY + d, C.hullHi); }
  for (const hx of [CX - Math.round(r0 * 0.75), CX + Math.round(r0 * 0.75)]) for (let i = 0; i < 24; i++) { const t = (i / 24) * 6.2832; scr.px(Math.round(hx + Math.cos(t) * 3), Math.round(CY + Math.sin(t) * 3), C.hullHi); }
  for (const p of [1, 2, 3, 4, 5, 6]) {
    // a short wide track (four rungs) from the inner door out to the hull, leaving room inside for the door to swing
    const a = ANG[p], st = portState(p), picked = +sel === p, inner = R * 0.5, outer = R - 3, half = Math.round((PORTS[p].aura ? 21 : 23) * U);
    const t = ((a + 90) * Math.PI) / 180, ux = Math.sin(t), uy = -Math.cos(t), nx = -uy, ny = ux, at = (k) => [CX + ux * (inner + (outer - inner) * k), CY + uy * (inner + (outer - inner) * k)];
    const tc = picked ? C.red : st.out ? C.dim : C.track;
    const [ax, ay] = at(0), [bx, by] = at(1), R2 = Math.round;
    for (const sgn of [-1, 1]) (picked ? thick : (s2, ...q) => s2.line(...q))(scr, R2(ax + nx * half * sgn), R2(ay + ny * half * sgn), R2(bx + nx * half * sgn), R2(by + ny * half * sgn), tc);
    for (let k = 1; k <= 4; k++) { const [x, y] = at(k / 5); scr.line(R2(x - nx * half), R2(y - ny * half), R2(x + nx * half), R2(y + ny * half), tc); }
    // the doors swing (owner, 2026-12-03): each door eases towards open (1) or shut (0) over DOOR_S real seconds
    const io = ease(p + 'i', st.inner ? 1 : 0), oo = ease(p + 'o', st.open ? 1 : 0);
    { const hx = ax - nx * half, hy = ay - ny * half, L = 2 * half * (1 - 0.1 * io), th = 1.05 * io, c = Math.cos(th), sn = Math.sin(th);   // the inner door: one leaf; open, it swings in (red)
      thick(scr, R2(hx), R2(hy), R2(hx + (nx * c - ux * sn) * L), R2(hy + (ny * c - uy * sn) * L), io > 0.02 ? C.open : C.white); }
    const [mx, my] = at(1.02);   // the outer doors: two leaves at the hull; open they swing out (red)
    for (const sgn of [-1, 1]) {
      const sx = mx + nx * half * sgn, sy = my + ny * half * sgn, ox1 = mx + nx * (half + 4) * sgn + ux * 10, oy1 = my + ny * (half + 4) * sgn + uy * 10;
      thick(scr, R2(sx), R2(sy), R2(mx + (ox1 - mx) * oo), R2(my + (oy1 - my) * oo), oo > 0.02 ? C.open : C.white);
    }
    if (st.tether) {   // Remora's tether: a dashed curve out of the open doors
      const [ex, ey] = at(1.3), qx = ex + nx * (half + 7), qy = ey + ny * (half + 7);
      for (let i = 0; i <= 24; i++) { if ((i >> 1) % 2) continue; const k = i / 24, x = (1 - k) * (1 - k) * mx + 2 * (1 - k) * k * ex + k * k * qx, y = (1 - k) * (1 - k) * my + 2 * (1 - k) * k * ey + k * k * qy; scr.px(R2(x), R2(y), C.yel); }
    }
    // the craft on its track, in the navigation map's colours
    if (st.t != null) {
      const [x0, y0] = at(st.t), x = R2(x0), y = R2(y0);
      if (PORTS[p].aura) {
        const q = sim.s.auras.find((w) => w.n === PORTS[p].aura), k = 9, col = q && q.dead ? C.red : C.aura, d = [[x, y - k], [x + k, y], [x, y + k], [x - k, y]];
        fillPoly(scr.px, d, C.auraIn); for (let i = 0; i < 4; i++) scr.line(...d[i], ...d[(i + 1) % 4], col);
        scr.text(AURA_CODES[PORTS[p].aura - 1].toUpperCase(), x, y - 4, C.ink, 'center');
      } else if (PORTS[p].craft === 'shuttle') {   // the Tern: a T in a square on two skids
        const dead = shuttle().dead, hi = dead ? C.dim : '#E04358';
        scr.rect(x - 6, y - 7, 13, 12, dead ? C.dead : C.tern); scr.box(x - 6, y - 7, 13, 12, hi);
        scr.rect(x - 3, y - 4, 7, 1, C.ink); scr.rect(x, y - 4, 1, 7, C.ink);
        scr.line(x - 4, y + 5, x - 5, y + 7, hi); scr.line(x + 4, y + 5, x + 5, y + 7, hi); scr.rect(x - 7, y + 8, 4, 1, hi); scr.rect(x + 4, y + 8, 4, 1, hi);
      } else {   // Remora: a box marked RM
        scr.rect(x - 8, y - 6, 17, 12, C.rm); scr.box(x - 8, y - 6, 17, 12, C.rmHi); scr.text('RM', x, y - 4, C.ink, 'center');
      }
    }
    // the port number on the track's line, outside the hull
    const [lx, ly] = P(a, R + 12);
    if (picked) { scr.rect(lx - 5, ly - 6, 11, 12, C.bg); scr.box(lx - 5, ly - 6, 11, 12, C.yel); }
    scr.text(String(p), lx - 2, ly - 4, picked ? C.yel : C.white);
    // tap areas: the track (a box round it) and the number
    const xs = [ax + nx * half, ax - nx * half, bx + nx * half, bx - nx * half], ys = [ay + ny * half, ay - ny * half, by + ny * half, by - ny * half];
    const bx0 = Math.min(...xs), by0 = Math.min(...ys);
    scr.hit(bx0, by0, Math.max(...xs) - bx0, Math.max(...ys) - by0, () => onPick && onPick(p), false, 'port.' + p);
    scr.hit(lx - 8, ly - 9, 17, 18, () => onPick && onPick(p), true, 'num.' + p);
  }
  if (moving && redraw) requestAnimationFrame(redraw);   // a door is still swinging: draw the next frame
}

/** The HD version (Display > Consoles: HD): drawn smooth on a canvas at the screen's resolution, bow to the right like the pixel one.
 *  Returns the port hit areas for taps (CSS px). */
export function drawBayHD(canvas, sel) {
  const ctx = canvas.getContext('2d'), w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return [];
  const dpr = Math.min(window.devicePixelRatio || 1, 2); if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  { const now = Date.now(); frameDt = doorT && now - doorT < 1000 ? (now - doorT) / 1000 : 0.016; doorT = now; moving = false; }
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 44, r0 = R * 0.3, u = R / 200, P = (a, r) => { const t = ((a + 90) * Math.PI) / 180; return [cx + Math.sin(t) * r, cy - Math.cos(t) * r]; };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // the hull: a double ring, notched at the bow and the stern, and a scatter of radial ticks outside
  ctx.strokeStyle = C.dim; ctx.lineWidth = 1.2 * u;
  for (let a = 0; a < 360; a += 15) { if ([0, 180, ...Object.values(ANG)].includes(a)) continue; const [x1, y1] = P(a, R + 6 * u), [x2, y2] = P(a, R + (a % 45 ? 14 : 26) * u); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  for (const [rr, col, lw] of [[R, C.hull, 7 * u], [R - 9 * u, C.hullHi, 2 * u]]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, rr, (16 * Math.PI) / 180, ((180 - 16) * Math.PI) / 180); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, rr, ((180 + 16) * Math.PI) / 180, ((360 - 16) * Math.PI) / 180); ctx.stroke(); }
  for (const a of [0, 180]) {   // bow and stern notches with a T mark
    const [x1, y1] = P(a - 16, R), [x2, y2] = P(a - 7, R - 34 * u), [x3, y3] = P(a + 7, R - 34 * u), [x4, y4] = P(a + 16, R);
    ctx.strokeStyle = C.hull; ctx.lineWidth = 5 * u; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4); ctx.stroke();
    const [tx, ty] = P(a, R + 8 * u), [bx, by] = P(a, R + 34 * u), [l1x, l1y] = P(a - 7, R + 34 * u), [l2x, l2y] = P(a + 7, R + 34 * u);
    ctx.strokeStyle = C.white; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(bx, by); ctx.moveTo(l1x, l1y); ctx.lineTo(l2x, l2y); ctx.stroke();
  }
  // the hub and its spine (the keel tube bow to stern)
  ctx.strokeStyle = C.hullHi; ctx.lineWidth = 2 * u;
  for (const sy of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(cx - R + 36 * u, cy + sy * 9 * u); ctx.lineTo(cx - r0 * 0.75, cy + sy * 9 * u); ctx.moveTo(cx + r0 * 0.75, cy + sy * 9 * u); ctx.lineTo(cx + R - 36 * u, cy + sy * 9 * u); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(cx - r0 * 0.75, cy, 5 * u, 0, 6.2832); ctx.moveTo(cx + r0 * 0.75 + 5 * u, cy); ctx.arc(cx + r0 * 0.75, cy, 5 * u, 0, 6.2832); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';   // no ship icon at the hub (owner, 2026-12-04)
  const hits = [];
  for (const p of [1, 2, 3, 4, 5, 6]) {
    // a short wide track (four rungs) from the inner door out to the hull, leaving room inside for the door to swing
    const a = ANG[p], st = portState(p), picked = +sel === p, inner = R * 0.5, outer = R - 6 * u, half = (PORTS[p].aura ? 21 : 23) * u;
    const ux = Math.sin(((a + 90) * Math.PI) / 180), uy = -Math.cos(((a + 90) * Math.PI) / 180), nx = -uy, ny = ux, at = (t) => [cx + ux * (inner + (outer - inner) * t), cy + uy * (inner + (outer - inner) * t)];
    ctx.strokeStyle = picked ? C.red : C.track; ctx.lineWidth = (picked ? 3 : 2) * u; ctx.globalAlpha = picked || !st.out ? 1 : 0.6;
    const [ax, ay] = at(0), [bx, by] = at(1);
    for (const sgn of [-1, 1]) { ctx.beginPath(); ctx.moveTo(ax + nx * half * sgn, ay + ny * half * sgn); ctx.lineTo(bx + nx * half * sgn, by + ny * half * sgn); ctx.stroke(); }
    for (let k = 1; k <= 4; k++) { const [x, y] = at(k / 5); ctx.beginPath(); ctx.moveTo(x - nx * half, y - ny * half); ctx.lineTo(x + nx * half, y + ny * half); ctx.stroke(); }
    ctx.globalAlpha = 1;
    const DOOR = 6 * u;
    // the doors swing (owner, 2026-12-03: they snapped shut after a launch): each door eases towards open (1) or shut (0) over DOOR_S real seconds
    const io = ease(p + 'i', st.inner ? 1 : 0), oo = ease(p + 'o', st.open ? 1 : 0);
    // the inner door: one leaf across the inner end; open, it swings in towards the middle of the ship (red)
    ctx.strokeStyle = io > 0.02 ? C.open : C.white; ctx.lineWidth = DOOR;
    { const hx = ax - nx * half, hy = ay - ny * half, L = 2 * half * (1 - 0.1 * io), th = 1.05 * io, c = Math.cos(th), sn = Math.sin(th);
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + (nx * c - ux * sn) * L, hy + (ny * c - uy * sn) * L); ctx.stroke(); }
    // the outer doors: two leaves at the hull; shut they close the mouth (blue), open they swing out (red)
    const [mx, my] = at(1.02);
    ctx.strokeStyle = oo > 0.02 ? C.open : C.white; ctx.lineWidth = DOOR;
    for (const sgn of [-1, 1]) {
      const sx = mx + nx * half * sgn, sy = my + ny * half * sgn, cx1 = mx, cy1 = my, ox1 = mx + nx * (half + 8 * u) * sgn + ux * 22 * u, oy1 = my + ny * (half + 8 * u) * sgn + uy * 22 * u;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(cx1 + (ox1 - cx1) * oo, cy1 + (oy1 - cy1) * oo); ctx.stroke();
    }
    if (st.tether) { const [ex, ey] = at(1.3), ox = nx * (half + 14 * u), oy = ny * (half + 14 * u); ctx.strokeStyle = C.yel; ctx.setLineDash([4 * u, 4 * u]); ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(mx, my); ctx.quadraticCurveTo(ex, ey, ex + ox, ey + oy); ctx.stroke(); ctx.setLineDash([]); }
    // the craft on its track
    if (st.t != null) {   // the navigation map's icons, at the map's large size (nd.js bigAura), scaled with the diagram
      const [x, y] = at(st.t), z = Math.max(1, u * 1.15);
      ctx.save(); ctx.translate(x, y); ctx.lineWidth = 2.5 * z; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      if (PORTS[p].aura) {
        const q = sim.s.auras.find((w) => w.n === PORTS[p].aura), k = 17 * z, col = q && q.dead ? '#E04358' : '#FFE066';
        ctx.fillStyle = '#145466'; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(0, -k); ctx.lineTo(k, 0); ctx.lineTo(0, k); ctx.lineTo(-k, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FFFDF5'; ctx.font = `800 ${14 * z}px system-ui`; ctx.fillText(AURA_CODES[PORTS[p].aura - 1], 0, 5 * z);
      } else if (PORTS[p].craft === 'shuttle') {
        drawTern(ctx, 0, 0, 16 * z, { dead: shuttle().dead });
      } else {
        const k = 15 * z; ctx.fillStyle = '#544F63'; ctx.strokeStyle = '#D4E0ED';
        ctx.beginPath(); ctx.roundRect(-k, -k * 0.75, k * 2, k * 1.5, 5 * z); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FFFDF5'; ctx.font = `800 ${14 * z}px system-ui`; ctx.fillText('Rm', 0, 4.5 * z);
      }
      ctx.restore(); ctx.textBaseline = 'middle';
    }
    // the port number on the track's line, outside the hull
    const [lx, ly] = P(a, R + 36 * u);
    ctx.fillStyle = picked ? C.yel : C.white; ctx.font = `700 ${20 * u}px ui-monospace, Menlo, monospace`; ctx.fillText(String(p), lx, ly);
    if (picked) { ctx.strokeStyle = C.yel; ctx.lineWidth = 1.5 * u; ctx.strokeRect(lx - 12 * u, ly - 13 * u, 24 * u, 26 * u); }
    const [hx, hy] = at(0.5); hits.push({ p, x: hx, y: hy, r: Math.max(half * 1.4, (outer - inner) * 0.7) });
    hits.push({ p, x: lx, y: ly, r: 22 * u });
  }
  if (moving && !canvas.__doorRaf) { canvas.__doorRaf = true; requestAnimationFrame(() => { canvas.__doorRaf = false; if (canvas.isConnected) drawBayHD(canvas, sel); }); }   // a door is still swinging: draw the next frame
  return hits;
}
