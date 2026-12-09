#!/usr/bin/env python3
"""Check every place in data/world/places.json against the OpenStreetMap land and move the ones on land (or within --edge metres of it) into the water.

  python3 tools/fix_ports.py --src /path/to/land-polygons-split-4326 [--edge 100] [--write]

Without --write it only reports. A moved place goes to the nearest water point that is at least --edge metres off the shore.
Needs: pip install pyshp shapely
"""
import argparse, json, math, os, struct
import shapefile
from shapely.geometry import shape, Point
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser()
ap.add_argument('--src', required=True); ap.add_argument('--edge', type=float, default=100); ap.add_argument('--write', action='store_true')
ap.add_argument('--places', default=os.path.join(ROOT, 'data', 'world', 'places.json'))
a = ap.parse_args()
places = json.load(open(a.places))
shx = open(os.path.join(a.src, 'land_polygons.shx'), 'rb').read(); n = (len(shx) - 100) // 8
shp = open(os.path.join(a.src, 'land_polygons.shp'), 'rb'); sf = shapefile.Reader(os.path.join(a.src, 'land_polygons'))
rec = []
for i in range(n):
    off = struct.unpack('>i', shx[100 + i * 8:104 + i * 8])[0] * 2; shp.seek(off + 12); rec.append((i,) + struct.unpack('<4d', shp.read(32)))
M = 1852 * 60   # metres per degree of latitude
moved = []
for p in places:
    lat, lon = p['lat'], p['lon']; r = 0.03
    polys = [shape(sf.shape(i).__geo_interface__).buffer(0) for i, x0, y0, x1, y1 in rec if x1 >= lon - r and x0 <= lon + r and y1 >= lat - r and y0 <= lat + r]
    if not polys: continue   # no land near: open sea (or outside the OSM data)
    land = unary_union(polys); pt = Point(lon, lat); kx = math.cos(math.radians(lat))
    d = land.boundary.distance(pt) * M * (kx if False else 1)
    on = land.contains(pt)
    if not on and d >= a.edge * 0.9: continue
    best = None
    for k in range(1, 200):   # rings of 25 m steps out from the place
        rad = k * 25
        for ang in range(0, 360, 10):
            la = lat + rad * math.cos(math.radians(ang)) / M; lo = lon + rad * math.sin(math.radians(ang)) / (M * kx); q = Point(lo, la)
            if not land.contains(q) and land.boundary.distance(q) * M >= a.edge: best = (la, lo, rad); break
        if best: break
    moved.append((p['name'], 'on land' if on else f'{d:.0f} m off', lat, lon, best))
    if best and a.write: p['lat'], p['lon'] = round(best[0], 4), round(best[1], 4)
for m in moved: print(f"{m[0]}: {m[1]}; {m[2]}, {m[3]} -> " + (f"{m[4][0]:.4f}, {m[4][1]:.4f} ({m[4][2]} m)" if m[4] else 'no water found'))
print(len(moved), 'place(s) to move of', len(places))
if a.write and moved:
    json.dump(places, open(a.places, 'w'), indent=2, ensure_ascii=False); open(a.places, 'a').write('\n'); print('written')
