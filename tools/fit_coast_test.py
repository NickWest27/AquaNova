#!/usr/bin/env python3
"""The depth grids and contours fit the drawn coast (tools/fit_to_coast.py).  python3 tools/fit_coast_test.py"""
import os, sys, json, glob
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from coastmask import CoastMask, decode, D
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
idx = json.load(open(os.path.join(D, 'index.json'))); cm = CoastMask(idx)
for g in idx['grids']:
    a = np.fromfile(os.path.join(D, g['file']), '<u2').reshape(g['ny'], g['nx']); gW, gS, gE, gN = g['bounds']
    LON, LAT = np.meshgrid(gW + np.arange(g['nx']) * g['cell'], gN - np.arange(g['ny']) * g['cell']); land = cm.land(LON, LAT); known = a != 65535
    bad_land = (land & known & (a != 0)).sum(); bad_water = (~land & known & (a < 30)).sum()
    check(f"{g['file']}: land nodes are 0", bad_land == 0, bad_land)
    check(f"{g['file']}: water nodes are 3 m or more", bad_water == 0, bad_water)
# contours stay on the water side
over = 0; n = 0
for f in sorted(glob.glob(os.path.join(D, 'fine', '*.json')))[::4]:
    doc = json.load(open(f))
    for lv in doc['levels']:
        for p in lv['p']:
            pts = decode(p, doc['q']); n += len(pts); over += int(cm.land(pts[:, 0], pts[:, 1]).sum())
check("contour points are not on land (under 0.1 %: rounding to 1e-4 degree moves a few across)", over < 0.001 * n, f"{over} of {n}")
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
