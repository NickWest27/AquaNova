#!/usr/bin/env python3
"""Cut real transparent openings in the room frames where a live screen or a window sits (owner, 2026-12-13), so the view sits BEHIND the frame
(scene.js puts the elements marked `under` before the picture). The bridge frame was cut by hand long ago (its holes are in bridge*.png).
Holes are in stage pixels (1920 x 1440, the same numbers as scene.js), a little smaller than the glass (HOLE_INSET) so the picture's own edge stays.
Original (smooth): <room>_original.jpg becomes <room>_original.webp (smaller than a PNG, keeps alpha) with soft hole edges (the jpg moves to art_src/rooms/uncut/).
Retro (320 x 240): <room>.png gets hard-edged holes (the uncut copy is art_src/rooms/uncut/<room>.png). Colours are not touched (palette rules hold).
Run after even_palette.py (it writes the uncut jpgs again): python3 tools/even_palette.py && python3 tools/cut_windows.py [room ...]"""
import os, sys, shutil
import numpy as np
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'tablet', 'retro', 'assets'); UNCUT = os.path.join(ROOT, 'art_src', 'rooms', 'uncut')
HOLE_INSET = 2   # stage px
rect = lambda x, y, w, h: [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
HOLES = {   # room: [polygons in stage px]; copied from the live elements in scene.js
    'quarters': [rect(872, 515, 651, 245)],                                                      # the wall screen
    'walkway': [rect(853, 414, 216, 56), [(251, 70), (448, 201), (448, 314), (251, 182)], [(463, 226), (566, 288), (566, 389), (463, 329)], [(1472, 201), (1669, 70), (1669, 182), (1472, 314)]],   # BRIDGE, SCIENCE, MEDICAL, QUARTERS signs
    'walkway2': [rect(600, 432, 163, 44), [(1721, 329), (1866, 267), (1869, 344), (1723, 385)], [(1473, 558), (1566, 540), (1566, 654), (1473, 654)]],   # LAUNCH BAY sign, ENGINEERING sign, the ship map screen
    'science': [[(756, 326), (1073, 326), (1073, 384), (756, 384)], [(1200, 514), (1335, 514), (1335, 627), (1202, 627)], [(1697, 715), (1778, 719), (1778, 830), (1697, 811)], [(0, 371), (165, 358), (165, 691), (0, 700)], [(585, 672), (698, 672), (699, 749), (598, 758)]],
    'medbay': [[(0, 151), (420, 294), (458, 358), (450, 671), (0, 735)]],                          # the window (the outside view, marine snow)
    'launchbay': [[(105, 696), (338, 686), (390, 808), (150, 846)], [(1125, 625), (1161, 629), (1161, 700), (1125, 702)], rect(784, 408, 347, 71)],   # console screen, airlock gauge, the LAUNCH BAY 2 sign
    'engineering': [[(473, 877), (803, 858), (829, 997), (478, 1045)], [(362, 890), (444, 885), (465, 1050), (398, 1067)], [(829, 843), (887, 841), (919, 988), (849, 994)]],
}
def shrink(poly, d=HOLE_INSET):
    cx = sum(p[0] for p in poly) / len(poly); cy = sum(p[1] for p in poly) / len(poly)
    xs = [p[0] for p in poly]; ys = [p[1] for p in poly]; half = max(1.0, min(max(xs) - min(xs), max(ys) - min(ys)) / 2)
    k = max(0.5, 1 - d / half); return [(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in poly]
def mask(size, polys, ss):
    W, H = size; m = Image.new('L', (W * ss, H * ss), 0); g = ImageDraw.Draw(m)
    for p in polys: g.polygon([(x * W / 1920 * ss, y * H / 1440 * ss) for x, y in shrink(p)], fill=255)
    return m.resize((W, H), Image.LANCZOS) if ss > 1 else m
def alpha_of(im):
    return np.array(im.convert('RGBA'))[..., 3]
def cut(room):
    os.makedirs(UNCUT, exist_ok=True)
    jpg, png = os.path.join(OUT, f'{room}_original.jpg'), os.path.join(OUT, f'{room}.png')
    uj, up = os.path.join(UNCUT, f'{room}_original.jpg'), os.path.join(UNCUT, f'{room}.png')
    if os.path.exists(jpg): shutil.move(jpg, uj)                                      # a fresh uncut original from even_palette.py
    if not os.path.exists(up) or (os.path.exists(png) and (alpha_of(Image.open(png)) == 255).all()): shutil.copy(png, up)   # a fresh uncut Retro copy
    big = Image.open(uj).convert('RGB'); m = mask(big.size, HOLES[room], 4)
    out = big.convert('RGBA'); out.putalpha(m.point(lambda v: 255 - v)); out.save(os.path.join(OUT, f'{room}_original.webp'), quality=92, method=6)
    small = Image.open(up).convert('RGB'); m = mask(small.size, HOLES[room], 1).point(lambda v: 0 if v > 127 else 255)
    r = small.convert('RGBA'); r.putalpha(m); r.save(png)
    print('cut', room, len(HOLES[room]), 'opening(s)')
if __name__ == '__main__':
    for room in sys.argv[1:] or HOLES: cut(room)
