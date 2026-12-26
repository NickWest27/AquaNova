#!/usr/bin/env python3
"""Portraits of the people who write to or call the ship (owner's 1254 x 1254 pictures in art_src/contacts/<file>.png) -> the game's files in
tablet/retro/assets/contacts/:  <file>_original.jpg (512 x 512, smooth)  and  <file>.png (64 x 64, 64-colour palette, hard pixels).
Also a TIGHT head-and-shoulders crop for the communications views (letters, mail): <file>_tight_original.jpg (128 x 128) and <file>_tight.png (64 x 64
palette). The crop box is in CROP below: (face centre x, y, size) in the source's own pixels, so a crop can be tuned. Crew faces and Manny are cut from their
existing pictures (CREW_SRC). Register each in tablet/js/art.js (CONTACT_PORTRAITS: its native side and the contact id the game uses).   python3 tools/contact_art.py [file ...]
(Same routine as tools/manny_art.py. Check each picture first: no readable text in the art, so it can be mirrored.)"""
import os, sys, glob
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import crew_art
SRC = os.path.join(crew_art.ROOT, 'art_src', 'contacts'); OUT = os.path.join(crew_art.ROOT, 'tablet', 'retro', 'assets', 'contacts')
# (centre x, centre y, size) in source pixels; contacts are 1254 x 1254 originals, crew faces are the 512 x 512 faces in tablet/retro/assets/crew/
CROP = {'okafor': (900, 410, 760), 'uoa_accounts': (510, 400, 760), 'webb': (880, 400, 760), 'grey_net': (920, 440, 760), 'sarah_mitchell': (420, 470, 760), 'coast_guard': (400, 480, 760), 'harbour_office': (430, 380, 760), 'institute_scientist': (764, 390, 760), 'fisheries_enforcement': (470, 370, 760), 'concord_navy': (784, 330, 700), 'fishing_skipper': (924, 370, 760), 'freight_dispatcher': (490, 390, 760), 'mining_supervisor': (804, 370, 760), 'abyssal_coop': (480, 360, 760), 'meridian_colony': (490, 360, 760), 'black_tide': (784, 380, 760)}
MIRROR = {'institute_scientist', 'concord_navy', 'fishing_skipper', 'mining_supervisor', 'black_tide'}   # contact files flipped left-right when cut (owner, 2026-12-16): a DEVELOPMENT-time choice of side, never at run time. Add a file stem here, re-run the tool, and register the side the figure is on AFTER the flip in art.js CONTACT_PORTRAITS. The art_src original is never changed. Not for crew (they have places in the sub); no readable text in the art.
CREW_SRC = {'communications': (256, 256, 512), 'helm': (256, 256, 512), 'sensors': (256, 256, 512), 'executiveOfficer': (256, 256, 512), 'science': (256, 256, 512),
            'engineering': (256, 256, 512), 'security': (256, 256, 512), 'yardForeman': (640, 520, 960)}   # the crew faces are already tight: the whole picture
def tight(name, im, box):
    cx, cy, sz = box; x = max(0, min(im.width - sz, cx - sz // 2)); y = max(0, min(im.height - sz, cy - sz // 2)); c = im.crop((x, y, x + sz, y + sz))
    c.resize((128, 128), Image.LANCZOS).save(os.path.join(OUT, f'{name}_tight_original.jpg'), quality=90, optimize=True)
    crew_art.snap(c.resize((64, 64), Image.LANCZOS)).save(os.path.join(OUT, f'{name}_tight.png')); print('made', name, 'tight')
def main():
    os.makedirs(OUT, exist_ok=True)
    names = sys.argv[1:] or sorted(os.path.splitext(os.path.basename(f))[0] for f in glob.glob(os.path.join(SRC, '*.png')))
    for n in names:
        im = Image.open(os.path.join(SRC, n + '.png')).convert('RGB')
        if n in MIRROR:   # the flip happens here, once; the crop centre in CROP is in the FLIPPED picture's pixels
            from PIL import ImageOps; im = ImageOps.mirror(im)
        im.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, f'{n}_original.jpg'), quality=90, optimize=True)
        crew_art.snap(im.resize((64, 64), Image.LANCZOS)).save(os.path.join(OUT, f'{n}.png')); print('made', n)
        if n in CROP: tight(n, im, CROP[n])
    if not sys.argv[1:]:   # crew faces and Manny: a tight crop from the faces we already have
        for n, box in CREW_SRC.items():
            f = os.path.join(crew_art.ROOT, 'art_src', 'crew', 'manny', 'manny_tavares_portrait.png') if n == 'yardForeman' else os.path.join(crew_art.OUT, f'{n}_original.jpg')
            tight(n, Image.open(f).convert('RGB'), box)
if __name__ == '__main__':
    main()
