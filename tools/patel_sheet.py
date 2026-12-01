#!/usr/bin/env python3
"""Dr. Patel's sprite sheet. The owner's second sheet (2026-12-01, art_src/crew/science_sprites_raw.png, 5 x 2 poses, 1536x1024) has real
transparency, so the figures are its solid pixels (alpha 160 and up: the faint haze round them goes). The "at a console" pose (bottom row,
third) has a lab console in it; scene.js stands her at the science lab's own consoles, so the console comes out:
  - right of her (the monitor, keyboard and cabinet): a polygon traced on the sheet just outside her outline;
  - between her legs (the cabinet's plinth): a second polygon;
  - in those, only her coat (light), her skin and the black outline touching them stay; along the right trouser leg, a traced line;
  - then a 1 px black edge where the console used to touch her (the pixel-art look), and crumbs not joined to her go.
The crouching pose keeps its sample rack. Writes art_src/crew/science_sprites.png; tools/sprite_art.py then cuts and grades it.
  python3 tools/patel_sheet.py"""
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art_src', 'crew', 'science_sprites_raw.png')
OUT = os.path.join(ROOT, 'art_src', 'crew', 'science_sprites.png')
# sheet pixels, traced at 3x and 5x: the outside of her right side from the top of the sleeve, round the hand, down the coat and leg to the boot
RIGHT = [(803, 600), (960, 600), (960, 1010), (877, 1010), (877, 990), (871, 978), (851, 965), (837, 958), (839, 945), (835, 925), (830, 900), (828, 875),
         (826, 852), (829, 845), (822, 810), (816, 780), (812, 750), (808, 722), (846, 722), (858, 720), (876, 720), (889, 713), (887, 703), (881, 697),
         (868, 694), (856, 695), (848, 691), (835, 681), (829, 674), (821, 658), (813, 639), (805, 619)]
GAP = [(761, 849), (777, 849), (781, 880), (786, 910), (791, 937), (789, 951), (798, 959), (797, 976), (736, 976), (736, 948), (749, 946), (751, 935), (753, 910), (756, 880)]
LEG_Y, LEG_X = [845, 850, 880, 900, 930, 955, 961], [822, 821, 822, 826, 831, 834, 836]   # her right trouser leg's outer outline

def main():
    a = np.array(Image.open(SRC).convert('RGBA')).astype(int); rgb = a[..., :3].astype(float); H, W = rgb.shape[:2]
    R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]; mx = rgb.max(-1)
    fig = a[..., 3] >= 160
    skin = (R > G + 12) & (R > B + 15); coat = mx > 215
    m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m); d.polygon(RIGHT, fill=255); d.polygon(GAP, fill=255); zone = np.array(m) > 0
    fig &= ~(zone & ~skin & ~coat & (mx > 58))                                                   # the console's lit parts
    fig &= ~(zone & (mx <= 58) & ~ndi.binary_dilation(fig & (mx > 58) & ~zone, iterations=3))    # its dark lines, unless they edge her
    box = np.zeros_like(fig); box[648:726, 806:892] = True   # the sleeve over the monitor and keyboard
    mine = fig & box & (((mx > 150) & (mx - rgb.min(-1) < 70)) | skin)
    fig &= ~(box & ~mine & ~((mx <= 45) & ndi.binary_dilation(mine, iterations=2)))
    leg = np.zeros_like(fig)
    for y, x in zip(range(845, 962), np.interp(np.arange(845, 962), LEG_Y, LEG_X) + 0.5): leg[y, int(round(x)):850] = True
    fig &= ~leg; box |= leg
    lit = fig & (mx > 45)
    rim = (zone | box) & ~fig & ndi.binary_dilation(lit, iterations=1)
    a[rim, :3] = (14, 16, 26); fig |= rim
    cw, ch = W // 5, H // 2; x0, x1 = 680, 3 * cw + 60   # the console pose only (the crouching pose's rack, left of it, stays)
    lb, k = ndi.label(fig[ch:, x0:x1]); sizes = ndi.sum(fig[ch:, x0:x1], lb, range(1, k + 1)); fig[ch:, x0:x1] = lb == (1 + int(np.argmax(sizes)))
    a[..., 3] = np.where(fig, 255, 0)
    Image.fromarray(a.astype('uint8'), 'RGBA').save(OUT)
    print('wrote', OUT)

if __name__ == '__main__':
    main()
