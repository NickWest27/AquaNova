// Retro NAV marks (owner, 2026-12-06): the SHAPE says what it is, the COLOUR says whose it is. Used by the chart (pxNav.js) and drawn
// into the Captain's Manual as {icon:kind:side} (stations/manual.js), so the book always shows the marks the chart draws.
export const AFF = { friendly: '#59C3F7', neutral: '#3DDC84', unfriendly: '#F28E2B', hostile: '#E04358', unknown: '#FFE066' };   // colour says whose it is
export const FEATURE = '#BAC8D9';   // a natural site (reef, wreck, vent ...) belongs to no one: pale grey
const BG = '#0B0F1A';

// Mark shapes (owner, 2026-12-06): the SHAPE says what it is, the COLOUR says whose it is. 7 x 7 pixels round (x, y), as [dx, dy] lists.
const RING7 = [[-1, -3], [0, -3], [1, -3], [2, -2], [3, -1], [3, 0], [3, 1], [2, 2], [1, 3], [0, 3], [-1, 3], [-2, 2], [-3, 1], [-3, 0], [-3, -1], [-2, -2]];
const SHAPES = {
  nat: [[-3, -1], [-2, -2], [-1, -1], [0, 0], [1, 1], [2, 2], [3, 1], [-3, 2], [-2, 1], [-1, 2], [0, 3], [1, 2], [2, 1], [3, 0], [0, -3], [1, -3]],   // a natural sound (a whale, a squall, ice, the sea floor): waves, not a ship
  ship: [...RING7, [0, 0]],                                                                                    // surface ship: a ring
  sub: [[-3, -2], [-3, -1], [-3, 0], [-2, 1], [-2, 2], [-1, 3], [0, 3], [1, 3], [2, 2], [2, 1], [3, 0], [3, -1], [3, -2], [0, -1]],   // submarine: a bowl, dot above its floor
  unid: [[-3, -3], [-2, -3], [-3, -2], [2, -3], [3, -3], [3, -2], [-3, 2], [-3, 3], [-2, 3], [3, 2], [3, 3], [2, 3], [-1, -2], [0, -2], [1, -1], [0, 0], [0, 2]],   // not known what: four corners and a ? mark
  port: [...[-2, -1, 0, 1, 2].flatMap((k) => [[k, -2], [k, 2], [-2, k], [2, k]]), [0, 0]],                     // port: a small square with a dot
  base: [...[-3, -2, -1, 0, 1, 2, 3].flatMap((k) => [[k, -3], [k, 3], [-3, k], [3, k]]), [-1, -1], [1, 1], [1, -1], [-1, 1], [0, 0]],   // naval base: a square with an X
  colony: [[-1, -3], [0, -3], [1, -3], [-2, -2], [2, -2], [-3, -1], [3, -1], [-3, 0], [3, 0], [-3, 1], [3, 1], ...[-3, -2, -1, 0, 1, 2, 3].map((k) => [k, 2]), [0, 0]],   // colony: a dome on the floor
  mine: [...[-3, -2, -1, 0, 1, 2, 3].map((k) => [k, -2]), [-2, -1], [2, -1], [-1, 0], [1, 0], [-1, 1], [1, 1], [0, 2], [0, -1]],   // mine: a point digging down
  platform: [[0, -3], ...[-3, -2, -1, 0, 1, 2, 3].map((k) => [k, -1]), [-2, 0], [2, 0], [-2, 1], [2, 1], [-2, 2], [2, 2], [-3, 3], [3, 3]],   // platform: a deck on legs
};
// HD (owner, 2026-12-08): the same marks as clean strokes, in the same 7 x 7 box round the pixel centre
const HD_SHAPE = {
  nat: (g) => { for (const dy of [-1.8, 1.8]) { g.moveTo(-3, dy); g.quadraticCurveTo(-1.5, dy - 1.6, 0, dy); g.quadraticCurveTo(1.5, dy + 1.6, 3, dy); } },
  ship: (g) => { g.arc(0, 0, 3, 0, Math.PI * 2); g.moveTo(0.35, 0); g.arc(0, 0, 0.35, 0, Math.PI * 2); },
  sub: (g) => { g.moveTo(-3, -2.5); g.lineTo(-3, 0); g.quadraticCurveTo(-3, 3, 0, 3); g.quadraticCurveTo(3, 3, 3, 0); g.lineTo(3, -2.5); g.moveTo(0.35, -1); g.arc(0, -1, 0.35, 0, Math.PI * 2); },
  unid: (g) => { for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.moveTo(3 * sx, 1.5 * sy); g.lineTo(3 * sx, 3 * sy); g.lineTo(1.5 * sx, 3 * sy); } g.moveTo(-1, -1.6); g.quadraticCurveTo(0, -2.8, 1, -1.6); g.quadraticCurveTo(1.2, -0.6, 0, 0); g.lineTo(0, 0.6); g.moveTo(0.3, 2); g.arc(0, 2, 0.3, 0, Math.PI * 2); },
  port: (g) => { g.rect(-2, -2, 4, 4); g.moveTo(0.35, 0); g.arc(0, 0, 0.35, 0, Math.PI * 2); },
  base: (g) => { g.rect(-3, -3, 6, 6); g.moveTo(-1.2, -1.2); g.lineTo(1.2, 1.2); g.moveTo(1.2, -1.2); g.lineTo(-1.2, 1.2); },
  colony: (g) => { g.moveTo(-3, 2); g.lineTo(-3, 0); g.arc(0, 0, 3, Math.PI, 0); g.lineTo(3, 2); g.closePath(); g.moveTo(0.35, 0); g.arc(0, 0, 0.35, 0, Math.PI * 2); },
  mine: (g) => { g.moveTo(-3, -2); g.lineTo(3, -2); g.lineTo(0, 2.5); g.closePath(); g.moveTo(0, -2); g.lineTo(0, 0); },
  platform: (g) => { g.moveTo(0, -3); g.lineTo(0, -1); g.moveTo(-3, -1); g.lineTo(3, -1); g.moveTo(-2, -1); g.lineTo(-3, 3); g.moveTo(2, -1); g.lineTo(3, 3); },
};
export function markShape(scr, x, y, kind, c, faint) {
  x = Math.round(x); y = Math.round(y);
  scr.rect(x - 4, y - 4, 9, 9, BG);   // a dark backing: the mark reads on any fill or line
  if (scr.hd) { const g = scr.g; g.save(); g.translate(x + 0.5, y + 0.5); g.strokeStyle = c; g.lineWidth = 0.75; g.lineJoin = 'round'; g.lineCap = 'round'; if (faint) g.setLineDash([0.8, 0.8]); g.beginPath(); (HD_SHAPE[kind] || HD_SHAPE.unid)(g); g.stroke(); g.restore(); return; }
  (SHAPES[kind] || SHAPES.unid).forEach(([dx, dy], i) => { if (!faint || i % 2 === 0) scr.px(x + dx, y + dy, c); });
}

/** A MAKO or MAKO-V on the plot: a small triangle on a dark backing, in the contact colour. */
export function weapon(scr, x, y, c, ok) {
  x = Math.round(x); y = Math.round(y);
  scr.rect(x - 4, y - 4, 9, 9, BG);
  tri(scr, x, y - 4, x - 3, y + 3, x + 3, y + 3, c, ok);
}

export function tri(scr, x0, y0, x1, y1, x2, y2, c, ok) {
  const xa = Math.floor(Math.min(x0, x1, x2)), xb = Math.ceil(Math.max(x0, x1, x2)), ya = Math.floor(Math.min(y0, y1, y2)), yb = Math.ceil(Math.max(y0, y1, y2));
  const e = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax), area = e(x0, y0, x1, y1, x2, y2);
  if (!area) return;
  if (scr.hd) { if (!ok(Math.round((x0 + x1 + x2) / 3), Math.round((y0 + y1 + y2) / 3))) return; const g = scr.g; g.fillStyle = c; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.closePath(); g.fill(); return; }
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const px = x + 0.5, py = y + 0.5, a = e(x0, y0, x1, y1, px, py) / area, b = e(x1, y1, x2, y2, px, py) / area, g = e(x2, y2, x0, y0, px, py) / area;
    if (a >= 0 && b >= 0 && g >= 0 && ok(x, y)) scr.px(x, y, c);
  }
}
/** The Aqua Nova's mark on every chart, scope and plot (owner, 2026-12-09: every page had its own): a white dart along her heading with a green dot.
 *  ang: radians clockwise from the top of the screen; ok(x, y): where it may draw. */
export function ownShip(scr, x, y, ang, ok) {
  const ux = Math.sin(ang), uy = -Math.cos(ang), bx = x - ux * 5, by = y - uy * 5, wx = -uy * 5, wy = ux * 5, nx = x + ux * 8, ny = y + uy * 8;
  tri(scr, nx, ny, bx + wx, by + wy, x - ux, y - uy, '#FFFDF5', ok); tri(scr, nx, ny, bx - wx, by - wy, x - ux, y - uy, '#FFFDF5', ok);
  scr.px(x, y, '#3DDC84');
}
export function diamond(scr, x, y, r, c, ok) { x = Math.round(x); y = Math.round(y);
  if (scr.hd) { if (!ok(x, y)) return; const g = scr.g, cx = x + 0.5, cy = y + 0.5, q = r + 0.5; g.fillStyle = c; g.beginPath(); g.moveTo(cx, cy - q); g.lineTo(cx + q, cy); g.lineTo(cx, cy + q); g.lineTo(cx - q, cy); g.closePath(); g.fill(); return; } for (let j = -r; j <= r; j++) { const w = r - Math.abs(j); for (let i = -w; i <= w; i++) if (ok(x + i, y + j)) scr.px(x + i, y + j, c); } }

/** One mark as a small pixel canvas (17 x 17) for the manual. kind: a SHAPES name, or site, aura, rm, tn, own; side: an AFF name, stale (dotted), or task / lost for an AURA. */
export function markIcon(kind, side) {
  const cv = Object.assign(document.createElement('canvas'), { width: 17, height: 17, className: 'bk-icon' }), g = cv.getContext('2d');
  const scr = { px: (x, y, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, 1, 1); }, rect: (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, w | 0, h | 0); } };
  scr.box = (x, y, w, h, c) => { scr.rect(x, y, w, 1, c); scr.rect(x, y + h - 1, w, 1, c); scr.rect(x, y, 1, h, c); scr.rect(x + w - 1, y, 1, h, c); };
  const ok = () => true, X = 8, Y = 8;
  scr.rect(0, 0, 17, 17, BG);
  if (SHAPES[kind]) markShape(scr, X, Y, kind, side === 'stale' ? AFF.friendly : AFF[side] || AFF.unknown, side === 'stale');   // stale: dotted (shown in friendly blue)
  else if (kind === 'weapon') weapon(scr, X, Y, AFF[side] || AFF.unknown, ok);
  else if (kind === 'site') tri(scr, X, Y - 3, X + 3, Y + 2, X - 3, Y + 2, AFF[side] || FEATURE, ok);
  else if (kind === 'aura') diamond(scr, X, Y, 3, side === 'task' ? '#FFB838' : side === 'lost' ? '#A1B1C4' : '#008751', ok);
  else if (kind === 'rm') scr.box(X - 2, Y - 2, 5, 5, '#BAC8D9');
  else if (kind === 'tn') { scr.box(X - 2, Y - 2, 5, 5, '#FF004D'); scr.rect(X - 1, Y - 1, 3, 1, '#FF004D'); scr.px(X, Y, '#FF004D'); }
  else if (kind === 'own') { tri(scr, X, Y - 7, X - 5, Y + 5, X, Y + 1, '#FFFDF5', ok); tri(scr, X, Y - 7, X + 5, Y + 5, X, Y + 1, '#FFFDF5', ok); scr.px(X, Y, '#3DDC84'); }
  return cv;
}

/** One look for a contact on every page (owner, B-012): the record's icon { type, aff, faint } (contactRecord.js) becomes the mark. Unknown until identified: a ?. */
export function iconLook(icon, rec = null) {
  const t = icon.type;
  if (rec && rec.nature) return { kind: 'nat', col: '#5CD1D4', faint: !!icon.faint };   // a natural sound is never a ship's mark (T-09)
  const late = !!(rec && rec.late > 0);   // data an AURA delivered late: the stale look
  return { kind: t === 'sub' ? 'sub' : t === 'surface' ? 'ship' : t === 'installation' ? 'port' : 'unid', col: AFF[icon.aff] || AFF.unknown, faint: !!icon.faint || late };
}
/** The same, for a contact from contactsFor() (sonar.js): its record's icon, or its own for an installation. */
export const recordLook = (c, extraFaint = false) => { const l = iconLook(c.rec ? c.rec.icon : c.icon, c.rec); return { ...l, faint: l.faint || !!c.lost || !!extraFaint }; };

/** An unconfirmed fix (a crossing of bearings that may be nothing; docs/handoffs/tracking.md ghostsFor): a faint ? with a dotted error ring. Never a contact: no tag, no tap. errPx: its error in pixels. */
export function ghostMark(scr, x, y, errPx, ok = () => true) {
  const er = Math.min(60, errPx);
  if (er >= 5) for (let d = 0; d < 360; d += 6) { const px = Math.round(x + Math.sin((d * Math.PI) / 180) * er), py = Math.round(y - Math.cos((d * Math.PI) / 180) * er); if (ok(px, py) && (d / 6) % 2 === 0) scr.px(px, py, '#76879C'); }
  markShape(scr, x, y, 'unid', AFF.unknown, true);
}

/** A recovery beacon (an AURA with its ELT on, low on battery or adrift; B-046): a ring with a cross in it, in the alert colour. faint: the position is old. */
export function beaconMark(scr, x, y, faint = false, ok = () => true) {
  x = Math.round(x); y = Math.round(y);
  const c = faint ? '#873B1E' : '#FF004D';
  scr.rect(x - 5, y - 5, 11, 11, BG);
  for (let d = 0; d < 360; d += 24) { const px = Math.round(x + Math.sin((d * Math.PI) / 180) * 5), py = Math.round(y - Math.cos((d * Math.PI) / 180) * 5); if (ok(px, py) && (!faint || (d / 24) % 2 === 0)) scr.px(px, py, c); }
  scr.rect(x - 2, y, 5, 1, c); scr.rect(x, y - 2, 1, 5, c);
}
/** how old a position is: "40 S", "5 M", "2 H" */
export const ageShort = (sec) => (sec < 90 ? `${Math.max(1, Math.round(sec))} S` : sec < 5400 ? `${Math.round(sec / 60)} M` : `${Math.round(sec / 3600)} H`);
