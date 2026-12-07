// Fitting a 320 x 240 pixel screen into its space (owner, 2026-12-07): whole device pixels per art pixel, so every pixel is the same size and
// sharp; the biggest whole step that fits, centred. The space left over shows the page behind, or, with Display > Monitor bezel on, a pixel-art
// monitor case drawn at the same pixel size round the screen (palette colours only). Used by every console pixel screen.
// page: the screen is the whole station page (owner, 2026-12-07: the console fills the 4:3 box). The station's header goes; the back and ?
// buttons sit in a column on the left, the pin and the PED on the right (tablet.css, #station.px-mode), and the console's name goes on
// the case's name plate. The columns are kept clear: the screen takes the biggest whole step that fits between them.
import { W, H } from './pxcanvas.js';
import { getBezel } from './art.js';
import { GLYPHS } from './pxglyphs.js';

export const COL = 56;   // page pixels kept clear on each side for the buttons, in page mode

const P = { case: '#343E52', hi: '#526075', lo: '#1D2330', rimHi: '#424E63', rim: '#12161F', glass: '#0B0F1A', vent: '#283040', led: '#3DDC84', ledLo: '#008751', plate: '#424E63', plateHi: '#637387', ink: '#12161F' };

/** Keep the screen canvas cv fitted inside wrap. Returns { fit, destroy }. */
export function pxFit(wrap, cv, { page = false } = {}) {
  let bez = null;
  const station = () => wrap.closest('#station');
  const mode = (on) => { if (!page) return; const st = station(); if (st) st.classList.toggle('px-mode', on); document.body.classList.toggle('px-station', on); };
  const fit = () => {
    if (cv.parentNode !== wrap || !wrap.isConnected) { if (bez) bez.remove(); mode(false); return; }
    mode(true);   // the screen is not showing (the launch bay in HD): no case either
    const cw = wrap.clientWidth, ch = wrap.clientHeight; if (!cw || !ch) return;
    const zoom = (wrap.getBoundingClientRect().width / cw) * (window.devicePixelRatio || 1);   // device pixels per CSS pixel (the station may sit in a scaled stage)
    const n = Math.max(1, Math.floor(Math.min((cw - (page ? 2 * COL : 0)) / W, ch / H) * zoom)), k = n / zoom;          // n device pixels per art pixel; k CSS pixels per art pixel
    const snap = (v) => Math.round(v * zoom) / zoom;                                           // a CSS length that lands on a whole device pixel
    Object.assign(cv.style, { width: `${W * k}px`, height: `${H * k}px`, transform: 'none', position: 'absolute' });
    if (!getBezel()) {
      if (bez) { bez.remove(); bez = null; }
      Object.assign(cv.style, { left: `${snap((cw - W * k) / 2)}px`, top: `${snap((ch - H * k) / 2)}px` });
      return;
    }
    const BW = Math.max(W, Math.floor(cw / k)), BH = Math.max(H, Math.floor(ch / k)), sx = (BW - W) >> 1, sy = (BH - H) >> 1, left = snap((cw - BW * k) / 2), top = snap((ch - BH * k) / 2);
    if (!bez) bez = Object.assign(document.createElement('canvas'), { className: 'px-bezel' });
    if (bez.parentNode !== wrap) wrap.prepend(bez);
    if (bez.width !== BW || bez.height !== BH || bez._sx !== sx) { bez.width = BW; bez.height = BH; bez._sx = sx; drawBezel(bez.getContext('2d'), BW, BH, sx, sy, page ? station()?.querySelector('.st-title')?.textContent || '' : ''); }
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
function drawBezel(g, bw, bh, sx, sy, name = '') {
  const r = (x, y, w, h, c) => { if (w > 0 && h > 0) { g.fillStyle = c; g.fillRect(x, y, w, h); } };
  r(0, 0, bw, bh, P.case);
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
