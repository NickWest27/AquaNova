// Smooth 6x copies of pixel layers for the HD consoles (owner, 2026-12-08): Scale3x then Scale2x (the AdvMAME / EPX family). Colours stay
// exactly the palette's, and stair steps on curves and diagonals round off, so a hull or room plan drawn in pixels reads clean at 1920 x 1440.
const u32 = (cv) => { const g = cv.getContext('2d'); return { g, d: g.getImageData(0, 0, cv.width, cv.height) }; };

function scale(src, w, h, k) {
  const out = new Uint32Array(w * k * h * k), W2 = w * k;
  const at = (x, y) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const A = at(x - 1, y - 1), B = at(x, y - 1), C = at(x + 1, y - 1), D = at(x - 1, y), E = at(x, y), F = at(x + 1, y), G = at(x - 1, y + 1), H = at(x, y + 1), I = at(x + 1, y + 1);
    let o;
    if (k === 2) {
      o = B !== H && D !== F ? [D === B ? D : E, B === F ? F : E, D === H ? D : E, H === F ? F : E] : [E, E, E, E];
    } else {
      o = B !== H && D !== F ? [
        D === B ? D : E, (D === B && E !== C) || (B === F && E !== A) ? B : E, B === F ? F : E,
        (D === B && E !== G) || (D === H && E !== A) ? D : E, E, (B === F && E !== I) || (H === F && E !== C) ? F : E,
        D === H ? D : E, (D === H && E !== I) || (H === F && E !== G) ? H : E, H === F ? F : E] : [E, E, E, E, E, E, E, E, E];
    }
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) out[(y * k + j) * W2 + x * k + i] = o[j * k + i];
  }
  return out;
}
/** a new canvas, 6 times the size of cv, smoothed */
export function smooth6(cv) {
  const { d } = u32(cv), w = cv.width, h = cv.height;
  const a = scale(new Uint32Array(d.data.buffer), w, h, 3), b = scale(a, w * 3, h * 3, 2);
  const out = Object.assign(document.createElement('canvas'), { width: w * 6, height: h * 6 }), g = out.getContext('2d');
  g.putImageData(new ImageData(new Uint8ClampedArray(b.buffer), w * 6, h * 6), 0, 0);
  return out;
}
const memo = new WeakMap();
/** draw a 320 x 240 pixel layer on a screen: as it is on a pixel screen, a smoothed 6x copy (made once) on an HD screen */
export function drawLayer(scr, cv) {
  if (!scr.hd) { scr.g.drawImage(cv, 0, 0); return; }
  let hd = memo.get(cv); if (!hd) { hd = smooth6(cv); memo.set(cv, hd); }
  scr.g.drawImage(hd, 0, 0, cv.width, cv.height);
}
