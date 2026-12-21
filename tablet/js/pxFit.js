// Fitting a 320 x 240 pixel screen into its space (owner, 2026-12-07): whole device pixels per art pixel, so every pixel is the same size and
// sharp; the biggest whole step that fits, centred. The space left over shows the page behind, or, with Display > Monitor bezel on, a pixel-art
// monitor case drawn at the same pixel size round the screen (palette colours only). Used by every console pixel screen.
// page: the screen is the whole station page. The whole game is one 4:3 picture at a whole-number scale (CLAUDE.md, owner 2026-12-07), so
// the screen fills the station box exactly; the station header goes, and back, ?, the pin and the PED float over the picture's top corners
// (tablet.css, #station.px-mode). The bezel round the whole picture is drawn by app.js (drawBezel below), not here.
import { W, H } from './pxcanvas.js';
import { getBezel } from './art.js';
import { GLYPHS } from './pxglyphs.js';


const P = { case: '#343E52', hi: '#526075', lo: '#1D2330', rimHi: '#424E63', rim: '#12161F', glass: '#0B0F1A', vent: '#283040', led: '#3DDC84', ledLo: '#008751', plate: '#424E63', plateHi: '#637387', ink: '#12161F' };

export const BEZEL_CASE = P.case;   // the monitor case colour: the page behind the bezel is this colour too (B-099)
/** Keep the screen canvas cv fitted inside wrap. Returns { fit, destroy }. */
export function pxFit(wrap, cv, { page = false, bezel = true, flex = false, onResize = null, coarse = 0 } = {}) {   // coarse: a flex screen drawn on a coarse grid, this many CSS px of the player's screen per art pixel (the bridge's NAV screens: 2.2), instead of 240 art rows   // flex: the screen takes the box's shape (320 x 240 or wider or taller) and fills it; onResize: draw again
  let bez = null;
  const station = () => wrap.closest('#station');
  const mode = (on) => { if (!page) return; const st = station(); if (st) st.classList.toggle('px-mode', on); document.body.classList.toggle('px-station', on); };
  const fit = () => {
    if (cv.parentNode !== wrap || !wrap.isConnected) { if (bez) bez.remove(); mode(false); return; }
    mode(true);   // the screen is not showing (the launch bay in HD): no case either
    const cw = wrap.clientWidth, ch = wrap.clientHeight; if (!cw || !ch) { if (cv._release) cv._release(); return; }   // not showing: no backing store
    if (flex && cv._resize) {   // the art size that matches the box's shape: the short side stays 240 or 320 art pixels, or, coarse, as many rows as give the art pixel its size on the player's screen
      const stage = wrap.getBoundingClientRect().width / cw, rows = coarse ? Math.max(30, Math.min(H, Math.round((ch * stage) / coarse))) : H, cols = coarse ? Math.round((rows * 4) / 3) : W;
      const wide = cw / ch >= cols / rows, nw = wide ? Math.round((rows * cw) / ch) : cols, nh = wide ? rows : Math.round((cols * ch) / cw);
      if (cv._resize(nw, nh) && onResize) onResize();
    }
    const aw = cv._aw || W, ah = cv._ah || H;
    const zoom = (wrap.getBoundingClientRect().width / cw) * (window.devicePixelRatio || 1);   // device pixels per CSS pixel (the station may sit in a scaled stage)
    const hd = cv.classList.contains('hd');   // an HD screen is smooth-scaled to fill (CLAUDE.md); whole steps are for pixel art
    const n = hd ? Math.min(cw / aw, ch / ah) * zoom : Math.max(1, Math.floor(Math.min(cw / aw, ch / ah) * zoom)), k = n / zoom;          // n device pixels per art pixel; k CSS pixels per art pixel
    if (hd && cv._setScale && cv._setScale(n >= 3 ? Math.round(n) : Math.ceil(n - 0.01))) queueMicrotask(() => { if (cv.isConnected && !cv._released) (onResize || cv._redraw || (() => {}))(); });   // after the caller has finished building the page (its draw function may not exist yet)   // the backing store follows the box (device pixels per art pixel, rounded up), not 6 x the art
    const snap = (v) => Math.round(v * zoom) / zoom;                                           // a CSS length that lands on a whole device pixel
    Object.assign(cv.style, { width: `${aw * k}px`, height: `${ah * k}px`, transform: 'none', position: 'absolute' });
    if (page || !bezel || !getBezel()) {
      if (bez) { bez.remove(); bez = null; }
      Object.assign(cv.style, { left: `${snap((cw - aw * k) / 2)}px`, top: `${snap((ch - ah * k) / 2)}px` });
      return;
    }
    const BW = Math.max(W, Math.floor(cw / k)), BH = Math.max(H, Math.floor(ch / k)), sx = (BW - W) >> 1, sy = (BH - H) >> 1, left = snap((cw - BW * k) / 2), top = snap((ch - BH * k) / 2);
    if (!bez) bez = Object.assign(document.createElement('canvas'), { className: 'px-bezel' });
    if (bez.parentNode !== wrap) wrap.prepend(bez);
    if (bez.width !== BW || bez.height !== BH || bez._sx !== sx) { bez.width = BW; bez.height = BH; bez._sx = sx; drawBezel(bez.getContext('2d'), BW, BH, sx, sy); }
    Object.assign(bez.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${BW * k}px`, height: `${BH * k}px` });
    Object.assign(cv.style, { left: `${left + sx * k}px`, top: `${top + sy * k}px` });
  };
  const ro = new ResizeObserver(fit); ro.observe(wrap);
  window.addEventListener('bezel-change', fit);
  fit();
  return { fit, destroy() { ro.disconnect(); window.removeEventListener('bezel-change', fit); mode(false); } };
}

/** The monitor case: a flat case with a light top-left edge and a dark bottom-right one, the screen set into a recess with a dark glass rim, a power
 *  lamp and a name plate under the screen when there is room. */
export function drawBezel(g, bw, bh, sx, sy, name = '') {
  const r = (x, y, w, h, c) => { if (w > 0 && h > 0) { g.fillStyle = c; g.fillRect(x, y, w, h); } };
  r(0, 0, bw, bh, P.case); g.clearRect(sx, sy, W, H);   // the hole the picture shows through
  r(0, 0, bw, 1, P.hi); r(0, 0, 1, bh, P.hi); r(0, bh - 1, bw, 1, P.lo); r(bw - 1, 0, 1, bh, P.lo);
  // the recess: three rings out from the screen (shadow on the top and left, light on the bottom and right), corners rounded
  const ring = (d, top, bot) => { const x = sx - d, y = sy - d, w = W + 2 * d, h = H + 2 * d; r(x + 1, y, w - 2, 1, top); r(x, y + 1, 1, h - 2, top); r(x + 1, y + h - 1, w - 2, 1, bot); r(x + w - 1, y + 1, 1, h - 2, bot); };
  ring(4, P.lo, P.rimHi); ring(3, P.rim, P.rim); ring(2, P.glass, P.glass); ring(1, P.glass, P.glass);
  const below = bh - (sy + H + 4);
  if (below >= 8) {
    const my = sy + H + 4 + (below >> 1);
    r(bw - sx - 6, my - 1, 3, 2, P.led); r(bw - sx - 6, my + 1, 3, 1, P.ledLo);   // the power lamp, at the screen's right edge
    const label = name.toUpperCase(), tall = below >= 13 && label, pw = tall ? label.length * 6 + 7 : 36, ph = tall ? 9 : 5, px = (bw - pw) >> 1, py = my - (ph >> 1);
    r(px, py, pw, ph, P.plate); r(px, py, pw, 1, P.plateHi);   // the name plate, with the console's name when there is room
    if (tall) for (let k = 0; k < label.length; k++) {
      const gl = GLYPHS[label[k]]; if (!gl || label[k] === ' ') continue;
      const rows = gl[1].split('/');
      for (let rr = 0; rr < rows.length; rr++) for (let q = 0; q < 5; q++) if (rows[rr][q] === '#') r(px + 4 + k * 6 + q, py + 1 + gl[0] + rr, 1, 1, P.ink);
    }
    for (let i = 0; i < 4; i++) r(sx + 2 + i * 4, my - 2, 2, 5, P.vent);   // vents on the left
  }
}
