#!/usr/bin/env python3
"""Pixel hull pictures for the engineering computer, from the owner's blueprint (art_src/ship/aqua_nova_blueprint.jpg).
Top view and side view, bow to the right, as masks: 1 = hull. Written as JSON run lists to tablet/assets/eng/hull.json so the page
draws them in palette colours on its 320x240 canvas (and can tint them).   python3 tools/make_eng_hull.py [--show]
Sizes: top view 300 px long, side view 300 px long (same scale along the hull, so the frames line up)."""
import os, sys, json
import numpy as np
from PIL import Image
from collections import deque
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(R, "art_src/ship/aqua_nova_blueprint.jpg")
OUT = os.path.join(R, "tablet/assets/eng/hull.json")
L = 300   # hull length in art pixels

def fill(a, seed):
    """the 8-connected region of True pixels in a that holds seed (x, y)"""
    out = np.zeros_like(a, dtype=bool); h, w = a.shape; q = deque([seed]); out[seed[1], seed[0]] = True
    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1), (x + 1, y + 1), (x - 1, y - 1), (x + 1, y - 1), (x - 1, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and a[ny, nx] and not out[ny, nx]: out[ny, nx] = True; q.append((nx, ny))
    return out

def mask(box, seed):
    im = np.array(Image.open(SRC).convert("RGB")).astype(float)
    x0, y0, x1, y1 = box
    sub = im[y0:y1, x0:x1].mean(2) > 85
    m = fill(sub, (seed[0] - x0, seed[1] - y0))                  # only the hull blob (no grid lines, no titles)
    m = ~fill(~np.pad(m, 1), (0, 0))[1:-1, 1:-1]                 # fill holes (dark panel lines inside the hull)
    ys, xs = np.where(m)
    return m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]

def shrink(m, scale):
    h, w = m.shape
    W, H = round(w * scale), max(1, round(h * scale))
    im = Image.fromarray((m * 255).astype(np.uint8)).resize((W, H), Image.BOX)
    return (np.array(im) >= 128).astype(np.uint8)

def tidy(m):
    """close one-pixel gaps and drop lone pixels (the blueprint's panel lines leave specks at this size)"""
    for _ in range(2):
        p = np.pad(m, 1); n = p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]
        h = (p[1:-1, :-2] & p[1:-1, 2:]) | (p[:-2, 1:-1] & p[2:, 1:-1])
        m = np.where(m == 0, ((n >= 3) | h).astype(np.uint8), (n >= 1).astype(np.uint8))
    return m

def smooth_profile(m, k=7, z=1):
    """side view: one solid run per column between a median-smoothed top and bottom (shading on the belly leaves notches);
    the tail fins (first 35 columns) keep their shape"""
    h, w = m.shape; top = np.full(w, -1); bot = np.full(w, -1)
    for x in range(w):
        ys = np.where(m[:, x])[0]
        if len(ys): top[x], bot[x] = ys.min(), ys.max()
    out = m.copy()
    T0 = 35 * z
    for x in range(T0, w):
        if top[x] < 0: continue
        lo, hi = max(T0, x - k // 2), min(w, x + k // 2 + 1)
        t = int(np.median([v for v in top[lo:hi] if v >= 0])); b = int(np.median([v for v in bot[lo:hi] if v >= 0]))
        top[x], bot[x] = t, b
    # the belly just forward of the engines (x 196-260): fill dips narrower than the window, so the lower hull runs smooth from the
    # engine intakes forward (owner, 2026-12-06: a notch showed there). The engines' nacelle is added on top by the page.
    b2 = bot.copy()
    for x in range(196 * z, min(w, 260 * z)):
        lo, hi = bot[max(T0, x - 24 * z):x], bot[x + 1:x + 25 * z]
        if len(lo) and len(hi): b2[x] = max(bot[x], min(lo.max(), hi.max()))
    for x in range(T0, w):
        if top[x] < 0: continue
        out[:, x] = 0; out[top[x]:b2[x] + 1, x] = 1
    return out

def runs(m):   # per row: [x, len, x, len, ...]
    out = []
    for row in m:
        r, x = [], 0
        while x < len(row):
            if row[x]:
                s = x
                while x < len(row) and row[x]: x += 1
                r += [s, x - s]
            else: x += 1
        out.append(r)
    return out

top = mask((40, 40, 1040, 372), (700, 205))
side = mask((40, 395, 1040, 525), (700, 452))
st = L / top.shape[1]; ss = L / side.shape[1]
T, S = tidy(shrink(top, st)), smooth_profile(tidy(shrink(side, ss)))
data = {"note": "made by tools/make_eng_hull.py from the owner's blueprint; bow to the right", "top": {"w": T.shape[1], "h": T.shape[0], "runs": runs(T)}, "side": {"w": S.shape[1], "h": S.shape[0], "runs": runs(S)}}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(data, open(OUT, "w"), separators=(",", ":"))
print("top", T.shape[::-1], "side", S.shape[::-1], "->", os.path.relpath(OUT, R))
# HD (owner, 2026-12-08): the same views at 6 times the size, for the HD consoles (1920 x 1440). Traced at the blueprint's own size, resized
# smoothly to exactly 6 x the pixel masks (so rooms and parts placed on the pixel hull line up) and cut at half, so the outline is a clean curve.
Z = 6
def hd(m, shape):
    from PIL import ImageFilter
    im = Image.fromarray((m * 255).astype(np.uint8)).resize((shape[1] * Z, shape[0] * Z), Image.BICUBIC)
    im = im.point(lambda v: 255 if v >= 128 else 0).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))   # close the panel-line cracks
    return (np.array(im) >= 128).astype(np.uint8)
TH, SH = hd(top, T.shape), smooth_profile(hd(side, S.shape), k=7 * Z, z=Z)
OUT_HD = OUT.replace("hull.json", "hull_hd.json")
json.dump({"note": "made by tools/make_eng_hull.py: the HD hull, 6 x hull.json", "top": {"w": TH.shape[1], "h": TH.shape[0], "runs": runs(TH)}, "side": {"w": SH.shape[1], "h": SH.shape[0], "runs": runs(SH)}}, open(OUT_HD, "w"), separators=(",", ":"))
print("HD top", TH.shape[::-1], "side", SH.shape[::-1], "->", os.path.relpath(OUT_HD, R))
if "--show" in sys.argv:
    for M in (T, S):
        for row in M: print("".join("#" if v else "." for v in row))
        print()
