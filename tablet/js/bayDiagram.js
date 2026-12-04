// The launch bay computer's port diagram (owner, 2026-12-03, from a reference screen of the show's docking computer):
// the hull as a ring, seen from above, bow up; six docking ports round it, each a ladder-like track from the hub out to the hull.
// Ports 1, 3, 4 and 6 are the AURAs', port 2 is the Tern's, port 5 is Remora's. Each docking port has an inner door and outer doors (owner, 2026-12-03).
// The craft are drawn like the navigation map's icons, in palette colours: AURA a yellow diamond with its code, Remora a violet-grey box 'Rm',
// the Tern a T in a square on skids (craftIcons.js), and the Aqua Nova (her top-view silhouette) at the hub.
// A craft sits on its track: at the inner end in its cradle, moving out as it launches and in as it is recovered. The outer doors are two
// thick lines at the hull: white shut, red open. The picked port's track is red, its craft yellow. Colours from data/palette.json only.
import { sim, AURA_CODES } from './sim.js';
import { bay, shuttle, opStep, tubeStatus, stepNames } from './bayops.js';
import { drawAquaNova, drawTern } from './craftIcons.js';

/** Port -> craft. */
export const PORTS = { 1: { aura: 1 }, 2: { craft: 'shuttle' }, 3: { aura: 2 }, 4: { aura: 3 }, 5: { craft: 'rov' }, 6: { aura: 4 } };
export const portOfAura = (n) => +Object.keys(PORTS).find((p) => PORTS[p].aura === n);
const ANG = { 1: 305, 2: 270, 3: 235, 4: 55, 5: 90, 6: 125 };   // degrees clockwise from the bow
const C = { bg: '#0B0F1A', hull: '#2673AD', hullHi: '#3DA8E3', track: '#5CD1D4', dim: '#354F6B', red: '#E04358', open: '#FF004D', yel: '#FFB838', white: '#D8E6F2', craft: '#5CD1D4', violet: '#A1B1C4' };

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
/** Draw the diagram on a canvas. Returns the port hit areas for taps. */
export function drawBay(canvas, sel) {
  const ctx = canvas.getContext('2d'), w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return [];
  const dpr = Math.min(window.devicePixelRatio || 1, 2); if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  { const now = Date.now(); frameDt = doorT && now - doorT < 1000 ? (now - doorT) / 1000 : 0.016; doorT = now; moving = false; }
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 44, r0 = R * 0.3, u = R / 200, P = (a, r) => { const t = (a * Math.PI) / 180; return [cx + Math.sin(t) * r, cy - Math.cos(t) * r]; };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // the hull: a double ring, notched at the bow and the stern, and a scatter of radial ticks outside
  ctx.strokeStyle = C.dim; ctx.lineWidth = 1.2 * u;
  for (let a = 0; a < 360; a += 15) { if ([0, 180, ...Object.values(ANG)].includes(a)) continue; const [x1, y1] = P(a, R + 6 * u), [x2, y2] = P(a, R + (a % 45 ? 14 : 26) * u); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  for (const [rr, col, lw] of [[R, C.hull, 7 * u], [R - 9 * u, C.hullHi, 2 * u]]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, rr, ((-90 + 16) * Math.PI) / 180, ((90 - 16) * Math.PI) / 180); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, rr, ((90 + 16) * Math.PI) / 180, ((270 - 16) * Math.PI) / 180); ctx.stroke(); }
  for (const a of [0, 180]) {   // bow and stern notches with a T mark
    const [x1, y1] = P(a - 16, R), [x2, y2] = P(a - 7, R - 34 * u), [x3, y3] = P(a + 7, R - 34 * u), [x4, y4] = P(a + 16, R);
    ctx.strokeStyle = C.hull; ctx.lineWidth = 5 * u; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4); ctx.stroke();
    const [tx, ty] = P(a, R + 8 * u), [bx, by] = P(a, R + 34 * u), [l1x, l1y] = P(a - 7, R + 34 * u), [l2x, l2y] = P(a + 7, R + 34 * u);
    ctx.strokeStyle = C.white; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(bx, by); ctx.moveTo(l1x, l1y); ctx.lineTo(l2x, l2y); ctx.stroke();
  }
  // the hub and its spine (the keel tube bow to stern)
  ctx.strokeStyle = C.hullHi; ctx.lineWidth = 2 * u;
  for (const sx of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(cx + sx * 9 * u, cy - R + 36 * u); ctx.lineTo(cx + sx * 9 * u, cy - r0 * 0.75); ctx.moveTo(cx + sx * 9 * u, cy + r0 * 0.75); ctx.lineTo(cx + sx * 9 * u, cy + R - 36 * u); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(cx, cy - r0 * 0.75, 5 * u, 0, 6.2832); ctx.arc(cx, cy + r0 * 0.75, 5 * u, 0, 6.2832); ctx.stroke();
  drawAquaNova(ctx, cx, cy, 26 * u, 0); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';   // the ship herself at the hub, bow up
  const hits = [];
  for (const p of [1, 2, 3, 4, 5, 6]) {
    // a short wide track (four rungs) from the inner door out to the hull, leaving room inside for the door to swing
    const a = ANG[p], st = portState(p), picked = +sel === p, inner = R * 0.5, outer = R - 6 * u, half = (PORTS[p].aura ? 21 : 23) * u;
    const ux = Math.sin((a * Math.PI) / 180), uy = -Math.cos((a * Math.PI) / 180), nx = -uy, ny = ux, at = (t) => [cx + ux * (inner + (outer - inner) * t), cy + uy * (inner + (outer - inner) * t)];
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
  if (moving && !canvas.__doorRaf) { canvas.__doorRaf = true; requestAnimationFrame(() => { canvas.__doorRaf = false; if (canvas.isConnected) drawBay(canvas, sel); }); }   // a door is still swinging: draw the next frame
  return hits;
}
