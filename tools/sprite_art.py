#!/usr/bin/env python3
"""Crew sprites in their rooms (owner, 2026-11-29): Chief Doyle in Engineering, Lt. Washington in the launch bay.
Source sheets art_src/crew/<id>_sprites.png: 5 x 2 poses on transparency. Frames used: the standing poses (top row) plus pointing (bottom right).
Each frame is cropped to its figure; all keep one scale so the figure does not change size between poses.
Writes tablet/retro/assets/crew/sprites/<id>_<n>.webp (smooth) and <id>_<n>.png (palette copy at the rooms' retro scale, 1/6),
and prints the sizes for scene.js (SPRITES).   python3 tools/sprite_art.py"""
import os, sys, json
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, 'art_src', 'crew'), os.path.join(ROOT, 'tablet', 'retro', 'assets', 'crew', 'sprites')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from crew_art import snap
FRAMES = list(range(10))   # every pose, row-major on the 5 x 2 sheet (owner, 2026-11-29: use the full sheet)

def repatch(fr):
    """The sheets still have the old blue arrow badge on the sleeve: find it (the light-blue blob in the upper third) and stitch the new patch over it."""
    import numpy as np
    from PIL import ImageDraw
    a = np.array(fr).astype(int); h = a.shape[0]
    m = (a[..., 2] > 170) & (a[..., 0] < 140) & (a[..., 2] - a[..., 0] > 70) & (a[..., 3] > 0); m[h // 2:] = False   # upper half: a kneeling figure's sleeve is lower (owner, 2026-11-30: the kneeling pose kept the old badge)
    ys, xs = np.nonzero(m)
    if len(xs) < 20: return fr
    cx, cy = int(np.median(xs)), int(np.median(ys))
    near = (abs(xs - cx) < 18) & (abs(ys - cy) < 18); xs, ys = xs[near], ys[near]
    x0, x1, y0, y1 = xs.min() - 2, xs.max() + 3, ys.min() - 2, ys.max() + 3
    w, hh = x1 - x0, y1 - y0
    p = Image.open(os.path.join(SRC, 'uniform_patch.png')).convert('RGBA'); P = p.size[0]
    mk = Image.new('L', p.size, 0); ImageDraw.Draw(mk).ellipse((P * 0.03, P * 0.03, P * 0.97, P * 0.97), fill=255); p.putalpha(mk)
    small = Image.new('RGBA', (w, hh), (0, 0, 0, 0)); ImageDraw.Draw(small).ellipse((0, 0, w - 1, hh - 1), fill=(11, 15, 26, 255))
    inner = p.resize((max(2, w - 2), max(2, hh - 2)), Image.LANCZOS)
    q = inner.convert('RGB').quantize(colors=5, method=Image.MEDIANCUT, dither=Image.NONE).convert('RGB'); q.putalpha(inner.getchannel('A').point(lambda v: 255 if v > 110 else 0))
    small.alpha_composite(q, (1, 1)); out = fr.copy(); out.alpha_composite(small, (int(x0), int(y0))); return out

# owner, 2026-12-01 ("her resolution is a bit too high compared to the background"): the rooms are 1024 px pictures drawn 1.875x on the
# 1920 stage, but the sprites came out about 1 stage pixel per sprite pixel: twice the rooms' detail. Each smooth sprite is now stored at the
# rooms' density at its room's reference distance: (room reference height / sprite height) / 1.875. Sizes printed for scene.js follow.
STAGE_PER_ART = 1.875
REF_H = {'engineering': 470, 'security': 500, 'security_vest': 500, 'science': 420}   # scene.js ROOMS_FLOOR refH
def density(cid, h0): return (REF_H[cid] / h0) / STAGE_PER_ART
# ...and the rooms are pixel art in 3 px blocks (their 1024 px pictures are a ~340 px grid, 3x). Each sprite is reduced to a 2 px block grid
# (3 px lost the faces: tried 2026-12-01) and enlarged in hard blocks. Each block takes the average of its covered pixels, but a block that is
# a third or more dark outline takes the outline's colour, and a thin edge of outline keeps its block: the black lines survive the reduction.
BLOCK = 2
def blocky(fr, d):
    import numpy as np
    w, h = max(1, round(fr.width * d / BLOCK)), max(1, round(fr.height * d / BLOCK))
    a = np.array(fr.resize((w * 4, h * 4), Image.LANCZOS)).astype(float).reshape(h, 4, w, 4, 4).transpose(0, 2, 1, 3, 4).reshape(h, w, 16, 4)   # 4x4 samples a block
    al = a[..., 3] >= 128; n = np.maximum(1, al.sum(-1)); cov = al.mean(-1)
    rgb = (a[..., :3] * al[..., None]).sum(2) / n[..., None]
    dark = (a[..., :3].mean(-1) < 55) & al; nd = dark.sum(-1); dk = (a[..., :3] * dark[..., None]).sum(2) / np.maximum(1, nd)[..., None]
    m = nd / n >= 0.3; rgb[m] = dk[m]
    edge = (cov >= 0.25) & (cov < 0.5) & (nd >= 3); rgb[edge] = dk[edge]
    out = np.zeros((h, w, 4), np.uint8); out[..., :3] = rgb.clip(0, 255); out[..., 3] = np.where((cov >= 0.5) | edge, 255, 0)
    return Image.fromarray(out, 'RGBA').resize((w * BLOCK, h * BLOCK), Image.NEAREST)

ROOM = { 'engineering': 'engineering_original.jpg', 'security': 'launchbay_original.jpg', 'security_vest': 'launchbay_original.jpg', 'science': 'launchbay_original.jpg' }   # science: graded like Washington, not to the pale lab (owner, 2026-12-01: she looked a different palette)
def tone(fr, cid):
    """Grade the figure to its room (owner, 2026-11-30: the sprites looked out of place, darker and more saturated than the rooms):
    lift the shadows a little, take 20% off the colour, and pull the colour a quarter of the way toward the room's average."""
    import numpy as np
    import even_palette as ep
    _, rr, ra = ep.load(os.path.join(ROOT, 'tablet', 'retro', 'assets', ROOM[cid])); room = ep.to_lab(rr)[ra > 8][:, 1:].mean(0)
    a = np.array(fr).astype(float); lab = ep.to_lab(a[..., :3]); orig = lab.copy()
    lab[..., 0] += 6 * (1 - lab[..., 0] / 100); lab[..., 1:] *= 0.8; lab[..., 1:] += (room - lab[..., 1:]) * 0.25
    if True:   # skin keeps its own colour for everyone (owner, 2026-12-03: Doyle's and Washington's skin looked washed out too). Dr. Patel, 2026-12-01: her skin came out pinkish grey ("she's Indian"): skin keeps its own warm brown and its shading
        w = skin_w(a); lab = lab * (1 - w[..., None]) + orig * w[..., None]
    return Image.fromarray(np.dstack([ep.to_rgb(lab).clip(0, 255), a[..., 3]]).astype('uint8'), 'RGBA')

SKIN_RAMP = [(94, 42, 25), (110, 71, 48), (156, 103, 71), (201, 142, 104), (232, 184, 148)]   # the 64-colour palette's skin tones (data/palette.json)
def retro_skin(p, before, span=3.4):
    """The retro copy: skin pixels go to the palette's skin ramp by brightness (owner, 2026-12-01: the nearest palette colour for her warm
    brown was the bright amber and orange of the screens, not a skin tone)."""
    import numpy as np
    q = np.array(p.convert('RGB')).astype(int); b = np.array(before.convert('RGB')).astype(float); sk = skin_w(b) > 0.35
    if not sk.any(): return p
    ramp = np.array(SKIN_RAMP); L = lambda c: c[..., 0] * 0.3 + c[..., 1] * 0.59 + c[..., 2] * 0.11
    rl = L(ramp.astype(float)); lb = L(b[sk])
    # her skin is darker than Doyle's: spread her own brightness range over the ramp's lower four steps
    lo, hi = np.percentile(lb, 5), np.percentile(lb, 97); t = np.clip((lb - lo) / max(1, hi - lo), 0, 1)
    idx = np.clip(np.round(t * span), 0, 4).astype(int); q[sk] = ramp[idx]
    out = Image.fromarray(q.astype('uint8')); out.putalpha(p.getchannel('A')); return out

def skin_w(a):
    """0..1: how much a pixel is skin (warm: red over green over blue, not the navy, the white coat or the black hair)."""
    import numpy as np
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    w = np.clip(((R - G) - 12) / 25, 0, 1) * np.clip(((G - B) - 4) / 20, 0, 1) * np.clip((R - 70) / 40, 0, 1)
    return w

def crisp(fr):
    """Dr. Patel's sheet is softer and flatter than the others (owner, 2026-12-01): sharpen the edges a little, take the coat's white down to
    the others' brightest, and keep a pixel-art palette (48 colours, no dithering) so her shading steps like theirs."""
    import numpy as np
    from PIL import ImageFilter
    a = fr.getchannel('A'); rgb = fr.convert('RGB').filter(ImageFilter.UnsharpMask(radius=1.4, percent=140, threshold=2))
    x = np.array(rgb).astype(float); x = np.minimum(x, 225) * np.array([0.97, 0.98, 1.0]); x[..., 2] = np.minimum(255, x[..., 2] * 1.02)
    q = np.array(Image.fromarray(x.clip(0, 255).astype('uint8')).quantize(colors=48, method=Image.MEDIANCUT, dither=Image.NONE).convert('RGB'))
    # her skin gets its own 12 tones (in the shared 48 it was squeezed into one or two and lost its shading), from the unclamped colours
    src = np.array(fr.convert('RGB')).astype(float); sk = (skin_w(src) > 0.35) & (np.array(a) > 0)
    if sk.sum() > 30:
        px = Image.fromarray(src[sk].astype('uint8').reshape(-1, 1, 3)).quantize(colors=12, method=Image.MEDIANCUT, dither=Image.NONE).convert('RGB')
        q[sk] = np.array(px).reshape(-1, 3)
    q = Image.fromarray(q); q.putalpha(a); return q

def main():
    os.makedirs(OUT, exist_ok=True); info = {}
    # security_vest (owner, 2026-11-30): Washington in his vest, the tape relettered AQUA NOVA by tools/vest_tape.py (run that first)
    # science (owner, 2026-12-01): Dr. Patel, cut out of the owner's sheet by tools/patel_sheet.py (run that first)
    for cid, sheet_file in (('engineering', 'engineering_sprites.png'), ('security', 'security_sprites.png'), ('security_vest', 'security_vest_aquanova.png'), ('science', 'science_sprites.png')):
        sheet = Image.open(os.path.join(SRC, sheet_file)).convert('RGBA'); fh = sheet.height // 2
        import numpy as np
        figs = []   # each row split at the empty columns between figures (a hand can reach past the sheet's grid lines)
        for r in range(2):
            band = np.array(sheet.crop((0, r * fh, sheet.width, (r + 1) * fh)).getchannel('A')) > 60
            cols = band.sum(0) > 2; runs, x = [], 0
            while x < len(cols):
                if cols[x]:
                    x0 = x
                    while x < len(cols) and cols[x]: x += 1
                    runs.append([x0, x])
                x += 1
            merged = []   # join slivers (a dropped pixel) to their neighbour
            for a0, a1 in runs:
                if merged and (a0 - merged[-1][1] < 12 or a1 - a0 < 25): merged[-1][1] = a1
                else: merged.append([a0, a1])
            colsum = band.sum(0)
            while len(merged) < 5:   # two figures touching (an outstretched hand): split the widest run at its thinnest column
                i = max(range(len(merged)), key=lambda k: merged[k][1] - merged[k][0]); a0, a1 = merged[i]; lo, hi = a0 + (a1 - a0) // 5, a1 - (a1 - a0) // 5
                cut = lo + int(np.argmin(colsum[lo:hi])); merged[i:i + 1] = [[a0, cut], [cut + 1, a1]]
            figs += [(x0, r * fh, x1, (r + 1) * fh) for x0, x1 in merged]
        assert len(figs) == 10, (cid, len(figs), figs)
        out = []
        for n, f in enumerate(FRAMES):
            fr = sheet.crop(figs[f])
            a = fr.getchannel('A').point(lambda v: 0 if v < 60 else 255); fr.putalpha(a)   # no soft fringe from the sheet's background removal
            m = np.array(a) > 0; rows, cols = np.nonzero(m.sum(1) > 3)[0], np.nonzero(m.sum(0) > 3)[0]   # stray specks left by the sheet do not count
            bb = (cols[0], rows[0], cols[-1] + 1, rows[-1] + 1); fr = fr.crop(bb); m = m[bb[1]:bb[3], bb[0]:bb[2]]
            gap = [y for y in range(min(20, m.shape[0])) if not m[y].any()]   # a thin stray line above the head (a bit of the row above): cut it off
            if gap: top = gap[-1] + 1; fr = fr.crop((0, top, fr.width, fr.height)); m = m[top:]
            feet = np.nonzero(m[-40:].any(0))[0]; fx = int((feet[0] + feet[-1]) / 2)   # where the figure stands: the middle of the feet
            fr = tone(fr if cid == 'science' else repatch(fr), cid)   # Dr. Patel's coat has no old badge (repatch would take her blue ID card for one)
            if cid == 'science': fr = crisp(fr)
            if n == 0: d = density(cid, fr.height)   # one scale for every pose, from the first (standing) one
            bl = blocky(fr, d); bl.save(os.path.join(OUT, f'{cid}_{n}.webp'), lossless=True)
            small = fr.resize((max(1, round(fr.width / 6)), max(1, round(fr.height / 6))), Image.LANCZOS)
            rgb = snap(small.convert('RGB')); rgb.putalpha(small.getchannel('A').point(lambda v: 0 if v < 128 else 255))
            rgb = retro_skin(rgb, small, 3.4 if cid == 'science' else 4.4)   # skin on the palette's skin ramp for everyone (owner, 2026-12-03); the others are lighter, so they use the whole ramp
            rgb.save(os.path.join(OUT, f'{cid}_{n}.png'))
            out.append([bl.width, bl.height, round(fx * bl.width / fr.width)])
        info[cid] = out
    print(json.dumps(info))

if __name__ == '__main__':
    main()
