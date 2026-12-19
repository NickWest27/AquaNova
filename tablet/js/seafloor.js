// Real sea floor for the game map (built by tools/make_seafloor.py from GEBCO contours).
//   depthAt(lat, lon)  metres of water under that point (0 = land), or null outside the charted area or where there is no source data
//   grids              a fine grid (0.005 degree) round the home waters and the deep canyon, and a wide grid (0.02) over the whole map; the finest one that holds the point answers
//   rough              contour lines for the whole map (coast, 100 m shelf lines, 500 m deep lines)
//   fine tiles         10 m contours, loaded only near the ship (and AURAS), drawn clipped to a circle around them
// Paths are relative to this file, so they work under /AquaNova/.
import { dlog } from '../../utils/log.js';

const base = new URL('../../data/seafloor/', import.meta.url);
const NM_PER_DEG = 60;

export const seafloor = {
  ready: false, idx: null, grids: [], rough: null, c120: null,
  tiles: new Map(),      // "ix_iy" -> decoded tile, or null while loading / missing
};

/** Decode delta-encoded lines to { l: level, lines: [{ a: Float32Array lon/lat pairs, x0, y0, x1, y1 }] }. */
function decode(doc) {
  const q = doc.q;
  return doc.levels.map((lv) => ({ l: lv.l, lines: lv.p.map((p) => {
    const n = p.length / 2, a = new Float32Array(p.length); let x = 0, y = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) { x += p[i * 2]; y += p[i * 2 + 1]; const lo = x / q, la = y / q; a[i * 2] = lo; a[i * 2 + 1] = la; if (lo < x0) x0 = lo; if (lo > x1) x1 = lo; if (la < y0) y0 = la; if (la > y1) y1 = la; }
    return { a, x0, y0, x1, y1 };
  }) }));
}

seafloor.load = async () => {
  if (seafloor.ready) return true;
  try {
    const idx = await (await fetch(new URL('index.json', base))).json();
    const list = idx.grids || [{ file: idx.depth, bounds: idx.bounds, cell: idx.cell, nx: idx.nx, ny: idx.ny }];   // older data had one grid
    const [bufs, rough] = await Promise.all([
      Promise.all(list.map((g) => fetch(new URL(g.file, base)).then((r) => r.arrayBuffer()))),
      fetch(new URL(idx.rough, base)).then((r) => r.json()),
    ]);
    try { const dj = await fetch(new URL('dredge.json', base)).then((r) => (r.ok ? r.json() : null)); if (dj) loadDredge(dj); } catch (e) { /* the dredged channels are optional */ }
    seafloor.idx = idx; seafloor.grids = list.map((g, i) => ({ ...g, data: new Uint16Array(bufs[i]) })); seafloor.rough = decode(rough);
    seafloor.have = new Set(idx.tiles.map(([i, j]) => `${i}_${j}`));
    // the 120 m line, super cruise's limit (tools/make_c120.py; owner, 2026-12-01): drawn purple on the charts. Optional: the chart works without it
    fetch(new URL('c120.json', base)).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) seafloor.c120 = decode(d); }).catch(() => {});
    seafloor.ready = true;
    dlog('seafloor: loaded', seafloor.grids.map((g) => `${g.nx}x${g.ny}`).join(' + '));
    return true;
  } catch (e) { console.warn('Sea floor data not available', e); return false; }
};

const inBox = (lat, lon, [W, S, E, N]) => lon >= W && lon <= E && lat >= S && lat <= N;
/** Bilinear sample of one grid in decimetres, or -1 where a corner has no data. */
function sample(g, lat, lon) {
  const { bounds: [W, , , N], cell, nx, ny, data } = g;
  const fx = (lon - W) / cell, fy = (N - lat) / cell, i = Math.max(0, Math.min(nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(ny - 2, Math.floor(fy))), tx = fx - i, ty = fy - j;
  const a = data[j * nx + i], b = data[j * nx + i + 1], c = data[(j + 1) * nx + i], d = data[(j + 1) * nx + i + 1];
  if (a === NODATA || b === NODATA || c === NODATA || d === NODATA) return -1;
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}
const NODATA = 65535;
/** Water depth in metres (bilinear), 0 on land, null outside the chart, where there is no source data, or before the data has loaded. */
/** Does the straight line a -> b cross the drawn coastline? Crossings within skipNm of a are left out (the ship may sit at a pier the
 *  coastline drawing puts on land). The depth grid is coarser than the drawn coast in places, so a line the grid calls clear could still
 *  be drawn over land (owner, 2026-11-30: the first plot from Woods Hole cut across the shore). */
seafloor.crossesCoast = (a, b, skipNm = 0) => {
  const coast = seafloor.rough && seafloor.rough.find((l) => l.l === 0); if (!coast) return false;
  const x0 = Math.min(a.lon, b.lon), x1 = Math.max(a.lon, b.lon), y0 = Math.min(a.lat, b.lat), y1 = Math.max(a.lat, b.lat);
  const kx = Math.cos((a.lat * Math.PI) / 180), dx = b.lon - a.lon, dy = b.lat - a.lat, len = Math.hypot(dx * kx, dy) * NM_PER_DEG, tSkip = len > 0 ? skipNm / len : 1;
  for (const ln of coast.lines) {
    if (ln.x1 < x0 || ln.x0 > x1 || ln.y1 < y0 || ln.y0 > y1) continue;
    const q = ln.a;
    for (let i = 0; i + 3 < q.length; i += 2) {
      const ex = q[i + 2] - q[i], ey = q[i + 3] - q[i + 1], d = dx * ey - dy * ex; if (!d) continue;
      const fx = q[i] - a.lon, fy = q[i + 1] - a.lat, t = (fx * ey - fy * ex) / d, u = (fx * dy - fy * dx) / d;
      if (t >= tSkip && t <= 1 && u >= 0 && u <= 1) return true;
    }
  }
  return false;
};

const gridDepth = (lat, lon) => {   // the coarse height grid alone
  if (!seafloor.ready) return null;
  for (const g of seafloor.grids) if (inBox(lat, lon, g.bounds)) { const v = sample(g, lat, lon); return v < 0 ? null : v / 10; }
  return null;
};
// The height grid is coarse and the fine contour lines are more exact, so where a fine tile is loaded the depth follows the lines (owner,
// 2026-12-05: the two disagreed by tens of metres on steep ground). For each loaded tile a RESIDUAL field is built: at every cell a contour
// crosses, residual = line depth - grid depth; elsewhere it is spread out smoothly and fades with distance from the lines (a leaky relaxation).
// depthAt = grid + residual. Everything (the views, the depth tape, the ship's floor) reads depthAt, so they all agree.
const RES_C = 0.002;
const resid = new Map();   // ix * 4096 + iy -> { lon0, lat0, n, res: Float32Array }
function buildResid(k, levels) {
  const { bounds: [W, , , N], tile } = seafloor.idx, [ix, iy] = k.split('_').map(Number), lon0 = W + ix * tile, lat0 = N - iy * tile, n = Math.round(tile / RES_C);
  const val = new Float32Array(n * n), cnt = new Uint16Array(n * n);
  for (const lv of levels) {
    if (lv.l > 0) continue; const depth = -lv.l;
    for (const ln of lv.lines) {
      const a = ln.a;
      for (let i = 0; i + 3 < a.length; i += 2) {
        const x0 = a[i], y0 = a[i + 1], x1 = a[i + 2], y1 = a[i + 3], steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / RES_C));
        for (let t = 0; t <= steps; t++) {
          const lo = x0 + ((x1 - x0) * t) / steps, la = y0 + ((y1 - y0) * t) / steps, cx = Math.floor((lo - lon0) / RES_C), cy = Math.floor((lat0 - la) / RES_C);
          if (cx < 0 || cy < 0 || cx >= n || cy >= n) continue;
          const gd = gridDepth(la, lo); if (gd == null || gd <= 0) continue;
          const q = cy * n + cx; val[q] += depth - gd; cnt[q]++;
        }
      }
    }
  }
  const res = new Float32Array(n * n), fixed = new Uint8Array(n * n); let any = false;
  for (let q = 0; q < n * n; q++) if (cnt[q]) { res[q] = val[q] / cnt[q]; fixed[q] = 1; any = true; }
  if (!any) return;
  // Between the lines the correction is the smooth surface that joins the line values: Laplace relaxation with the line cells held fixed and no
  // leak (a leak lets the depth fall back to the bad grid a few cells from every line, and the lines stand out as ridges). It is solved on a
  // pyramid, coarse first, so the far-reaching part converges in a few passes and the fine level only has to polish.
  const R = [res], F = [fixed], M = [n];
  while (M[M.length - 1] > 16) {
    const m0 = M[M.length - 1], m1 = Math.ceil(m0 / 2), r1 = new Float32Array(m1 * m1), f1 = new Uint8Array(m1 * m1), c1 = new Uint8Array(m1 * m1), rp = R[R.length - 1], fp = F[F.length - 1];
    for (let cy = 0; cy < m0; cy++) for (let cx = 0; cx < m0; cx++) { const q = cy * m0 + cx; if (fp[q]) { const k = (cy >> 1) * m1 + (cx >> 1); r1[k] += rp[q]; c1[k]++; } }
    for (let k = 0; k < m1 * m1; k++) if (c1[k]) { r1[k] /= c1[k]; f1[k] = 1; }
    R.push(r1); F.push(f1); M.push(m1);
  }
  const relax = (r, f, m, its) => {
    for (let it = 0; it < its; it++) for (let cy = 0; cy < m; cy++) for (let cx = 0; cx < m; cx++) {
      const q = cy * m + cx; if (f[q]) continue;
      const up = r[cy > 0 ? q - m : q], dn = r[cy < m - 1 ? q + m : q], lf = r[cx > 0 ? q - 1 : q], rt = r[cx < m - 1 ? q + 1 : q];
      r[q] += 1.8 * ((up + dn + lf + rt) / 4 - r[q]);
    }
  };
  { const top = R.length - 1, r = R[top], f = F[top]; let sum = 0, nf = 0; for (let q = 0; q < r.length; q++) if (f[q]) { sum += r[q]; nf++; } for (let q = 0; q < r.length; q++) if (!f[q]) r[q] = sum / nf; relax(r, f, M[top], 150); }
  for (let l = R.length - 2; l >= 0; l--) {
    const r = R[l], f = F[l], m = M[l], rc = R[l + 1], mc = M[l + 1];
    for (let cy = 0; cy < m; cy++) for (let cx = 0; cx < m; cx++) { const q = cy * m + cx; if (!f[q]) r[q] = rc[(cy >> 1) * mc + (cx >> 1)]; }
    relax(r, f, m, l === 0 ? 25 : 40);
  }
  resid.set(ix * 4096 + iy, { lon0, lat0, n, res });
}
// ---------- Fine layer (NOAA Coastal Relief Model, steep ground only; tools/make_fine_dem.py) ----------
// 0.025 degree blocks of 16 x 16 nodes, loaded per 0.5 degree tile with the contour tiles. Where a block exists, it answers (bilinear);
// at the edge of a kept block with no kept neighbour it is blended into the grid over two nodes so the chart has no seam.
const dem = new Map();      // global block key (by * 65536 + bx) -> Float32Array(256) of depths in metres
const demTile = new Map();  // "ix_iy" -> block keys, or null while loading
const DEM_N = 16;
const deq = (q) => (q <= 100 ? q / 2 : 50 * Math.pow(1.01, q - 100));
async function loadDem(k, onLoad) {
  if (demTile.has(k) || typeof DecompressionStream === 'undefined') return;
  demTile.set(k, null);
  try {
    const r = await fetch(new URL(`fine/${k}.dem`, base)); if (!r.ok) throw new Error(r.status);
    const buf = await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(), dv = new DataView(buf), n = dv.getUint16(0, true), [ix, iy] = k.split('_').map(Number), T = seafloor.idx.dem.tile, keys = [];
    let o = 2 + 2 * n;
    for (let b = 0; b < n; b++) {
      const bx = dv.getUint8(2 + 2 * b), by = dv.getUint8(3 + 2 * b), v = new Float32Array(DEM_N * DEM_N);
      for (let row = 0; row < DEM_N; row++) { let q = 0; for (let c = 0; c < DEM_N; c++, o += 2) { const z = dv.getUint16(o, true); q += (z >> 1) ^ -(z & 1); v[row * DEM_N + c] = deq(q); } }
      const key = (iy * T + by) * 65536 + ix * T + bx; dem.set(key, v); keys.push(key);
    }
    demTile.set(k, keys);
    if (demTile.size > 60) for (const [key, ks] of demTile) { if (ks && key !== k) { for (const q of ks) dem.delete(q); demTile.delete(key); break; } }
    if (onLoad) onLoad();
  } catch (e) { demTile.delete(k); }
}
function demAt(lat, lon, base) {
  const d = seafloor.idx && seafloor.idx.dem; if (!d || !dem.size) return base;
  const { bounds: [W, , , N] } = seafloor.idx, fx = (lon - W) / d.block, fy = (N - lat) / d.block, bx = Math.floor(fx), by = Math.floor(fy), v = dem.get(by * 65536 + bx);
  if (!v) return base;
  const u = (fx - bx) * (DEM_N - 1), w = (fy - by) * (DEM_N - 1), i = Math.min(DEM_N - 2, Math.floor(u)), j = Math.min(DEM_N - 2, Math.floor(w)), tx = u - i, ty = w - j;
  const m = (v[j * DEM_N + i] * (1 - tx) + v[j * DEM_N + i + 1] * tx) * (1 - ty) + (v[(j + 1) * DEM_N + i] * (1 - tx) + v[(j + 1) * DEM_N + i + 1] * tx) * ty;
  let k = 1;   // blend weight: 0 at an edge with no fine neighbour, 1 two nodes in
  if (!dem.has(by * 65536 + bx - 1)) k = Math.min(k, u / 2);
  if (!dem.has(by * 65536 + bx + 1)) k = Math.min(k, (DEM_N - 1 - u) / 2);
  if (!dem.has((by - 1) * 65536 + bx)) k = Math.min(k, w / 2);
  if (!dem.has((by + 1) * 65536 + bx)) k = Math.min(k, (DEM_N - 1 - w) / 2);
  const out = base * (1 - k) + m * k;   // the grid may read land (0) where the fine layer has water (a harbour); the fine layer's own land is 0 too
  return k >= 0.5 && m < 0.5 ? 0 : out <= 0 ? 0 : Math.max(0.5, out);
}
seafloor.demCount = () => dem.size;

const depthGridResid = (lat, lon) => {
  const g = gridDepth(lat, lon);
  if (g == null || g <= 0 || !resid.size) return g;
  const { bounds: [W, , , N], tile } = seafloor.idx, R = resid.get(Math.floor((lon - W) / tile) * 4096 + Math.floor((N - lat) / tile));
  if (!R) return g;
  const fx = Math.max(0, Math.min(R.n - 1.001, (lon - R.lon0) / RES_C - 0.5)), fy = Math.max(0, Math.min(R.n - 1.001, (R.lat0 - lat) / RES_C - 0.5)), i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, n = R.n;
  const r = (R.res[j * n + i] * (1 - tx) + R.res[j * n + i + 1] * tx) * (1 - ty) + (R.res[(j + 1) * n + i] * (1 - tx) + R.res[(j + 1) * n + i + 1] * tx) * ty;
  return Math.max(0.5, g + r);
};
// ---------- Dredged port channels (data/seafloor/dredge.json, tools/dredge_ports.py; B-055) ----------
// Inside a channel line (width_m, soft edges) and in a basin round each dock that has one, the floor is at least depth_m, so a port is deep enough for the ship
// (keel 8 m + a margin) from the dock out to deep water. Segments are kept in 0.01 degree cells.
const dredgeCells = new Map(); let dredgeDepth = 15;
function loadDredge(doc) {
  dredgeDepth = doc.depth_m; const halfNm = doc.width_m / 2 / 1852;
  const add = (x0, y0, x1, y1, half, D, core = 0) => {   // core: metres-of-nm half width where even a cell the grid reads as land is raised (the channel's own centre line)
    const m = half / 60 * 1.05, cx0 = Math.floor((Math.min(x0, x1) - m * 2) / 0.01), cx1 = Math.floor((Math.max(x0, x1) + m * 2) / 0.01), cy0 = Math.floor((Math.min(y0, y1) - m) / 0.01), cy1 = Math.floor((Math.max(y0, y1) + m) / 0.01);
    for (let i = cx0; i <= cx1; i++) for (let j = cy0; j <= cy1; j++) { const k = i * 100003 + j; (dredgeCells.get(k) || dredgeCells.set(k, []).get(k)).push([x0, y0, x1, y1, half, D, core]); }
  };
  for (const p of doc.ports) {
    if (!p.basin) continue; const [la, lo] = p.dock; add(lo, la, lo, la, doc.basin_nm, doc.depth_m);
    if (!p.pts) continue;
    for (let i = 0; i + 1 < p.pts.length; i++) add(p.pts[i][1], p.pts[i][0], p.pts[i + 1][1], p.pts[i + 1][0], halfNm, p.depth_m, halfNm * 0.5);
  }
}
function applyDredge(lat, lon, v) {
  if (!dredgeCells.size) return v;
  const segs = dredgeCells.get(Math.floor(lon / 0.01) * 100003 + Math.floor(lat / 0.01)); if (!segs) return v;
  const kx = Math.cos((lat * Math.PI) / 180); let best = 0, D = dredgeDepth;
  for (const [x0, y0, x1, y1, half, depth, core] of segs) {   // nm from the point to the segment
    const ax = (x0 - lon) * kx * 60, ay = (y0 - lat) * 60, bx = (x1 - lon) * kx * 60, by = (y1 - lat) * 60, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, d = Math.hypot(ax + dx * t, ay + dy * t);
    let f = d <= half ? 1 : d <= half * 2 ? 2 - d / half : 0; if (v <= 0 && d > core) f = 0;   // land stays land (a flood seed on land would flood the chart's land fill), except on a channel's centre line
    if (f > best) { best = f; D = depth; }
  }
  return best > 0 ? v + Math.max(0, D - v) * best : v;
}
seafloor.depthAt = (lat, lon) => { const b = depthGridResid(lat, lon); return b == null ? b : applyDredge(lat, lon, demAt(lat, lon, b)); };
// residual builds take 15-30 ms each, so they run one at a time, a frame apart, never all in one go
const residQ = []; let residBusy = false;
function queueResid(k, dec, done) {
  residQ.push([k, dec, done]); if (residBusy) return; residBusy = true;
  const run = () => { const [kk, dd, fin] = residQ.shift(); if (seafloor.tiles.get(kk) === dd) { try { buildResid(kk, dd); } catch (e) { console.warn('residual', e); } } if (fin) fin(); if (residQ.length) setTimeout(run, 40); else residBusy = false; };
  setTimeout(run, 0);
}
seafloor.gridDepth = gridDepth;   // the grid alone, for comparison
seafloor.residCount = () => resid.size;
/** True when the point is on the chart: inside the map square and over source data (the north-east corner has none yet). */
seafloor.inside = (lat, lon) => seafloor.ready && seafloor.depthAt(lat, lon) !== null;
/** True when the point is in the fine-detail box (home waters and the deep canyon), where the 10 m lines and the 0.005 degree grid are. */
seafloor.inDetail = (lat, lon) => !!(seafloor.idx && seafloor.idx.detail && inBox(lat, lon, [seafloor.idx.detail[0], seafloor.idx.detail[1], seafloor.idx.detail[2], seafloor.idx.detail[3]]));

/** Fine tiles that touch a circle (centre lat/lon, radius in nm). */
seafloor.tilesNear = (lat, lon, nm) => {
  if (!seafloor.ready) return [];
  const { bounds: [W, , , N], tile } = seafloor.idx, dLat = nm / NM_PER_DEG, dLon = nm / (NM_PER_DEG * Math.cos((lat * Math.PI) / 180));
  const i0 = Math.floor((lon - dLon - W) / tile), i1 = Math.floor((lon + dLon - W) / tile), j0 = Math.floor((N - lat - dLat) / tile), j1 = Math.floor((N - lat + dLat) / tile), out = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) out.push(`${i}_${j}`);
  return out;
};

/** Start loading any fine tiles near these points ({ lat, lon, nm }); returns the decoded ones that are ready now. */
seafloor.fineFor = (sources, onLoad) => seafloor.loadTiles(sources.flatMap((src) => seafloor.tilesNear(src.lat, src.lon, src.nm)), onLoad);

/** Start loading these fine tiles (keys like "3_2"); returns the decoded ones that are ready now. */
seafloor.loadTiles = (keys, onLoad) => {
  const ready = [];
  for (const k of new Set(keys)) {
    if (seafloor.idx.dem && seafloor.idx.dem.keys.includes(k)) loadDem(k, onLoad);
    if (!seafloor.have.has(k)) continue;
    if (seafloor.tiles.has(k)) { const t = seafloor.tiles.get(k); if (t) ready.push(t); continue; }
    seafloor.tiles.set(k, null);
    fetch(new URL(`fine/${k}.json`, base)).then((r) => r.json()).then((d) => {
      const dec = decode(d); seafloor.tiles.set(k, dec);
      queueResid(k, dec, onLoad);
      if (seafloor.tiles.size > 40) { for (const [key, v] of seafloor.tiles) { if (v && key !== k) { seafloor.tiles.delete(key); const [a, b] = key.split('_').map(Number); resid.delete(a * 4096 + b); break; } } }   // keep memory small on the iPad
    }).catch(() => seafloor.tiles.delete(k));
  }
  return ready;
};


// ---------- Charted area (fog of war) ----------
// The map starts dark. Anywhere the ship's sonar, or an AURA, has looked stays charted in fine detail for good.
// One bit per 0.01 degree cell (about 0.6 nm). Saved as a run-length string under navigation.charted.
const CC = 0.01;
const chart = seafloor.chart = { nx: 0, ny: 0, bits: null, rbits: null, last: new Map(), pending: null, version: 0 };
function initChart() {
  const [W, S, E, N] = seafloor.idx.bounds;
  chart.nx = Math.ceil((E - W) / CC); chart.ny = Math.ceil((N - S) / CC); chart.bits = new Uint8Array(chart.nx * chart.ny); chart.rbits = new Uint8Array(chart.nx * chart.ny); chart.last.clear();
  if (chart.pending != null) { const s = chart.pending; chart.pending = null; seafloor.setChart(s); }
}
const baseLoad = seafloor.load;
seafloor.load = async () => { const ok = await baseLoad(); if (ok && !chart.bits) initChart(); return ok; };

// ---------- Line of sight (owner, 2026-12-19, B-069: land blocks mapping of the contours behind it) ----------
// The chart is charted only where the sound can reach: a cell behind a headland or an island, seen from the sensor, is not mapped. Shoals and ridges do not block, only the
// drawn coast line does (the same line the chart draws and the ship stops at). Rays every degree from the sensor find the first coast crossing; crossings within LOS_SKIP_NM of the
// sensor are ignored, so a ship at a pier (whose berth the line puts on land) is not blinded by her own harbour wall.
//   chart.bits  = what the sensors have reached in line of sight: saved, drawn on the NAV chart (fine contours, fog), what missions count.
//   chart.rbits = what has been within sensor RANGE, shadows or not (this session only): synthetic vision draws a continuous floor from bits OR rbits (isSeen),
//                 so a land shadow never leaves a pit in the 3D sea floor; the true bathymetry is drawn, limited to what a sensor's range has covered.
const LOS_SKIP_NM = 0.3, LOS_RAYS = 360;
const reachCache = new Map();
/** Distance in nm from (lat, lon) to the first coast line along each whole-degree bearing (index = bearing), out to about nm; Infinity where clear. Cached by position and range. */
seafloor.reach = (lat, lon, nm) => {
  const key = `${Math.round(lat / 0.002)}_${Math.round(lon / 0.002)}_${Math.ceil(nm / 2)}`, hit = reachCache.get(key); if (hit) return hit;
  const R = new Float32Array(LOS_RAYS).fill(Infinity), coast = seafloor.rough && seafloor.rough.find((l) => l.l === 0);
  if (coast && nm > LOS_SKIP_NM) {
    const reachNm = Math.ceil(nm / 2) * 2 + 0.5, kx = Math.cos((lat * Math.PI) / 180), dLat = reachNm / NM_PER_DEG, dLon = dLat / kx, segs = [];
    for (const ln of coast.lines) {
      if (ln.x1 < lon - dLon || ln.x0 > lon + dLon || ln.y1 < lat - dLat || ln.y0 > lat + dLat) continue;
      const a = ln.a;
      for (let i = 0; i + 3 < a.length; i += 2) {   // only the segments that touch the box round the sensor (a mainland coast is one line of thousands of points)
        const x0 = a[i], y0 = a[i + 1], x1 = a[i + 2], y1 = a[i + 3];
        if ((x0 < lon - dLon && x1 < lon - dLon) || (x0 > lon + dLon && x1 > lon + dLon) || (y0 < lat - dLat && y1 < lat - dLat) || (y0 > lat + dLat && y1 > lat + dLat)) continue;
        segs.push((x0 - lon) * NM_PER_DEG * kx, (y0 - lat) * NM_PER_DEG, (x1 - lon) * NM_PER_DEG * kx, (y1 - lat) * NM_PER_DEG);
      }
    }
    for (let b = 0; b < LOS_RAYS; b++) {
      const dx = Math.sin((b * Math.PI) / 180), dy = Math.cos((b * Math.PI) / 180); let best = Infinity;
      for (let q = 0; q < segs.length; q += 4) {
        const ax = segs[q], ay = segs[q + 1], ex = segs[q + 2] - ax, ey = segs[q + 3] - ay, den = dx * ey - dy * ex; if (!den) continue;
        const t = (ax * ey - ay * ex) / den, u = (ax * dy - ay * dx) / den;   // ray: t * d ; segment: a + u * e
        if (t >= LOS_SKIP_NM && t < best && u >= 0 && u <= 1) best = t;
      }
      R[b] = best;
    }
  }
  if (reachCache.size > 24) reachCache.delete(reachCache.keys().next().value);
  reachCache.set(key, R); return R;
};
/** Is a point at (e, n) nm east and north of the sensor in its line of sight, given its reach array? (The ray either side of the bearing must be clear too, so a thin spit does not leak.) */
const losClear = (R, e, n) => { const d = Math.hypot(e, n), b = Math.round((Math.atan2(e, n) * 180) / Math.PI + 360) % 360; return d <= Math.min(R[(b + 359) % 360], R[b], R[(b + 1) % 360]); };
seafloor.losClear = losClear;
/** The outline of what a sensor at (lat, lon) can see out to nm, as [{ lat, lon }] every 2 degrees: a circle cut short by any coast in the way (for the NAV chart's live ring). */
seafloor.visPoints = (lat, lon, nm) => {
  const R = seafloor.reach(lat, lon, nm), kx = Math.cos((lat * Math.PI) / 180), out = [];
  for (let b = 0; b < LOS_RAYS; b += 2) { const d = Math.min(nm, Math.min(R[b], R[(b + 1) % 360] ?? R[b])), r = (b * Math.PI) / 180; out.push({ lat: lat + (d * Math.cos(r)) / NM_PER_DEG, lon: lon + (d * Math.sin(r)) / (NM_PER_DEG * kx) }); }
  return out;
};

/** Mark everything within nm of a point as charted. key names the source (ship, an AURA) so a source that has not moved costs nothing. */
seafloor.forget = (key) => chart.last && chart.last.delete(key);   // a new pass (a fresh map sweep) charts from the start
seafloor.mark = (key, lat, lon, nm) => {
  if (!chart.bits) return;
  const m = chart.last.get(key);
  if (m && nm <= m.nm && Math.abs(lat - m.lat) < 0.002 && Math.abs(lon - m.lon) < 0.002) return;
  chart.last.set(key, { lat, lon, nm });
  const [W, , , N] = seafloor.idx.bounds, kx = Math.cos((lat * Math.PI) / 180), dLat = nm / NM_PER_DEG, dLon = dLat / kx, half = (Math.hypot(CC, CC * kx) / 2) * NM_PER_DEG;
  const i0 = Math.max(0, Math.floor((lon - dLon - W) / CC)), i1 = Math.min(chart.nx - 1, Math.floor((lon + dLon - W) / CC));
  const j0 = Math.max(0, Math.floor((N - lat - dLat) / CC)), j1 = Math.min(chart.ny - 1, Math.floor((N - lat + dLat) / CC));
  const R = seafloor.reach(lat, lon, nm);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const cl = N - (j + 0.5) * CC, co = W + (i + 0.5) * CC, k = j * chart.nx + i;
    if (Math.hypot((cl - lat) * NM_PER_DEG, (co - lon) * NM_PER_DEG * kx) + half <= nm) {
      chart.rbits[k] = 1;
      if (!chart.bits[k] && losClear(R, (co - lon) * NM_PER_DEG * kx, (cl - lat) * NM_PER_DEG)) { chart.bits[k] = 1; chart.version++; }   // only a cell wholly inside the ring: the chart never shows past the dashed ring (owner, 2026-11-30)
    }
  }
};
/** Chart a wedge out to nm, between true bearings a0 and a1 (degrees, a1 > a0): the full map sweep fills the chart in as its beam turns
 *  (owner, 2026-11-30: it used to give all the contours at once). */
seafloor.markWedge = (lat, lon, nm, a0, a1) => {
  if (!chart.bits || a1 <= a0) return;
  const [W, , , N] = seafloor.idx.bounds, kx = Math.cos((lat * Math.PI) / 180), dLat = nm / NM_PER_DEG, dLon = dLat / kx, span = a1 - a0, R = seafloor.reach(lat, lon, nm);
  const i0 = Math.max(0, Math.floor((lon - dLon - W) / CC)), i1 = Math.min(chart.nx - 1, Math.floor((lon + dLon - W) / CC));
  const j0 = Math.max(0, Math.floor((N - lat - dLat) / CC)), j1 = Math.min(chart.ny - 1, Math.floor((N - lat + dLat) / CC));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * chart.nx + i; if (chart.bits[k] && chart.rbits[k]) continue;
    const e = (W + (i + 0.5) * CC - lon) * NM_PER_DEG * kx, n = (N - (j + 0.5) * CC - lat) * NM_PER_DEG, r = Math.hypot(e, n);
    if (r > nm + 0.15) continue;
    const b = (((Math.atan2(e, n) * 180) / Math.PI) + 360) % 360;
    if (r < 0.3 || span >= 360 || (((b - a0) % 360) + 360) % 360 <= span) { chart.rbits[k] = 1; if (losClear(R, e, n)) { chart.bits[k] = 1; chart.version++; } }
  }
};
seafloor.clearChart = () => { if (chart.bits) { chart.bits.fill(0); chart.rbits.fill(0); chart.last.clear(); chart.version++; } };
seafloor.chartedCount = () => { let n = 0; if (chart.bits) for (let i = 0; i < chart.bits.length; i++) n += chart.bits[i]; return n; };
seafloor.isCharted = (lat, lon) => { if (!chart.bits || !seafloor.inside(lat, lon)) return false; const [W, , , N] = seafloor.idx.bounds; return chart.bits[Math.min(chart.ny - 1, Math.floor((N - lat) / CC)) * chart.nx + Math.min(chart.nx - 1, Math.floor((lon - W) / CC))] === 1; };
/** Charted in line of sight OR within a sensor's range at some time this session (shadows or not): what synthetic vision draws, so land shadows leave no pits in the 3D floor. */
seafloor.isSeen = (lat, lon) => { if (!chart.bits || !seafloor.inside(lat, lon)) return false; const [W, , , N] = seafloor.idx.bounds, k = Math.min(chart.ny - 1, Math.floor((N - lat) / CC)) * chart.nx + Math.min(chart.nx - 1, Math.floor((lon - W) / CC)); return chart.bits[k] === 1 || chart.rbits[k] === 1; };

/** Charted cells inside a view box, as horizontal runs { lat0, lat1, lon0, lon1 }, plus the fine tile keys they need. */
seafloor.chartView = (latMin, latMax, lonMin, lonMax) => {
  const runs = [], keys = new Set();
  if (!chart.bits) return { runs, keys: [] };
  const [W, , , N] = seafloor.idx.bounds, tile = seafloor.idx.tile;
  const i0 = Math.max(0, Math.floor((lonMin - W) / CC)), i1 = Math.min(chart.nx - 1, Math.floor((lonMax - W) / CC));
  const j0 = Math.max(0, Math.floor((N - latMax) / CC)), j1 = Math.min(chart.ny - 1, Math.floor((N - latMin) / CC));
  for (let j = j0; j <= j1; j++) {
    let start = -1;
    for (let i = i0; i <= i1 + 1; i++) {
      const on = i <= i1 && chart.bits[j * chart.nx + i] === 1;
      if (on && start < 0) start = i;
      if (!on && start >= 0) {
        runs.push({ lat1: N - j * CC, lat0: N - (j + 1) * CC, lon0: W + start * CC, lon1: W + i * CC });
        for (let q = start; q < i; q++) keys.add(`${Math.floor((W + (q + 0.5) * CC - W) / tile)}_${Math.floor(((j + 0.5) * CC) / tile)}`);
        start = -1;
      }
    }
  }
  return { runs, keys: [...keys] };
};

/** Run-length text: alternating lengths of clear and charted cells, base 36. */
seafloor.chartToString = () => {
  if (!chart.bits || !seafloor.chartedCount()) return '';
  const out = [`w${chart.nx}`]; let cur = 0, n = 0;
  for (let i = 0; i < chart.bits.length; i++) { if (chart.bits[i] === cur) n++; else { out.push(n.toString(36)); cur = chart.bits[i]; n = 1; } }
  out.push(n.toString(36)); return out.join(',');
};
seafloor.setChart = (str) => {
  if (!chart.bits) { chart.pending = str || ''; return; }
  chart.bits.fill(0); chart.rbits.fill(0); chart.last.clear(); chart.version++;
  if (!str) return;
  // New saves start with "w<columns>"; saves from before the map grew have no prefix and were 463 columns wide. Rows start at the same north edge, so cells map straight across.
  const parts = String(str).split(','); let nxo = 463;
  if (/^w\d+$/.test(parts[0])) nxo = parseInt(parts.shift().slice(1), 10);
  let pos = 0, cur = 0;
  for (const part of parts) {
    const n = parseInt(part, 36); if (!(n >= 0)) break;
    if (cur) for (let k = pos; k < pos + n; k++) { const row = Math.floor(k / nxo), col = k - row * nxo; if (row < chart.ny && col < chart.nx) chart.bits[row * chart.nx + col] = 1; }
    pos += n; cur ^= 1;
  }
};
