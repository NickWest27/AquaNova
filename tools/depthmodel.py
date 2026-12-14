"""Python mirror of the game's depth lookup (tablet/js/seafloor.js) without the contour residual: the finest grid, then the fine layer (.dem) on top. Used by dredge_ports.py."""
import json, os, struct, zlib
import numpy as np
from scipy.ndimage import map_coordinates
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = os.path.join(ROOT, 'data', 'seafloor')

class Depth:
    def __init__(self):
        self.idx = json.load(open(os.path.join(D, 'index.json'))); self.grids = []
        for g in self.idx['grids']:
            a = np.fromfile(os.path.join(D, g['file']), '<u2').reshape(g['ny'], g['nx']).astype(np.float32) / 10; a[a > 6000] = np.nan; self.grids.append((g, a))
        d = self.idx.get('dem'); self.dem = {}
        if d:
            self.blk, self.n, self.T = d['block'], d['n'], d['tile']
            for k in d['keys']:
                ix, iy = map(int, k.split('_')); raw = zlib.decompress(open(os.path.join(D, 'fine', k + '.dem'), 'rb').read(), -15)
                n = struct.unpack('<H', raw[:2])[0]; o = 2 + 2 * n
                for b in range(n):
                    bx, by = raw[2 + 2 * b], raw[3 + 2 * b]; v = np.zeros((self.n, self.n), np.float32)
                    for r in range(self.n):
                        q = 0
                        for c in range(self.n):
                            z = struct.unpack('<H', raw[o:o + 2])[0]; o += 2; q += (z >> 1) ^ -(z & 1); v[r, c] = q / 2 if q <= 100 else 50 * 1.01 ** (q - 100)
                    self.dem[(iy * self.T + by) * 65536 + ix * self.T + bx] = v
    def grid(self, lat, lon):
        lat = np.asarray(lat, float); lon = np.asarray(lon, float); out = np.full(lat.shape, np.nan)
        for g, a in reversed(self.grids):
            W, S, E, N = g['bounds']; ok = (lon >= W) & (lon <= E) & (lat >= S) & (lat <= N)
            v = map_coordinates(np.nan_to_num(a, nan=-1), [(N - lat) / g['cell'], (lon - W) / g['cell']], order=1, mode='nearest'); out = np.where(ok, np.where(v < 0, np.nan, v), out)
        return out
    def at(self, lat, lon):
        """Depth in metres (0 land), nan where there is no data; grid + the fine layer where there is one (blended at block edges as the game does)."""
        lat = np.atleast_1d(np.asarray(lat, float)); lon = np.atleast_1d(np.asarray(lon, float)); base = self.grid(lat, lon); out = base.copy()
        if not self.dem: return out
        W, _, _, N = self.idx['bounds']; fx = (lon - W) / self.blk; fy = (N - lat) / self.blk; bx = np.floor(fx).astype(int); by = np.floor(fy).astype(int)
        for i in range(lat.size):
            if np.isnan(base.flat[i]): continue
            v = self.dem.get(by.flat[i] * 65536 + bx.flat[i])
            if v is None: continue
            u = (fx.flat[i] - bx.flat[i]) * (self.n - 1); w = (fy.flat[i] - by.flat[i]) * (self.n - 1); a = min(self.n - 2, int(u)); b = min(self.n - 2, int(w)); tx, ty = u - a, w - b
            m = (v[b, a] * (1 - tx) + v[b, a + 1] * tx) * (1 - ty) + (v[b + 1, a] * (1 - tx) + v[b + 1, a + 1] * tx) * ty; k = 1.0
            if (by.flat[i] * 65536 + bx.flat[i] - 1) not in self.dem: k = min(k, u / 2)
            if (by.flat[i] * 65536 + bx.flat[i] + 1) not in self.dem: k = min(k, (self.n - 1 - u) / 2)
            if ((by.flat[i] - 1) * 65536 + bx.flat[i]) not in self.dem: k = min(k, w / 2)
            if ((by.flat[i] + 1) * 65536 + bx.flat[i]) not in self.dem: k = min(k, (self.n - 1 - w) / 2)
            val = base.flat[i] * (1 - k) + m * k; out.flat[i] = 0 if (k >= 0.5 and m < 0.5) or val <= 0 else max(0.5, val)
        return out
