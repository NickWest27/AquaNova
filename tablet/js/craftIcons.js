// Map icons for the Aqua Nova and the Tern (owner, 2026-12-03), drawn the same on every chart and on the launch bay computer.
// Colours from data/palette.json only.
//  - Aqua Nova: a triangle pointing along her heading, with A over N inside (the letters stay upright).
//  - Tern: a T in a square standing on two skids (upright; she is a shuttle, the skids are what she lands on).
const P = { ink: '#0B0F1A', white: '#FFFDF5', green: '#008751', greenHi: '#5CD1D4', tern: '#5C1622', ternHi: '#E04358', dead: '#8A1F31', grey: '#829BB3' };

/** The Aqua Nova at (x, y): k is half the triangle's height in px, hdgDeg her heading on the screen (0 = up). */
export function drawAquaNova(ctx, x, y, k = 18, hdgDeg = 0, { faint = false } = {}) {
  ctx.save(); ctx.translate(x, y); if (faint) ctx.globalAlpha = 0.6;
  ctx.save(); ctx.rotate((hdgDeg * Math.PI) / 180);
  ctx.fillStyle = P.green; ctx.strokeStyle = P.white; ctx.lineWidth = Math.max(1.5, k / 9); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(0, -k * 1.15); ctx.lineTo(k * 1.05, k * 0.85); ctx.lineTo(-k * 1.05, k * 0.85); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = P.white; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(k * 0.7)}px system-ui, sans-serif`;
  ctx.fillText('A', 0, -k * 0.04); ctx.fillText('N', 0, k * 0.5);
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
