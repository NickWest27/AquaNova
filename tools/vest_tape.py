#!/usr/bin/env python3
"""Lt. Washington's vest sprites (owner, 2026-11-30): the name tape says AQUA NOVA instead of SECURITY.
Source: art_src/crew/security_vest_sprites.png (the owner's sheet, 5 x 2 poses). Writes art_src/crew/security_vest_aquanova.png,
which tools/sprite_art.py then cuts, re-patches and colour-grades like the other sheets.
For each pose: find the white lettering on the dark tape, paint it out with the tape's own colour (and its grain), then letter AQUA NOVA
at the same height, width and slant, in the same hard-edged white with a grey edge.   python3 tools/vest_tape.py"""
import os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art_src', 'crew', 'security_vest_sprites.png')
OUT = os.path.join(ROOT, 'art_src', 'crew', 'security_vest_aquanova.png')
FONT = '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'
TEXT = 'AQUA NOVA'
# where each pose's tape is on the sheet (x0, y0, x1, y1): found by eye, the lettering is searched inside
BOXES = [(185, 110, 270, 150), (485, 115, 560, 155), (795, 115, 870, 152), (1110, 115, 1190, 155), (1405, 112, 1470, 150),
         (155, 620, 220, 660), (500, 745, 565, 790), (822, 645, 882, 688), (1022, 610, 1095, 650), (1335, 628, 1400, 665)]

def letters(a):
    """White lettering: bright and grey (not the blue of the vest)."""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (np.minimum(np.minimum(r, g), b) > 150) & (np.abs(r - b) < 60) & (a[..., 3] > 200)

def main():
    im = Image.open(SRC).convert('RGBA'); A = np.array(im).astype(int); rnd = random.Random(7)
    for (x0, y0, x1, y1) in BOXES:
        sub = A[y0:y1, x0:x1]; m = letters(sub)
        ys, xs = np.nonzero(m)
        if len(xs) < 20: print('no lettering in', (x0, y0)); continue
        # the slant, length and height of the lettering: the main axis of its pixels (robust to the odd stray one)
        P = np.stack([xs, ys], 1).astype(float); mu = P.mean(0); U, S, Vt = np.linalg.svd(P - mu, full_matrices=False)
        ax = Vt[0] if Vt[0][0] > 0 else -Vt[0]; angle = np.degrees(np.arctan2(ax[1], ax[0]))
        along = (P - mu) @ ax; across = (P - mu) @ np.array([-ax[1], ax[0]])
        L = np.percentile(along, 99) - np.percentile(along, 1) + 1; hgt = np.percentile(across, 97) - np.percentile(across, 3) + 1
        tx0, tx1 = xs.min(), xs.max()
        # the tape: dark pixels inside the box, not lettering
        dark = (sub[..., :3].sum(-1) < 140) & (sub[..., 3] > 200) & ~m
        tape = np.median(sub[dark][:, :3], axis=0) if dark.any() else np.array([20, 22, 34])
        # paint out the lettering (and its 1-px grey edge) with tape colour and a little grain
        grow = m.copy()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1): grow |= np.roll(np.roll(m, dy, 0), dx, 1)
        grow &= (sub[..., :3].sum(-1) > tape.sum() + 30)
        for (yy, xx) in zip(*np.nonzero(grow)):
            n = rnd.randint(-5, 5); sub[yy, xx, :3] = np.clip(tape + n, 0, 255)
        # letter AQUA NOVA: render big at the right proportions, slant it while big, then bring it down (clean letters, not ragged ones)
        f = ImageFont.truetype(FONT, 160); bb = f.getbbox(TEXT)
        big = Image.new('L', (bb[2] - bb[0] + 40, bb[3] - bb[1] + 40), 0); ImageDraw.Draw(big).text((20 - bb[0], 20 - bb[1]), TEXT, font=f, fill=255)
        big = big.crop(big.getbbox()); S8 = 8
        big = big.resize((int(L * S8), int(hgt * S8)), Image.LANCZOS).rotate(-angle, resample=Image.BICUBIC, expand=True)
        small = big.resize((max(4, round(big.width / S8)), max(4, round(big.height / S8))), Image.LANCZOS)
        al = np.array(small).astype(int)
        cx, cy = mu[0], mu[1]
        ox, oy = int(round(cx - al.shape[1] / 2)), int(round(cy - al.shape[0] / 2))
        for yy in range(al.shape[0]):
            for xx in range(al.shape[1]):
                v = al[yy, xx]; Y, X = oy + yy, ox + xx
                if v < 70 or not (0 <= Y < sub.shape[0] and 0 <= X < sub.shape[1]): continue
                sub[Y, X, :3] = [236, 236, 238] if v > 150 else [150, 152, 162]   # white core, grey edge: like the stitched original
        A[y0:y1, x0:x1] = sub
        print(f'tape at {(x0, y0)}: slant {angle:.1f} deg, {L:.0f} x {hgt:.0f} px')
    Image.fromarray(A.astype('uint8'), 'RGBA').save(OUT)

if __name__ == '__main__':
    main()
