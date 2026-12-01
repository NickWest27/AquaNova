#!/usr/bin/env python3
"""The bridge's overhead light bars, in red (owner, 2026-12-01: "during general alarm ensure most overhead light bars are red").
Finds the warm white-yellow light bars in the top part of the bridge picture and writes a copy of just those pixels, recoloured red
(keeping their brightness), on transparency: bridge_alarm_original.png for the smooth picture and bridge_alarm.png for the 320x240 one.
scene.js lays it over the bridge while the general alarm is on.   python3 tools/alarm_lights.py"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'tablet', 'retro', 'assets')

def red(src, out, grow):
    im = Image.open(os.path.join(A, src)).convert('RGBA'); a = np.array(im).astype(int); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = (r > 170) & (r - b > 70) & (g > 90) & (a[..., 3] > 0)   # the warm light bars (white-yellow cores, orange edges)
    m[int(a.shape[0] * 0.45):] = False                          # overhead only: not the desk lamps and buttons
    lab, n = ndi.label(ndi.binary_closing(m, iterations=1))
    keep = np.zeros_like(m)
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        if (lab[sl] == i).sum() >= (40 if grow else 4): keep[sl] |= lab[sl] == i   # bars, not specks
    if grow: keep = ndi.binary_dilation(keep, iterations=1)
    L = a[..., :3].max(-1)
    o = np.zeros_like(a); o[..., 0] = np.clip(L * 1.0 + 20, 0, 255); o[..., 1] = (L * 0.16).astype(int); o[..., 2] = (L * 0.14).astype(int); o[..., 3] = np.where(keep, 255, 0)
    Image.fromarray(o.astype('uint8'), 'RGBA').save(os.path.join(A, out)); print(out, int(keep.sum()), 'px')

if __name__ == '__main__':
    red('bridge_original.png', 'bridge_alarm_original.png', True)
    red('bridge.png', 'bridge_alarm.png', False)
