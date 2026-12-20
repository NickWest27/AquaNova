#!/usr/bin/env python3
"""Scan the fine layer (.dem) for the B-096 fault: a node that reads land/shallow inside deep water, or a step between neighbouring nodes (about 185 m apart) that is steeper than any real slope.
usage: python3 tools/dem_scan.py [seafloor_dir]   exit 1 if any fault is found; lists the places (block centre lat/lon)."""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import depthmodel
if len(sys.argv) > 1: depthmodel.D = os.path.abspath(sys.argv[1])
dm = depthmodel.Depth(); W, _, _, N = dm.idx['bounds']; T = dm.T; bad = []
for key, v in dm.dem.items():
    by, bx = divmod(key, 65536); lo = W + (bx + np.arange(dm.n) * (1 / (dm.n - 1))) * dm.blk; la = N - (by + np.arange(dm.n) * (1 / (dm.n - 1))) * dm.blk
    LO, LA = np.meshgrid(lo, la); g = dm.grid(LA, LO)
    zero = (v < 5) & (g > 100)
    step = max(np.abs(np.diff(v, axis=0)).max(), np.abs(np.diff(v, axis=1)).max()); big = step > 300 and not (v < 1).any()
    if zero.any() or big: bad.append((float(la.mean()), float(lo.mean()), int(zero.sum()), float(step), float(g.max())))
print(f'{len(dm.dem)} fine blocks scanned, {len(bad)} with a fault')
for b in sorted(bad): print('  lat %.3f lon %.3f  deep-zero nodes %d  biggest step %.0f m  grid max %.0f m' % b)
sys.exit(1 if bad else 0)
