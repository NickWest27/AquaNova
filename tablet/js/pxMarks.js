// Retro NAV marks (owner, 2026-12-06): the SHAPE says what it is, the COLOUR says whose it is. Used by the chart (pxNav.js) and drawn
// into the Captain's Manual as {icon:kind:side} (stations/manual.js), so the book always shows the marks the chart draws.
export const AFF = { friendly: '#59C3F7', neutral: '#3DDC84', unfriendly: '#F28E2B', hostile: '#E04358', unknown: '#FFE066' };   // colour says whose it is
export const FEATURE = '#BAC8D9';   // a natural site (reef, wreck, vent ...) belongs to no one: pale grey
const BG = '#0B0F1A';

// Mark shapes (owner, 2026-12-06): the SHAPE says what it is, the COLOUR says whose it is. 7 x 7 pixels round (x, y), as [dx, dy] lists.
const RING7 = [[-1, -3], [0, -3], [1, -3], [2, -2], [3, -1], [3, 0], [3, 1], [2, 2], [1, 3], [0, 3], [-1, 3], [-2, 2], [-3, 1], [-3, 0], [-3, -1], [-2, -2]];
const SHAPES = {
  ship: [...RING7, [0, 0]],                                                                                    // surface ship: a ring
  sub: [[-3, -2], [-3, -1], [-3, 0], [-2, 1], [-2, 2], [-1, 3], [0, 3], [1, 3], [2, 2], [2, 1], [3, 0], [3, -1], [3, -2], [0, -1]],   // submarine: a bowl, dot above its floor
  unid: [[-3, -3], [-2, -3], [-3, -2], [2, -3], [3, -3], [3, -2], [-3, 2], [-3, 3], [-2, 3], [3, 2], [3, 3], [2, 3], [-1, -2], [0, -2], [1, -1], [0, 0], [0, 2]],   // not known what: four corners and a ? mark
  port: [...[-2, -1, 0, 1, 2].flatMap((k) => [[k, -2], [k, 2], [-2, k], [2, k]]), [0, 0]],                     // port: a small square with a dot
  base: [...[-3, -2, -1, 0, 1, 2, 3].flatMap((k) => [[k, -3], [k, 3], [-3, k], [3, k]]), [-1, -1], [1, 1], [1, -1], [-1, 1], [0, 0]],   // naval base: a square with an X
  colony: [[-1, -3], [0, -3], [1, -3], [-2, -2], [2, -2], [-3, -1], [3, -1], [-3, 0], [3, 0], [-3, 1], [3, 1], ...[-3, -2, -1, 0, 1, 2, 3].map((k) => [k, 2]), [0, 0]],   // colony: a dome on the floor
  mine: [...[-3, -2, -1, 0, 1, 2, 3].map((k) => [k, -2]), [-2, -1], [2, -1], [-1, 0], [1, 0], [-1, 1], [1, 1], [0, 2], [0, -1]],   // mine: a point digging down
  platform: [[0, -3], ...[-3, -2, -1, 0, 1, 2, 3].map((k) => [k, -1]), [-2, 0], [2, 0], [-2, 1], [2, 1], [-2, 2], [2, 2], [-3, 3], [3, 3]],   // platform: a deck on legs
};
export function markShape(scr, x, y, kind, c, faint) {
  x = Math.round(x); y = Math.round(y);
  scr.rect(x - 4, y - 4, 9, 9, BG);   // a dark backing: the mark reads on any fill or line
  (SHAPES[kind] || SHAPES.unid).forEach(([dx, dy], i) => { if (!faint || i % 2 === 0) scr.px(x + dx, y + dy, c); });
}

export function tri(scr, x0, y0, x1, y1, x2, y2, c, ok) {
  const xa = Math.floor(Math.min(x0, x1, x2)), xb = Math.ceil(Math.max(x0, x1, x2)), ya = Math.floor(Math.min(y0, y1, y2)), yb = Math.ceil(Math.max(y0, y1, y2));
  const e = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax), area = e(x0, y0, x1, y1, x2, y2);
  if (!area) return;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const px = x + 0.5, py = y + 0.5, a = e(x0, y0, x1, y1, px, py) / area, b = e(x1, y1, x2, y2, px, py) / area, g = e(x2, y2, x0, y0, px, py) / area;
    if (a >= 0 && b >= 0 && g >= 0 && ok(x, y)) scr.px(x, y, c);
  }
}
export function diamond(scr, x, y, r, c, ok) { x = Math.round(x); y = Math.round(y); for (let j = -r; j <= r; j++) { const w = r - Math.abs(j); for (let i = -w; i <= w; i++) if (ok(x + i, y + j)) scr.px(x + i, y + j, c); } }

/** One mark as a small pixel canvas (17 x 17) for the manual. kind: a SHAPES name, or site, aura, rm, tn, own; side: an AFF name, stale (dotted), or task / lost for an AURA. */
export function markIcon(kind, side) {
  const cv = Object.assign(document.createElement('canvas'), { width: 17, height: 17, className: 'bk-icon' }), g = cv.getContext('2d');
  const scr = { px: (x, y, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, 1, 1); }, rect: (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, w | 0, h | 0); } };
  scr.box = (x, y, w, h, c) => { scr.rect(x, y, w, 1, c); scr.rect(x, y + h - 1, w, 1, c); scr.rect(x, y, 1, h, c); scr.rect(x + w - 1, y, 1, h, c); };
  const ok = () => true, X = 8, Y = 8;
  scr.rect(0, 0, 17, 17, BG);
  if (SHAPES[kind]) markShape(scr, X, Y, kind, side === 'stale' ? AFF.friendly : AFF[side] || AFF.unknown, side === 'stale');   // stale: dotted (shown in friendly blue)
  else if (kind === 'site') tri(scr, X, Y - 3, X + 3, Y + 2, X - 3, Y + 2, AFF[side] || FEATURE, ok);
  else if (kind === 'aura') diamond(scr, X, Y, 3, side === 'task' ? '#FFB838' : side === 'lost' ? '#A1B1C4' : '#008751', ok);
  else if (kind === 'rm') scr.box(X - 2, Y - 2, 5, 5, '#BAC8D9');
  else if (kind === 'tn') { scr.box(X - 2, Y - 2, 5, 5, '#FF004D'); scr.rect(X - 1, Y - 1, 3, 1, '#FF004D'); scr.px(X, Y, '#FF004D'); }
  else if (kind === 'own') { tri(scr, X, Y - 7, X - 5, Y + 5, X, Y + 1, '#FFFDF5', ok); tri(scr, X, Y - 7, X + 5, Y + 5, X, Y + 1, '#FFFDF5', ok); scr.px(X, Y, '#3DDC84'); }
  return cv;
}
