// Map icons for the Aqua Nova and the Tern (owner, 2026-12-03), drawn the same on every chart and on the launch bay computer.
// Colours from data/palette.json only.
//  - Aqua Nova: her own top-view silhouette (from the blueprint), nose along her heading (owner, 2026-12-04; it was an A over N in a triangle).
//  - Tern: a T in a square standing on two skids (upright; she is a shuttle, the skids are what she lands on).
const BODY = [[0, -0.93], [0.1, -0.88], [0.17, -0.72], [0.19, -0.5], [0.17, -0.15], [0.08, 0.3], [-0.08, 0.3], [-0.17, -0.15], [-0.19, -0.5], [-0.17, -0.72], [-0.1, -0.88]];   // the pressure hull inside the outline
const P = { greenHull: '#36B0BA', ink: '#0B0F1A', white: '#FFFDF5', green: '#008751', greenHi: '#5CD1D4', tern: '#5C1622', ternHi: '#E04358', dead: '#8A1F31', grey: '#829BB3' };

// The ship's own outline, traced from the top view of the blueprint (tools/ship_outline.py): nose up, length 2, centre 0,0.
const HULL = [[0.318, -0.273], [0.318, -0.122], [0.312, -0.103], [0.135, 0.047], [0.091, 0.116], [0.040, 0.383], [0.030, 0.587], [0.032, 0.623], [0.051, 0.693], [0.130, 0.831], [0.132, 0.944], [0.127, 0.959], [0.116, 0.962], [0.042, 0.925], [0.042, 0.818], [0.036, 0.782], [0.027, 0.773], [0.019, 0.780], [0.017, 0.969], [0.013, 0.993], [-0.003, 1.000], [-0.013, 0.986], [-0.019, 0.948], [-0.021, 0.789], [-0.029, 0.781], [-0.040, 0.812], [-0.042, 0.918], [-0.120, 0.955], [-0.132, 0.933], [-0.130, 0.829], [-0.049, 0.693], [-0.030, 0.604], [-0.045, 0.364], [-0.093, 0.120], [-0.127, 0.056], [-0.288, -0.079], [-0.310, -0.101], [-0.318, -0.131], [-0.316, -0.283], [-0.189, -0.653], [-0.180, -0.731], [-0.157, -0.835], [-0.121, -0.925], [-0.069, -0.987], [-0.024, -1.000], [0.061, -0.996], [0.084, -0.985], [0.130, -0.931], [0.170, -0.825], [0.193, -0.657]];
/** The Aqua Nova at (x, y): k is about half her length in px (the old triangle's size), hdgDeg her heading on the screen (0 = up). Her top-view silhouette (owner, 2026-12-04). */
export function drawAquaNova(ctx, x, y, k = 18, hdgDeg = 0, { faint = false } = {}) {
  const u = k * 1.5;
  ctx.save(); ctx.translate(x, y); if (faint) ctx.globalAlpha = 0.6;
  ctx.rotate((hdgDeg * Math.PI) / 180);
  ctx.fillStyle = P.green; ctx.strokeStyle = P.white; ctx.lineWidth = Math.max(1, k / 24); ctx.lineJoin = 'round';
  ctx.beginPath(); HULL.forEach(([px, py], n) => (n ? ctx.lineTo(px * u, py * u) : ctx.moveTo(px * u, py * u))); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = P.greenHull;   // the pressure hull, lighter than the wings and the tail
  ctx.beginPath(); BODY.forEach(([px, py], n) => (n ? ctx.lineTo(px * u, py * u) : ctx.moveTo(px * u, py * u))); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = P.greenHi; ctx.lineWidth = Math.max(1, k / 14); ctx.lineCap = 'round';   // the spine
  ctx.beginPath(); ctx.moveTo(0, -0.86 * u); ctx.lineTo(0, 0.7 * u); ctx.stroke();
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
