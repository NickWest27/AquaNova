// A native 320 x 240 pixel screen (docs/RETRO_SKIN_PLAN.md): one canvas, drawn in whole art pixels with the 64 palette colours,
// scaled up with hard pixels to fit its box. Text uses the AQ Pixel glyphs (pxglyphs.js), so every letter is pixel-exact.
// Taps: draw code registers hit boxes in art pixels; a tap runs the smallest box under the finger, or the nearest "near" box within
// a finger's reach (small parts on a schematic are hard to hit exactly).
import { GLYPHS } from './pxglyphs.js';

export const W = 320, H = 240;
export const ADV = 6;   // glyph advance

// HD (owner, 2026-12-08: HD is the standard console look): the same screen, the same layout in art pixels, drawn smooth on a 1920 x 1440
// canvas (6 canvas pixels per art pixel, the room stage's size): lines are real strokes, text is a clean mono font in the same 6-pixel cells,
// so every page lays out exactly as its pixel version. Retro is the same code with { hd: false }.
export const HD_SCALE = 6;
let MONO = null;
const monoFont = () => MONO || (MONO = (getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'monospace').trim());
export function createScreen(onTap, { hd = false } = {}) {
  // S: backing pixels per art pixel. HD starts small and pxFit.js sets it to fit the box the screen is drawn in (device pixels, at most HD_SCALE); a hidden screen holds no backing store (release()).
  let S = hd ? 2 : 1;
  let aw = W, ah = H;   // the screen's size in art pixels: 320 x 240, unless resize() makes it fit a wider or taller box (the bridge's NAV screens)
  const cv = document.createElement('canvas');
  cv.width = aw * S; cv.height = ah * S; cv._aw = aw; cv._ah = ah; cv.className = 'px-screen' + (hd ? ' hd' : '');
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = hd; if (hd) g.setTransform(S, 0, 0, S, 0, 0);
  let hits = [], holds = [], swipes = [];
  const api = {
    canvas: cv, g, hd, get S() { return S; },
    get marks() { return globalThis.__pxMarks || null; },   // tests: set window.__pxMarks = [] and the pages record what they drew there
    get w() { return aw; }, get h() { return ah; },
    /** change the screen's size in art pixels (clears it: draw again) */
    resize(w, h) { if (w === aw && h === ah) return false; aw = w; ah = h; cv._aw = w; cv._ah = h; if (cv._released) return true; cv.width = w * S; cv.height = h * S; g.imageSmoothingEnabled = hd; if (hd) g.setTransform(S, 0, 0, S, 0, 0); return true; },
    /** backing pixels per art pixel (HD only): clears the canvas, so the page draws again. Returns true when it changed. */
    setScale(n) { n = hd ? Math.max(1, Math.min(HD_SCALE, Math.round(n))) : 1; if (n === S && !cv._released) return false; S = n; cv._released = false; cv.width = aw * S; cv.height = ah * S; g.imageSmoothingEnabled = hd; if (hd) g.setTransform(S, 0, 0, S, 0, 0); return true; },
    /** a screen that is not showing holds no pixels: the canvas shrinks to 1 x 1 until pxFit sets its scale again */
    release() { if (cv._released) return false; cv._released = true; cv.width = 1; cv.height = 1; return true; },
    clear(c) { hits = []; holds = []; swipes = []; g.fillStyle = c; g.fillRect(0, 0, aw, ah); },
    px(x, y, c) { g.fillStyle = c; g.fillRect(x | 0, y | 0, 1, 1); },
    rect(x, y, w, h, c) { if (w <= 0 || h <= 0) return; g.fillStyle = c; g.fillRect(x | 0, y | 0, w | 0, h | 0); },
    box(x, y, w, h, c) { api.rect(x, y, w, 1, c); api.rect(x, y + h - 1, w, 1, c); api.rect(x, y, 1, h, c); api.rect(x + w - 1, y, 1, h, c); },
    /** Bresenham line; every pixel goes through pick(i, x, y) when given (for flowing pipes), else colour c */
    line(x0, y0, x1, y1, c, pick) {
      x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
      if (hd) {   // a smooth stroke through the pixel centres; a picked colour changes along it in the same steps as the pixel line
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)), at = (i) => [x0 + 0.5 + ((x1 - x0) * i) / (n || 1), y0 + 0.5 + ((y1 - y0) * i) / (n || 1)];
        const colAt = (i) => { if (!pick) return c; const [px, py] = at(i); return pick(i, Math.round(px - 0.5), Math.round(py - 0.5)); };
        g.lineWidth = 1; g.lineCap = 'round';
        for (let i = 0; i <= n;) {
          const col = colAt(i); let j = i + 1;
          while (j <= n && colAt(j) === col) j++;
          if (col) { const [ax, ay] = at(i), [bx, by] = at(Math.min(n, j)); g.strokeStyle = col; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx === ax && by === ay ? bx + 0.01 : bx, by); g.stroke(); }
          i = j;
        }
        return n + 1;
      }
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let e = dx + dy, i = 0;
      for (;;) {
        const col = pick ? pick(i, x0, y0) : c; if (col) { g.fillStyle = col; g.fillRect(x0, y0, 1, 1); }
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } i++;
      }
      return i + 1;
    },
    /** many plain (solid, one colour) line segments in one stroke, cut to the box clip { x, y, w, h }: run(seg) is called once and calls seg(x0, y0, x1, y1) for each segment.
     *  HD: one path and one stroke (the coast has thousands of segments); retro: the pixel line, cut to the box. */
    batch(col, clip, run) {
      if (!hd) { run((x0, y0, x1, y1) => api.line(x0, y0, x1, y1, col, (j, x, y) => (x >= clip.x && x < clip.x + clip.w && y >= clip.y && y < clip.y + clip.h ? col : null))); return; }
      g.save(); g.beginPath(); g.rect(clip.x, clip.y, clip.w, clip.h); g.clip(); g.beginPath(); g.lineWidth = 1; g.lineCap = 'round'; g.strokeStyle = col;
      run((x0, y0, x1, y1) => { g.moveTo((x0 | 0) + 0.5, (y0 | 0) + 0.5); g.lineTo((x1 | 0) + 0.5 + (x0 === x1 && y0 === y1 ? 0.01 : 0), (y1 | 0) + 0.5); });
      g.stroke(); g.restore();
    },
    tz: 1,   // text size multiple for this screen (the bridge's screens set it; every text, its width and fit follow)
    textW: (s, z = 1) => (String(s).length * ADV - 1) * z * (z === 1 ? api.tz : 1),
    /** text with its top-left at (x, y); the cell is 8 high (capitals use rows 1-6). align: 'left' | 'right' | 'center'.
     *  z: whole-pixel scale (2 = big read-outs: every glyph pixel a 2 x 2 block, advance 12) */
    text(s, x, y, c, align = 'left', z = 1) {
      s = String(s); if (z === 1) z = api.tz; if (align === 'right') x -= api.textW(s, z); else if (align === 'center') x -= api.textW(s, z) >> 1; 
      x = Math.round(x); y = Math.round(y);   // whole pixels: a fractional start smears every glyph
      g.fillStyle = c;
      if (hd) {   // each letter centred in its 6 x 8 cell, so widths and places match the pixel font
        g.font = `600 ${8.4 * z}px ${monoFont()}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        for (let k = 0; k < s.length; k++) if (s[k] !== ' ') g.fillText(s[k], x + (k * ADV + 2.5) * z, y + 7 * z);
        return x + (s.length * ADV - 1) * z;
      }
      z = Math.max(1, Math.round(z));   // the pixel look: whole-pixel glyph blocks
      for (let k = 0; k < s.length; k++) {
        const gl = GLYPHS[s[k]] || GLYPHS['?']; if (!gl || s[k] === ' ') continue;
        const rows = gl[1].split('/');
        for (let r = 0; r < rows.length; r++) for (let q = 0; q < 5; q++) if (rows[r][q] === '#') g.fillRect(x + (k * ADV + q) * z, y + (gl[0] + r) * z, z, z);
      }
      return x + (s.length * ADV - 1) * z;
    },
    /** cut a string to fit w pixels */
    fit: (s, w) => String(s).slice(0, Math.max(0, Math.floor((w + 1) / (ADV * api.tz)))),
    /** a tap area in art pixels. near: also hit by a tap within 10 px (small parts). fn(x, y) gets the tap in art pixels */
    hit(x, y, w, h, fn, near = false, id = '') { hits.push({ x, y, w, h, fn, near, id }); },
    /** a press-and-hold area (the guarded SEND switch): down(x, y) on the press, up() when it lifts. A tap alone runs nothing else here. */
    /** a swipe area (owner, 2026-12-09: lists scroll by a swipe in the content, not only on the bar): dragging up or down in the box calls set(pos at the touch - rows moved);
     *  rowPx: art pixels a line or row is high. A swipe is not a tap. */
    swipe(x, y, w, h, { rowPx, pos, set }) { swipes.push({ x, y, w, h, rowPx, pos, set }); },
    holdHit(x, y, w, h, { down, up, move }, id = '') { holds.push({ x, y, w, h, down, up, move, id }); },
  };
  cv.hitBoxes = () => [...hits.map(({ x, y, w, h, near, id }) => ({ x, y, w, h, near, id })), ...holds.map(({ x, y, w, h, id }) => ({ x, y, w, h, near: false, id, hold: true }))];   // for the tests: where each tap area is (hold: a press-and-hold area)
  // a tap: client point -> art pixel (the canvas is shown with object-fit: contain)
  const toArt = (ev) => { const r = cv.getBoundingClientRect(), s = Math.min(r.width / aw, r.height / ah), ox = r.left + (r.width - aw * s) / 2, oy = r.top + (r.height - ah * s) / 2; return [(ev.clientX - ox) / s, (ev.clientY - oy) / s]; };
  const inBox = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  let held = null;
  cv.addEventListener('pointerdown', (ev) => {
    const [x, y] = toArt(ev); if (x < 0 || y < 0 || x >= aw || y >= ah) return;
    const b = holds.find((h) => inBox(h, x, y)); if (!b) return;
    ev.stopPropagation(); held = b; if (b.move) { try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } } b.down(x, y); if (onTap) onTap();
  });
  cv.addEventListener('pointermove', (ev) => { if (!held || !held.move) return; const [x, y] = toArt(ev); held.move(x, y); if (onTap) onTap(); });   // a drag (the scroll bar's thumb)
  let sw = null, swiped = false;
  cv.addEventListener('pointerdown', (ev) => { swiped = false; const [x, y] = toArt(ev), b = swipes.find((q) => inBox(q, x, y)); sw = b ? { b, y0: y, pos0: b.pos() } : null; });
  cv.addEventListener('pointermove', (ev) => { if (!sw) return; const dy = toArt(ev)[1] - sw.y0; if (!swiped && Math.abs(dy) < 3) return; swiped = true; sw.b.set(sw.pos0 - Math.round(dy / sw.b.rowPx)); if (onTap) onTap(); });
  cv.addEventListener('pointerup', () => { sw = null; }); cv.addEventListener('pointercancel', () => { sw = null; });
  const release = () => { if (!held) return; const b = held; held = null; b.up(); if (onTap) onTap(); };
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release); cv.addEventListener('pointerleave', release);
  cv.addEventListener('click', (ev) => {
    if (swiped) { swiped = false; return; }   // the finger moved: a swipe, not a tap
    const [x, y] = toArt(ev);
    if (x < 0 || y < 0 || x >= aw || y >= ah) return;
    if (holds.some((h) => inBox(h, x, y))) return;   // a hold area: its press did the work
    const inside = hits.filter((h) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h).sort((a, b) => a.w * a.h - b.w * b.h);
    let pick = inside.find((h) => h.near) || inside[0];
    if (!pick || !pick.near) {   // a small part close by wins over a big card or empty space
      let best = null, bd = 10;
      for (const h of hits) if (h.near) { const d = Math.hypot(Math.max(h.x - x, 0, x - (h.x + h.w)), Math.max(h.y - y, 0, y - (h.y + h.h))); if (d < bd) { bd = d; best = h; } }
      if (best && (!pick || bd < 4)) pick = best;
    }
    if (pick) { ev.stopPropagation(); pick.fn(x, y); if (onTap) onTap(); }
  });
  cv.api = api;   // for the tests (scr.marks: pages record what they drew there when a test sets it)
  cv._resize = api.resize;   // for pxFit (a flex screen)
  cv._setScale = api.setScale; cv._release = api.release; cv._redraw = onTap;   // for pxFit: the backing store follows the box; the page draws again after
  return api;
}
