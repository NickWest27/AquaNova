#!/usr/bin/env python3
"""Download a box of the EMODnet Bathymetry digital terrain model (1/16 arc-minute, about 115 m) from its WCS to a .npy (float32, metres, up is positive, row 0 = north).
  python3 tools/fetch_emodnet.py --box=-17.35,-16.1,32.3,33.3 --out madeira.npy
Host: ows.emodnet-bathymetry.eu (coverage emodnet__mean). Asks in 1 degree pieces. Writes <out> and prints W, N and the cell size.
Needs: pillow, numpy.
"""
import argparse, io, subprocess, sys, numpy as np
from PIL import Image
ap = argparse.ArgumentParser(); ap.add_argument('--box', required=True, help='W,E,S,N'); ap.add_argument('--out', required=True)
a = ap.parse_args(); W, E, S, N = map(float, a.box.split(','))
STEP = 1 / 960.0
nx = int(round((E - W) / STEP)); ny = int(round((N - S) / STEP)); out = np.full((ny, nx), np.nan, np.float32)
PIECE = 1.0
y0 = N
while y0 > S + 1e-9:
    y1 = max(S, y0 - PIECE); x0 = W
    while x0 < E - 1e-9:
        x1 = min(E, x0 + PIECE)
        for tr in range(4):
            r = subprocess.run(['curl', '-s', '-m', '300', '-G', 'https://ows.emodnet-bathymetry.eu/wcs', '--data-urlencode', 'service=WCS', '--data-urlencode', 'version=2.0.1', '--data-urlencode', 'request=GetCoverage',
                                '--data-urlencode', 'coverageId=emodnet__mean', '--data-urlencode', 'format=image/tiff', '--data-urlencode', f'subset=Lat({y1:.6f},{y0:.6f})', '--data-urlencode', f'subset=Long({x0:.6f},{x1:.6f})'], capture_output=True)
            try: im = np.array(Image.open(io.BytesIO(r.stdout)), np.float32); break
            except Exception: print('retry', y0, x0, tr, len(r.stdout), file=sys.stderr)
        else: sys.exit('failed')
        r0 = int(round((N - y0) / STEP)); c0 = int(round((x0 - W) / STEP)); h = min(im.shape[0], ny - r0); w = min(im.shape[1], nx - c0)
        out[r0:r0 + h, c0:c0 + w] = im[:h, :w]; print('piece', y0, x0, im.shape, file=sys.stderr, flush=True)
        x0 = x1
    y0 = y1
np.save(a.out, out); print(f'W {W} N {N} step {STEP} shape {out.shape} min {np.nanmin(out):.0f} max {np.nanmax(out):.0f} nan {np.isnan(out).mean():.3f}')
