// Frames with cut corners (and notches) for the pixel pages: a polygon outline, drawn as two filled polygons (the line colour, then the inside smaller by
// the line's width) so the joins are clean, and a way to draw a page's content only inside it. Points run clockwise (y down).

/** the corner points of a box with cut corners; cut = [top-left, top-right, bottom-right, bottom-left] in art pixels */
export function chamfer(x, y, w, h, [tl, tr, br, bl]) {
  const x2 = x + w, y2 = y + h;
  return [[x + tl, y], [x2 - tr, y], [x2, y + tr], [x2, y2 - br], [x2 - br, y2], [x + bl, y2], [x, y2 - bl], [x, y + tl]];
}
/** the polygon moved in by t on every side (the miter of each corner) */
export function inset(pts, t) {
  const n = pts.length, dir = pts.map((p, i) => { const q = pts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; });
  return pts.map((p, i) => {
    const a = dir[(i + n - 1) % n], b = dir[i], n1 = [-a[1], a[0]], n2 = [-b[1], b[0]], k = t / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}
const path = (g, pts) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); };
export function fillPoly(scr, pts, col) { scr.g.fillStyle = col; path(scr.g, pts); scr.g.fill(); }
/** the frame: outline in `line`, t px wide, with `fill` inside. Returns the inner polygon (clip to it to draw the content). */
export function frame(scr, pts, t, line, fill) { const inner = inset(pts, t); fillPoly(scr, pts, line); fillPoly(scr, inner, fill); return inner; }
/** run fn() with everything it draws cut off outside pts */
export function clipTo(scr, pts, fn) { const g = scr.g; g.save(); path(g, pts); g.clip(); try { fn(); } finally { g.restore(); } }
