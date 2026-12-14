#!/usr/bin/env python3
"""The new bridge frame (owner, 2026-12-14): art_src/bridge2/bridge_frame_v2_original.png (1448 x 1086, 4:3) -> real transparent openings.
  tablet/retro/assets/bridge2_original.webp  1448 x 1086 (smooth; alpha; the picture is NOT resampled: the stage scales it by 1920 / 1448)
  tablet/retro/assets/bridge2.png            320 x 240 Retro: the whole picture resampled once (1448 / 320 = 1086 / 240 = 4.525, the same both ways),
                                             snapped to the 64-colour palette, holes cut on the 320 x 240 grid (a pixel is a hole when its centre lies inside the opening)
Openings: the three flat-magenta ones are keyed from the picture itself (exact); the four dim screens are polygons measured on the picture (OPENINGS).
Not wired into the game (the old bridge stays untouched).   python3 tools/cut_bridge2.py   (prints the opening table)"""
import os, sys, json
import numpy as np, cv2
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import crew_art
ROOT = crew_art.ROOT; SRC = os.path.join(ROOT, 'art_src', 'bridge2', 'bridge_frame_v2_original.png'); OUT = os.path.join(ROOT, 'tablet', 'retro', 'assets')
INSET = 2   # picture px: the polygons of the dim screens are the glass, cut 2 px inside it so the frame's own edge stays
# polygons in picture pixels (1448 x 1086), measured on the picture, avoiding the crew who stand in front of the glass
POLYS = {
    'NICOLE_SCREEN': [(240, 546), (372, 546), (372, 641), (290, 641), (266, 624), (252, 606), (240, 600)],     # Nicole's console screen (her head, shoulder and headset mic stand in front of its left edge)
    'ALEX_SCREEN':   [(1078, 545), (1192, 545), (1192, 596), (1172, 618), (1156, 641), (1078, 641)],            # Alex's console screen (his headset mic and shoulder stand in front of its right edge)
    'LEFT_MINI':     [(185, 830), (369, 823), (322, 926), (134, 925)],                                           # the dark panel on the left wing of the Captain's console
    'RIGHT_MINI':    [(1080, 824), (1260, 833), (1316, 928), (1124, 925)],                                       # the dark panel on the right wing
}
def keyed(a):
    m = ((a[..., 0] > 200) & (a[..., 2] > 200) & (a[..., 1] < 110)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, connectivity=4)
    out = {}
    for i in range(1, n):
        x, y, w, h, area = st[i]
        if area < 5000: continue
        comp = (lab == i).astype(np.uint8); out[(x, y, w, h)] = comp
    return out
def name_of(box):
    x, y, w, h = box
    return 'NOTIFICATION' if y < 100 else 'MAIN' if y < 200 else 'CAPTAIN_SCREEN'
def poly_mask(size, poly, inset=0):
    cx = sum(p[0] for p in poly) / len(poly); cy = sum(p[1] for p in poly) / len(poly); xs = [p[0] for p in poly]; ys = [p[1] for p in poly]
    k = 1 - inset / max(1, min(max(xs) - min(xs), max(ys) - min(ys)) / 2)
    m = Image.new('L', size, 0); ImageDraw.Draw(m).polygon([(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in poly], fill=255); return np.array(m) > 127
def main():
    im = Image.open(SRC).convert('RGB'); a = np.array(im).astype(int); W, H = im.size
    holes = {}; info = {}
    for box, comp in keyed(a).items():
        nm = name_of(box); comp = cv2.dilate(comp, np.ones((3, 3), np.uint8)); holes[nm] = comp > 0
        cs, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE); c = max(cs, key=cv2.contourArea)
        q = cv2.approxPolyDP(c, 0.02 * cv2.arcLength(c, True), True).reshape(-1, 2).tolist(); info[nm] = ('key', box, q)
    for nm, poly in POLYS.items(): holes[nm] = poly_mask((W, H), poly, INSET); info[nm] = ('poly', None, poly)
    allm = np.zeros((H, W), bool)
    for m in holes.values(): allm |= m
    # Original: the picture with the openings transparent
    rgba = np.dstack([np.array(im), np.where(allm, 0, 255).astype(np.uint8)]); Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, 'bridge2_original.webp'), quality=92, method=6)
    # Retro: fill the holes with the dark panel colour first (no magenta bleeds into the neighbours), resample once, snap, then cut on the 320 x 240 grid
    fill = np.array(im).copy(); fill[allm] = (11, 16, 32)
    small = crew_art.snap(Image.fromarray(fill).resize((320, 240), Image.LANCZOS))
    cut = np.zeros((240, 320), bool); sc = 320 / W
    for m in holes.values():
        f = cv2.resize(m.astype(np.float32), (320, 240), interpolation=cv2.INTER_AREA); cut |= f > 0.5
    r = np.dstack([np.array(small), np.where(cut, 0, 255).astype(np.uint8)]); Image.fromarray(r, 'RGBA').save(os.path.join(OUT, 'bridge2.png'))
    S = 320 / W
    print(f'{"opening":15} {"x,y,w x h (picture px)":28} {"art px (320 x 240)":26} aspect')
    for nm in ['MAIN', 'NOTIFICATION', 'CAPTAIN_SCREEN', 'NICOLE_SCREEN', 'ALEX_SCREEN', 'LEFT_MINI', 'RIGHT_MINI']:
        ys, xs = np.nonzero(holes[nm]); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        ya, xa = np.nonzero(cv2.resize(holes[nm].astype(np.float32), (320, 240), interpolation=cv2.INTER_AREA) > 0.5)
        print(f'{nm:15} {x0},{y0}, {x1 - x0} x {y1 - y0}'.ljust(45) + f'{xa.min()},{ya.min()}, {xa.max() + 1 - xa.min()} x {ya.max() + 1 - ya.min()}'.ljust(26) + f' {(x1 - x0) / (y1 - y0):.2f}:1   {info[nm][0]} {info[nm][2] if nm in ("CAPTAIN_SCREEN",) else ""}')
if __name__ == '__main__':
    main()
