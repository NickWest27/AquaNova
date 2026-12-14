// The dry dock picture comes alive (owner, 2026-12-10): sparks fly from the welders at random times, and the yard makes random noises.
// A canvas over the picture draws the sparks; start() runs it while the scene is on screen and stop() ends it (timers and the hall loop).
// The welders' places are in the art's own pixels (the owner's picture is 1152 x 864); the canvas is 320 x 240 for Retro and 1152 x 864 for Original,
// so a spark is a hard pixel in Retro (only palette colours) and a smooth dot in Original.
import { el } from './util.js';
import { getQuality } from './art.js';
import { sfx, sfxLoop } from './audio.js';

const W = 1152, H = 864;
/** Where the welders' torches are in the picture: [x, y, how often (1 = often), a name]. */
export const WELDERS = [[577, 478, 1, 'left scaffold'], [886, 470, 0.7, 'right wing']];   // top torches only: the sparks on the floor in the picture are where they land (B-053)
const COLORS = ['#FFFDF5', '#FFE066', '#FFB838'];   // palette colours: white-hot, yellow, orange
/** The yard noises, with how likely each one is (the welders' own crackle goes with their sparks). */
export const YARD_SOUNDS = [['hammer', 3], ['clang', 2], ['grinder', 2], ['chainRattle', 2], ['steamHiss', 1], ['weldPop', 1]];
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => { let r = Math.random() * list.reduce((a, [, w]) => a + w, 0); for (const [v, w] of list) if ((r -= w) <= 0) return v; return list[0][0]; };

export function createDryDockFx() {
  const cv = el('canvas', { class: 'dd-fx', 'aria-hidden': 'true' });
  const g = cv.getContext('2d');
  let parts = [], glows = [], origins = [], on = false, raf = 0, last = 0, hall = null;
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (on) fn(); }, ms); timers.add(id); };
  const retro = () => getQuality() === 'retro';
  const size = () => { const w = retro() ? 320 : W, h = retro() ? 240 : H; if (cv.width !== w) { cv.width = w; cv.height = h; } };

  /** One burst from a torch: for a second or so, sparks fly up and out and fall. */
  function burst(x, y, secs) {
    const n = Math.round(secs * rand(18, 30)), t0 = performance.now();
    if (!origins.some((o) => o[0] === x && o[1] === y)) origins.push([x, y]);
    for (let i = 0; i < n; i++) {
      const delay = (i / n) * secs * 1000;
      later(() => { for (let j = 0; j < 2; j++) { const a = -Math.PI / 2 + rand(-1.1, 1.1), v = rand(40, 170); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rand(0.35, 1.1), c: COLORS[Math.floor(Math.random() * 3)] }); } glows.push({ x, y, life: 0, max: 0.12 }); }, delay);
    }
    return t0;
  }
  function weld(w) {
    const secs = rand(0.7, 1.5);
    burst(w[0], w[1], secs);
    sfx('weldArc', 0.5 + 0.4 * w[2]);
    later(() => weld(w), secs * 1000 + rand(900, 7000) / w[2]);   // the next one: random, and the busier welders come back sooner
  }
  function noise() { sfx(pick(YARD_SOUNDS), rand(0.35, 0.7)); later(noise, rand(2500, 9000)); }

  function frame(now) {
    if (!on) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; size();
    const k = cv.width / W; g.clearRect(0, 0, cv.width, cv.height);
    for (const f of glows) { f.life += dt; const a = 1 - f.life / f.max; if (a > 0) { g.fillStyle = '#FFFDF5'; const r = (retro() ? 1.5 : 7) * a + 1; g.globalAlpha = retro() ? 1 : a * 0.8; g.fillRect(Math.round(f.x * k - r), Math.round(f.y * k - r), Math.ceil(r * 2), Math.ceil(r * 2)); } }
    g.globalAlpha = 1;
    for (const p of parts) {
      p.life += dt; p.vy += 330 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const a = 1 - p.life / p.max; if (a <= 0) continue;
      g.fillStyle = a < 0.3 ? COLORS[2] : p.c; g.globalAlpha = retro() ? 1 : Math.min(1, a * 1.6);
      const s = retro() ? 1 : 3; g.fillRect(Math.round(p.x * k), Math.round(p.y * k), s, s);
    }
    g.globalAlpha = 1;
    parts = parts.filter((p) => p.life < p.max && p.y < H + 20); glows = glows.filter((f) => f.life < f.max);
  }
  return {
    el: cv,
    /** Begin: each welder starts at a random moment, the yard noises begin and the hall hums. */
    start() {
      if (on) return; on = true; last = performance.now(); size(); raf = requestAnimationFrame(frame);
      WELDERS.forEach((w) => later(() => weld(w), rand(300, 3500)));
      later(noise, rand(1500, 4000));
      hall = sfxLoop('dockHall', 0.5);
    },
    stop() {
      on = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout); timers.clear(); parts = []; glows = [];
      if (hall) { hall.stop(); hall = null; } g.clearRect(0, 0, cv.width, cv.height);
    },
    get running() { return on; },
    get sparks() { return parts.length; },   // tests
    origins() { return origins.slice(); },   // tests: where bursts have started
  };
}
