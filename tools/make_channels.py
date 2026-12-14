#!/usr/bin/env python3
"""Charted channels with buoys (owner 2026-12-14: "chart the channels for entry and exit from the docks, red and green buoys, just until deeper water").
  python3 tools/make_channels.py          (after dredge_ports.py)  -> data/channels.json
Takes the dredged centre line of every port (data/seafloor/dredge.json: dock out to the first point with 20 m or more of natural water) and puts a pair of buoys across it about every
0.25 nm (every 0.12 nm in the first half mile from the dock and at bends): one buoy HALF_M metres to each side of the line, moved towards the line until it floats
in water at least 3 m deep (so a buoy never sits on land), never nearer than 35 m.
Lateral system: IALA B (red on the RIGHT, starboard, when returning from sea) for the United States and Bermuda; IALA A (red on the LEFT, port, when returning from sea) for the
Azores and Madeira, which are in IALA region A (Europe, Africa). Buoys are numbered from the sea: green odd (G1, G3 ...), red even (R2, R4 ...).
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from coastmask import CoastMask
from depthmodel import Depth, ROOT, D
HALF_M, MIN_HALF_M, STEP_NM, NEAR_NM, NEAR_STEP_NM, BEND_DEG, MIN_WATER = 120.0, 35.0, 0.25, 0.5, 0.12, 25.0, 3.0
PORTS = {'Woods Hole': ('woodshole', 'WH', 'B'), 'Boston': ('boston', 'BOS', 'B'), 'New York': ('newyork', 'NYC', 'B'), 'Newport': ('newport', 'NPT', 'B'), 'Bermuda': ('bermuda', 'BDA', 'B'),
         'Horta': ('horta', 'HRT', 'A'), 'Ponta Delgada': ('pontadelgada', 'PDL', 'A'), 'Funchal': ('funchal', 'FNC', 'A')}
dj = json.load(open(os.path.join(D, 'dredge.json'))); cm = CoastMask(); dm = Depth(); out = []
for port in dj['ports']:
    if not port.get('pts'): continue
    key = next((v for k, v in PORTS.items() if k in port['name']), None)
    if key is None: print('no code for', port['name']); continue
    pid, code, region = key; line = [tuple(p) for p in port['pts']]          # dock first, sea last
    lat0 = np.mean([p[0] for p in line]); kx = np.cos(np.radians(lat0)); M = 1852.0
    xy = np.array([((lo - line[0][1]) * 60 * kx * M, (la - line[0][0]) * 60 * M) for la, lo in line])   # metres east, north of the dock
    seg = np.diff(xy, axis=0); L = np.hypot(seg[:, 0], seg[:, 1]); cum = np.concatenate([[0], np.cumsum(L)]); total = cum[-1]
    tang = seg / L[:, None]
    def at(s):   # point and outbound tangent at distance s (m) from the dock
        i = min(np.searchsorted(cum, s, side='right') - 1, len(L) - 1); f = (s - cum[i]) / L[i]; return xy[i] + seg[i] * f, tang[i]
    # stations from the dock outwards: every NEAR_STEP near the dock, STEP further out, plus a station at each bend
    st = []; s = NEAR_STEP_NM * M
    while s < total - 0.05 * M: st.append(s); s += (NEAR_STEP_NM if s < NEAR_NM * M else STEP_NM) * M
    for i in range(1, len(tang)):
        turn = np.degrees(np.arccos(np.clip(tang[i - 1] @ tang[i], -1, 1)))
        if turn > BEND_DEG: st += [cum[i] - 0.12 * M, cum[i] + 0.12 * M]
    st.append(total)                                                              # the sea end: the outermost pair
    st = sorted(x for x in st if 0 < x <= total); st = [x for i, x in enumerate(st) if i == 0 or x - st[i - 1] > 0.05 * M]
    def sgn(p):   # the sign tablet/js/channels.js crossTrack gives: > 0 right of the inbound direction (the nearest segment decides, so a buoy on the inside of a bend can read wrong)
        best = None
        for i in range(len(L)):
            a_, d_ = xy[i], seg[i]; t = np.clip(((p - a_) @ d_) / (d_ @ d_), 0, 1); q = a_ + d_ * t; dist = np.hypot(*(p - q))
            if best is None or dist < best[0]: best = (dist, (p[0] - q[0]) * -d_[1] + (p[1] - q[1]) * d_[0])
        return best[1]
    def tolatlon(p): return (line[0][0] + p[1] / M / 60, line[0][1] + p[0] / M / 60 / kx)
    def water(p, extra=0.0):
        la, lo = tolatlon(p); return (not cm.land(lo, la)) and dm.at([la], [lo])[0] >= MIN_WATER
    buoys = []; n = 0
    for s in reversed(st):                                                         # from the sea inwards, numbering green 1, 3, ... red 2, 4, ...
        c, t = at(s - 1e-6 if s >= total else s); tn = np.array([-t[1], t[0]])   # tn: 90 degrees left of the outbound direction
        # returning from sea we sail the other way: our right is the outbound direction's left
        right = tn; left = -tn; pair = {}
        for sd, vec in (('starboard', right), ('port', left)):
            h = HALF_M
            want = 1 if sd == 'starboard' else -1
            while h >= MIN_HALF_M and not (water(c + vec * h) and sgn(c + vec * h) * want > 0): h -= 15
            if h < MIN_HALF_M: break
            pair[sd] = c + vec * h
        if len(pair) < 2: continue                                                 # a pair needs both sides in water
        n += 1; red_side = 'starboard' if region == 'B' else 'port'
        for side in ('port', 'starboard'):
            colour = 'red' if side == red_side else 'green'; num = 2 * n if colour == 'red' else 2 * n - 1
            la, lo = tolatlon(pair[side]); buoys.append({'id': f'{code}-{colour[0].upper()}{num}', 'c': colour, 'side': side, 'lat': round(la, 5), 'lon': round(lo, 5), 'pair': n, 'at_m': int(round(s))})
    out.append({'id': pid, 'code': code, 'name': port['name'], 'region': 'IALA ' + region, 'lateral': 'red to starboard (right) when returning from sea' if region == 'B' else 'red to port (left) when returning from sea', 'dock': port['dock'], 'half_width_m': HALF_M, 'depth_m': port['depth_m'], 'end_m': port.get('end_m', 20.0), 'length_nm': round(total / M, 2), 'line': [[a, b] for a, b in line], 'buoys': buoys})
    print(f"{port['name']}: {n} pairs over {total / M:.1f} nm (IALA {region}), {len(buoys)} buoys")
json.dump({'_doc': 'Charted channels for the ports (tools/make_channels.py). line: the centre line from the dock out to 20 m or more of natural water. buoys: red and green pairs across it. Lateral system: IALA B (red on the right/starboard returning from sea) for the US and Bermuda, IALA A (red on the left/port returning) for the Azores and Madeira. Buoy numbers rise from the sea: green odd, red even. at_m: metres from the dock along the line.',
           'lateral': {'B': 'red to starboard returning from sea', 'A': 'red to port returning from sea'}, 'channels': out}, open(os.path.join(ROOT, 'data', 'channels.json'), 'w'), separators=(',', ':'))
print('data/channels.json', os.path.getsize(os.path.join(ROOT, 'data', 'channels.json')), 'bytes')
