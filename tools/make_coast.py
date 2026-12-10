#!/usr/bin/env python3
"""Replace the coast line in data/seafloor/rough.json with the OpenStreetMap coastline (owner, 2026-12-09: better resolution).

  python3 tools/make_coast.py --src /path/to/land-polygons-split-4326 [--detail W,E,S,N] [--tol 0.0003] [--min 0.0006] [--far 0.004]

--src is the unzipped land-polygons-split-4326 package from https://osmdata.openstreetmap.de/download/land-polygons-split-4326.zip
(about 930 MB; only the polygons that touch the map are read). The land polygons are joined, cut to the map box, and their outline becomes the coast
(level 0). The outline is simplified: --tol degrees inside the detail box (0.0003 is about 30 m), --far degrees outside it; the regions of tools/regions.json (Azores, Madeira) count as inside it. The cut along the map's own
edge is not part of the coast. Other levels of rough.json are left as they are. Needs: pip install pyshp shapely numpy
"""
import argparse, json, os, struct
import shapefile
from shapely.geometry import shape, box, LineString, MultiLineString
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser()
ap.add_argument('--src', required=True)
ap.add_argument('--rough', default=os.path.join(ROOT, 'data', 'seafloor', 'rough.json'))
ap.add_argument('--index', default=os.path.join(ROOT, 'data', 'seafloor', 'index.json'))
ap.add_argument('--detail', default='-74.63,-69.0,37.0,42.4')
ap.add_argument('--min', type=float, default=0.0006, help='drop loops smaller than this many degrees across (about 60 m): rocks that would be a speck');
ap.add_argument('--tol', type=float, default=0.0003); ap.add_argument('--far', type=float, default=0.004)
a = ap.parse_args()
idx = json.load(open(a.index)); W, S, E, N = idx['bounds']
DW, DE, DS, DN = map(float, a.detail.split(','))
Q = 1e4

# 1. the polygons that touch the map (the .shx gives each record's place in the .shp; its box is read without loading the points)
shx = open(os.path.join(a.src, 'land_polygons.shx'), 'rb').read(); n = (len(shx) - 100) // 8
shp = open(os.path.join(a.src, 'land_polygons.shp'), 'rb'); sf = shapefile.Reader(os.path.join(a.src, 'land_polygons'))
polys = []
for i in range(n):
    off = struct.unpack('>i', shx[100 + i * 8:104 + i * 8])[0] * 2
    shp.seek(off + 12); x0, y0, x1, y1 = struct.unpack('<4d', shp.read(32))
    if x1 >= W and x0 <= E and y1 >= S and y0 <= N: polys.append(shape(sf.shape(i).__geo_interface__).buffer(0))
print('polygons touching the map:', len(polys))

# 2. join them (the split pieces overlap a little), cut to the map box, take the outline, drop the cut along the box edge
land = unary_union(polys); mb = box(W, S, E, N)
out = land.intersection(mb).boundary.difference(mb.boundary.buffer(2e-6))
lines = [out] if isinstance(out, LineString) else list(out.geoms)
regions = json.load(open(os.path.join(ROOT, 'tools', 'regions.json')))['regions']
det = unary_union([box(DW, DS, DE, DN)] + [box(r['box'][0], r['box'][2], r['box'][1], r['box'][3]) for r in regions])   # fine coast in the US detail box and the regions of tools/regions.json

# 3. simplify (fine inside the detail box, coarse outside), drop tiny loops outside it, quantise, delta-encode
def enc(coords):
    xs = [round(x * Q) for x, _ in coords]; ys = [round(y * Q) for _, y in coords]
    o = [xs[0], ys[0]]
    for i in range(1, len(xs)): o += [xs[i] - xs[i - 1], ys[i] - ys[i - 1]]
    return o
paths = []
for ln in lines:
    if ln.is_empty or len(ln.coords) < 2: continue
    inside = det.intersects(ln); x0, y0, x1, y1 = ln.bounds
    if ln.is_closed and max(x1 - x0, y1 - y0) < a.min: continue
    if not inside and len(ln.coords) < 12 and max(x1 - x0, y1 - y0) < 0.05: continue
    s = ln.simplify(a.tol if inside else a.far, preserve_topology=False)
    c = [(round(x * Q) / Q, round(y * Q) / Q) for x, y in s.coords]
    c = [p for i, p in enumerate(c) if i == 0 or p != c[i - 1]]   # quantising can merge neighbours
    if len(c) > 1: paths.append(enc(c))
doc = json.load(open(a.rough))
old = [lv for lv in doc['levels'] if lv['l'] == 0]
doc['levels'] = [{'l': 0, 'p': paths}] + [lv for lv in doc['levels'] if lv['l'] != 0]
json.dump(doc, open(a.rough, 'w'), separators=(',', ':'))
print('coast lines', len(paths), 'points', sum(len(p) // 2 for p in paths), '(was', sum(len(p) // 2 for lv in old for p in lv['p']), 'points)')
print('rough.json', os.path.getsize(a.rough) // 1024, 'KB')
