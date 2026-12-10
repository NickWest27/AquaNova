#!/usr/bin/env python3
"""Fit the depth grids and the contour lines to the drawn (OpenStreetMap) coast. Last step of the sea-floor pipeline:
    make_seafloor.py, make_coast.py, make_fine_dem.py, fit_to_coast.py          (safe to run twice)
  - grid cells (nodes) on land become 0;
  - water nodes the grid reads as land get 3 m at the coast, rising to 5 m a kilometre out;
  - contour lines (rough.json levels other than the coast, and every fine/*.json tile) are cut where they run over land, so only the water side is drawn.
Needs: pip install numpy scipy pillow.   python3 tools/fit_to_coast.py [--dry]
"""
import json, os, sys, glob
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from coastmask import CoastMask, shore_floor, D
dry = '--dry' in sys.argv
idx = json.load(open(os.path.join(D, 'index.json'))); cm = CoastMask(idx)

for g in idx['grids']:
    p = os.path.join(D, g['file']); a = np.fromfile(p, '<u2').reshape(g['ny'], g['nx']); gW, gS, gE, gN = g['bounds']
    lon = gW + np.arange(g['nx']) * g['cell']; lat = gN - np.arange(g['ny']) * g['cell']; LON, LAT = np.meshgrid(lon, lat)
    land = cm.land(LON, LAT); fl = shore_floor(cm.dist_deg(LON, LAT)); b = a.copy()
    b[land & (a != 65535)] = 0
    wet0 = ~land & (a == 0); b[wet0] = np.round(np.maximum(fl[wet0], 3) * 10).astype(np.uint16)
    near = ~land & (a > 0) & (a != 65535) & (fl > 0); b[near] = np.maximum(a[near], np.round(fl[near] * 10)).astype(np.uint16)
    print(f"{g['file']}: {int((land & (a > 0) & (a != 65535)).sum())} land nodes zeroed, {int(wet0.sum())} land nodes made shallow water, {int((near & (b != a)).sum())} shallow nodes raised to the shore floor")
    if not dry: b.astype('<u2').tofile(p)

def enc(pts, q):
    xy = np.round(pts * q).astype(np.int64); d = np.diff(xy, axis=0, prepend=np.zeros((1, 2), np.int64)); return d.reshape(-1).tolist()
def clip_line(pts):
    """Cut a polyline where it runs over land -> list of pieces (arrays of lon/lat)."""
    seg = []; 
    for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
        n = max(1, int(np.ceil(max(abs(x1 - x0), abs(y1 - y0)) / 0.0004))); t = np.linspace(0, 1, n + 1)
        seg.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t))
    xs = np.concatenate([s[0] for s in seg]); ys = np.concatenate([s[1] for s in seg])
    water = ~cm.land(xs, ys)
    if water.all(): return [pts], 0
    keep = np.zeros(len(xs), bool); keep[:] = water; pieces = []; i = 0; n = len(xs); cut = 0
    while i < n:
        if not keep[i]: i += 1; continue
        j = i
        while j + 1 < n and keep[j + 1]: j += 1
        if j > i: pieces.append(np.stack([xs[i:j + 1], ys[i:j + 1]], 1))
        i = j + 1
    cut = len(xs) - int(water.sum())
    out = []
    for pc in pieces:                                                   # thin out: drop points that are nearly in line (0.0001 degree)
        keep2 = [0]
        for k in range(1, len(pc) - 1):
            a, b, c = pc[keep2[-1]], pc[k], pc[k + 1]; area = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); L = np.hypot(c[0] - a[0], c[1] - a[1]) or 1
            if area / L > 0.0001: keep2.append(k)
        keep2.append(len(pc) - 1); out.append(pc[keep2])
    return out, cut

def fit_doc(doc, skip0):
    q = doc['q']; cutpts = 0; lines_in = lines_out = 0
    for lv in doc['levels']:
        if skip0 and lv['l'] == 0: continue
        newp = []
        for p in lv['p']:
            pts = np.cumsum(np.array(p, np.int64).reshape(-1, 2), axis=0) / q; lines_in += 1
            pcs, cut = clip_line(pts); cutpts += cut
            for pc in pcs:
                if len(pc) > 1: newp.append(enc(pc, q))
        lines_out += len(newp); lv['p'] = newp
    return cutpts, lines_in, lines_out

tot = [0, 0, 0]
for f in [os.path.join(D, 'rough.json')] + sorted(glob.glob(os.path.join(D, 'fine', '*.json'))):
    doc = json.load(open(f)); r = fit_doc(doc, f.endswith('rough.json'))
    for i in range(3): tot[i] += r[i]
    if not dry: json.dump(doc, open(f, 'w'), separators=(',', ':'))
print(f"contours: {tot[0]} land samples cut, {tot[1]} lines in, {tot[2]} pieces out")
