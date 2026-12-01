#!/usr/bin/env python3
"""Dr. Patel's sprite sheet (owner, 2026-12-01). The owner's sheet (art_src/crew/science_sprites_raw.png, 5 x 2 poses) came with a soft,
smoky background left in its alpha. This cuts the figures out by their hard pixel-art edges, and takes the lab console out of the
"at a console" pose (bottom row, third) so she can stand at the ROV console in the science lab instead (scene.js places her there).
Writes art_src/crew/science_sprites.png (clean transparency), which tools/sprite_art.py then cuts and grades like the other sheets.
  python3 tools/patel_sheet.py"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art_src', 'crew', 'science_sprites_raw.png')
OUT = os.path.join(ROOT, 'art_src', 'crew', 'science_sprites.png')
SMOOTH = 10   # largest step between neighbouring pixels in the blurred background; the art's own edges are much harder

def grad(rgb):
    g = np.zeros(rgb.shape[:2])
    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
        d = np.abs(rgb - np.roll(np.roll(rgb, dy, 0), dx, 1)).max(-1); g = np.maximum(g, d); g = np.maximum(g, np.roll(np.roll(d, -dy, 0), -dx, 1))
    return g

def haloish(rgb):
    """The smoky background's colours next to the figures: dark slate grey-blue, greyish (not the navy uniform, the skin or the coat's lavender white)."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    return (np.abs(r - g) < 16) & (b - r > 4) & (b - r < 42) & (rgb.max(-1) > 18) & (rgb.max(-1) < 140)   # next to the figures the smoke is dark; the coat is light

def main():
    a = np.array(Image.open(SRC).convert('RGBA')).astype(int); rgb = a[..., :3].astype(float); H, W = rgb.shape[:2]
    g = grad(rgb); smooth = g < SMOOTH; dark = rgb.max(-1) <= 17
    lab, _ = ndi.label(smooth)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    bg |= ndi.binary_dilation(bg, iterations=3) & ~dark & haloish(rgb)   # the soft rim between the halo and the outline
    # background caught between an arm and the body (hand on the hip): smooth, halo-coloured patches the outside fill could not reach
    holes, n = ndi.label(smooth & ~bg & haloish(rgb))
    for i, sl in enumerate(ndi.find_objects(holes), 1):
        m = holes[sl] == i
        # the sheet's alpha helps here: trapped smoke is 220-245, the art itself 250 (a boot's slate leather is smoke-coloured)
        if m.sum() > 120 and a[..., 3][sl][m].mean() < 246: bg[sl] |= ndi.binary_dilation(m, iterations=2) & ~dark[sl] & haloish(rgb[sl])
    fig = ~bg
    # one figure per cell: keep its biggest piece and anything within a few pixels of it (a hand, a test tube); drop the specks
    cw, ch = W // 5, H // 2
    keep = np.zeros_like(fig)
    for r in range(2):
        for c in range(5):
            x0, x1 = max(0, c * cw - 40), min(W, (c + 1) * cw + 40); y0, y1 = r * ch, (r + 1) * ch
            sub = fig[y0:y1, x0:x1]; lb, k = ndi.label(sub)
            if not k: continue
            sizes = ndi.sum(sub, lb, range(1, k + 1)); big = lb == (1 + int(np.argmax(sizes)))
            near = ndi.binary_dilation(big, iterations=6)
            ok = np.isin(lb, [i for i in range(1, k + 1) if (near & (lb == i)).any() and sizes[i - 1] > 30])
            keep[y0:y1, x0:x1] |= ok
    fig = keep
    # the console pose (bottom row, third): take the console out. She stands in front of it, so nothing of hers is behind it. Its outline
    # was measured on the sheet: the monitor above her arm, the desk and the cabinet below it, right of her coat, trousers and boot.
    from PIL import ImageDraw
    # everything right of her silhouette, traced on the sheet at 4x (her outline kept, 2 px of margin): from the top, down the console's
    # right side, back up along her boot, trouser leg and coat, round the sleeve and the hand on the keyboard, and up the top of the sleeve
    CONSOLE = [(836, 628), (975, 628), (975, 1010), (870, 1010), (868, 996), (866, 985), (860, 975), (850, 965), (843, 955), (842, 940), (838, 900),
               (836, 860), (836, 840), (840, 832), (834, 815), (832, 770), (829, 752), (827, 742), (827, 707), (836, 713), (846, 719), (856, 725),
               (863, 730), (871, 730), (881, 724), (891, 723), (901, 719), (911, 719), (917, 712), (913, 704), (905, 702), (893, 697), (880, 697),
               (873, 698), (866, 693), (858, 688), (849, 680), (840, 663), (832, 645)]   # the sleeve's underside and the hand traced again at 6x
    cm = Image.new('L', (W, H), 0); ImageDraw.Draw(cm).polygon(CONSOLE, fill=255); cm = np.array(cm) > 0
    fig &= ~cm
    # two crumbs the trace cannot reach: the console seen through the gap under her arm, and keyboard keys round her fingers.
    # In those boxes only the console's mid tones go; the coat (light), her skin and the black outline stay
    R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]; mxa = rgb.max(-1); skin = (R > G + 12) & (R > B + 15)
    for bx0, by0, bx1, by1 in ((814, 686, 830, 719), (868, 693, 923, 727)):
        box = np.zeros_like(fig); box[by0:by1, bx0:bx1] = True
        fig &= ~(box & (mxa > 24) & (mxa < 150) & ~skin)
        lone = box & (mxa <= 24) & ~ndi.binary_dilation(fig & ((mxa >= 150) | skin), iterations=2)   # black that no longer edges her
        fig &= ~lone
    # where the console used to touch her, her edge has no black line: draw one, 1 px, on the transparent side (the pixel-art look)
    zone = ndi.binary_dilation(cm, iterations=2); zone[:, :812] = False
    lit = fig & (rgb.max(-1) > 24)
    rim = zone & ~fig & ndi.binary_dilation(lit, iterations=1) & ~ndi.binary_dilation(fig & (rgb.max(-1) <= 24), iterations=0)
    a[rim, :3] = (14, 16, 26); fig |= rim
    sub = fig[ch:, 2 * cw - 20:3 * cw + 50]; lb, k = ndi.label(sub)
    if k: sizes = ndi.sum(sub, lb, range(1, k + 1)); fig[ch:, 2 * cw - 20:3 * cw + 50] = lb == (1 + int(np.argmax(sizes)))   # crumbs of the console left: gone
    a[..., 3] = np.where(fig, 255, 0)
    Image.fromarray(a.astype('uint8'), 'RGBA').save(OUT)
    print('wrote', OUT)

if __name__ == '__main__':
    main()
