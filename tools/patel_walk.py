#!/usr/bin/env python3
"""Dr. Patel's walk (owner, 2026-12-01): 8 frames in a row (7 used), art_src/crew/science_walk_raw.png. The sheet came with the transparency
checkerboard painted in (RGB, no alpha), so the background is the light, colourless area reached from the sheet's edges; her black
outline stops the fill, so her white coat stays. Frames are split at the empty columns, scaled so she is as tall as her standing pose,
graded like her other sprites (sprite_art.tone and crisp), and all aligned on one anchor (her body's middle above the hips, so she does
not jitter) with the feet on the bottom edge. Writes tablet/retro/assets/crew/sprites/science_walk_<n>.webp and .png, and prints
[w, h, anchor x] per frame for scene.js (WALK).   python3 tools/patel_walk.py"""
import os, sys, json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import sprite_art as sa
SRC = os.path.join(ROOT, 'art_src', 'crew', 'science_walk_raw.png')
STAND = os.path.join(ROOT, 'art_src', 'crew', 'science_sprites.png')

def cut():
    rgb = np.array(Image.open(SRC).convert('RGB')).astype(int); H, W = rgb.shape[:2]
    light = (rgb.min(-1) > 196) & (rgb.max(-1) - rgb.min(-1) < 14)   # the painted checkerboard: white and pale grey squares
    lab, _ = ndi.label(light)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    # pale grey speckle between the squares (the sheet's soft scaling) that the fill could not reach: light, colourless, touching background
    soft = (rgb.min(-1) > 170) & (rgb.max(-1) - rgb.min(-1) < 20)
    for _ in range(3): bg |= soft & ndi.binary_dilation(bg)
    fig = ~bg
    fig = ndi.binary_opening(fig, iterations=1) | (fig & ndi.binary_erosion(fig, iterations=1))   # single-pixel specks go
    lb, k = ndi.label(fig); sizes = ndi.sum(fig, lb, range(1, k + 1)); fig = np.isin(lb, [i + 1 for i in range(k) if sizes[i] > 400])
    return np.dstack([rgb, np.where(fig, 255, 0)]).astype('uint8')

def main():
    a = cut(); m = a[..., 3] > 0
    cols = m.sum(0) > 2; runs, x = [], 0
    while x < len(cols):
        if cols[x]:
            x0 = x
            while x < len(cols) and cols[x]: x += 1
            runs.append([x0, x])
        x += 1
    runs = [r for r in runs if r[1] - r[0] > 40]
    assert len(runs) == 8, runs
    # the sheet's last frame is a second "feet apart" step straight before the first one: looped, she planted twice (a hitch). Dropped.
    # What is left: 0 heel strike, 1-2 passing, 3 heel strike (other foot), 4-6 passing and reaching: steps of 3 and 4 frames (scene.js times them evenly).
    runs = runs[:7]
    # her height standing (pose 0 on the main sheet), at the main sheet's scale
    st = np.array(Image.open(STAND).getchannel('A'))[:512, :300] > 0; rows = np.nonzero(st.any(1))[0]; stand_h = rows[-1] - rows[0] + 1
    hs = []
    for x0, x1 in runs:
        rows = np.nonzero(m[:, x0:x1].any(1))[0]; hs.append(rows[-1] - rows[0] + 1)
    k = (stand_h * 0.985) / np.median(hs)   # walking she is a touch shorter than standing straight
    frames = []
    for x0, x1 in runs:
        rows = np.nonzero(m[:, x0:x1].any(1))[0]; fr = Image.fromarray(a[rows[0]:rows[-1] + 1, x0:x1])
        fr = fr.resize((max(1, round(fr.width * k)), max(1, round(fr.height * k))), Image.LANCZOS)
        al = np.array(fr.getchannel('A')); fr.putalpha(Image.fromarray(np.where(al > 110, 255, 0).astype('uint8')))
        f = np.array(fr.getchannel('A')) > 0; h = f.shape[0]
        # anchor on her face (the steadiest part of a walk; the chest moved with the coat and arms and made her wobble)
        px = np.array(fr.convert('RGB')).astype(int); R, G, B = px[..., 0], px[..., 1], px[..., 2]
        skin = f & (R > G + 15) & (G > B) & (R > 100); skin[int(h * 0.2):] = False
        ax = float(np.nonzero(skin)[1].mean()) if skin.any() else float(np.nonzero(f[int(h * 0.22):int(h * 0.42)])[1].mean())
        frames.append((fr, ax))
    out = []; d = sa.density('science', stand_h)   # the rooms' density, as her standing poses (sprite_art.density)
    for n, (fr, ax) in enumerate(frames):
        fr = sa.crisp(sa.tone(fr, 'science'))
        bl = sa.blocky(fr, d); bl.save(os.path.join(sa.OUT, f'science_walk_{n}.webp'), lossless=True)
        small = fr.resize((max(1, round(fr.width / 6)), max(1, round(fr.height / 6))), Image.LANCZOS)
        p = sa.snap(small.convert('RGB')); p.putalpha(small.getchannel('A').point(lambda v: 0 if v < 128 else 255)); p = sa.retro_skin(p, small); p.save(os.path.join(sa.OUT, f'science_walk_{n}.png'))
        out.append([bl.width, bl.height, round(ax * bl.width / fr.width)])
    print(json.dumps(out))

if __name__ == '__main__':
    main()
