// Synthetic vision: a 3D forward view built from the mapped sea floor, like looking out of a window in front of a craft. (This is the only synthetic view:
// the "SV 3D" version, owner 2026-12-21; the old floor and its switch are gone.) No labels or legends.
// The floor is ONE triangle surface (synthSurface.js): the contour lines, the 100 m lattice and the hidden-line test all come from the same triangles, so they agree.
// Heights are stretched by one constant (EXAG, 5x) so gentle slopes read. The view is 70 degrees across and 4 nm deep.
// Fog (owner, 2026-12-05): the view shows only fine ground. That is the chart the mapping sonar and the AURAs have made (the same ground the
// nav map shows charted), and a small patch round the craft that its own sensors always cover (HULL_NM). Everything else is dark water: nothing
// is drawn, so the rough survey never shows. Lines fade into the fog with distance (one fade for contours and lattice) and at the edge of the hull patch.
// Used by the Remora and AURA pages and the bridge VIEW screen.
// Contour lines lie on the floor, one interval per frame (10, 50 or 100 m by the depth in view). SOLID = in the survey data (real lines where the fine tile is loaded,
// otherwise only the 100 m and 500 m lines). DASHED = interpolated, estimated from the surface.
import { sim, toward } from './sim.js';
import { seafloor } from './seafloor.js';
import { SITE_NM } from './rov.js';
import { channelsNear } from './channelNav.js';
import { drawSurface } from './synthSurface.js';

const NM_PER_DEG = 60, M_PER_NM = 1852, W0 = 640, H0 = 360, SCALE = 2;
// Colours: only the 64-colour palette (data/palette.json, owner 2026-12-02). Fades step down a ramp instead of using transparency.
const PAL = { sky: ['#071324', '#0C213D', '#113259', '#174575'], major: ['#87DCFF', '#5CD1D4', '#36B0BA'], minor: ['#5CD1D4', '#36B0BA', '#258E9E'],
  interp: ['#87DCFF', '#59C3F7', '#3DA8E3'], mesh: ['#59C3F7', '#3DA8E3', '#2F8EC9'],
  site: '#FFE066', ship: '#008751', line: '#A6BCCF', ink: '#D8E6F2', box: '#071324', ord: '#FFA300', trend: '#FFFDF5' };
const ramp = (r, fade) => r[Math.max(0, Math.min(r.length - 1, Math.floor((1 - fade) * r.length * 1.2)))];   // fade 1 = near (brightest)
export const FOV = 70, VIEW_NM = 4, HULL_NM = 0.25, EXAG = 5;   // a window: 70 degrees across, 4 nm of sight at most; only ground the craft can see is drawn (see seen() below). EXAG stretches height only, so gentle slopes read (1 = true scale, which looks flat).
/** Height stretch at f metres ahead: true scale up close (so a mound looks as tall as it is, and agrees with the camera floor in snow.js), full EXAG far off. */
export const exag = (f) => { const t = Math.max(0, Math.min(1, (f - 20) / 130)); return 1 + (EXAG - 1) * t * t * (3 - 2 * t); };
// Is the fine (10 m) contour tile for this spot in memory? Then every 10 m line there is real data.
const fineLoaded = (lat, lon) => { const { bounds: [Wd, , , Nd], tile } = seafloor.idx; return !!seafloor.tiles.get(`${Math.floor((lon - Wd) / tile)}_${Math.floor((Nd - lat) / tile)}`); };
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
    const dbg = (typeof window !== 'undefined' && window.__synthDebug) || {};   // tools/synth_lab.py: switch the lattice or the contours off to compare them
    const seen = (lat, lon) => !!seafloor.ready && (seafloor.isSeen(lat, lon) || toward(craft, { lat, lon }).nm <= HULL_NM);   // fine ground: seen (charted in line of sight, or within a sensor's range: land shadows leave no pits, B-069), or inside the hull patch
    if (seafloor.ready) seafloor.fineFor([{ lat: craft.lat, lon: craft.lon, nm: range + 0.3 }]);   // start loading the real 10 m lines around us
    // grid of sea floor points on a flat plan in the craft's own frame: rows at distances ahead, columns at fixed sideways offsets.
    // (A fan of bearings would put every grid line through the eye, and those always draw as straight up-and-down lines.
    // Lines running ahead on a plan grid meet at the vanishing point on the horizon, as they should.)
    const hr = (craft.heading * Math.PI) / 180, sH = Math.sin(hr), cH = Math.cos(hr);
    const EXF = () => EXAG;   // the height stretch the markers use too: the same constant as the surface
    const { rowD, snap } = drawSurface(g, { craft, W, cx, cy, F, range, FOV, PAL, ramp, seen, K: EXAG, HULL_NM, fineLoaded, seafloor, dbg });
    // things in view: points of interest, with a ring showing sampling reach. No names. Hidden ones are not drawn.
    const sinH = sH, cosH = cH;
    const P = (lat, lon, depth) => { const t = toward(craft, { lat, lon }), fwd = t.dy * cosH + t.dx * sinH, side = t.dx * cosH - t.dy * sinH; const f = fwd * M_PER_NM; if (f < 15) return null; return { x: cx + (F * side * M_PER_NM) / f, y: cy + (F * EXF(f) * (depth - craft.depth)) / f, nm: t.nm, fwd: fwd }; };
    const shown = (q) => { if (!q || q.x < -40 || q.x > W + 40 || q.nm > range * 1.05) return false; let j = rowD.findIndex((d) => d >= q.fwd); if (j < 1) j = 1; if (j >= rowD.length) j = rowD.length - 1; const col = Math.round(q.x); return col < 0 || col > W || q.y < snap[j][col] + 0.6; };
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
