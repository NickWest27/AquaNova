#!/usr/bin/env python3
"""Compare the NOAA CRM (tools/fetch_crm.py files) with the game grid (depth.bin) and find the steep blocks.
  python3 tools/crm_analyse.py crm1.npy crm2.npy
"""
import sys, json, numpy as np
STEP = 1 / 1200.0                      # CRM cell, degrees (3 arc-seconds)
W, E, S, N = -74.63, -69.0, 37.0, 42.4
def load_crm(p1, p2):
    a = np.load(p1); b = np.load(p2)   # a: 40..42.4, b: 37..40, row 0 = south
    z = np.vstack([b, a[1:]])[::-1]    # row 0 = north (42.4)
    return z
def load_grid():
    ix = json.load(open('data/seafloor/index.json'))['grids'][0]
    d = np.fromfile('data/seafloor/' + ix['file'], '<u2').reshape(ix['ny'], ix['nx']).astype(np.float32) / 10
    d[d == 6553.5] = np.nan
    return d, ix
if __name__ == '__main__':
    z = load_crm(*sys.argv[1:3]); print('crm', z.shape)
    depth = np.where(z < 0, -z, 0)
    gy, gx = np.gradient(depth, STEP * 111000, STEP * 111000 * 0.75)
    slope = np.hypot(gx, gy)
    print('slope pct 50/90/99', np.nanpercentile(slope[z < -5], [50, 90, 99]))
