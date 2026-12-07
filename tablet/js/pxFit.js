// Fitting a 320 x 240 pixel screen into its space (owner, 2026-12-07): whole device pixels per art pixel, so every pixel is the same size and
// sharp; the biggest whole step that fits, centred. The space left over shows the page behind, or, with Display > Monitor bezel on, a pixel-art
// monitor case drawn at the same pixel size round the screen (palette colours only). Used by every console pixel screen.
import { W, H } from './pxcanvas.js';
import { getBezel } from './art.js';

const P = { case: '#343E52', hi: '#526075', lo: '#1D2330', rimHi: '#424E63', rim: '#12161F', glass: '#0B0F1A', vent: '#283040', led: '#3DDC84', ledLo: '#008751', plate: '#424E63', plateHi: '#637387' };

/** Keep the screen canvas cv fitted inside wrap. Returns { fit, destroy }. */
export function pxFit(wrap, cv) {
  let bez = null;
  const fit = () => {
    if (cv.parentNode !== wrap) { if (bez) bez.remove(); return; }   // the screen is not showing (the launch bay in HD): no case either
    const cw = wrap.clientWidth, ch = wrap.clientHeight; if (!cw || !ch) return;
    const zoom = (wrap.getBoundingClientRect().width / cw) * (window.devicePixelRatio || 1);   // device pixels per CSS pixel (the station may sit in a scaled stage)
    const n = Math.max(1, Math.floor(Math.min(cw / W, ch / H) * zoom)), k = n / zoom;          // n device pixels per art pixel; k CSS pixels per art pixel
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
    if (bez.width !== BW || bez.height !== BH || bez._sx !== sx) { bez.width = BW; bez.height = BH; bez._sx = sx; drawBezel(bez.getContext('2d'), BW, BH, sx, sy); }
    Object.assign(bez.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${BW * k}px`, height: `${BH * k}px` });
    Object.assign(cv.style, { left: `${left + sx * k}px`, top: `${top + sy * k}px` });
  };
  const ro = new ResizeObserver(fit); ro.observe(wrap);
  window.addEventListener('bezel-change', fit);
  fit();
  return { fit, destroy() { ro.disconnect(); window.removeEventListener('bezel-change', fit); } };
}

/** The monitor case: a flat case with a light top-left edge and a dark bottom-right one, the screen set into a recess with a dark glass rim, a power
 *  lamp and a name plate under the screen when there is room. */
function drawBezel(g, bw, bh, sx, sy) {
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
    const pw = 36, px = (bw - pw) >> 1; r(px, my - 2, pw, 5, P.plate); r(px, my - 2, pw, 1, P.plateHi);   // the name plate
    for (let i = 0; i < 4; i++) r(sx + 2 + i * 4, my - 2, 2, 5, P.vent);   // vents on the left
  }
}
