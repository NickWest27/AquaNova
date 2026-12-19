#!/usr/bin/env python3
"""Dredged channels for the ports (B-055, owner 2026-12-14: "make sure ports are deep enough and safe to navigate").
  python3 tools/dredge_ports.py          (after make_fine_dem.py and fit_to_coast.py)  -> data/seafloor/dredge.json
For every port and base (home dock at Woods Hole from data/locations.json, the docks of data/world/places.json) it finds the water route from the dock out
to deep water: the cheapest path over water (the drawn coast says where water is, tools/coastmask.py) that prefers natural deep water, then writes it as a
dredged channel: seafloor.js raises the depth to DEPTH_M inside the channel (width WIDTH_M, soft edges) and in a basin round the dock. Needs the Aqua Nova
to clear the bottom: KEEL 8 m (tablet/js/sim.js) plus a 4 m margin = 12 m; the channel is dredged to 15 m. Deep-sea docks (mines, colonies, platforms) get no channel;
tools/ports_test.py checks them too.
"""
import json, os, sys
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from coastmask import CoastMask
from depthmodel import Depth, ROOT, D
DEPTH_M, WIDTH_M, BASIN_NM, DEEP_M, RES, RAD = 15.0, 240.0, 0.18, 20.0, 0.001, 0.22   # 240 m wide: buoys stand 120 m either side of the centre line (data/channels.json)
SECTOR = {'New York': (80, 170)}   # the channel must head this way (true bearings from the dock): New York's dock is on the ocean side of Sandy Hook, the Atlantic is east and south-east; without this the nearest deep water is the bay to the west (owner, 2026-12-19)
OPEN_PORTS = ('New York',)         # and end in open water: no coast within about 0.75 nm of the end (the mask distance)
END_M = {'New York': 15.0}   # per port: where the channel ends (natural water this deep); DEEP_M for the rest. New York: the shelf stays under 20 m for 4 nm (owner 2026-12-14)
idx = json.load(open(os.path.join(D, 'index.json'))); W, S, E, N = idx['bounds']
docks = []
for f in json.load(open(os.path.join(ROOT, 'data', 'locations.json')))['features']:
    if f['properties'].get('type') == 'dock': docks.append((f['properties']['name'], f['geometry']['coordinates'][1], f['geometry']['coordinates'][0], 'home'))
ov = {}
try: ov = {o['name']: o for o in json.load(open(os.path.join(D, 'pois.json')))}
except Exception: pass
for p in json.load(open(os.path.join(ROOT, 'data', 'world', 'places.json'))):
    if p.get('type') == 'dock': docks.append((p['name'], p['lat'], p['lon'], p.get('kind', '')))
docks = [(n, ov[n]['lat'] if n in ov else la, ov[n]['lon'] if n in ov else lo, k) for n, la, lo, k in docks]
docks = [d for d in docks if W <= d[2] <= E and S <= d[1] <= N]
cm = CoastMask(idx); dm = Depth(); out = []

def rdp(pts, tol):
    if len(pts) < 3: return pts
    a, b = np.array(pts[0]), np.array(pts[-1]); P = np.array(pts); ab = b - a; L = np.hypot(*ab) or 1e-12
    d = np.abs(ab[0] * (P[:, 1] - a[1]) - ab[1] * (P[:, 0] - a[0])) / L; i = int(np.argmax(d))
    if d[i] > tol: return rdp(pts[:i + 1], tol)[:-1] + rdp(pts[i:], tol)
    return [pts[0], pts[-1]]

for name, lat, lon, kind in docks:
    deep = next((v for k, v in END_M.items() if k in name), DEEP_M)
    ent = {'name': name, 'dock': [round(lat, 5), round(lon, 5)], 'kind': kind}
    if kind not in ('home', 'port', 'base'): out.append(ent); continue          # deep-sea docks: nothing to dredge
    ent['basin'] = True                                                         # every port gets a basin round the dock; a channel only where the water is shallow
    kx = np.cos(np.radians(lat)); la0, lo0 = lat - RAD, lon - RAD / kx; ny, nx = int(2 * RAD / RES), int(2 * RAD / RES / kx)
    LA = la0 + (np.arange(ny) + 0.5) * RES; LO = lo0 + (np.arange(nx) + 0.5) * RES * kx / np.cos(np.radians(LA.mean())) if False else lo0 + (np.arange(nx) + 0.5) * RES / kx
    LAT, LON = np.meshgrid(LA, LO, indexing='ij'); land = cm.land(LON, LAT); depth = dm.at(LAT.ravel(), LON.ravel()).reshape(LAT.shape)
    ok = ~land & ~np.isnan(depth)
    # start: the water cell nearest the dock
    dd = np.hypot((LAT - lat) * 60, (LON - lon) * 60 * kx); dd[~ok] = 1e9; si = np.unravel_index(np.argmin(dd), dd.shape)
    cost = np.where(ok, 1.0 + 6.0 * np.clip((DEPTH_M - depth) / DEPTH_M, 0, 1), np.inf)
    ids = np.arange(ny * nx).reshape(ny, nx); rows, cols, w = [], [], []
    for dy, dx in [(0, 1), (1, 0), (1, 1), (1, -1)]:
        a = ids[max(0, -dy):ny - max(0, dy), max(0, -dx):nx - max(0, dx)]; b = ids[max(0, dy):ny - max(0, -dy) if dy else ny, max(0, dx):nx - max(0, -dx) if dx else nx] if False else None
    # (simple, explicit neighbour build)
    for dy, dx in [(0, 1), (1, 0), (1, 1), (1, -1)]:
        ys = slice(0, ny - dy); xs = slice(max(0, -dx), nx - max(0, dx)); yd = slice(dy, ny); xd = slice(max(0, dx), nx - max(0, -dx))
        c1 = cost[ys, xs]; c2 = cost[yd, xd]; m = np.isfinite(c1) & np.isfinite(c2); step = np.hypot(dy, dx) * (c1[m] + c2[m]) / 2
        rows.append(ids[ys, xs][m]); cols.append(ids[yd, xd][m]); w.append(step)
    g = coo_matrix((np.concatenate(w), (np.concatenate(rows), np.concatenate(cols))), shape=(ny * nx, ny * nx)).tocsr(); g = g + g.T
    dist, pred = dijkstra(g, directed=False, indices=int(ids[si]), return_predecessors=True)
    far = np.hypot((LAT - lat) * 60, (LON - lon) * 60 * kx) >= 0.3; cand = ok & (depth >= deep) & far & np.isfinite(dist.reshape(ny, nx))
    sec = next((v for k, v in SECTOR.items() if k in name), None)
    if sec:
        brg = (np.degrees(np.arctan2((LON - lon) * kx, LAT - lat)) + 360) % 360; cand &= (brg >= sec[0]) & (brg <= sec[1])
    if any(k in name for k in OPEN_PORTS): cand &= cm.dist_deg(LON, LAT) >= 0.012
    if not cand.any(): print('NO DEEP WATER FOUND for', name); out.append(ent); continue
    # does the channel head the way of the open sea? (B-062 follow-up: New York's ran west into the bay, the Atlantic is east) the nearest 50 m water by path: its bearing from the dock
    c50 = ok & (depth >= 50) & np.isfinite(dist.reshape(ny, nx)); sea_brg = None
    if c50.any():
        g50 = np.unravel_index(np.argmin(np.where(c50, dist.reshape(ny, nx), np.inf)), c50.shape); sea_brg = (np.degrees(np.arctan2((LON[g50] - lon) * kx, LAT[g50] - lat)) + 360) % 360; ent['sea_bearing'] = int(round(sea_brg))
    d2 = np.where(cand, dist.reshape(ny, nx), np.inf); gi = np.unravel_index(np.argmin(d2), d2.shape); k = int(ids[gi]); path = []
    while k >= 0 and k != int(ids[si]): path.append((LA[k // nx], LO[k % nx])); k = pred[k]
    path.append((LA[si[0]], LO[si[1]])); path.reverse(); path = [(float(a), float(b)) for a, b in path]
    simp = rdp(path, 0.0012); simp = [(round(a, 5), round(b, 5)) for a, b in simp]
    simp = [(lat, lon)] + simp if np.hypot((simp[0][0] - lat) * 60, (simp[0][1] - lon) * 60 * kx) > 0.02 else simp          # the dock itself is the first point
    shallow = depth.ravel()[[int(ids[(np.abs(LA - a).argmin(), np.abs(LO - b).argmin())]) for a, b in path]].min()
    if dm.at([lat], [lon])[0] >= deep: print(f'{name}: the dock is in deep water already ({dm.at([lat], [lon])[0]:.0f} m), no channel'); out.append(ent); continue
    ent.update({'width_m': WIDTH_M, 'depth_m': DEPTH_M, 'end_m': deep, 'pts': [[a, b] for a, b in simp]})
    end_brg = (np.degrees(np.arctan2((simp[-1][1] - lon) * kx, simp[-1][0] - lat)) + 360) % 360
    if sea_brg is not None: print(f"   {name}: channel heads {end_brg:.0f}, nearest 50 m water lies {sea_brg:.0f}" + ("   <-- the other way" if abs((end_brg - sea_brg + 180) % 360 - 180) > 70 else ""))
    length = sum(np.hypot((simp[i + 1][0] - simp[i][0]) * 60, (simp[i + 1][1] - simp[i][1]) * 60 * kx) for i in range(len(simp) - 1))
    print(f'{name}: channel {length:.1f} nm, {len(simp)} points, ends at {simp[-1]} (depth {dm.at([simp[-1][0]], [simp[-1][1]])[0]:.0f} m), shallowest on the way {depth.ravel()[[int(ids[(np.abs(LA - a).argmin(), np.abs(LO - b).argmin())]) for a, b in path]].min():.1f} m')
    out.append(ent)
json.dump({'_doc': 'Dredged port channels (tools/dredge_ports.py). Inside width_m of a channel line, and within basin_nm of a dock that has one, the sea floor is at least depth_m.', 'depth_m': DEPTH_M, 'width_m': WIDTH_M, 'basin_nm': BASIN_NM, 'ports': out}, open(os.path.join(D, 'dredge.json'), 'w'), separators=(',', ':'))
print('dredge.json', os.path.getsize(os.path.join(D, 'dredge.json')), 'bytes,', sum(1 for e in out if 'pts' in e), 'channels')
