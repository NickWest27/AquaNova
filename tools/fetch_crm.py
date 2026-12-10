#!/usr/bin/env python3
"""Download a box of the NOAA Coastal Relief Model (3 arc-second, about 90 m) over OPeNDAP to a .npy file (float32, row 0 = south).
  python3 tools/fetch_crm.py --vol 1 --box -74.63,-69.0,40.0,42.4 --out crm1.npy
Host: www.ngdc.noaa.gov (thredds/dodsC/crm/crm_volN.nc). Volumes: 1 = -80..-64 x 40..48, 2 = -85..-68 x 31..40.
"""
import argparse, os, subprocess, sys, struct, time, numpy as np
ap = argparse.ArgumentParser()
ap.add_argument('--vol', type=int, required=True); ap.add_argument('--box', required=True); ap.add_argument('--out', required=True)
ap.add_argument('--rows', type=int, default=240)
a = ap.parse_args()
VOL = {1: (-80., 40., 16., 8.), 2: (-85., 31., 17., 9.)}
x0, y0, wid, hei = VOL[a.vol]
step = 0.0008333333333
nx = int(round(wid / step)) + 1; ny = int(round(hei / step)) + 1
w, e, s, n = map(float, a.box.split(','))
i0 = int(round((w - x0) / step)); i1 = int(round((e - x0) / step))
j0 = int(round((s - y0) / step)); j1 = int(round((n - y0) / step))
out = np.full((j1 - j0 + 1, i1 - i0 + 1), np.nan, np.float32)
for j in range(j0, j1 + 1, a.rows):
    jb = min(j + a.rows - 1, j1)
    url = f'https://www.ngdc.noaa.gov/thredds/dodsC/crm/crm_vol{a.vol}.nc.dods?z.z[{j}:{jb}][{i0}:{i1}]'
    part = f'{a.out}.part{j}.npy'   # finished chunks are kept, so a rerun after a server error (NOAA answers 503 at times) carries on
    if os.path.exists(part): out[j - j0:jb - j0 + 1] = np.load(part); continue
    for tr in range(8):
        if tr: time.sleep(10 * tr)
        r = subprocess.run(['curl', '-sg', '-m', '300', url], capture_output=True)
        d = r.stdout; k = d.find(b'Data:\n')
        if k >= 0:
            k += 6; cnt = struct.unpack('>I', d[k:k + 4])[0]
            arr = np.frombuffer(d[k + 8:k + 8 + 4 * cnt], '>f4').astype(np.float32)
            if arr.size == (jb - j + 1) * (i1 - i0 + 1): break
        print('retry', j, tr, len(d), file=sys.stderr)
    else: sys.exit('failed at row %d' % j)
    out[j - j0:jb - j0 + 1] = arr.reshape(jb - j + 1, -1); np.save(part[:-4], out[j - j0:jb - j0 + 1])
    print('rows', j, jb, file=sys.stderr, flush=True)
np.save(a.out, out)
for f in [f'{a.out}.part{j}.npy' for j in range(j0, j1 + 1, a.rows)]: os.path.exists(f) and os.remove(f)
print(out.shape, np.nanmin(out), np.nanmax(out))
