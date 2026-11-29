#!/usr/bin/env python3
"""NOT IN USE (owner, 2026-11-29: the result was badly placed and off-style; the owner will draw the patches and epaulettes). Do not run.
The bridge crew in the bridge picture get the uniform patch and epaulettes (owner, 2026-11-29: Marcus, Nicole and Alex had neither).
Source: art_src/rooms/bridge_prepatch.png (the game's bridge_original.png before this; made on the first run).
Writes tablet/retro/assets/bridge_original.png and the Retro copy bridge.png. Run it again after tools/even_palette.py.
python3 tools/bridge_patch.py"""
import os, sys, shutil
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from even_palette import snap
OUT = os.path.join(ROOT, 'tablet', 'retro', 'assets'); PRE = os.path.join(ROOT, 'art_src', 'rooms', 'bridge_prepatch.png')
PATCH = os.path.join(ROOT, 'art_src', 'crew', 'uniform_patch.png')
# in bridge_original.png pixels (1024 x 765): patch centre x, y, width, height; epaulette x, y, length, angle (degrees)
PATCHES = [(112, 412, 13, 14), (470, 466, 8, 12), (574, 466, 8, 12), (982, 418, 12, 14)]
EPAULETTES = [(106, 393, 16, -22, False), (486, 452, 15, -14, True), (558, 452, 15, 14, False), (967, 390, 16, 25, False)]   # flip: the gold stripes at the left end (the outer end of a left shoulder)

def patch_img(w, h):
    p = Image.open(PATCH).convert('RGBA'); P = p.size[0]
    m = Image.new('L', p.size, 0); ImageDraw.Draw(m).ellipse((P * 0.03, P * 0.03, P * 0.97, P * 0.97), fill=255); p.putalpha(m)
    small = Image.new('RGBA', (w, h), (0, 0, 0, 0)); ImageDraw.Draw(small).ellipse((0, 0, w - 1, h - 1), fill=(11, 15, 26, 255))
    inner = p.resize((w - 2, h - 2), Image.LANCZOS)
    q = inner.convert('RGB').quantize(colors=4, method=Image.MEDIANCUT, dither=Image.NONE).convert('RGB'); q.putalpha(inner.getchannel('A').point(lambda v: 255 if v > 110 else 0))
    small.alpha_composite(q, (1, 1)); return small

def epaulette(length, angle, flip=False):
    e = Image.new('RGBA', (length + 2, 6), (0, 0, 0, 0)); d = ImageDraw.Draw(e)
    d.rectangle((0, 0, length + 1, 5), fill=(11, 15, 26, 255)); d.rectangle((1, 1, length, 4), fill=(130, 155, 179, 255))   # dark edge, pale blue board
    for x in (length - 5, length - 2): d.line((x, 1, x, 4), fill=(255, 184, 56, 255))   # two gold stripes at the outer end
    if flip: e = e.transpose(Image.FLIP_LEFT_RIGHT)
    return e.rotate(-angle, resample=Image.NEAREST, expand=True)

def main():
    if not os.path.exists(PRE): shutil.copy(os.path.join(OUT, 'bridge_original.png'), PRE)
    im = Image.open(PRE).convert('RGBA'); alpha = im.getchannel('A')
    for x, y, l, a, f in EPAULETTES:
        e = epaulette(l, a, f); im.alpha_composite(e, (round(x - e.width / 2), round(y - e.height / 2)))
    for x, y, w, h in PATCHES:
        p = patch_img(w, h); im.alpha_composite(p, (round(x - w / 2), round(y - h / 2)))
    im.putalpha(alpha)   # the screen holes stay as they were
    im.save(os.path.join(OUT, 'bridge_original.png'), optimize=True)
    snap(im.convert('RGB').resize((320, 240), Image.LANCZOS), alpha.resize((320, 240), Image.NEAREST)).save(os.path.join(OUT, 'bridge.png'))
    print('bridge crew patched')

if __name__ == '__main__':
    main()
