// The forward camera (bridge VIEW page): marine snow, not bubbles (owner, 2026-12-02).
// Marine snow is the drift of dead plankton and dust that every deep-sea camera sees. It hangs in the water, so:
//  - the ship's speed carries her through it (5 kt = 2.6 m/s, 15 kt = 7.7 m/s; fast, it streaks);
//  - stopped, it sinks slowly past the lens;
//  - daylight fades with depth and with the hour (it is night at night); the water colour follows the light;
//  - the flakes hang in the water, so when the ship yaws, pitches or rolls they swing across the lens the other way (turn left and the snow moves right);
//  - the lamps light the near flakes; lamps off at depth, the picture goes black quickly.
// Drawn at low resolution and scaled up with hard pixels, in palette colours only (data/palette.json).
import { sim } from './sim.js';
import { shipView } from './helmDisplay.js';

const RES = 160;                                     // pixels across; the height follows the screen's shape
const WATER = ['#0B0F1A', '#071324', '#0C213D', '#113259', '#174575', '#1E5B91', '#2673AD', '#2F8EC9', '#3DA8E3'];   // dark to light
const FLAKE = ['#263B59', '#354F6B', '#4A6582', '#647E99', '#829BB3', '#A6BCCF', '#D8E6F2', '#FFFDF5'];               // dim to bright
const LAMP = ['#162033', '#1D2B53'];                                                             // lit water, near the lamps
const N = 90, X = 9, Y = 6, ZN = 0.6, ZF = 24;     // flakes in a box ahead of the lens (metres)
const SINK = 0.06;                                   // m/s, as it looks on the camera

/** 0 (night) to 1 (midday), from the ship's clock (game seconds since Day 1 00:00, local time). */
export function daylight(clock) {
  const h = (clock / 3600) % 24, ramp = (a, b) => Math.max(0, Math.min(1, (h - a) / (b - a)));
  return 0.03 + 0.97 * Math.min(ramp(5, 7.5), 1 - ramp(17.5, 20));   // a little moonlight at night
}
/** The light that reaches this depth from the sky, 0..1: about a tenth at 140 m. */
export const ambient = (depth, clock) => daylight(clock) * Math.exp(-Math.max(0, depth) / 60);

export function createSnow(canvas) {
  const g = canvas.getContext('2d');
  const P = [];
  const spawn = (p, far) => { p.x = (Math.random() * 2 - 1) * X; p.y = (Math.random() * 2 - 1) * Y; p.z = far ? ZF - Math.random() * 2 : ZN + Math.random() * (ZF - ZN); p.w = Math.random() * 6.3; return p; };
  for (let i = 0; i < N; i++) P.push(spawn({}, false));
  let att = null;   // the ship's attitude on the last frame: heading, pitch, roll (degrees)
  let W = RES, H = 90, last = 0, lamp = sim.s.lights ? 1 : 0, raf = 0;
  const fit = () => { const r = canvas.getBoundingClientRect(); if (!r.width) return; const h = Math.max(40, Math.round(RES * r.height / r.width)); if (canvas.width !== RES || canvas.height !== h) { canvas.width = W = RES; canvas.height = H = h; } };
  new ResizeObserver(fit).observe(canvas);

  function frame(now) {
    raf = 0;
    if (!canvas.isConnected) return;
    const dt = Math.min(0.1, last ? (now - last) / 1000 : 0); last = now;
    if (canvas.offsetParent) { draw(dt); }
    raf = requestAnimationFrame(frame);
  }
  function draw(dt) {
    const s = sim.s, v = Math.min(40, Math.max(0, s.speed) * 0.514);   // m/s; past 40 it is all streaks anyway
    lamp += ((s.lights ? 1 : 0) - lamp) * Math.min(1, dt * 4);        // the lamps come up and go out in a fraction of a second
    const A = ambient(s.depth, s.clock);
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
    // the ship's turn since the last frame, in radians (clamped: after a gap, or in time warp, it would otherwise be a jump)
    const sv = shipView(), wrap = (d) => ((d + 540) % 360) - 180, cl = (x) => Math.max(-0.2, Math.min(0.2, x));
    const dYaw = att ? cl((wrap(sv.heading - att.h) * Math.PI) / 180) : 0, dPit = att ? cl(((sv.pitch - att.p) * Math.PI) / 180) : 0, dRol = att ? cl(((sv.roll - att.r) * Math.PI) / 180) : 0;
    att = { h: sv.heading, p: sv.pitch, r: sv.roll };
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
      p.y += SINK * dt; p.w += dt * 0.7; p.x += Math.sin(p.w) * 0.01 * dt;
      if (p.z < ZN) spawn(p, true);
      if (p.y > Y) { p.y -= 2 * Y; }
      const sx = cx + (p.x / p.z) * f, sy = cy + (p.y / p.z) * f;
      if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) { if (v > 0.2) spawn(p, true); continue; }
      const byLamp = lamp * 1.4 / (1 + (p.z / 5) * (p.z / 5)), bySky = A * 0.5;
      if (byLamp < 0.06 && bySky < 0.06) continue;
      // in daylight a flake is a speck a little lighter than the water; in the lamps it shines
      g.fillStyle = g.strokeStyle = byLamp < bySky && idx >= 4 ? (WATER[idx + 2] || '#87DCFF') : FLAKE[Math.min(FLAKE.length - 1, Math.floor(Math.max(byLamp, bySky) * FLAKE.length))];
      const zb = p.z + v * blur, bx = cx + (p.x / zb) * f, by = cy + ((p.y - SINK * blur) / zb) * f;
      if (Math.hypot(sx - bx, sy - by) > 1.5) { g.lineWidth = 1; g.beginPath(); g.moveTo(bx, by); g.lineTo(sx, sy); g.stroke(); }
      else { const sz = p.z < 1.2 ? 2 : 1; g.fillRect(Math.round(sx), Math.round(sy), sz, sz); }
    }
  }
  fit();
  raf = requestAnimationFrame(frame);
  return { draw };
}
