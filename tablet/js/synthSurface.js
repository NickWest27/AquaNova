// Synthetic vision, version 2 (owner, 2026-12-20: "the grid doesn't match the contour lines"; lines missing on slopes). The sea floor is ONE surface:
// a view-dependent height-field mesh in the craft's frame (forward f, sideways u, depth d), split into triangles. Contour lines (where depth crosses a level), the 100 m floor
// lattice (where north or east crosses a multiple of 100 m, 500 m or 1 nm by distance) and the hidden-line horizon are all taken from the SAME triangles, interpolated in 3D
// and projected at the end (perspective-correct), so they agree by construction. The height stretch is one constant factor K (not one that grows with distance, which folded
// the far floor in front of the near floor on slopes). Hidden lines: floating horizon, with a tolerance, from the strips nearer than the line's own.
// drawSurface(g, env) draws it and returns { rowD, snap } for the markers and buoys (shown()).
const M_PER_NM = 1852, NM_PER_DEG = 60, ROWS2 = 60, DL = 24;

export function drawSurface(g, e) {
  const { craft, W, cx, cy, F, range, FOV, PAL, ramp, seen, K, HULL_NM, levelsFor, fineLoaded, seafloor, dbg } = e;
  const kx = NM_PER_DEG * Math.cos((craft.lat * Math.PI) / 180), hr = (craft.heading * Math.PI) / 180, sH = Math.sin(hr), cH = Math.cos(hr), tanH = Math.tan((FOV / 2) * Math.PI / 180);
  const fmax = range * M_PER_NM, f0 = 10, hc = Math.ceil((fmax * tanH * 1.3) / DL), NC = hc * 2, KFIX = Math.cos((Math.round(craft.lat) * Math.PI) / 180);
  const rowF = [], rowD = [];
  for (let j = 0; j < ROWS2; j++) { const f = f0 + (fmax - f0) * (j / (ROWS2 - 1)) ** 1.5; rowF.push(f); rowD.push(f / M_PER_NM); }
  // ---- the vertices: forward f, sideways u, floor depth d, and the north and east in metres for the lattice ----
  const V = [];
  for (let j = 0; j < ROWS2; j++) {
    const f = rowF[j], row = []; V.push(row);
    for (let i = 0; i <= NC; i++) {
      const u = (i - hc) * DL;
      if (Math.abs(u) > f * tanH * 1.3) { row.push(null); continue; }
      const north = f * cH - u * sH, east = f * sH + u * cH, lat = craft.lat + north / (M_PER_NM * NM_PER_DEG), lon = craft.lon + east / (M_PER_NM * kx);
      const dn = Math.hypot(f, u) / M_PER_NM, ch = seafloor.ready && seafloor.isSeen(lat, lon);
      if (!ch && dn > HULL_NM) { row.push(null); continue; }
      const d = seafloor.ready ? seafloor.depthAt(lat, lon) : null; if (d == null || d <= 0) { row.push(null); continue; }
      row.push({ f, u, d, N: lat * NM_PER_DEG * M_PER_NM, E: lon * NM_PER_DEG * M_PER_NM * KFIX, lat, lon, hv: ch ? 1 : Math.max(0.1, Math.min(1, (HULL_NM - dn) / 0.08)) });
    }
  }
  const proj = (f, u, d) => [cx + (F * u) / f, cy + (F * K * (d - craft.depth)) / f];
  for (const row of V) for (const v of row) if (v) { v.x = cx + (F * v.u) / v.f; v.y = cy + (F * K * (v.d - craft.depth)) / v.f; }
  // ---- hidden lines: the floating horizon (smallest y of the nearer ground in each screen column) ----
  const hz = new Float32Array(W + 2).fill(Infinity), snap = [], TOL = 1.4;
  const segDraw = (path, x1, y1, x2, y2, dash) => {   // appends the visible pieces of a line to a path
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 4))); let open = false;
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n, ax = x1 + (x2 - x1) * t0, ay = y1 + (y2 - y1) * t0, bx = x1 + (x2 - x1) * t1, by = y1 + (y2 - y1) * t1, mx = (ax + bx) / 2, my = (ay + by) / 2, col = Math.round(mx);
      const vis = col >= 0 && col <= W && my < hz[col] + TOL && !(dash && ((((mx + my) % 13) + 13) % 13) >= 7);
      if (vis) { if (!open) { path.moveTo(ax, ay); open = true; } path.lineTo(bx, by); } else open = false;
    }
  };
  // the crossing of a level between two vertices, interpolated in 3D (f, u, d) and projected
  const cross = (P, Q, a, b, L) => { const t = (L - a) / (b - a), f = P.f + (Q.f - P.f) * t, u = P.u + (Q.u - P.u) * t, d = P.d + (Q.d - P.d) * t; return proj(f, u, d); };
  const isoline = (tri, field, L, out) => {   // out: [[x1,y1,x2,y2]]
    const pts = [];
    for (let k = 0; k < 3; k++) { const P = tri[k], Q = tri[(k + 1) % 3], a = P[field], b = Q[field]; if ((a < L) !== (b < L)) pts.push(cross(P, Q, a, b, L)); }
    if (pts.length === 2) out.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
  };
  for (let j = 1; j < ROWS2; j++) {
    snap[j] = hz.slice();
    const cells = [], styles = new Map();   // style key -> { path, colour, width }
    const style = (colour, width) => { const k = colour + '|' + width; let s = styles.get(k); if (!s) { s = { path: new Path2D(), colour, width }; styles.set(k, s); } return s; };
    const fRowMean = (rowF[j - 1] + rowF[j]) / 2, G = fRowMean < 700 ? 100 : fRowMean < 3000 ? 500 : M_PER_NM;
    for (let i = 0; i < NC; i++) {
      const a = V[j - 1][i], b = V[j - 1][i + 1], c = V[j][i + 1], d = V[j][i];
      if (!a || !b || !c || !d || [a, b, c, d].every((v) => v.x < -30) || [a, b, c, d].every((v) => v.x > W + 30)) continue;
      cells.push([a, b, c, d]);
      const fade = Math.max(0, (1 - (rowD[j] / range) ** 1.4 * 0.9) * Math.min(a.hv, b.hv, c.hv, d.hv));
      const tris = (i + j) & 1 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
      for (const tri of tris) {
        if (!dbg.noContours) {
          const lo = Math.min(tri[0].d, tri[1].d, tri[2].d), hi = Math.max(tri[0].d, tri[1].d, tri[2].d);
          if (hi - lo >= 0.01) for (const [L, known, mid] of levelsFor(lo, hi, fineLoaded(a.lat, a.lon))) {
            const segs = []; isoline(tri, 'd', L, segs); if (!segs.length) continue;
            const major = known && L % (mid < 200 ? 50 : 100) === 0, st = style(ramp(known ? (major ? PAL.major : PAL.minor) : PAL.interp, fade), known ? (major ? 2.4 : 1.6) : 1.3);
            for (const s of segs) segDraw(st.path, s[0], s[1], s[2], s[3], !known);
          }
        }
        if (!dbg.noMesh) for (const field of ['N', 'E']) {   // the lattice: lines of equal north or east, spaced by distance
          const lo = Math.min(tri[0][field], tri[1][field], tri[2][field]), hi = Math.max(tri[0][field], tri[1][field], tri[2][field]);
          for (let k = Math.ceil(lo / G); k * G <= hi; k++) {
            const segs = []; isoline(tri, field, k * G, segs); if (!segs.length) continue;
            const st = style(ramp(PAL.mesh, Math.max(0, fade * 0.9)), 1);
            for (const s of segs) segDraw(st.path, s[0], s[1], s[2], s[3], false);
            if (dbg.stats) { dbg.stats[field] = (dbg.stats[field] || 0) + segs.length; dbg.stats.G = dbg.stats.G || new Set(); dbg.stats.G.add(G); }
          }
        }
      }
    }
    for (const s of styles.values()) { g.lineWidth = s.width; g.strokeStyle = s.colour; g.stroke(s.path); }
    // this strip hides what lies behind it: raise the horizon along its near and far edges
    for (const q of cells) for (const [A, B] of [[q[0], q[1]], [q[3], q[2]]]) {
      const lx = Math.min(A.x, B.x), rx = Math.max(A.x, B.x); if (rx - lx < 1e-6) continue;
      for (let x = Math.max(0, Math.ceil(lx)); x <= Math.min(W, Math.floor(rx)); x++) { const y = A.y + ((B.y - A.y) * (x - A.x)) / (B.x - A.x); if (y < hz[x]) hz[x] = y; }
    }
  }
  return { rowD, snap };
}
