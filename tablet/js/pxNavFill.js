// Retro NAV depth fill (owner, 2026-12-06: the concept art's filled bands, less busy than lines). Each chart pixel gets its depth band's
// colour, light for shallow water and dark for deep, from the palette's blues. Ground not yet charted has every other row one band darker (soft scan lines),
// so the fog of war still shows. Built into an off-screen image only when the view moves (sampled every 2 pixels), then copied each frame.
import { seafloor } from './seafloor.js';

// shallow to deep: [deeper than this many metres -> colour]. Land is palette green (owner, 2026-12-09), under the amber coast line, with or without the depth fill.
// 120 m is a band edge on purpose: super cruise needs that much water under her.
export const BANDS = [[2000, '#071324'], [1000, '#0C213D'], [200, '#113259'], [120, '#174575'], [0, '#1E5B91']];   // kept dark: the marks and lines must stand out on it
const LAND = '#008751', DARK = '#0B0F1A';
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const COLS = [...BANDS.map(([, c]) => rgb(c)), rgb(LAND)], DK = rgb(DARK), LANDI = BANDS.length;
// The drawn coast line (the 0 contour) lies where the depth grid reads about 2 m (median 1.9 m along it), so land is 2 m or less (owner bug 1, 2026-12-09: the green was inset from the coast line and small islands had no fill)
export const LAND_M = 2;
const bandOf = (d) => (d <= LAND_M ? LANDI : BANDS.findIndex(([m]) => d > m));

const caches = new WeakMap();   // one cached fill for each screen: the bridge has several NAV screens of different sizes drawing at once, and one shared cache was rebuilt (400 ms in HD) on every draw
/** Draw the fill into the chart box. toLL(x, y) -> { lat, lon } for a screen pixel. key: changes when the view moves.
 *  Pixel screen: sampled every 2 pixels. HD screen (2026-12-08): sampled every pixel into an image twice the size (fog lines every other
 *  row of it), drawn smooth, so band edges are soft curves rather than steps. */
/** The land from the coast line itself (owner, 2026-12-09: the fill must meet the orange line pixel for pixel). coast() gives the segments the chart draws
 *  as the line (Int32Array of screen art-pixel x0, y0, x1, y1). They are drawn again here, at S times the size and through the pixel centres as the HD stroke is,
 *  as a wall; the sea is flooded from places the depth grid is sure are deep water; whatever the sea does not reach, and the wall itself, is land.
 *  Returns { st, W, H } (st: 0 free, 1 wall, 2 sea) or null when there is no coast in view (then the grid decides). */
export function landMask(box, toLL, coast, S) {
  const segs = coast && coast(); if (!segs || !segs.length) return null;
  const { w, h } = box, W = w * S, H = h * S, st = new Uint8Array(W * H);
  const sx = (x) => Math.floor((x - box.x + 0.5) * S), sy = (y) => Math.floor((y - box.y + 0.5) * S);
  for (let i = 0; i < segs.length; i += 4) {
    let x0 = sx(segs[i]), y0 = sy(segs[i + 1]); const x1 = sx(segs[i + 2]), y1 = sy(segs[i + 3]);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), stx = x0 < x1 ? 1 : -1, sty = y0 < y1 ? 1 : -1; let e = dx + dy;
    for (;;) {
      if (x0 >= 0 && x0 < W && y0 >= 0 && y0 < H) st[y0 * W + x0] = 1;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += stx; } if (e2 <= dx) { e += dx; y0 += sty; }
    }
  }
  const q = new Int32Array(W * H); let head = 0, tail = 0, R2 = S * 2;
  const nearWall = (x, y) => { for (let j = Math.max(0, y - R2); j <= Math.min(H - 1, y + R2); j++) for (let i = Math.max(0, x - R2); i <= Math.min(W - 1, x + R2); i++) if (st[j * W + i] === 1) return true; return false; };   // a seed within 2 pixels of the line could sit on its land side where the grid and the line differ by a pixel: it would flood the island
  const step = Math.max(2, S * 2), cols = Math.ceil(W / step), depC = new Float32Array(cols * Math.ceil(H / step));
  // Off the chart (past the map's edge, or no source data) there is no coast line, so the sea would run round the end of the wall there and flood the
  // land (Boston, 2026-12-10: the coast is cut at the map's north edge). Those cells are a wall too.
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
    const p = toLL(box.x + (x + 0.5) / S, box.y + (y + 0.5) / S), dep = seafloor.depthAt(p.lat, p.lon);
    depC[(y / step) * cols + x / step] = dep == null ? -1 : dep;
    if (dep == null) for (let j = y; j < Math.min(H, y + step); j++) for (let i = x; i < Math.min(W, x + step); i++) if (!st[j * W + i]) st[j * W + i] = 1;
  }
  for (const deep of [SEA_SEED_M, LAND_M + 1]) {   // deep water first; only a view of shallows alone (a harbour) falls back to 3 m
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      if (st[y * W + x]) continue;
      const p = toLL(box.x + (x + 0.5) / S, box.y + (y + 0.5) / S), dep = depC[(y / step) * cols + x / step];
      if (dep > deep && outsideRings(p.lat, p.lon) && !nearWall(x, y)) { st[y * W + x] = 2; q[tail++] = y * W + x; }
    }
    if (tail) break;
  }
  while (head < tail) {   // four-way flood: an eight-way line of wall pixels cannot be crossed
    const i = q[head++], x = i % W, y = (i / W) | 0;
    if (x > 0 && !st[i - 1]) { st[i - 1] = 2; q[tail++] = i - 1; }
    if (x < W - 1 && !st[i + 1]) { st[i + 1] = 2; q[tail++] = i + 1; }
    if (y > 0 && !st[i - W]) { st[i - W] = 2; q[tail++] = i - W; }
    if (y < H - 1 && !st[i + W]) { st[i + W] = 2; q[tail++] = i + W; }
  }
  return { st, W, H };
}
// Where the sea starts: deep on the grid and outside every closed coast ring (even-odd), so a lake or pond inside an island never starts a flood. Rings cut by the
// edge of the source data stay open; the depth test keeps seeds off their land side.
let ringCache = null;
function closedRings() {
  const coast = seafloor.rough && seafloor.rough.find((l) => l.l === 0); if (!coast) return [];
  if (ringCache && ringCache.src === coast) return ringCache.rings;
  const rings = coast.lines.filter((ln) => { const a = ln.a, n = a.length; return n >= 8 && a[0] === a[n - 2] && a[1] === a[n - 1]; });
  ringCache = { src: coast, rings }; return rings;
}
function outsideRings(lat, lon) {
  let inside = false;
  for (const ln of closedRings()) {
    if (lon < ln.x0 || lon > ln.x1 || lat < ln.y0 || lat > ln.y1) continue;
    const a = ln.a; let c = false;
    for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) { const yi = a[i + 1], yj = a[j + 1]; if ((yi > lat) !== (yj > lat) && lon < ((a[j] - a[i]) * (lat - yi)) / (yj - yi) + a[i]) c = !c; }
    if (c) inside = !inside;
  }
  return !inside;
}
const SEA_SEED_M = 10;   // the grid is sure of open water this deep; ponds and creeks inland read shallower
export function drawFill(scr, box, toLL, key, landOnly = false, coast = null) {   // landOnly: just the land, green, with the sea left as it is (SHOW > FILL off)
  if (!seafloor.ready) return;
  const hd = !!scr.hd, k = key + (hd ? '|hd' : '') + (landOnly ? '|land' : '');
  let cache = caches.get(scr); if (!cache) caches.set(scr, cache = { key: '', cv: null });
  if (cache.key !== k || !cache.cv) { cache.cv = hd ? buildHD(box, toLL, cache.cv, landOnly, coast) : buildPx(box, toLL, cache.cv, landOnly, coast); cache.key = k; }
  scr.g.drawImage(cache.cv, box.x, box.y, box.w, box.h);
}
const sized = (cv, w, h) => (cv && cv.width === w && cv.height === h ? cv : Object.assign(document.createElement('canvas'), { width: w, height: h }));
const put = (d, q, c) => { d[q] = c[0]; d[q + 1] = c[1]; d[q + 2] = c[2]; d[q + 3] = 255; };
function buildPx(box, toLL, old, landOnly, coast) {   // the pixel look: one sample per 2 x 2 pixels, fog on every other row
  const { w, h } = box, cv = sized(old, w, h), g = cv.getContext('2d'), img = g.createImageData(w, h), d = img.data, M = landMask(box, toLL, coast, 1);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const p = toLL(box.x + x + 1, box.y + y + 1), dep = seafloor.depthAt(p.lat, p.lon);
    const g0 = dep == null ? -1 : bandOf(dep), sea = M ? Math.min(g0, LANDI - 1) : g0, fog = g0 >= 0 && !(M ? false : g0 === LANDI) && !seafloor.isCharted(p.lat, p.lon);   // with the coast line's mask, the sea band is never the land one
    for (let j = 0; j < 2 && y + j < h; j++) for (let i = 0; i < 2 && x + i < w; i++) {
      const land = g0 < 0 ? false : M ? M.st[(y + j) * w + x + i] !== 2 : g0 === LANDI, b = land ? LANDI : sea;
      if (landOnly && !land) continue;
      put(d, ((y + j) * w + x + i) * 4, b < 0 ? DK : !land && fog && (y + j) % 2 ? (b > 0 ? COLS[b - 1] : DK) : COLS[b]);
    }
  }
  g.putImageData(img, 0, 0); return cv;
}
// HD (2026-12-08): the sea-floor data is coarser than the screen, so the band number and the fog are sampled once per art pixel, softened
// (two 3 x 3 box blurs; more would close narrow channels. The coarse steps left are the sea-floor grid's own), then read back at 3 times the size and rounded to a band: the band edges and the coast fill come out as curves,
// in the same colours. Fog: every other row of the big image one band darker.
const Z = 3;
function blur(a, w, h, R = 1) {
  const t = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let i = -R; i <= R; i++) { const xx = x + i; if (xx >= 0 && xx < w) { s += a[y * w + xx]; n++; } } t[y * w + x] = s / n; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let j = -R; j <= R; j++) { const yy = y + j; if (yy >= 0 && yy < h) { s += t[yy * w + x]; n++; } } a[y * w + x] = s / n; }
  }
}
function buildHD(box, toLL, old, landOnly, coast) {
  const M = landMask(box, toLL, coast, Z), { w, h } = box, B = new Float32Array(w * h), F = new Float32Array(w * h), L = new Float32Array(w * h), none = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = toLL(box.x + x + 0.5, box.y + y + 0.5), dep = seafloor.depthAt(p.lat, p.lon), i = y * w + x;
    if (dep == null) { none[i] = 1; B[i] = 0; continue; }
    const b = bandOf(dep); L[i] = b === LANDI ? 1 : 0; B[i] = b === LANDI ? LANDI - 1 : b; F[i] = b !== LANDI && !seafloor.isCharted(p.lat, p.lon) ? 1 : 0;   // land is its own mask: blurring band numbers moved its edge and lost small islands
  }
  blur(B, w, h); blur(F, w, h); blur(L, w, h, 1);
  const W2 = w * Z, H2 = h * Z, cv = sized(old, W2, H2), g = cv.getContext('2d'), img = g.createImageData(W2, H2), d = img.data;
  const at = (A, fx, fy) => { const x0 = Math.max(0, Math.min(w - 1, Math.floor(fx))), y0 = Math.max(0, Math.min(h - 1, Math.floor(fy))), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = Math.max(0, Math.min(1, fx - x0)), ty = Math.max(0, Math.min(1, fy - y0));
    return (A[y0 * w + x0] * (1 - tx) + A[y0 * w + x1] * tx) * (1 - ty) + (A[y1 * w + x0] * (1 - tx) + A[y1 * w + x1] * tx) * ty; };
  for (let Y = 0; Y < H2; Y++) for (let X = 0; X < W2; X++) {
    const fx = (X + 0.5) / Z - 0.5, fy = (Y + 0.5) / Z - 0.5, q = (Y * W2 + X) * 4;
    if (none[Math.max(0, Math.min(h - 1, Math.round(fy))) * w + Math.max(0, Math.min(w - 1, Math.round(fx)))]) { if (!landOnly) put(d, q, DK); continue; }
    const land = M ? M.st[Y * M.W + X] !== 2 : at(L, fx, fy) >= 0.5;   // the coast line's own mask, at the HD size, else the grid
    const b = land ? LANDI : Math.max(0, Math.min(LANDI - 1, Math.round(at(B, fx, fy)))); if (landOnly && b !== LANDI) continue;
    const fog = b !== LANDI && at(F, fx, fy) >= 0.5;
    put(d, q, fog && Y % 2 ? (b > 0 ? COLS[b - 1] : DK) : COLS[b]);
  }
  g.putImageData(img, 0, 0); return cv;
}
