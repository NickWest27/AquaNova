// The ship map (owner, 2026-12-06): the wall screen aft of the Engineering door in the hub, opened full size. One native 320 x 240 pixel
// screen in the engineering computer's style (pxcanvas.js, the hull from engShip.js): the top and side views with the rooms in white
// outlines (docs/SHIP_LAYOUT.md), a blinking YOU ARE HERE at the hub, and a numbered list. Tap a room (on the plan or the list) to light it.
import { pxFit } from '../pxFit.js';
import { el } from '../util.js';
import { retroConsole } from '../art.js';
import { createScreen, W, H } from '../pxcanvas.js';
import { loadHull, loadHullHD, drawHull, roomPath, TOP, SIDE, C, core } from '../engShip.js';
import { ROOMS, HATCH, AURA_RING, rows } from '../shipLayout.js';

const HERE = 'walkway2', LIT = '#FFE066', SEL_FILL = '#263B59';
const LIST = ROOMS.filter((r) => r.n).concat(ROOMS.find((r) => r.id === 'walkway'), ROOMS.find((r) => r.unused));

export function mount(body) {
  body.classList.add('eng-px');
  let hull = null, pick = null, f = 0, raf = 0, last = 0, dead = false;
  const scr = createScreen(() => draw(), { hd: !retroConsole('shipmap') });   // HD is the standard (owner, 2026-12-08); the same layout in pixels with the parked retro switch
  const wrap = el('div', { class: 'px-wrap' }); wrap.append(scr.canvas); body.append(wrap);
  const pf = pxFit(wrap, scr.canvas, { page: true }), fit = pf.fit;   // whole device pixels per art pixel, centred; Display > Monitor bezel fills the rest (pxFit.js)
  // each room as a set of floor pixels (it fills its share of the pressure hull): its outline, its middle, its tap box
  let shapes = null;
  const shape = (r) => {
    const cols = rows(r, core), at = new Map(cols.map(([x, a, b]) => [x, [a, b]])), has = (x, y) => { const c = at.get(x); return !!c && y >= c[0] && y <= c[1]; };
    let n = 0, sx = 0, sy = 0; const edge = [];
    for (const [x, a, b] of cols) for (let y = a; y <= b; y++) { n++; sx += x; sy += y; if (!has(x - 1, y) || !has(x + 1, y) || !has(x, y - 1) || !has(x, y + 1)) edge.push([x, y]); }
    const x0 = cols[0][0], x1 = cols[cols.length - 1][0], y0 = Math.min(...cols.map((c) => c[1])), y1 = Math.max(...cols.map((c) => c[2]));
    return { cols, edge, cx: Math.round(sx / n), cy: Math.round(sy / n), box: [x0, y0, x1 - x0 + 1, y1 - y0 + 1] };
  };
  (scr.hd ? loadHullHD().then(() => loadHull()) : loadHull()).then((h) => { hull = h; shapes = Object.fromEntries(ROOMS.map((r) => [r.id, shape(r)])); draw(); });
  const dashed = (x, y, w, h, c) => { for (let i = 0; i < w; i += 2) { scr.px(x + i, y, c); scr.px(x + i, y + h - 1, c); } for (let i = 0; i < h; i += 2) { scr.px(x, y + i, c); scr.px(x + w - 1, y + i, c); } };
  const choose = (id) => { pick = pick === id ? null : id; };

  function draw() {
    if (dead) return;
    const blink = (f >> 2) % 2 === 0;
    scr.clear(C.bg);
    drawHull(scr, hull);
    scr.rect(0, 0, W, 16, C.bg);   // the same header height as every console page: 16 art px and a line under it (pxMain TAB_H; owner, B-091)
    scr.text('AQUA NOVA', 32, 4, C.cyan); scr.text('SHIP PLAN · ONE LEVEL', 95, 4, C.dim); scr.text('BOW ▸', 276, 4, C.dim, 'right');   // clear of the corner buttons (back left, PED and pin right)
    scr.rect(0, 16, W, 1, C.frame);
    // the plan: every room a white outline round the floor it fills (unused rooms dotted), its number in the middle; the picked room lit
    if (shapes) for (const r of ROOMS) {
      const sh = shapes[r.id], on = pick === r.id, c = on ? LIT : r.unused ? C.faint : C.white;
      if (on && scr.hd) { scr.g.fillStyle = SEL_FILL; roomPath(scr.g, sh.cols, TOP.x, TOP.y); scr.g.fill(); }
      else if (on) for (const [x, a, b] of sh.cols) scr.rect(TOP.x + x, TOP.y + a, 1, b - a + 1, SEL_FILL);
      if (scr.hd) { const g = scr.g; g.strokeStyle = c; g.lineWidth = 0.8; g.lineJoin = 'round'; g.setLineDash(r.unused ? [1, 1] : []); roomPath(g, sh.cols, TOP.x, TOP.y); g.stroke(); g.setLineDash([]); }   // HD: a smooth outline
      else for (const [x, y] of sh.edge) if (!r.unused || (x + y) % 2 === 0) scr.px(TOP.x + x, TOP.y + y, c);
      if (r.n) { const tx = TOP.x + sh.cx - 2, ty = TOP.y + sh.cy - 4; if (sh.box[3] < 9) scr.rect(tx - 2, ty, 9, 8, on ? SEL_FILL : C.bg); scr.text(String(r.n), tx, ty, on ? LIT : C.text); }   // the narrow walkway: the number on a patch
      const [bx, by, bw, bh] = sh.box; scr.hit(TOP.x + bx, TOP.y + by, bw, bh, () => choose(r.id), false, 'room.' + r.id);
    }
    // the side view: the rooms on the centreline, the bay's two hatches and the AURA tubes
    for (const r of ROOMS) {
      if (!r.band) continue;
      const [x0, x1] = r.x, x = SIDE.x + x0, y = SIDE.y + r.band[0], w = x1 - x0 + 1, h = r.band[1] - r.band[0] + 1;
      scr.box(x, y, w, h, pick === r.id ? LIT : C.white);
    }
    const hx = SIDE.x + HATCH.x; scr.rect(hx - 3, SIDE.y + 3, 7, 2, C.amber); scr.rect(hx - 3, SIDE.y + 27, 7, 2, C.cyan);
    scr.text('TERN', hx + 6, SIDE.y - 7, C.amber); scr.text('REMORA', hx + 6, SIDE.y + 26, C.cyan);
    const ax = SIDE.x + AURA_RING.x; scr.rect(ax, SIDE.y + 4, 1, 5, '#3DDC84'); scr.rect(ax, SIDE.y + 23, 1, 5, '#3DDC84');
    { const tx = TOP.x + AURA_RING.x, ty = TOP.y + 47; scr.rect(tx, ty - 10, 1, 4, '#3DDC84'); scr.rect(tx, ty + 7, 1, 4, '#3DDC84'); }
    scr.text('AURAS', ax - 30, SIDE.y - 7, '#3DDC84');
    // you are here: the hub
    if (shapes) { const sh = shapes[HERE], x = TOP.x + sh.cx + 8, y = TOP.y + sh.cy;   // beside the hub's number
      if (blink) { scr.rect(x - 1, y - 1, 3, 3, LIT); }
      scr.line(x, y + 2, x, TOP.y + 79, C.lead); scr.text('YOU ARE HERE', x - 2, TOP.y + 80, LIT); }
    // the list: two columns, tap to light a room
    scr.rect(0, 146, W, 1, C.frame);
    LIST.forEach((r, i) => {
      const col = i % 2, row = i >> 1, x = 4 + col * 158, y = 150 + row * 13, on = pick === r.id || (r.unused && pick && pick.startsWith('spare'));
      if (on) scr.rect(x - 2, y - 2, 154, 12, SEL_FILL);
      if (r.n) scr.text(String(r.n), x, y, on ? LIT : C.cyan);
      else if (r.unused) dashed(x, y, 5, 7, C.faint);
      else scr.rect(x, y + 3, 5, 2, C.white);
      scr.text(r.name, x + 10, y, on ? LIT : r.unused ? C.faint : C.text);
      scr.hit(x - 2, y - 2, 154, 12, () => choose(r.unused ? 'spare1' : r.id), false, 'list.' + r.id);
    });
    const p = ROOMS.find((q) => q.id === pick);
    scr.rect(0, 226, W, 1, C.frame);
    scr.text(scr.fit(p ? `${p.name}: ${p.note}` : 'TAP A ROOM', 314), 3, 230, p ? LIT : C.dim);
  }
  function loop(t) {
    if (dead) return; raf = requestAnimationFrame(loop);
    if (!scr.canvas.offsetParent || t - last < 110) return;
    last = t; f++; draw();
  }
  raf = requestAnimationFrame(loop);
  return { update() {}, destroy() { dead = true; cancelAnimationFrame(raf); pf.destroy(); } };
}
