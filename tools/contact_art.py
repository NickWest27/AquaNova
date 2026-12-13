#!/usr/bin/env python3
"""Portraits of the people who write to or call the ship (owner's 1254 x 1254 pictures in art_src/contacts/<file>.png) -> the game's files in
tablet/retro/assets/contacts/:  <file>_original.jpg (512 x 512, smooth)  and  <file>.png (64 x 64, 64-colour palette, hard pixels).
Register each in tablet/js/art.js (CONTACT_PORTRAITS: its native side and the contact id the game uses).   python3 tools/contact_art.py [file ...]
(Same routine as tools/manny_art.py. Check each picture first: no readable text in the art, so it can be mirrored.)"""
import os, sys, glob
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import crew_art
SRC = os.path.join(crew_art.ROOT, 'art_src', 'contacts'); OUT = os.path.join(crew_art.ROOT, 'tablet', 'retro', 'assets', 'contacts')
def main():
    os.makedirs(OUT, exist_ok=True)
    names = sys.argv[1:] or sorted(os.path.splitext(os.path.basename(f))[0] for f in glob.glob(os.path.join(SRC, '*.png')))
    for n in names:
        im = Image.open(os.path.join(SRC, n + '.png')).convert('RGB')
        im.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, f'{n}_original.jpg'), quality=90, optimize=True)
        crew_art.snap(im.resize((64, 64), Image.LANCZOS)).save(os.path.join(OUT, f'{n}.png')); print('made', n)
if __name__ == '__main__':
    main()
