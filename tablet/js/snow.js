// The forward camera (bridge VIEW page): marine snow, not bubbles (owner, 2026-12-02).
// Marine snow is the drift of dead plankton and dust that every deep-sea camera sees. It hangs in the water, so:
//  - the ship's speed carries her through it (5 kt = 2.6 m/s, 15 kt = 7.7 m/s; fast, it streaks);
//  - stopped, it sinks slowly past the lens;
//  - daylight fades with depth and with the hour (it is night at night); the water colour follows the light;
//  - the flakes hang in the water, so when the ship yaws they swing across the lens the other way (turn left and the snow moves right). Pitch and roll do not move it through the water, but it is drawn tilted with the hull like the floor (owner, 2026-12-05);
//  - the sea floor is drawn as a lit, filled relief (owner, 2026-12-05) when the lamps (about 20 m) or the daylight at shallow depth light it, fogged beyond;
//    it comes from the same height field and the same projection as the synthetic overlay (synth.js), so the contour lines lie on it;
//  - the lamps light the near flakes; lamps off at depth, the picture goes black quickly.
// Drawn at low resolution and scaled up with hard pixels, in palette colours only (data/palette.json).
import { sim } from './sim.js';
import { shipView } from './helmDisplay.js';
import { seafloor } from './seafloor.js';
import { exag, FOV } from './synth.js';
import { daylight } from './daylight.js';

const RES = 160;                                     // pixels across; the height follows the screen's shape
const WATER = ['#0B0F1A', '#071324', '#0C213D', '#113259', '#174575', '#1E5B91', '#2673AD', '#2F8EC9', '#3DA8E3'];   // dark to light
const FLAKE = ['#263B59', '#354F6B', '#4A6582', '#647E99', '#829BB3', '#A6BCCF', '#D8E6F2', '#FFFDF5'];               // dim to bright
const LAMP = ['#162033', '#1D2B53'];                                                             // lit water, near the lamps
const N = 90, X = 9, Y = 6, ZN = 0.6, ZF = 24;     // flakes in a box ahead of the lens (metres)
const GROUND = ['#12161F', '#3B1C14', '#5E2A19', '#6E4730', '#9C6747', '#C98E68'];   // sea-floor silt, dark to lit
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];                 // ordered dither: fog is a pattern of two palette colours, never a blend
const MARGIN = 48;                                   // the floor buffer is larger than the picture, so a roll does not show its corners
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return 0xFF000000 | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | (n >> 16); };   // as a little-endian ABGR word
const GROUND_RGB = GROUND.map(rgb);
const SINK = 0.06;                                   // m/s, as it looks on the camera

export { daylight };   // (daylight.js: the same function, shared with the sensors)
/** The light that reaches this depth from the sky, 0..1: about a tenth at 140 m. */
export const ambient = (depth, clock) => daylight(clock) * Math.exp(-Math.max(0, depth) / 60);

/** getCraft() -> { lat, lon, heading, depth, speed (kt), pitch, roll, lights }. The default is the Aqua Nova; the Remora and the AURAs pass their own. */
export function createSnow(canvas, getCraft = () => ({ ...shipView(), lights: sim.s.lights }), { aspect = 0 } = {}) {   // aspect (width / height): drawn off screen by a pixel page (pxVw.js), which calls draw(dt) itself
  const g = canvas.getContext('2d');
  const P = [];
  const spawn = (p, far) => { p.x = (Math.random() * 2 - 1) * X; p.y = (Math.random() * 2 - 1) * Y; p.z = far ? ZF - Math.random() * 2 : ZN + Math.random() * (ZF - ZN); p.w = Math.random() * 6.3; return p; };
  for (let i = 0; i < N; i++) P.push(spawn({}, false));
  const fb = document.createElement('canvas'), fg = fb.getContext('2d'); let fimg = null, fpix = null, lastFloor = -1e9, floorOn = false;
  /** Build the floor picture: for each pair of columns, walk out from the lens along the ray and paint what is visible, near to far. */
  function floorPic(sv, A, waterRgb) {
    floorOn = false;
    const visMax = Math.max(lamp * 22, A * 45); if (visMax < 3 || !seafloor.ready) return;
    const here = seafloor.depthAt(sv.lat, sv.lon); if (here == null) return;
    // nearest the ground can come on screen: straight ahead, level, at the bottom edge. Allow 15 m of mound. If that is past the light, skip the whole thing.
    const bottom = H * 0.58 + MARGIN, F0 = (W / 2) / Math.tan((FOV / 2) * Math.PI / 180); if ((F0 * Math.max(0, here - 15 - sv.depth)) / bottom > visMax * 1.2 && sv.depth < here) return;
    const BW = W + MARGIN * 2, BH = H + MARGIN * 2;
    if (fb.width !== BW || fb.height !== BH) { fb.width = BW; fb.height = BH; fimg = fg.createImageData(BW, BH); fpix = new Uint32Array(fimg.data.buffer); }
    fpix.fill(0);
    const F = (W / 2) / Math.tan((FOV / 2) * Math.PI / 180), cy = H * 0.42, hr = (sv.heading * Math.PI) / 180, sH = Math.sin(hr), cH = Math.cos(hr);
    const kLat = 1 / (1852 * 60), kLon = kLat / Math.cos((sv.lat * Math.PI) / 180), K = 64, fs = new Float32Array(K), fl = new Float32Array(K), la = new Float64Array(K), lo = new Float64Array(K);
    let n = 0; for (let f = 1.2; f < visMax && n < K; f *= 1.075) fs[n++] = f;
    const day = daylight(sim.s.clock);
    for (let bx = 0; bx < BW; bx += 2) {
      const xs = bx - MARGIN + 1 - W / 2, ratio = xs / F;
      for (let k = 0; k < n; k++) { const f = fs[k], u = ratio * f; la[k] = sv.lat + (f * cH - u * sH) * kLat; lo[k] = sv.lon + (f * sH + u * cH) * kLon; const d = seafloor.depthAt(la[k], lo[k]); fl[k] = d == null ? 1e9 : d; }
      let top = BH;
      for (let k = 0; k < n && top > 0; k++) {
        const f = fs[k]; if (fl[k] > 1e8) break;
        const y = cy + MARGIN + (F * exag(f) * (fl[k] - sv.depth)) / f, yi = Math.max(0, Math.ceil(y)); if (yi >= top) continue;
        const slope = k + 1 < n && fl[k + 1] < 1e8 ? (fl[k + 1] - fl[k]) / (fs[k + 1] - f) : 0;   // negative: the ground rises away from us, so it faces the lamps
        const facing = Math.max(0.25, Math.min(1, 0.62 - slope * 1.2)), skyB = Math.min(1, day * Math.exp(-fl[k] / 60) * 1.1), lampB = lamp * 1.5 / (1 + (f / 7) * (f / 7));
        const h = (Math.imul(Math.floor(la[k] * 40000), 73856093) ^ Math.imul(Math.floor(lo[k] * 40000), 19349663)) >>> 0, tex = ((h % 1000) / 1000 - 0.5) * 0.3;   // silt speckle, fixed to the ground
        const b = Math.min(1, Math.max(lampB, skyB)), lit = Math.max(0, Math.min(1, b * facing * (1 + tex))), ft = b < 0.05 ? 1 : Math.max(0, Math.min(1, (f - visMax * 0.35) / (visMax * 0.65)));
        if (ft >= 1) break;
        const col = GROUND_RGB[Math.min(GROUND.length - 1, Math.round(lit * (GROUND.length - 1)))];
        for (let yy = yi; yy < top; yy++) for (let dx = 0; dx < 2; dx++) {
          const x = bx + dx; if (x >= BW) continue;
          fpix[yy * BW + x] = ft > (BAYER[((yy & 3) << 2) | (x & 3)] + 0.5) / 16 ? waterRgb : col;
        }
        top = yi;
      }
    }
    fg.putImageData(fimg, 0, 0); floorOn = true;
  }
  let dLast = null, dT = 0, rawVs = 0, vsS = 0;   // the craft's depth rate (m/s, down is positive), measured across the sim's steps and eased over time
  let att = null;   // the ship's attitude on the last frame: heading, pitch, roll (degrees)
  let W = RES, H = 90, last = 0, lamp = getCraft().lights ? 1 : 0, raf = 0;
  const fit = () => { const r = canvas.getBoundingClientRect(); if (!r.width) return; const h = Math.max(40, Math.round(RES * r.height / r.width)); if (canvas.width !== RES || canvas.height !== h) { canvas.width = W = RES; canvas.height = H = h; } };
  if (!aspect) new ResizeObserver(fit).observe(canvas);

  function frame(now) {
    raf = 0;
    if (!canvas.isConnected) return;
    const dt = Math.min(0.1, last ? (now - last) / 1000 : 0); last = now;
    if (canvas.offsetParent) { draw(dt); }
    raf = requestAnimationFrame(frame);
  }
  function draw(dt) {
    const cr = getCraft(), s = { speed: cr.speed || 0, depth: cr.depth, clock: sim.s.clock, lights: cr.lights };
    const v = Math.min(40, Math.max(0, s.speed) * 0.514);   // m/s; past 40 it is all streaks anyway
    lamp += ((s.lights ? 1 : 0) - lamp) * Math.min(1, dt * 4);        // the lamps come up and go out in a fraction of a second
    const A = ambient(s.depth, s.clock);
    { const nowT = performance.now(); if (dLast == null) { dLast = cr.depth; dT = nowT; }
      else if (cr.depth !== dLast) { rawVs = (cr.depth - dLast) / Math.max(0.05, (nowT - dT) / 1000); dLast = cr.depth; dT = nowT; }
      else if (nowT - dT > 450) rawVs = 0;
      vsS += (rawVs - vsS) * (1 - Math.exp(-dt / 0.5)); }
    // the vertical motion the hull's own axis does not carry (ballast): the water streams past the other way. Climbing: the flakes go down the picture.
    const resV = Math.max(-6, Math.min(6, vsS + (s.speed ? v * Math.sin(((cr.pitch || 0) * Math.PI) / 180) : 0)));
    // water: brighter towards the surface above, darker below; the lamps light a pool in the middle
    const idx = Math.min(WATER.length - 1, Math.round(Math.pow(A, 0.45) * (WATER.length - 1)));
    const bands = [Math.min(WATER.length - 1, idx + (A > 0.02 ? 1 : 0)), idx, Math.max(0, idx - 1)];
    g.fillStyle = WATER[bands[1]]; g.fillRect(0, 0, W, H);   /* one tint, the middle one (owner, 2026-12-03: three bands looked like three panels) */
    if (lamp > 0.05 && idx < 4) {
      for (let k = 0; k < LAMP.length; k++) {
        if (lamp < (k + 1) / (LAMP.length + 1)) break;
        const r = 1 - k / LAMP.length;
        g.fillStyle = LAMP[k]; g.beginPath(); g.ellipse(W / 2, H * 0.6, W * 0.36 * r, H * 0.42 * r, 0, 0, Math.PI * 2); g.fill();
      }
    }
    // the sea floor, where light reaches it: rebuilt about 20 times a second, drawn every frame with the ship's pitch and roll
    const sv0 = cr;
    if (performance.now() - lastFloor > 70) { lastFloor = performance.now(); try { floorPic(sv0, A, rgb(WATER[bands[1]])); } catch (e) { floorOn = false; console.warn('floor', e); } }
    if (floorOn) {
      const PXD = ((W / 2) / Math.tan((FOV / 2) * Math.PI / 180)) * Math.tan(Math.PI / 180), cyy = H * 0.42;
      g.save(); g.imageSmoothingEnabled = false; g.translate(W / 2, cyy); g.rotate((-(sv0.roll || 0) * Math.PI) / 180); g.translate(-W / 2, -cyy + (sv0.pitch || 0) * PXD);
      g.drawImage(fb, -MARGIN, -MARGIN); g.restore();
    }
    // the ship's turn since the last frame, in radians (clamped: after a gap, or in time warp, it would otherwise be a jump)
    const sv = cr, wrap = (d) => ((d + 540) % 360) - 180, cl = (x) => Math.max(-0.2, Math.min(0.2, x));
    const dYaw = att ? cl((wrap(sv.heading - att.h) * Math.PI) / 180) : 0, dPit = 0, dRol = 0;   // the snow follows yaw only (owner, 2026-12-05: pitch and roll made it look wrong)
    att = { h: sv.heading, p: sv.pitch, r: sv.roll };
    // the flakes are drawn tilted with the hull like the floor (absolute pitch and roll, so a slow frame cannot make them lag or jump). The shift and turn are applied to each flake, and a
    // flake field repeats like a tile, every copy that falls in the picture is drawn, so the picture stays full at any pitch or roll (B-103)
    const PXD2 = ((W / 2) / Math.tan((FOV / 2) * Math.PI / 180)) * Math.tan(Math.PI / 180), cy2 = H * 0.42;
    const rl = (-(sv.roll || 0) * Math.PI) / 180, cr2 = Math.cos(rl), sr2 = Math.sin(rl), dy2 = (sv.pitch || 0) * PXD2, WW = W + 8, HH = H + 8;
    const tilt = (x, y) => { const rx = x - W / 2, ry = y - cy2 + dy2; return [W / 2 + rx * cr2 - ry * sr2, cy2 + rx * sr2 + ry * cr2]; };
    const box = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => { const rx = x - W / 2, ry = y - cy2; return [W / 2 + rx * cr2 + ry * sr2, cy2 - rx * sr2 + ry * cr2 - dy2]; });   // the picture's corners in the flakes' own frame
    const bx0 = Math.min(...box.map((c) => c[0])) - 4, bx1 = Math.max(...box.map((c) => c[0])) + 4, by0 = Math.min(...box.map((c) => c[1])) - 4, by1 = Math.max(...box.map((c) => c[1])) + 4;
    const atSurface = cr.depth < 2;   // at the surface the air above the horizon has no sea snow (owner, 2026-12-19, B-066); the horizon is the floor's own level line, tilted with the hull
    g.save();
    if (atSurface) { g.beginPath(); const c = [[-W, cy2], [2 * W, cy2], [2 * W, 4 * H], [-W, 4 * H]].map(([x, y]) => tilt(x, y)); c.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip(); }
    // flakes
    const f = W * 0.9, cx = W / 2, cy = H / 2, blur = 1 / 8;   // a long exposure, so speed shows as streaks
    for (const p of P) {
      p.z -= v * dt;
      if (dYaw || dPit || dRol) {   // swing the flake round the lens: yaw right moves it left, nose up moves it down, a roll to the right turns the picture the other way
        let x = p.x - p.z * dYaw, z = p.z + p.x * dYaw; p.x = x; p.z = z;
        let y = p.y + p.z * dPit; z = p.z - p.y * dPit; p.y = y; p.z = z;
        x = p.x + p.y * dRol; y = p.y - p.x * dRol; p.x = x; p.y = y;
        if (Math.abs(p.x) > X * 2 || Math.abs(p.y) > Y * 2 || p.z > ZF * 1.1 || p.z < ZN) { spawn(p, true); continue; }
      }
      p.y += (SINK - resV) * dt; p.w += dt * 0.7; p.x += Math.sin(p.w) * 0.01 * dt;
      if (p.z < ZN) spawn(p, true);
      if (p.y > Y) { p.y -= 2 * Y; } else if (p.y < -Y) { p.y += 2 * Y; }
      const sx = cx + (p.x / p.z) * f, sy = cy + (p.y / p.z) * f;
      if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) { if (v > 0.2) spawn(p, true); continue; }
      const byLamp = lamp * 1.4 / (1 + (p.z / 5) * (p.z / 5)), bySky = A * 0.5;
      if (byLamp < 0.06 && bySky < 0.06) continue;
      // in daylight a flake is a speck a little lighter than the water; in the lamps it shines
      g.fillStyle = g.strokeStyle = byLamp < bySky && idx >= 4 ? (WATER[idx + 2] || '#87DCFF') : FLAKE[Math.min(FLAKE.length - 1, Math.floor(Math.max(byLamp, bySky) * FLAKE.length))];
      const zb = p.z + v * blur, bx = cx + (p.x / zb) * f, by = cy + ((p.y - SINK * blur) / zb) * f;
      const streak = Math.hypot(sx - bx, sy - by) > 1.5, sz = p.z < 1.2 ? 2 : 1, ox = bx - sx, oy = by - sy;
      for (let i = Math.ceil((bx0 - sx) / WW); i <= Math.floor((bx1 - sx) / WW); i++) for (let j = Math.ceil((by0 - sy) / HH); j <= Math.floor((by1 - sy) / HH); j++) {
        const [ex, ey] = tilt(sx + i * WW, sy + j * HH); if (ex < -4 || ex > W + 4 || ey < -4 || ey > H + 4) continue;
        if (streak) { const [ux, uy] = tilt(sx + i * WW + ox, sy + j * HH + oy); g.lineWidth = 1; g.beginPath(); g.moveTo(ux, uy); g.lineTo(ex, ey); g.stroke(); }
        else g.fillRect(Math.round(ex), Math.round(ey), sz, sz);
      }
    }
    g.restore();
  }
  if (aspect) { canvas.width = W = RES; canvas.height = H = Math.max(40, Math.round(RES / aspect)); return { draw, canvas }; }
  fit();
  raf = requestAnimationFrame(frame);
  return { draw, canvas };
}
