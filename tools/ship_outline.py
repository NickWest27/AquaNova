#!/usr/bin/env python3
"""Trace the Aqua Nova's top view (art_src/ship/aqua_nova_blueprint.jpg) into a polygon for the map icon.  python3 tools/ship_outline.py
Prints a JS array of [x, y] with the nose up, the ship's length = 2 and her centre at 0,0 (x to starboard), for tablet/js/craftIcons.js."""
import os, numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skimage import measure
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
a = np.array(Image.open(os.path.join(R, "art_src/ship/aqua_nova_blueprint.jpg")).convert("RGB")).astype(int)
m = np.zeros(a.shape[:2], bool); m[48:358, 50:1012] = (a[48:358, 50:1012, 2] > 150) & (a[48:358, 50:1012, 0] > 100)
m = ndi.binary_closing(m, iterations=3); m = ndi.binary_fill_holes(m)
lab, n = ndi.label(m); big = np.argmax(ndi.sum(m, lab, range(1, n + 1))) + 1; m = lab == big
c = max(measure.find_contours(m.astype(float), 0.5), key=len)            # (row, col)
c = measure.approximate_polygon(c, tolerance=2.2)[:-1]
ys, xs = c[:, 0], c[:, 1]; x0, x1 = xs.min(), xs.max(); cy = (ys.min() + ys.max()) / 2; L = x1 - x0; xc = (x0 + x1) / 2
pts = [((y - cy) / L * 2, -(x - xc) / L * 2) for y, x in zip(ys, xs)]        # nose (largest x) goes up (negative y)
print(len(pts), "points; width", round(max(p[0] for p in pts) - min(p[0] for p in pts), 3), "for length 2")
print("const HULL = [" + ", ".join(f"[{p[0]:.3f}, {p[1]:.3f}]" for p in pts) + "];")
