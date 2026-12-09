// The 90s scroll bar for the pixel pages, the same bar the logbook has (util.js retroScroll, owner 2026-12-02): an outlined bar with a triangle button at each end,
// a hatched track and a chunky bevelled thumb. The triangles and a tap on the track move by most of a screen; the thumb is dragged. It shows only while
// there is more than fits. (owner, 2026-12-08: the Comms messages use it, not MORE or PAGE keys.)
const C = { edge: '#5CD1D4', ink: '#071324', hatch: '#1D2B53', btn: '#1C7082', btnHi: '#36B0BA', tri: '#D8E6F2', thumb: '#36B0BA', hi: '#87DCFF', lo: '#1C7082' };
let drag = null;   // the thumb being dragged: { id, off }
/** scr: the screen. { x, y, h }: left, top and height (the bar is 7 wide). total lines, view lines shown, pos the first line shown, set(n) moves to line n. id names the tap areas. */
export function scrollBar(scr, { x, y, h, total, view, pos, set, id = 'scroll', from = 2 }) {   // from: the left of the content a swipe scrolls (it runs to the bar)
  if (total <= view) return false;
  const W = 7, B = 8, ty = y + B, th = h - 2 * B, max = total - view, kh = Math.max(8, Math.round((th * view) / total)), at = Math.round(((th - kh) * pos) / max), page = Math.max(1, Math.round(view * 0.8));
  const go = (n) => set(Math.max(0, Math.min(max, n)));
  scr.swipe(from, y, x - from, h, { rowPx: Math.max(4, (h - 2) / view), pos: () => pos, set: go });
  scr.rect(x, y, W, h, C.edge); scr.rect(x + 1, y + 1, W - 2, h - 2, C.ink);
  for (let r = 0; r < th; r += 2) scr.rect(x + 1, ty + r, W - 2, 1, C.hatch);   // the hatched track
  scr.rect(x + 1, ty + at, W - 2, kh, C.thumb); scr.rect(x + 1, ty + at, W - 2, 1, C.hi); scr.rect(x + 1, ty + at, 1, kh, C.hi); scr.rect(x + 1, ty + at + kh - 1, W - 2, 1, C.lo); scr.rect(x + W - 2, ty + at, 1, kh, C.lo);
  for (const [up, by] of [[true, y + 1], [false, y + h - B]]) {
    scr.rect(x + 1, by, W - 2, B - 1, C.btn); scr.rect(x + 1, by, W - 2, 1, C.btnHi);
    for (let r = 0; r < 3; r++) { const w = up ? 1 + 2 * r : 5 - 2 * r; scr.rect(x + 3 - (w >> 1), by + 2 + r, w, 1, C.tri); }
    scr.hit(x - 2, by - 1, W + 4, B + 1, () => go(pos + (up ? -page : page)), false, `${id}.${up ? 'up' : 'down'}`);
  }
  const to = (py) => { if (drag && drag.id === id) go(Math.round(((py - drag.off - ty) / Math.max(1, th - kh)) * max)); };
  scr.holdHit(x - 2, ty, W + 4, th, {
    down: (px, py) => { if (py >= ty + at && py < ty + at + kh) drag = { id, off: py - (ty + at) }; else go(pos + (py < ty + at ? -page : page)); },   // on the thumb: drag it; elsewhere: a page toward the tap
    move: (px, py) => to(py), up: () => { drag = null; } }, `${id}.track`);
  return true;
}
