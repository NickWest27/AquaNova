// Synthetic vision: a 3D forward view built from the mapped sea floor, like looking out of a window in front of a craft.
// Charted ground is drawn in full; ground not yet charted in detail is drawn faint and dashed from the rough survey (owner, 2026-12-01:
// with the mapping sonar off you still see the lie of the land, but not its detail). A fixed field of view, viewing distance and (mild) height stretch, no labels or legends.
// Hidden lines are removed with a floating horizon: strips are drawn near to far, and a line is only drawn where it rises above
// the highest nearer ground in that screen column, so anything behind a ridge or the curve of a slope is not shown.
// Fog (owner, 2026-12-05): the view shows only fine ground. That is the chart the mapping sonar and the AURAs have made (the same ground the
// nav map shows charted), and a small patch round the craft that its own sensors always cover (HULL_NM). Everything else is dark water: nothing
// is drawn, so the rough survey never shows. Lines fade into the fog with distance and at the edge of the hull patch.
// Used by the Remora and AURA pages and the bridge VIEW screen.
// Contour lines lie on the floor. SOLID = a contour that is in the survey data (real 10 m lines where the fine tile is loaded,
// otherwise only the 100 m and 500 m lines). DASHED = interpolated: a level halfway between known ones, estimated from the surface.
import { sim, toward } from './sim.js';
import { seafloor } from './seafloor.js';
import { SITE_NM } from './rov.js';
import { channelsNear } from './channelNav.js';
import { drawSurface } from './synthSurface.js';

const NM_PER_DEG = 60, M_PER_NM = 1852, W0 = 640, H0 = 360, SCALE = 2, ROWS = 44;
// Colours: only the 64-colour palette (data/palette.json, owner 2026-12-02). Fades step down a ramp instead of using transparency.
const PAL = { sky: ['#071324', '#0C213D', '#113259', '#174575'], major: ['#87DCFF', '#5CD1D4', '#36B0BA'], minor: ['#5CD1D4', '#36B0BA', '#258E9E'],
  interp: ['#87DCFF', '#59C3F7', '#3DA8E3'], rough: ['#829BB3', '#647E99', '#4A6582'], mesh: ['#59C3F7', '#3DA8E3', '#2F8EC9'], meshRough: ['#2F8EC9', '#2673AD', '#1E5B91'],
  site: '#FFE066', ship: '#008751', line: '#A6BCCF', ink: '#D8E6F2', box: '#071324', ord: '#FFA300', trend: '#FFFDF5' };
const ramp = (r, fade) => r[Math.max(0, Math.min(r.length - 1, Math.floor((1 - fade) * r.length * 1.2)))];   // fade 1 = near (brightest)
// Version 2 of the floor (owner, 2026-12-20, to compare with the old one): one triangle surface for the contours, the lattice and the hidden lines (synthSurface.js), a constant
// height stretch EXAG2 instead of one that grows with distance. Switch: the SV 3D key on the VW tab (saved in the browser), or window.__sv2.
export const EXAG2 = 3;
export const svV2 = () => { try { return typeof window !== 'undefined' && (window.__sv2 === true || (window.__sv2 !== false && localStorage.getItem('aq_sv') === 'v2')); } catch (e) { return false; } };
export const setSvV2 = (on) => { try { localStorage.setItem('aq_sv', on ? 'v2' : 'v1'); } catch (e) { /* private window: the switch lasts until reload */ } if (typeof window !== 'undefined') window.__sv2 = !!on; };
export const FOV = 70, VIEW_NM = 4, HULL_NM = 0.25, EXAG = 5;   // a window: 70 degrees across, 4 nm of sight at most; only ground the craft can see is drawn (see seen() below). EXAG stretches height only, so gentle slopes read (1 = true scale, which looks flat).
/** Height stretch at f metres ahead: true scale up close (so a mound looks as tall as it is, and agrees with the camera floor in snow.js), full EXAG far off. */
export const exag = (f) => { const t = Math.max(0, Math.min(1, (f - 20) / 130)); return 1 + (EXAG - 1) * t * t * (3 - 2 * t); };
// Is the fine (10 m) contour tile for this spot in memory? Then every 10 m line there is real data.
const fineLoaded = (lat, lon) => { const { bounds: [Wd, , , Nd], tile } = seafloor.idx; return !!seafloor.tiles.get(`${Math.floor((lon - Wd) / tile)}_${Math.floor((Nd - lat) / tile)}`); };
// Contour levels crossing a cell whose floor runs lo..hi metres: [level, known]. Spacing thins with depth so slopes stay readable.
function levelsFor(lo, hi, loaded) {
  const mid = (lo + hi) / 2, S = mid < 200 ? 10 : mid < 500 ? 50 : 100, K = loaded ? S : (mid < 500 ? 100 : 500), step = K / 2, out = [];
  for (let L = Math.ceil(lo / step) * step; L <= hi; L += step) if (L > 0) out.push([L, Math.abs(L % K) < 1e-6, mid]);
  return out;
}

// Rough survey ground: a line every 20 m in shallow water (100 m deeper), so the shape of the floor shows without pretending to detail.
const roughLevels = (lo, hi) => { const S = (lo + hi) / 2 < 300 ? 20 : 100, out = []; for (let L = Math.ceil(lo / S) * S; L <= hi; L += S) if (L > 0) out.push([L, false, (lo + hi) / 2]); return out; };

export function createSynth(parent, { scale = SCALE, overlay = false } = {}) {   // overlay: no water of its own, the lines are drawn over whatever lies beneath (the bridge camera: owner, 2026-12-05)   // scale: canvas pixels per view pixel (the quarters screen uses less than 1: chunky, 90s)
  const canvas = document.createElement('canvas');
  let W = W0, H = H0;   // view units; setAspect() changes the shape (the AURA page fills a tall frame)
  canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale); canvas.className = 'synth-canvas';
  parent.append(canvas);
  const g = canvas.getContext('2d');
  const api = { canvas, target: null,
    setAspect(a) {   // width / height of the box it fills: at least 400 view units across, so the tapes fit
      const w = Math.round(Math.max(400, H0 * a)), h = Math.round(w / a); if (w === W && h === H) return; W = w; H = h;
      canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    },
    draw(craft) {
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const cx = W / 2, cy = H * 0.42, F = (W / 2) / Math.tan((FOV / 2) * Math.PI / 180), range = VIEW_NM;
    if (overlay) g.clearRect(0, 0, W, H);
    else { // the water: palette bands, darkest at the top and bottom, lightest at the horizon (no blended gradient)
      const n = PAL.sky.length, up = cy / n, dn = (H - cy) / n;
      for (let i = 0; i < n; i++) { g.fillStyle = PAL.sky[i]; g.fillRect(0, Math.floor(i * up), W, Math.ceil(up) + 1); g.fillStyle = PAL.sky[n - 1 - i]; g.fillRect(0, Math.floor(cy + i * dn), W, Math.ceil(dn) + 1); }
    }
    // the ship's attitude (owner, 2026-12-01: it should agree with the HLM's artificial horizon): craft.pitch and craft.roll (degrees,
    // from helmModel) tilt and shift the world, the horizon line and its ladder with it; the reticle in the middle stays fixed. AURAs and
    // Remora pass none: their view stays level.
    const PXD = F * Math.tan(Math.PI / 180), pitch = craft.pitch || 0, roll = craft.roll || 0;
    g.save(); g.translate(cx, cy); g.rotate((-roll * Math.PI) / 180); g.translate(-cx, -cy + pitch * PXD);
    const kx = NM_PER_DEG * Math.cos((craft.lat * Math.PI) / 180);
    const dbg = (typeof window !== 'undefined' && window.__synthDebug) || {};   // tools/synth_lab.py: switch the lattice or the contours off to compare them
    const seen = (lat, lon) => !!seafloor.ready && (seafloor.isSeen(lat, lon) || toward(craft, { lat, lon }).nm <= HULL_NM);   // fine ground: seen (charted in line of sight, or within a sensor's range: land shadows leave no pits, B-069), or inside the hull patch
    if (seafloor.ready) seafloor.fineFor([{ lat: craft.lat, lon: craft.lon, nm: range + 0.3 }]);   // start loading the real 10 m lines around us
    // grid of sea floor points on a flat plan in the craft's own frame: rows at distances ahead, columns at fixed sideways offsets.
    // (A fan of bearings would put every grid line through the eye, and those always draw as straight up-and-down lines.
    // Lines running ahead on a plan grid meet at the vanishing point on the horizon, as they should.)
    const fmax = range * M_PER_NM, DL = 24, hc = Math.ceil((fmax * Math.tan((FOV / 2) * Math.PI / 180) * 1.05) / DL), NC = hc * 2;
    const hr = (craft.heading * Math.PI) / 180, sH = Math.sin(hr), cH = Math.cos(hr);
    const V2 = svV2(), EXF = V2 ? () => EXAG2 : exag;   // the height stretch the markers use too
    let rowD = [], snap = [];
    if (V2) { const r = drawSurface(g, { craft, W, cx, cy, F, range, FOV, PAL, ramp, seen, K: EXAG2, HULL_NM, levelsFor, fineLoaded, seafloor, dbg }); rowD = r.rowD; snap = r.snap; }
    const pts = [];
    for (let j = 0; j < (V2 ? 0 : ROWS); j++) {
      const f = fmax * ((j + 1) / ROWS) ** 1.35, row = []; rowD.push(f / M_PER_NM);
      for (let i = 0; i <= NC; i++) {
        const u = (i - hc) * DL;
        if (f < 15 || Math.abs(u) > f * Math.tan((FOV / 2) * Math.PI / 180) * 1.6) { row.push(null); continue; }   // behind the glass or far outside the view
        const north = f * cH - u * sH, east = f * sH + u * cH;
        const lat = craft.lat + north / (M_PER_NM * NM_PER_DEG), lon = craft.lon + east / (M_PER_NM * kx);
        const dn = Math.hypot(f, u) / M_PER_NM, ch = seafloor.ready && seafloor.isSeen(lat, lon);
        if (!ch && dn > HULL_NM) { row.push(null); continue; }   // fog: not charted, beyond the hull patch
        const fl = seafloor.ready ? seafloor.depthAt(lat, lon) : null;
        if (fl == null || fl <= 0) { row.push(null); continue; }
        row.push({ x: cx + (F * u) / f, y: cy + (F * exag(f) * (fl - craft.depth)) / f, d: f / M_PER_NM, fl, lat, lon, rough: false, hv: ch ? 1 : Math.max(0.1, Math.min(1, (HULL_NM - dn) / 0.08)) });
      }
      pts.push(row);
    }
    // floating horizon: hz[x] is the highest point on screen (smallest y) of the nearer ground in column x. Below it, things are hidden.
    const hz = new Float32Array(W + 2).fill(Infinity);
    // a line from (x1,y1) to (x2,y2), drawn only where it is above the horizon; dashed when asked (dash pattern runs along the visible line)
    const seg = (x1, y1, x2, y2, dash) => {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 4)));   // dashes follow the screen position, so they stay even across short pieces
      let open = false;
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, ax = x1 + (x2 - x1) * t0, ay = y1 + (y2 - y1) * t0, bx = x1 + (x2 - x1) * t1, by = y1 + (y2 - y1) * t1;
        const mx = (ax + bx) / 2, my = (ay + by) / 2, col = Math.round(mx);
        const vis = col >= 0 && col <= W && my < hz[col] + 0.6 && !(dash && ((((mx + my) % 13) + 13) % 13) >= 7);
        if (vis) { if (!open) { g.moveTo(ax, ay); open = true; } g.lineTo(bx, by); } else open = false;
      }
    };
    g.lineJoin = 'round'; g.lineCap = 'butt';
    // near to far, one strip of cells at a time
    for (let j = 1; j < (V2 ? 1 : ROWS); j++) {
      snap[j] = hz.slice();                                       // what the nearer ground hides, for markers at this distance
      const cells = [];
      for (let i = 0; i < pts[j].length - 1; i++) {
        const q = [pts[j - 1][i], pts[j - 1][i + 1], pts[j][i + 1], pts[j][i]];   // near-left, near-right, far-right, far-left
        if (q.some((v) => !v) || q.every((v) => v.x < -30) || q.every((v) => v.x > W + 30)) continue;   // missing ground, or wholly off screen
        cells.push(q);
        const fade = Math.max(0, (1 - (rowD[j] / range) ** 1.4 * 0.9) * Math.min(...q.map((p) => p.hv)));   // fog: dimmer with distance and at the edge of the hull patch
        // contour lines on the floor: marching squares on the cell, solid when known, dashed when interpolated
        const v = q.map((p) => p.fl), lo = Math.min(...v), hi = Math.max(...v); if (hi - lo < 0.01) continue;
        if (dbg.noContours) continue;
        const rough = q.some((p) => p.rough);   // not charted in detail: the rough survey, wide spacing, faint and dashed
        for (const [L, known, mid] of (rough ? roughLevels(lo, hi) : levelsFor(lo, hi, seafloor.ready && fineLoaded(q[0].lat, q[0].lon)))) {
          const hit = [];
          for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4]; if ((a.fl < L) !== (b.fl < L)) { const t = (L - a.fl) / (b.fl - a.fl); hit.push([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]); } }
          if (hit.length < 2) continue;
          const major = known && L % (mid < 200 ? 50 : 100) === 0, al = (0.55 + 0.45 * fade).toFixed(2);
          g.beginPath(); g.lineWidth = rough ? 1.1 : known ? (major ? 2.4 : 1.6) : 1.3;
          g.strokeStyle = ramp(rough ? PAL.rough : known ? (major ? PAL.major : PAL.minor) : PAL.interp, fade);
          seg(hit[0][0], hit[0][1], hit[1][0], hit[1][1], rough || !known); if (hit.length === 4) seg(hit[2][0], hit[2][1], hit[3][0], hit[3][1], rough || !known);
          g.stroke();
        }
      }
      // this strip now hides what lies behind it: raise the horizon along its near and far edges
      for (const q of cells) {
        for (const [A, B] of [[q[0], q[1]], [q[3], q[2]]]) {
          const lx = Math.min(A.x, B.x), rx = Math.max(A.x, B.x); if (rx - lx < 1e-6) continue;
          for (let x = Math.max(0, Math.ceil(lx)); x <= Math.min(W, Math.floor(rx)); x++) { const y = A.y + ((B.y - A.y) * (x - A.x)) / (B.x - A.x); if (y < hz[x]) hz[x] = y; }
        }
      }
    }
    // things in view: points of interest, with a ring showing sampling reach. No names. Hidden ones are not drawn.
    const sinH = sH, cosH = cH;
    const P = (lat, lon, depth) => { const t = toward(craft, { lat, lon }), fwd = t.dy * cosH + t.dx * sinH, side = t.dx * cosH - t.dy * sinH; const f = fwd * M_PER_NM; if (f < 15) return null; return { x: cx + (F * side * M_PER_NM) / f, y: cy + (F * EXF(f) * (depth - craft.depth)) / f, nm: t.nm, fwd: fwd }; };
    const shown = (q) => { if (!q || q.x < -40 || q.x > W + 40 || q.nm > range * 1.05) return false; let j = rowD.findIndex((d) => d >= q.fwd); if (j < 1) j = 1; if (j >= rowD.length) j = rowD.length - 1; const col = Math.round(q.x); return col < 0 || col > W || q.y < snap[j][col] + 0.6; };
    // the floor mesh is fixed to the sea floor (a 100 m lattice, north-south and east-west), so it slides past as the craft moves.
    // East-west spacing uses the nearest whole degree of latitude: square to within 1%, and the lines only shift when she crosses a degree (60 nm).
    // Perspective does the rest: lines near the window sweep by quickly, far ones barely creep.
    if (!V2) {
      const GM = 100, STEP = 30, KFIX = Math.cos((Math.round(craft.lat) * Math.PI) / 180), dLat = GM / (M_PER_NM * NM_PER_DEG), dLon = GM / (M_PER_NM * NM_PER_DEG * KFIX);
      const MESH_NM = 1.2, Rm = MESH_NM * M_PER_NM, rLat = Rm / (M_PER_NM * NM_PER_DEG), rLon = Rm / (M_PER_NM * NM_PER_DEG * Math.cos((craft.lat * Math.PI) / 180));
      const tanH = Math.tan((FOV / 2) * Math.PI / 180) * 1.3;
      // the lattice lies on the same surface as the contour lines (2026-12-08): inside the ground mesh a point is placed by the mesh cell it
      // falls in (its four corners, as the contours are), not by the depth under it. Sampling the true depth every 30 m put the lines up to a
      // few metres off the contours' surface (tens of pixels with the height stretch) and let the hidden-line test cut them wrongly.
      const M0 = fmax * (1 / ROWS) ** 1.35;   // the mesh's first row: nearer than this the depth under the point is used
      const onMesh = (lat, lon) => {
        const north = (lat - craft.lat) * M_PER_NM * NM_PER_DEG, east = (lon - craft.lon) * M_PER_NM * kx, f = north * cH + east * sH, u = east * cH - north * sH;
        if (f < M0) return undefined;
        const j = Math.max(1, Math.ceil((f / fmax) ** (1 / 1.35) * ROWS - 1)); if (j >= ROWS) return null;
        const i = Math.floor(u / DL) + hc, r0 = pts[j - 1], r1 = pts[j]; if (i < 0 || i >= NC) return null;
        const a = r0[i], b = r0[i + 1], c = r1[i + 1], d = r1[i]; if (!a || !b || !c || !d) return null;
        const f0 = fmax * (j / ROWS) ** 1.35, f1 = fmax * ((j + 1) / ROWS) ** 1.35, t = Math.max(0, Math.min(1, (f - f0) / (f1 - f0))), sx = u / DL - (i - hc);
        const lerp = (k) => (1 - t) * ((1 - sx) * a[k] + sx * b[k]) + t * ((1 - sx) * d[k] + sx * c[k]);
        return { x: lerp('x'), y: lerp('y'), nm: Math.hypot(f, u) / M_PER_NM, fwd: f / M_PER_NM };
      };
      const trace = (fn, from, to, stepDeg, rough = false) => {   // fn(v) -> [lat, lon]; draws the visible parts as one path (rough: the not-yet-charted ground, fainter)
        let open = false, a0 = null; g.beginPath();
        for (let v = from; v <= to; v += stepDeg) {
          const [lat, lon] = fn(v), m = seen(lat, lon) ? onMesh(lat, lon) : null;
          const q = m !== undefined ? m : (() => { const dd = seafloor.depthAt(lat, lon); return dd == null || dd <= 0 ? null : P(lat, lon, dd); })();
          if (!q || Math.abs(q.x - cx) > W || q.nm > MESH_NM || !shown(q)) { open = false; continue; }   // the lattice only near the craft: far out it packs into a bright band
          if (a0 === null) a0 = q.nm;
          if (!open) { g.moveTo(q.x, q.y); open = true; } else g.lineTo(q.x, q.y);
        }
        const fade = 1 - Math.min(1, (a0 == null ? 1 : a0) / MESH_NM) * 0.8; g.strokeStyle = ramp(rough ? PAL.meshRough : PAL.mesh, fade); g.lineWidth = 1; g.stroke();
      };
      for (const rough of dbg.noMesh ? [] : [false]) {
        for (let i = Math.ceil((craft.lat - rLat) / dLat); i <= Math.floor((craft.lat + rLat) / dLat); i++) trace((v) => [i * dLat, v], craft.lon - rLon, craft.lon + rLon, (STEP / (M_PER_NM * NM_PER_DEG * KFIX)), rough);
        for (let i = Math.ceil((craft.lon - rLon) / dLon); i <= Math.floor((craft.lon + rLon) / dLon); i++) trace((v) => [v, i * dLon], craft.lat - rLat, craft.lat + rLat, STEP / (M_PER_NM * NM_PER_DEG), rough);
      }
    }
    for (const p of sim.s.pois) {
      if (p.type === 'dock') continue; const fl = seafloor.depthAt(p.lat, p.lon); if (fl == null || toward(craft, p).nm > range * 1.1 || !seen(p.lat, p.lon)) continue;
      g.strokeStyle = PAL.site; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); let st = false;
      for (let k = 0; k <= 32; k++) { const a = (k / 32) * 6.2832, lat = p.lat + (SITE_NM * Math.cos(a)) / NM_PER_DEG, lon = p.lon + (SITE_NM * Math.sin(a)) / (NM_PER_DEG * Math.cos((p.lat * Math.PI) / 180));
        const dd = seafloor.depthAt(lat, lon), q = dd == null ? null : P(lat, lon, dd); if (!q || !shown(q)) { st = false; continue; } if (!st) { g.moveTo(q.x, q.y); st = true; } else g.lineTo(q.x, q.y); }
      g.stroke(); g.setLineDash([]);
    }
    const mark = (p, col, depth, known = false) => {
      const q = P(p.lat, p.lon, depth); if (!shown(q) || (!known && !seen(p.lat, p.lon))) return;
      g.fillStyle = col; g.beginPath(); g.moveTo(q.x, q.y - 12); g.lineTo(q.x + 7, q.y); g.lineTo(q.x - 7, q.y); g.closePath(); g.fill();
    };
    for (const p of sim.s.pois) if (p.type !== 'dock') mark(p, PAL.site, seafloor.depthAt(p.lat, p.lon) || 0);
    // the dock channels (owner, 2026-12-14): while a channel is in range, its buoys stand on the surface as red and green cans (perspective sized, nearer ones larger) and its centre line runs
    // along the floor ahead (dashed, broken where the ground hides it). Out of range, nothing.
    for (const ch of channelsNear(craft.lat, craft.lon, range)) {
      g.save(); g.strokeStyle = PAL.major[0]; g.globalAlpha = 0.7; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.beginPath(); let open = false;
      for (const q0 of ch.pts) { const dd = seafloor.depthAt(q0.lat, q0.lon), q = dd == null || dd <= 0 || toward(craft, q0).nm > range ? null : P(q0.lat, q0.lon, dd); if (!q || !shown(q)) { open = false; continue; } if (!open) { g.moveTo(q.x, q.y); open = true; } else g.lineTo(q.x, q.y); }
      g.stroke(); g.restore();
      for (const b of ch.buoys) {
        const col = b.side === 'red' ? '#FF004D' : '#3DDC84', fl = seafloor.depthAt(b.lat, b.lon), top = P(b.lat, b.lon, 0), bot = P(b.lat, b.lon, fl != null && fl > 0 ? fl : 30);
        if (!top || top.nm > range) continue;
        // synthetic vision draws a vertical line from the surface to the floor at each buoy, in its IALA colour (owner, 2026-12-19, B-066)
        if (bot && top.x > -20 && top.x < W + 20) { g.save(); g.strokeStyle = col; g.globalAlpha = 0.85; g.lineWidth = 2; g.beginPath(); g.moveTo(top.x, top.y); g.lineTo(bot.x, bot.y); g.stroke(); g.restore(); }
        // the can itself floats on the surface: it is only seen from the surface (below it there is no marker buoy to see)
        if (craft.depth >= 2 || top.x < -20 || top.x > W + 20) continue;
        const q = top, r = Math.max(2.5, Math.min(11, 5200 / (q.fwd * M_PER_NM)));
        g.fillStyle = '#0B0F1A'; g.fillRect(q.x - r - 1, q.y - 2 * r - 1, 2 * r + 2, 2 * r + 2);   // a can with a dark edge
        g.fillStyle = col; g.fillRect(q.x - r, q.y - 2 * r, 2 * r, 2 * r); g.fillStyle = '#D8E6F2'; g.fillRect(q.x - r * 0.15, q.y - 2 * r - r * 0.9, r * 0.3, r * 0.9);   // and a short mast
      }
    }
    mark(sim.s, PAL.ship, sim.s.depth, true);   // the ship's own position is always known
    if (craft.pitch != null) {   // the horizon and a pitch ladder every 5 degrees, in the world's frame
      g.strokeStyle = PAL.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-200, cy); g.lineTo(cx - 34, cy); g.moveTo(cx + 34, cy); g.lineTo(W + 200, cy); g.stroke();
      g.lineWidth = 1; g.font = '700 10px monospace'; g.fillStyle = PAL.line; g.textAlign = 'left';
      for (const d of [-10, -5, 5, 10]) { const y = cy - d * PXD, w2 = d % 10 ? 14 : 26; g.setLineDash(d < 0 ? [4, 3] : []); g.beginPath(); g.moveTo(cx - 34 - w2, y); g.lineTo(cx - 34, y); g.moveTo(cx + 34, y); g.lineTo(cx + 34 + w2, y); g.stroke(); g.fillText(String(Math.abs(d)), cx + 38 + w2, y + 3); }
      g.setLineDash([]);
    }
    g.restore();

    instruments(g, W, H, craft, api);
    g.restore();
  } };
  return api;
}

// The instruments over a craft's view: horizon and reticle (reticle), heading tape (bottom), speed tape (left), depth tape (right).
// Also drawn over the AURA page's map view (reticle off). st keeps the smoothed rates for the trend lines.
export function instruments(g, W, H, craft, st, { reticle = true } = {}) {
    const cx = W / 2, cy = H * 0.42, api = st;
    const INK = PAL.ink;
    g.save(); g.lineCap = 'butt'; g.setLineDash([]);
    // horizon: the level line of sight, with a small gap at the centre and a fixed reticle for the craft
    if (reticle && craft.pitch == null) { g.strokeStyle = PAL.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, cy); g.lineTo(cx - 34, cy); g.moveTo(cx + 34, cy); g.lineTo(W, cy); g.stroke(); }   // level: no attitude given
    if (reticle) {
    g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 18, cy); g.lineTo(cx - 8, cy); g.moveTo(cx + 8, cy); g.lineTo(cx + 18, cy); g.moveTo(cx, cy - 8); g.lineTo(cx, cy - 3); g.stroke();
    g.beginPath(); g.arc(cx, cy, 3, 0, 6.2832); g.stroke();
    }
    // heading tape along the bottom (owner, 2026-12-02): scrolls past a fixed caret, ticks every 5 degrees hanging down, numbers every 15 under them
    const hy = H - 34, hdg = ((craft.heading % 360) + 360) % 360, hw = Math.min(150, W / 2 - 60);
    g.strokeStyle = INK; g.lineWidth = 1.5; g.fillStyle = INK; g.font = '700 11px monospace'; g.textAlign = 'center';
    g.beginPath(); g.moveTo(cx - hw, hy); g.lineTo(cx + hw, hy); g.stroke();
    for (let deg = Math.floor(hdg - 25); deg <= Math.ceil(hdg + 25); deg++) {
      if (deg % 5) continue; const x = cx + (deg - hdg) * 6.4; if (x < cx - hw || x > cx + hw) continue;
      const b = ((deg % 360) + 360) % 360, big = b % 15 === 0;
      g.beginPath(); g.moveTo(x, hy); g.lineTo(x, hy + (big ? 9 : 5)); g.stroke();
      if (big && Math.abs(x - cx) > 42) g.fillText(String(b).padStart(3, '0'), x, hy + 21);
    }
    g.fillStyle = PAL.box; g.fillRect(cx - 22, hy + 8, 44, 17); g.strokeRect(cx - 22, hy + 8, 44, 17);
    g.fillStyle = INK; g.fillText(String(Math.round(hdg) % 360).padStart(3, '0'), cx, hy + 21);
    g.beginPath(); g.moveTo(cx, hy - 1); g.lineTo(cx - 5, hy - 9); g.lineTo(cx + 5, hy - 9); g.closePath(); g.fill();
    if (craft.tgtBrg != null) {   // the target's bearing: a yellow caret on the tape (held at the tape's end when it is off the tape)
      const d = ((craft.tgtBrg - hdg + 540) % 360) - 180, tx = Math.max(cx - hw, Math.min(cx + hw, cx + d * 6.4));
      g.fillStyle = PAL.site; g.beginPath(); g.moveTo(tx, hy - 1); g.lineTo(tx - 5, hy - 9); g.lineTo(tx + 5, hy - 9); g.closePath(); g.fill(); g.fillStyle = INK;
    }
    // a vertical tape: value scrolls past a fixed box. side -1 = labels on the right of the line (left tape), +1 = labels on the left (right tape)
    // ord: the ordered value (an amber caret on the tape and its number above it); rate: units a second (a white trend line: where it will be in 10 s)
    const vtape = (x, side, value, pxPerUnit, minor, major, fmt, boxText, unit, inv = false, ord = null, rate = 0, ground = null) => {
      const half = 78, span = half / pxPerUnit;
      g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 1.5; g.textAlign = side < 0 ? 'left' : 'right';
      g.beginPath(); g.moveTo(x, cy - half); g.lineTo(x, cy + half); g.stroke();
      for (let v = Math.floor((value - span) / minor) * minor; v <= value + span; v += minor) {
        if (v < 0) continue; const y = cy + (inv ? 1 : -1) * (v - value) * pxPerUnit, isMajor = Math.abs(v / major - Math.round(v / major)) < 1e-6;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x - side * (isMajor ? 9 : 5), y); g.stroke();
        if (isMajor && Math.abs(y - cy) > 12) g.fillText(fmt(v), x - side * 13, y + 4);
      }
      if (ground != null) {   // the sea floor on the depth tape (owner, 2026-12-05): a line at its depth and hatching below it, on the outer side of the tape
        const yg = cy + (inv ? 1 : -1) * (ground - value) * pxPerUnit;
        if (yg < cy + half) {
          const top = Math.max(cy - half, yg), x0 = Math.min(x + side * 2, x + side * 14);
          g.save(); g.strokeStyle = PAL.site; g.lineWidth = 1.5; g.beginPath(); g.rect(x0, top, 12, cy + half - top); g.clip();
          g.beginPath(); for (let hy2 = top - 14; hy2 < cy + half + 14; hy2 += 5) { g.moveTo(x0, hy2 + 12); g.lineTo(x0 + 12, hy2); } g.stroke(); g.restore();
          if (yg >= cy - half) { g.save(); g.strokeStyle = PAL.site; g.lineWidth = 3; g.beginPath(); g.moveTo(x - side * 12, yg); g.lineTo(x + side * 14, yg); g.stroke(); g.restore(); }
        }
      }
      const bw = 46; g.fillStyle = PAL.box; const bx = side < 0 ? x + 4 : x - 4 - bw; g.fillRect(bx, cy - 9, bw, 18); g.strokeRect(bx, cy - 9, bw, 18);
      g.fillStyle = INK; g.textAlign = 'center'; g.fillText(boxText, bx + bw / 2, cy + 4);
      g.textAlign = 'center'; g.fillText(unit, x, cy - half - 7);   // the unit above the tape
      const yOf = (v) => cy + (inv ? 1 : -1) * (v - value) * pxPerUnit, clampY = (y) => Math.max(cy - half, Math.min(cy + half, y));
      if (Math.abs(rate) * 10 * pxPerUnit > 2) { const ty = clampY(yOf(value + rate * 10)); g.save(); g.strokeStyle = PAL.trend; g.lineWidth = 3; g.beginPath(); g.moveTo(x + side * 3, cy); g.lineTo(x + side * 3, ty); g.stroke(); g.restore(); }   // trend
      if (ord != null) {
        const oy = clampY(yOf(ord)); g.save(); g.fillStyle = PAL.ord; g.beginPath(); g.moveTo(x - side * 1, oy); g.lineTo(x - side * 11, oy - 6); g.lineTo(x - side * 11, oy + 6); g.closePath(); g.fill();
        if (Math.abs(ord - value) > (unit === 'M' ? 1.5 : 0.25)) { g.font = '700 11px monospace'; g.textAlign = 'center'; g.fillText(fmt(Math.round(ord * (unit === 'M' ? 1 : 10)) / (unit === 'M' ? 1 : 10)), x, cy - half - 19); }
        g.restore();
      }
      g.beginPath(); g.moveTo(x, cy); g.lineTo(x + side * 6 * -1, cy - 5); g.lineTo(x + side * 6 * -1, cy + 5); g.closePath(); g.fill();
    };
    const kt = Math.max(0, craft.speed || 0), dep = Math.max(0, craft.depth || 0);
    const tnow = performance.now() / 1000; if (!api.tr || tnow - api.tr.t > 2) api.tr = { t: tnow, kt, dep, vk: 0, vd: 0 };   // rates for the trend lines, smoothed
    else if (tnow - api.tr.t > 0.05) { const dt = tnow - api.tr.t; api.tr.vk = api.tr.vk * 0.7 + 0.3 * ((kt - api.tr.kt) / dt); api.tr.vd = api.tr.vd * 0.7 + 0.3 * ((dep - api.tr.dep) / dt); Object.assign(api.tr, { t: tnow, kt, dep }); }
    vtape(46, -1, kt, 7, 1, 5, (v) => String(v), kt.toFixed(1), 'KTS', false, craft.setKt, api.tr.vk);                                           // speed, knots (1 kt ticks, numbers every 5)
    const floorM = craft.floor != null ? craft.floor : (seafloor.ready ? seafloor.depthAt(craft.lat, craft.lon) : null);   // metres of water here
    const dStep = dep < 100 ? [1, 10] : dep < 600 ? [10, 50] : [50, 250];                                 // depth, metres: finer ticks when shallow
    vtape(W - 46, 1, dep, dep < 100 ? 4 : dep < 600 ? 0.8 : 0.16, dStep[0], dStep[1], (v) => String(v), String(Math.round(dep)), 'M', true, craft.setDepth, api.tr.vd, floorM);   // depth runs down: the surface is at the top
    g.restore();
}
