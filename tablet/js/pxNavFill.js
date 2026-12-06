// Retro NAV depth fill (owner, 2026-12-06: the concept art's filled bands, less busy than lines). Each chart pixel gets its depth band's
// colour, light for shallow water and dark for deep, from the palette's blues. Ground not yet charted has every other row one band darker (soft scan lines),
// so the fog of war still shows. Built into an off-screen image only when the view moves (sampled every 2 pixels), then copied each frame.
import { seafloor } from './seafloor.js';

// shallow to deep: [deeper than this many metres -> colour]. Land gets a dark brown under the amber coast line.
// 120 m is a band edge on purpose: super cruise needs that much water under her.
export const BANDS = [[2000, '#071324'], [1000, '#0C213D'], [200, '#113259'], [120, '#174575'], [0, '#1E5B91']];   // kept dark: the marks and lines must stand out on it
const LAND = '#3B1C14', DARK = '#0B0F1A';
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const COLS = [...BANDS.map(([, c]) => rgb(c)), rgb(LAND)], DK = rgb(DARK), LANDI = BANDS.length;
const bandOf = (d) => (d <= 0 ? LANDI : BANDS.findIndex(([m]) => d > m));

const cache = { key: '', cv: null };
/** Draw the fill into the chart box. toLL(x, y) -> { lat, lon } for a screen pixel. key: changes when the view moves. */
export function drawFill(scr, box, toLL, key) {
  if (!seafloor.ready) return;
  if (cache.key !== key || !cache.cv) {
    const { w, h } = box, cv = cache.cv && cache.cv.width === w && cache.cv.height === h ? cache.cv : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = cv.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const p = toLL(box.x + x + 1, box.y + y + 1), dep = seafloor.depthAt(p.lat, p.lon);
      const b = dep == null ? -1 : bandOf(dep), fog = b >= 0 && b !== LANDI && !seafloor.isCharted(p.lat, p.lon);
      for (let j = 0; j < 2 && y + j < h; j++) for (let i = 0; i < 2 && x + i < w; i++) {
        const q = ((y + j) * w + x + i) * 4, c = b < 0 ? DK : fog && (y + j) % 2 ? (b > 0 ? COLS[b - 1] : DK) : COLS[b];
        d[q] = c[0]; d[q + 1] = c[1]; d[q + 2] = c[2]; d[q + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0); cache.cv = cv; cache.key = key;
  }
  scr.g.drawImage(cache.cv, box.x, box.y);
}
