#!/usr/bin/env python3
"""The crew uniform patch (owner, 2026-11-29: the gold squid roundel, art_src/crew/uniform_patch.png) on the crew dialogue pictures.
It replaces the old blue arrow patch on Marcus, Chief Doyle, Lt. Washington and Alex, and adds one to Nicole's left sleeve.
The patch is drawn at the pictures' own pixel size (about 5 screen pixels per art pixel), with a dark stitched edge.
Sources: art_src/crew/<id>_scene_prepatch.jpg (the pictures before the patch; made once from the game files).
Writes tablet/retro/assets/crew/<id>_scene_original.jpg and the 320x240 palette copy <id>_scene.png.   python3 tools/patch_art.py"""
import os, shutil, sys
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, 'art_src', 'crew'), os.path.join(ROOT, 'tablet', 'retro', 'assets', 'crew')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from crew_art import snap
# where the patch goes on each 1024x765 picture: centre x, y, width, height (the old patch plus its dark edge), turn in degrees
SPOT = { 'helm': (406, 537, 110, 102, -8), 'engineering': (304, 378, 86, 90, 0), 'security': (595, 388, 92, 92, 0), 'sensors': (155, 557, 90, 100, 4),
         'communications': (450, 516, 44, 52, 6) }
PX = 2   # screen pixels per patch pixel: finer than the pictures' own grid, or the squid is lost (an embroidered patch reads as detail)

def patch_image():
    p = Image.open(os.path.join(SRC, 'uniform_patch.png')).convert('RGBA'); w, h = p.size
    m = Image.new('L', p.size, 0); ImageDraw.Draw(m).ellipse((w * 0.03, h * 0.03, w * 0.97, h * 0.97), fill=255)   # the round patch, without the black around it
    p.putalpha(m); return p

def main():
    pat = patch_image()
    for cid, (cx, cy, pw, ph, rot) in SPOT.items():
        pre = os.path.join(SRC, f'{cid}_scene_prepatch.jpg')
        if not os.path.exists(pre): shutil.copy(os.path.join(OUT, f'{cid}_scene_original.jpg'), pre)   # first run: keep the picture as it was
        im = Image.open(pre).convert('RGB')
        # at art resolution: a dark edge, then the patch, then up to screen size with hard pixels
        aw, ah = max(6, round(pw / PX)), max(6, round(ph / PX))
        small = Image.new('RGBA', (aw, ah), (0, 0, 0, 0))
        ImageDraw.Draw(small).ellipse((0, 0, aw - 1, ah - 1), fill=(11, 15, 26, 255))
        inner = pat.resize((aw - 2, ah - 2), Image.LANCZOS)
        rgb = inner.convert('RGB').quantize(colors=6, method=Image.MEDIANCUT, dither=Image.NONE).convert('RGB'); rgb.putalpha(inner.getchannel('A')); inner = rgb   # a few flat colours, like stitching
        small.alpha_composite(inner, (1, 1))
        a = small.getchannel('A').point(lambda v: 255 if v > 110 else 0); small.putalpha(a)
        big = small.resize((aw * PX, ah * PX), Image.NEAREST)
        if rot: big = big.rotate(rot, resample=Image.NEAREST, expand=True)
        im.paste(big, (round(cx - big.width / 2), round(cy - big.height / 2)), big)
        im.save(os.path.join(OUT, f'{cid}_scene_original.jpg'), quality=90, optimize=True)
        snap(im.resize((320, 240), Image.LANCZOS)).save(os.path.join(OUT, f'{cid}_scene.png'))
        print('patched', cid)

if __name__ == '__main__':
    main()
