// Map icons for the Aqua Nova and the Tern (owner, 2026-12-03), drawn the same on every chart and on the launch bay computer.
// Colours from data/palette.json only.
//  - Aqua Nova: her own top-view silhouette (from the blueprint), nose along her heading (owner, 2026-12-04; it was an A over N in a triangle).
//  - Tern: a T in a square standing on two skids (upright; she is a shuttle, the skids are what she lands on).
const BODY = [[0, -0.93], [0.1, -0.88], [0.17, -0.72], [0.19, -0.5], [0.17, -0.15], [0.08, 0.3], [-0.08, 0.3], [-0.17, -0.15], [-0.19, -0.5], [-0.17, -0.72], [-0.1, -0.88]];   // the pressure hull inside the outline
const P = { okGreen: '#3DDC84', greenHull: '#36B0BA', ink: '#0B0F1A', white: '#FFFDF5', green: '#008751', greenHi: '#5CD1D4', tern: '#5C1622', ternHi: '#E04358', dead: '#8A1F31', grey: '#829BB3' };

// The ship's own outline, traced from the top view of the blueprint (tools/ship_outline.py): nose up, length 2, centre 0,0.
const HULL = [[0.318, -0.273], [0.318, -0.122], [0.312, -0.103], [0.135, 0.047], [0.091, 0.116], [0.040, 0.383], [0.030, 0.587], [0.032, 0.623], [0.051, 0.693], [0.130, 0.831], [0.132, 0.944], [0.127, 0.959], [0.116, 0.962], [0.042, 0.925], [0.042, 0.818], [0.036, 0.782], [0.027, 0.773], [0.019, 0.780], [0.017, 0.969], [0.013, 0.993], [-0.003, 1.000], [-0.013, 0.986], [-0.019, 0.948], [-0.021, 0.789], [-0.029, 0.781], [-0.040, 0.812], [-0.042, 0.918], [-0.120, 0.955], [-0.132, 0.933], [-0.130, 0.829], [-0.049, 0.693], [-0.030, 0.604], [-0.045, 0.364], [-0.093, 0.120], [-0.127, 0.056], [-0.288, -0.079], [-0.310, -0.101], [-0.318, -0.131], [-0.316, -0.283], [-0.189, -0.653], [-0.180, -0.731], [-0.157, -0.835], [-0.121, -0.925], [-0.069, -0.987], [-0.024, -1.000], [0.061, -0.996], [0.084, -0.985], [0.130, -0.931], [0.170, -0.825], [0.193, -0.657]];
// At map sizes (about 24 px) the traced outline turns to a blob, so the small mark is a simplified top view: the pointed nose, the swept wings and the narrow tail.
const DART = [[0, -1], [0.15, -0.6], [0.62, 0.1], [0.62, 0.26], [0.16, 0.16], [0.07, 0.62], [0.2, 0.98], [0, 0.84], [-0.2, 0.98], [-0.07, 0.62], [-0.14, 0.12], [-0.62, 0.26], [-0.62, 0.1], [-0.15, -0.6]];
const path = (ctx, pts, u) => { ctx.beginPath(); pts.forEach(([px, py], n) => (n ? ctx.lineTo(px * u, py * u) : ctx.moveTo(px * u, py * u))); ctx.closePath(); };
/** The Aqua Nova at (x, y): k is the old triangle's half-height in px (about 19 on a chart), hdgDeg her heading on the screen (0 = up).
 *  Small (k < 30): the simplified top view. Large: the outline traced from the blueprint, with her pressure hull lighter (owner, 2026-12-04). */
/** The Aqua Nova's mark on the bridge NAV display (pxMarks.js ownShip): a white dart along her heading with a green dot. hdgDeg: degrees clockwise from up; k scales it (1 = the NAV size in art pixels). */
export function drawDart(ctx, x, y, k = 1, hdgDeg = 0) {
  const a = (hdgDeg * Math.PI) / 180, ux = Math.sin(a), uy = -Math.cos(a), b = 5 * k, w = 5 * k, n = 8 * k;
  const bx = x - ux * b, by = y - uy * b, wx = -uy * w, wy = ux * w, nx = x + ux * n, ny = y + uy * n, mx = x - ux * k, my = y - uy * k;
  ctx.save(); ctx.fillStyle = '#FFFDF5'; ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(bx + wx, by + wy); ctx.lineTo(mx, my); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(bx - wx, by - wy); ctx.lineTo(mx, my); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3DDC84'; ctx.beginPath(); ctx.arc(x, y, Math.max(1.2, k * 0.8), 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
export function drawAquaNova(ctx, x, y, k = 18, hdgDeg = 0, { faint = false } = {}) {
  ctx.save(); ctx.translate(x, y); if (faint) ctx.globalAlpha = 0.6;
  ctx.rotate((hdgDeg * Math.PI) / 180); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (k < 30) {
    const u = k * 0.74;   // length 1.48 k: a ship contact icon is about 1.8 r
    ctx.fillStyle = P.okGreen; ctx.strokeStyle = P.ink; ctx.lineWidth = Math.max(1, k / 18);
    path(ctx, DART, u); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = P.white; ctx.lineWidth = Math.max(1, k / 22); ctx.beginPath(); ctx.moveTo(0, -0.62 * u); ctx.lineTo(0, 0.5 * u); ctx.stroke();   // the spine
  } else {
    const u = k * 0.62;
    ctx.fillStyle = P.green; ctx.strokeStyle = P.white; ctx.lineWidth = Math.max(1, k / 24);
    path(ctx, HULL, u); ctx.fill(); ctx.stroke();
    ctx.fillStyle = P.greenHull; path(ctx, BODY, u); ctx.fill();
    ctx.strokeStyle = P.greenHi; ctx.lineWidth = Math.max(1, k / 14); ctx.beginPath(); ctx.moveTo(0, -0.86 * u); ctx.lineTo(0, 0.7 * u); ctx.stroke();
  }
  ctx.restore();
}

/** The Tern at (x, y): k is half the square's side in px. */
export function drawTern(ctx, x, y, k = 12, { dead = false } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const lw = Math.max(1.5, k / 6), hi = dead ? P.grey : P.ternHi;
  ctx.fillStyle = dead ? P.dead : P.tern; ctx.strokeStyle = hi; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.rect(-k, -k * 1.1, k * 2, k * 2); ctx.fill(); ctx.stroke();
  // skids: two struts down to a runner on each side
  ctx.beginPath();
  for (const sx of [-1, 1]) { ctx.moveTo(sx * k * 0.55, k * 0.9); ctx.lineTo(sx * k * 0.75, k * 1.35); }
  ctx.moveTo(-k * 1.25, k * 1.35); ctx.lineTo(k * 1.25, k * 1.35); ctx.stroke();
  // the T
  ctx.strokeStyle = P.white; ctx.lineWidth = Math.max(2, k / 3.6);
  ctx.beginPath(); ctx.moveTo(-k * 0.55, -k * 0.6); ctx.lineTo(k * 0.55, -k * 0.6); ctx.moveTo(0, -k * 0.6); ctx.lineTo(0, k * 0.55); ctx.stroke();
  ctx.restore();
}
