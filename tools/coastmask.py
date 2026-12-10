"""Land mask from the drawn coast (level 0 of data/seafloor/rough.json): the same polylines the NAV chart draws and the game's land fill walls off.
Same rule as tablet/js/pxNavFill.js: the coast lines are a wall; the sea is whatever the wall does not cut off from a deep point (10 m or more on the
grid) that is outside every closed coast ring; the rest is land. Used by make_fine_dem.py and fit_to_coast.py.  Needs numpy, scipy, pillow.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageChops
from scipy.ndimage import label, binary_erosion
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = os.path.join(ROOT, 'data', 'seafloor')

def decode(p, q):
    a = np.array(p, np.int64).reshape(-1, 2); return np.cumsum(a, axis=0) / q            # (lon, lat) rows

def coast_lines():
    doc = json.load(open(os.path.join(D, 'rough.json'))); q = doc['q']
    return [decode(p, q) for lv in doc['levels'] if lv['l'] == 0 for p in lv['p']]

class Raster:
    """One land raster over box (W, E, S, N) with cell `res` degrees; row 0 = north."""
    def __init__(self, box, res, lines, seed_depth):   # seed_depth(lon, lat arrays) -> metres on the grid, nan where unknown
        W, E, S, N = box; self.W, self.N, self.res = W, N, res
        self.nx, self.ny = int(round((E - W) / res)), int(round((N - S) / res))
        wall = Image.new('L', (self.nx, self.ny), 0); wd = ImageDraw.Draw(wall); inring = np.zeros((self.ny, self.nx), bool)
        for ln in lines:
            if ln[:, 0].max() < W or ln[:, 0].min() > E or ln[:, 1].max() < S or ln[:, 1].min() > N: continue
            if not np.allclose(ln[0], ln[-1]):                             # an open line was cut at the map edge: run its ends out past the edge, so no gap lets the sea round them
                ends = []
                for pt in (ln[0], ln[-1]):
                    x, y = pt; q = [x, y]
                    if abs(x - W) < 0.004: q[0] = W - 2 * res
                    if abs(x - E) < 0.004: q[0] = E + 2 * res
                    if abs(y - S) < 0.004: q[1] = S - 2 * res
                    if abs(y - N) < 0.004: q[1] = N + 2 * res
                    ends.append(q)
                ln = np.vstack([[ends[0]], ln, [ends[1]]])
            px = [((x - W) / res, (N - y) / res) for x, y in ln]
            wd.line(px, fill=1, width=1)
            if len(ln) > 3 and np.allclose(ln[0], ln[-1]):                # a closed ring: its inside is land (even-odd, so a lake in an island is sea)
                xs = [p[0] for p in px]; ys = [p[1] for p in px]; x0, y0 = max(0, int(min(xs)) - 1), max(0, int(min(ys)) - 1); x1, y1 = min(self.nx, int(max(xs)) + 2), min(self.ny, int(max(ys)) + 2)
                if x1 <= x0 or y1 <= y0: continue
                layer = Image.new('L', (x1 - x0, y1 - y0), 0); ImageDraw.Draw(layer).polygon([(x - x0, y - y0) for x, y in px], fill=1); inring[y0:y1, x0:x1] ^= np.array(layer, bool)
        wall = np.array(wall, bool); del wd
        lab, n = label(~wall)                                              # 4-connected, so a diagonal wall line is tight
        ys, xs = np.mgrid[0:self.ny:4, 0:self.nx:4]
        d = seed_depth(W + (xs + .5) * res, N - (ys + .5) * res)
        ok = (d >= 60) & ~inring[ys, xs] & ~wall[ys, xs]
        cnt = np.bincount(lab[ys, xs][ok], minlength=1); cnt[0] = 0; sea_labels = np.array([int(cnt.argmax())]) if cnt.max() > 0 else np.array([], int)   # the ocean is the one piece with the most deep seeds (the wide grid reads deep over some land)
        is_sea = np.zeros(n + 1, bool); is_sea[sea_labels] = True
        self.sea = is_sea[lab] & ~inring; del lab                          # water; everything else (and the wall itself) is land
        cur = self.sea; self.dist = np.zeros(self.sea.shape, np.uint8)     # cells from a water cell to land, up to 12 (by repeated erosion)
        for _ in range(12):
            cur = binary_erosion(cur, np.ones((3, 3), bool)); self.dist += cur
    def _ix(self, lon, lat):
        ix = np.floor((np.asarray(lon) - self.W) / self.res).astype(int); iy = np.floor((self.N - np.asarray(lat)) / self.res).astype(int)
        inside = (ix >= 0) & (ix < self.nx) & (iy >= 0) & (iy < self.ny); return np.clip(ix, 0, self.nx - 1), np.clip(iy, 0, self.ny - 1), inside
    def land(self, lon, lat):
        ix, iy, inside = self._ix(lon, lat); return inside & ~self.sea[iy, ix]
    def dist_deg(self, lon, lat):
        ix, iy, inside = self._ix(lon, lat); return np.where(inside & self.sea[iy, ix], (self.dist[iy, ix].astype(np.float32) + 1) * self.res, 0.0)

def shore_floor(dist_deg):
    """Water next to the coast is at least 3 m, rising to 5 m a kilometre out (owner, 2026-12-09)."""
    return np.where(dist_deg > 0, 3 + 2 * np.minimum(1, dist_deg / 0.01), 0)

class CoastMask:
    """Fine rasters (0.001 degree) in the detail box and the regions of regions.json, coarse (0.008) over the whole map."""
    def __init__(self, idx=None, verbose=False):
        idx = idx or json.load(open(os.path.join(D, 'index.json'))); W, S, E, N = idx['bounds']; dW, dS, dE, dN = idx['detail']; lines = coast_lines()
        grids = []
        for g in idx['grids']:
            a = np.fromfile(os.path.join(D, g['file']), '<u2').reshape(g['ny'], g['nx']).astype(np.float32) / 10; a[a > 6000] = np.nan; grids.append((g, a))
        def seed(lon, lat):                                               # finest grid that holds the point, nearest node
            out = np.full(np.shape(lon), np.nan, np.float32)
            for g, a in reversed(grids):
                gW, gS, gE, gN = g['bounds']; ix = np.round((lon - gW) / g['cell']).astype(int); iy = np.round((gN - lat) / g['cell']).astype(int)
                ok = (ix >= 0) & (ix < g['nx']) & (iy >= 0) & (iy < g['ny'])
                out = np.where(ok, a[np.clip(iy, 0, g['ny'] - 1), np.clip(ix, 0, g['nx'] - 1)], out)
            return out
        self.detail = (dW, dE, dS, dN)
        regs = json.load(open(os.path.join(ROOT, 'tools', 'regions.json')))['regions']
        self.parts = [((dW, dE, dS, dN), Raster((dW, dE, dS, dN), 0.001, lines, seed))] + [(tuple(r['box']), Raster(tuple(r['box']), 0.001, lines, seed)) for r in regs]
        self.fine = self.parts[0][1]
        self.wide = Raster((W, E, S, N), 0.008, lines, seed)
    def _pick(self, f, lon, lat):
        lon = np.asarray(lon, float); lat = np.asarray(lat, float); out = getattr(self.wide, f)(lon, lat)
        for (bW, bE, bS, bN), r in self.parts: out = np.where((lon >= bW) & (lon <= bE) & (lat >= bS) & (lat <= bN), getattr(r, f)(lon, lat), out)
        return out
    def land(self, lon, lat): return self._pick('land', lon, lat)
    def dist_deg(self, lon, lat): return self._pick('dist_deg', lon, lat)
