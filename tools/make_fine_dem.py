#!/usr/bin/env python3
"""Fine sea-floor layer from the NOAA Coastal Relief Model (about 90 m), only where the ground is steep or the GEBCO grid is wrong.

  python3 tools/fetch_crm.py --vol 1 --box=-74.63,-69.0,40.0,42.4 --out crm1.npy
  python3 tools/fetch_crm.py --vol 2 --box=-74.63,-69.0,37.0,40.0 --out crm2.npy
  python3 tools/fetch_emodnet.py --box=W,E,S,N --out DIR/<name>.npy   (each region of tools/regions.json: Madeira, Azores)
  python3 tools/make_fine_dem.py crm1.npy crm2.npy --emodnet DIR      (after make_seafloor.py and make_coast.py)

Rule (owner, 2026-12-09): accuracy matters where contours are close, at any depth, so blocks are chosen by SLOPE, not by depth.
The Azores and Madeira (EMODnet, tools/regions.json) go through the same rules against the wide grid (0.02 degree), which is what the game uses there.
The map is cut into 0.025 degree blocks (the same grid as the 0.5 degree contour tiles, 20 x 20 blocks each). A block with water
in it is kept when the steepest CRM slope in it is over SLOPE (m per m, 0.05 is about 3 degrees), or when the GEBCO grid is off by more than
max(25 m, 10 % of the depth) anywhere in it, or when the grid reads land where the fine data has water (a harbour the grid cannot show). A kept block is 16 x 16 nodes, 1/600 degree apart (about 185 m), edges shared with the
neighbour block, so two kept blocks join without a seam.
Depth is quantised (0.5 m steps to 50 m, then 1 % steps), delta-coded along rows, zigzag, uint16, and the whole tile is deflated (raw
deflate, read in the browser with DecompressionStream). Tile file fine/<ix>_<iy>.dem:
    u16 count, then count x (u8 bx, u8 by), then count x 16 x 16 uint16 zigzag deltas       (all little-endian, deflated as one stream)
Nodes on the drawn coast's land are 0 and water nodes are at least 3 m (5 m a kilometre out), see coastmask.py.
Writes the key list into data/seafloor/index.json ("dem") and a report of where the fine data and the grid differ (docs/MAPPING_ERRORS.md).
"""
import sys, os, json, zlib, struct, argparse
import numpy as np
from scipy.ndimage import map_coordinates, uniform_filter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from coastmask import CoastMask, shore_floor
ap = argparse.ArgumentParser(); ap.add_argument('crm1'); ap.add_argument('crm2'); ap.add_argument('--emodnet', default=None, help='folder with <name>.npy for each region of regions.json')
ap.add_argument('--slope', type=float, default=0.05); ap.add_argument('--eslope', type=float, default=0.1); ap.add_argument('--ebad-min', dest='ebad_min', type=float, default=40); ap.add_argument('--ebad-rel', dest='ebad_rel', type=float, default=0.2)
ap.add_argument('--report', default='docs/MAPPING_ERRORS.md')
a = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = os.path.join(ROOT, 'data', 'seafloor')
idxp = os.path.join(D, 'index.json'); idx = json.load(open(idxp))
W, S, _, N = idx['bounds']
STEP = 1 / 1200.0; BLK = 30; NODE = 16; TILE_B = 20; ESTEP = 1 / 960.0
def load_grid(g):
    a_ = np.fromfile(os.path.join(D, g['file']), '<u2').reshape(g['ny'], g['nx']).astype(np.float32) / 10; a_[a_ > 6000] = np.nan; return a_
grids = [(g, load_grid(g)) for g in idx['grids']]
def grid_at(gi, lat, lon):
    """The game's grid (bilinear, decimetre grid in metres) at lattice points; -1 where it has no data."""
    g, arr = grids[gi]; return map_coordinates(np.nan_to_num(arr, nan=-1), [(g['bounds'][3] - lat) / g['cell'], (lon - g['bounds'][0]) / g['cell']], order=1, mode='nearest')
def quant(d):
    d = np.asarray(d, np.float64)
    return np.where(d < 50, np.round(d * 2), 100 + np.round(np.log(np.maximum(d, 50) / 50) / np.log(1.01))).astype(np.int32)
def blkmax(v, nby, nbx): return v[:nby * BLK, :nbx * BLK].reshape(nby, BLK, nbx, BLK).max(axis=(1, 3))

# ---- the sources, each as a depth lattice (positive metres, 0 on land) on the 1/1200 degree lattice of the map: row r is N - r/1200, column c is W + c/1200 ----
sources = []
z = np.vstack([np.load(a.crm2), np.load(a.crm1)[1:]])[::-1]                    # US: row 0 = north (42.4), 3 arc-second
sources.append(dict(name='US East Coast (CRM)', depth=np.where(np.isnan(z), np.nan, np.where(z < 0, -z, 0)).astype(np.float32), r0=0, c0=0, grid=0, slope=a.slope, bad_min=25, bad_rel=0.1))
if a.emodnet:
    for r in json.load(open(os.path.join(ROOT, 'tools', 'regions.json')))['regions']:
        if not r.get('emodnet'): continue   # a coast-only region (Bermuda: no fine depth source yet)
        f = os.path.join(a.emodnet, r['emodnet'] + '.npy')
        if not os.path.exists(f): print('missing', f); continue
        e = np.load(f); bW, bE, bS, bN = r['box']
        r0 = int(np.ceil((N - bN) / STEP / BLK - 1e-9)) * BLK; r1 = int(np.floor((N - bS) / STEP / BLK + 1e-9)) * BLK
        c0 = int(np.ceil((bW - W) / STEP / BLK - 1e-9)) * BLK; c1 = int(np.floor((bE - W) / STEP / BLK + 1e-9)) * BLK
        rows = np.arange(r0, r1 + 1); cols = np.arange(c0, c1 + 1); lat = N - rows / 1200.0; lon = W + cols / 1200.0; LAT, LON = np.meshgrid(lat, lon, indexing='ij')
        zz = map_coordinates(np.nan_to_num(e, nan=np.nan), [(bN - LAT) / ESTEP - 0.5, (LON - bW) / ESTEP - 0.5], order=1, mode='nearest')   # EMODnet pixels are cell centres
        sources.append(dict(name=r['name'], depth=np.where(np.isnan(zz), np.nan, np.where(zz < 0, -zz, 0)).astype(np.float32), r0=r0, c0=c0, grid=1, slope=a.eslope, bad_min=a.ebad_min, bad_rel=a.ebad_rel))   # the wide grid is much coarser, so the islands need stricter rules to keep the file small
cm = CoastMask(idx)      # the drawn coast: nodes on land are 0, water nodes at least 3 to 5 m (same rule as fit_to_coast.py)
tiles = {}; nsel = nwet = 0; stats = []
for src in sources:
    depth = src['depth']; ny, nx = depth.shape; r0, c0 = src['r0'], src['c0']
    lat = N - (r0 + np.arange(ny)) * STEP; lon = W + (c0 + np.arange(nx)) * STEP; LAT, LON = np.meshgrid(lat, lon, indexing='ij')
    g = grid_at(src['grid'], LAT, LON)
    miss = np.isnan(depth)                                                             # no data in the source (CRM: deep ocean off the shelf, 43 % of volume 2): NOT land. Use the game's grid there so the fine layer equals the grid.
    if miss.any():
        print(f"{src['name']}: {int(miss.sum())} no-data cells filled from the grid")
        from scipy.ndimage import distance_transform_edt
        w = np.clip(distance_transform_edt(~miss) / 12.0, 0, 1)                         # the source and the grid disagree by hundreds of m at the data edge: blend over 12 cells (1 km) so there is no step there
        w = np.where(g > 0, w, 1.0)
        depth = np.where(miss, np.maximum(g, 0), w * np.nan_to_num(depth) + (1 - w) * np.maximum(g, 0)).astype(np.float32)
    gy, gx = np.gradient(depth, STEP * 111000, STEP * 111000 * 0.75); slope = np.hypot(gx, gy)
    water = depth > 3; nby, nbx = (ny - 1) // BLK, (nx - 1) // BLK
    steep = blkmax(np.where(water, slope, 0), nby, nbx) > src['slope']
    bad = blkmax(np.where(water & (g > 0), np.abs(g - depth) - np.maximum(src['bad_min'], src['bad_rel'] * depth), -1), nby, nbx) > 0
    harb = blkmax((water & (g == 0)).astype(np.float32), nby, nbx) > 0                 # water the grid reads as land
    wet = blkmax(water.astype(np.float32), nby, nbx) > 0
    sel = (steep | bad | harb) & wet
    sm = uniform_filter(depth, 3, mode='nearest')
    for by, bx in zip(*np.nonzero(sel)):
        node = sm[by * BLK:by * BLK + BLK + 1:2, bx * BLK:bx * BLK + BLK + 1:2]
        gby, gbx = r0 // BLK + by, c0 // BLK + bx
        lo = W + (gbx * BLK + 2 * np.arange(NODE)) * STEP; la = N - (gby * BLK + 2 * np.arange(NODE)) * STEP; LO, LA = np.meshgrid(lo, la)
        node = np.where(cm.land(LO, LA), 0, np.maximum(node, shore_floor(cm.dist_deg(LO, LA))))
        q = quant(node); dd = np.diff(q, axis=1, prepend=0)
        tiles.setdefault((gbx // TILE_B, gby // TILE_B), []).append((gbx % TILE_B, gby % TILE_B, ((dd << 1) ^ (dd >> 31)).astype(np.uint16)))
    nsel += int(sel.sum()); nwet += int(wet.sum())
    err = np.where(water & (g > 0), np.abs(g - depth), 0); m = water & (g > 0)
    cnt = blkmax((err > 8).astype(np.float32), nby, nbx) > 0; worst = []
    for y, x in zip(*np.nonzero(cnt)):
        e = err[y * BLK:(y + 1) * BLK, x * BLK:(x + 1) * BLK]; k = np.unravel_index(np.argmax(e), e.shape); yy, xx = y * BLK + k[0], x * BLK + k[1]
        worst.append((float(e[k]), float(lat[yy]), float(lon[xx]), float(depth[yy, xx]), float(g[yy, xx])))
    worst.sort(reverse=True)
    stats.append(dict(name=src['name'], n=int(m.sum()), over={t: float((err[m] > t).mean() * 100) for t in (8, 25, 50, 100, 200)}, blocks8=len(worst), wet=int(wet.sum()), sel=int(sel.sum()), worst=worst[:40], box=(float(lon[0]), float(lon[-1]), float(lat[-1]), float(lat[0]))))
    print(f"{src['name']}: {int(sel.sum())} of {int(wet.sum())} wet blocks kept")
os.makedirs(os.path.join(D, 'fine'), exist_ok=True)
for f in os.listdir(os.path.join(D, 'fine')):
    if f.endswith('.dem'): os.remove(os.path.join(D, 'fine', f))
total = 0
for (tx, ty), bl in tiles.items():
    raw = struct.pack('<H', len(bl)) + b''.join(bytes((x, y)) for x, y, _ in bl) + b''.join(v.astype('<u2').tobytes() for _, _, v in bl)
    co = zlib.compressobj(9, zlib.DEFLATED, -15); data = co.compress(raw) + co.flush(); total += len(data)
    open(os.path.join(D, 'fine', f'{tx}_{ty}.dem'), 'wb').write(data)
idx['dem'] = {'block': BLK * STEP, 'n': NODE, 'tile': TILE_B, 'keys': sorted(f'{x}_{y}' for x, y in tiles)}
json.dump(idx, open(idxp, 'w'), separators=(',', ':'))
print(f'{nsel} blocks of {nwet} wet ({100 * nsel / nwet:.1f} %), {len(tiles)} tiles, {total / 1e6:.2f} MB deflated')

# ---- where the fine data and the grid disagree by more than 8 m (water cells, 0.025 degree blocks) ----
with open(os.path.join(ROOT, a.report), 'w') as f:
    f.write('# Grid errors found with the fine sources (generated by tools/make_fine_dem.py)\n\nGEBCO grid compared with the NOAA Coastal Relief Model (US East Coast, about 90 m) and EMODnet Bathymetry (Azores, Madeira, about 115 m). Grid = the grid the game uses at the place (0.005 degree in the US detail box, 0.02 elsewhere).\n')
    for st in stats:
        bW, bE, bS, bN = st['box']
        f.write(f"\n## {st['name']}\n\nArea {bW:.2f} to {bE:.2f} E, {bS:.2f} to {bN:.2f} N; {st['n']:,} water cells compared.\n\n| error vs fine data | share of water cells |\n|---|---|\n")
        for t, v in st['over'].items(): f.write(f'| over {t} m | {v:.1f} % |\n')
        f.write(f"\nBlocks (0.025 degree) with a cell over 8 m off: {st['blocks8']} of {st['wet']}. Kept in the fine layer: {st['sel']}.\n\nWorst 40 blocks (largest error in each): fine depth against grid depth.\n\n| lat | lon | fine m | grid m | error m |\n|---|---|---|---|---|\n")
        for e, la, lo, dc, dg in st['worst']: f.write(f'| {la:.3f} | {lo:.3f} | {dc:.0f} | {dg:.0f} | {e:.0f} |\n')
print('report', a.report)
