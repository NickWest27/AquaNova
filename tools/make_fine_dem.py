#!/usr/bin/env python3
"""Fine sea-floor layer from the NOAA Coastal Relief Model (about 90 m), only where the ground is steep or the GEBCO grid is wrong.

  python3 tools/fetch_crm.py --vol 1 --box=-74.63,-69.0,40.0,42.4 --out crm1.npy
  python3 tools/fetch_crm.py --vol 2 --box=-74.63,-69.0,37.0,40.0 --out crm2.npy
  python3 tools/make_fine_dem.py crm1.npy crm2.npy          (after make_seafloor.py and make_coast.py)

Rule (owner, 2026-12-09): accuracy matters where contours are close, at any depth, so blocks are chosen by SLOPE, not by depth.
The map is cut into 0.025 degree blocks (the same grid as the 0.5 degree contour tiles, 20 x 20 blocks each). A block with water
in it is kept when the steepest CRM slope in it is over SLOPE (m per m, 0.05 is about 3 degrees), or when the GEBCO grid is off by more than
max(25 m, 10 % of the depth) anywhere in it. A kept block is 16 x 16 nodes, 1/600 degree apart (about 185 m), edges shared with the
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
ap = argparse.ArgumentParser(); ap.add_argument('crm1'); ap.add_argument('crm2')
ap.add_argument('--slope', type=float, default=0.05); ap.add_argument('--report', default='docs/MAPPING_ERRORS.md')
a = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = os.path.join(ROOT, 'data', 'seafloor')
idxp = os.path.join(D, 'index.json'); idx = json.load(open(idxp))
W, S, _, N = idx['bounds']; g0 = idx['grids'][0]
STEP = 1 / 1200.0; BLK = 30; NODE = 16; TILE_B = 20
z = np.vstack([np.load(a.crm2), np.load(a.crm1)[1:]])[::-1]          # row 0 = north (42.4), 3 arc-second
depth = np.where(z < 0, -z, 0).astype(np.float32); ny, nx = depth.shape
grid = np.fromfile(os.path.join(D, g0['file']), '<u2').reshape(g0['ny'], g0['nx']).astype(np.float32) / 10; grid[grid > 6000] = np.nan
Y, X = np.meshgrid(np.arange(ny) * STEP / g0['cell'], np.arange(nx) * STEP / g0['cell'], indexing='ij')
g = map_coordinates(np.nan_to_num(grid, nan=-1), [Y, X], order=1, mode='nearest')
gy, gx = np.gradient(depth, STEP * 111000, STEP * 111000 * 0.75); slope = np.hypot(gx, gy)
water = depth > 3
nby, nbx = (ny - 1) // BLK, (nx - 1) // BLK
def blkmax(v): return v[:nby * BLK, :nbx * BLK].reshape(nby, BLK, nbx, BLK).max(axis=(1, 3))
steep = blkmax(np.where(water, slope, 0)) > a.slope
bad = blkmax(np.where(water & (g > 0), np.abs(g - depth) - np.maximum(25, 0.1 * depth), -1)) > 0
wet = blkmax(water.astype(np.float32)) > 0
sel = (steep | bad) & wet
sm = uniform_filter(depth, 3, mode='nearest')
def quant(d):
    d = np.asarray(d, np.float64)
    return np.where(d < 50, np.round(d * 2), 100 + np.round(np.log(np.maximum(d, 50) / 50) / np.log(1.01))).astype(np.int32)
cm = CoastMask(idx)      # the drawn coast: nodes on land are 0, water nodes at least 3 to 5 m (same rule as fit_to_coast.py)
tiles = {}
for by, bx in zip(*np.nonzero(sel)):
    node = sm[by * BLK:by * BLK + BLK + 1:2, bx * BLK:bx * BLK + BLK + 1:2]
    lon = W + (bx * BLK + 2 * np.arange(NODE)) * STEP; lat = N - (by * BLK + 2 * np.arange(NODE)) * STEP; LON, LAT = np.meshgrid(lon, lat)
    node = np.where(cm.land(LON, LAT), 0, np.maximum(node, shore_floor(cm.dist_deg(LON, LAT))))
    q = quant(node); dd = np.diff(q, axis=1, prepend=0)
    tiles.setdefault((bx // TILE_B, by // TILE_B), []).append((bx % TILE_B, by % TILE_B, ((dd << 1) ^ (dd >> 31)).astype(np.uint16)))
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
print(f'{sel.sum()} blocks of {wet.sum()} wet ({100 * sel.sum() / wet.sum():.1f} %), {len(tiles)} tiles, {total / 1e6:.2f} MB deflated')

# ---- where the fine data and the grid disagree by more than 8 m (wet cells, 0.025 degree blocks) ----
err = np.where(water & (g > 0), np.abs(g - depth), 0); cnt = blkmax((err > 8).astype(np.float32)) > 0
by_, bx_ = np.nonzero(cnt); worst = []
for y, x in zip(by_, bx_):
    e = err[y * BLK:(y + 1) * BLK, x * BLK:(x + 1) * BLK]; k = np.unravel_index(np.argmax(e), e.shape)
    worst.append((float(e[k]), N - (y * BLK + k[0]) * STEP, W + (x * BLK + k[1]) * STEP, float(depth[y * BLK + k[0], x * BLK + k[1]]), float(g[y * BLK + k[0], x * BLK + k[1]])))
worst.sort(reverse=True)
m = water & (g > 0)
with open(os.path.join(ROOT, a.report), 'w') as f:
    f.write('# Grid errors found with the NOAA Coastal Relief Model (generated by tools/make_fine_dem.py)\n\n')
    f.write(f'Area: {W} to -69.0 E, 37.0 to {N} N (US East Coast). GEBCO grid (`depth.bin`, 0.005 degree) compared with the CRM (about 90 m) at {int(m.sum()):,} water cells.\n\n')
    f.write('| error vs CRM | share of water cells |\n|---|---|\n')
    for t in (8, 25, 50, 100, 200): f.write(f'| over {t} m | {100 * (err[m] > t).mean():.1f} % |\n')
    f.write(f'\nBlocks (0.025 degree) with at least one cell over 8 m off: {len(worst)} of {int(wet.sum())}. Blocks kept in the fine layer: {int(sel.sum())}.\n\n')
    f.write('Worst 40 blocks (largest error in each): CRM depth against the grid depth.\n\n| lat | lon | CRM m | grid m | error m |\n|---|---|---|---|---|\n')
    for e, la, lo, dc, dg in worst[:40]: f.write(f'| {la:.3f} | {lo:.3f} | {dc:.0f} | {dg:.0f} | {e:.0f} |\n')
print('report', a.report)
