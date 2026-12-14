#!/usr/bin/env python3
"""Bridge frame v5 (owner, 2026-12-14): CUT AND SPLICE to the exact ratios, not shrinking inside the generator's openings.
Source: art_src/bridge2/bridge_frame_v5_original.png (1448 x 1086). Steps, in this order (see docs/ASSETS.md "Bridge frame v5, cut and splice"):
 1. CAPTAIN: the recess round the Captain screen loses COLS columns out of its middle (flat magenta, no seam), the ten side buttons slide inward by COLS / 2, the five top
    and five bottom buttons close in by TB_SCALE about the centre; the vacated plate is filled by inpainting (steel from the picture). The 20 buttons stay 20, with even spacing.
 2. MAIN: N rows are inserted through the middle of the main magenta (y = SEAM_Y, in a band where the wing walls are vertically uniform: the new rows are the band's own rows
    mirrored back and forth, so the texture continues).
 3. 4:3 again: 6 rows are cropped off the top and 40 off the bottom (picture edge only: no splice), then the height is squeezed by 4% (p3) so the picture is 1448 x 1086
    again (p1 inserts only 46 rows and needs no scaling). Mirroring extra sides in was tried and dropped: it made chevrons of the corner lights.
 4. Retouch (as cut_bridge3.py): each magenta is replaced by the largest exact-ratio rectangle (MAIN 8:3, CAPTAIN 4:3, NOTIFICATION 8:1) inside it, the leftover painted with bezel.
 5. The dark side and crew screens are left as drawn (owner: they are dark, no cut).
Outputs (final files only with --final): tablet/retro/assets/bridge5_original.webp, bridge5.png (Retro). Preview (default): docs/mockups/bridge5_preview.png, the magenta kept,
every opening labelled with its pixel size and ratio.   python3 tools/cut_bridge5.py [--final] [p3|p1]"""
import os, sys
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import crew_art
from cut_bridge3 import components, largest_rect, repaint
ROOT = crew_art.ROOT; SRC = os.path.join(ROOT, 'art_src', 'bridge2', 'bridge_frame_v5_original.png')
COLS = 120; BOX = (512, 833, 934, 1002)   # the recess box of the Captain screen (x0, y0, x1, y1)
TB_SCALE = 0.85; CX = 722
SEAM_Y, BAND = 317, (305, 327)            # insert at the row where the wings are vertically uniform; mirror these rows
PLANS = {'p3': dict(N=92, top=6, bottom=40, mode='squash'), 'p1': dict(N=46, top=6, bottom=40, mode='none')}   # p3 (default): the owner's 92 rows, then the height squeezed by 4% to be 4:3 again; p1: 46 rows, no scaling at all
LEFT = [(481, 842), (474, 883), (466, 924), (460, 967), (453, 1011)]; RIGHT = [(967, 842), (975, 883), (983, 924), (988, 967), (996, 1011)]   # light centres of the side buttons
TOP = [(586, 813), (656, 813), (723, 813), (793, 813), (862, 813)]; BOT = [(561, 1019), (642, 1019), (724, 1019), (806, 1019), (886, 1019)]
def win(cx, cy, kind):
    return {'side': (cx - 32, cy - 15, cx + 32, cy + 23), 'top': (cx - 34, cy - 17, cx + 34, cy + 21), 'bot': (cx - 36, cy - 19, cx + 36, cy + 23)}[kind]
def steps_captain(S):
    H, W = S.shape[:2]; img = S.copy(); x0, y0, x1, y1 = BOX
    btn = [(c, 'side', +COLS // 2) for c in LEFT] + [(c, 'side', -COLS // 2) for c in RIGHT] + [(c, 'top', None) for c in TOP] + [(c, 'bot', None) for c in BOT]
    sprites = []; erase = np.zeros((H, W), np.uint8)
    for (cx, cy), kind, dx in btn:
        a, b, c, d = win(cx, cy, kind); patch = S[b:d, a:c].astype(int)
        ref = np.median(np.concatenate([patch[0], patch[-1], patch[:, 0], patch[:, -1]]), 0)   # the plate colour round the button
        m = (np.abs(patch - ref).sum(-1) > 40).astype(np.uint8); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)); m = cv2.dilate(m, np.ones((3, 3), np.uint8))
        nx = cx + dx if dx is not None else int(round(CX + (cx - CX) * TB_SCALE)); sprites.append((patch.astype(np.uint8), m, a + (nx - cx), b))
        erase[max(0, b - 4):d + 4, max(0, a - 4):c + 4] = 1   # the whole window and a margin: the plate behind a button is flat steel, so inpainting it leaves no ghost
    strip_l = (x0, y0, x0 + COLS // 2, y1); strip_r = (x1 - COLS // 2, y0, x1, y1)
    erase[y0:y1, x0:x1] = 1   # the whole recess box: the fill then comes from the plate round it only (no magenta is smeared in)
    img = cv2.inpaint(cv2.cvtColor(img, cv2.COLOR_RGB2BGR), erase, 6, cv2.INPAINT_TELEA); img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    # the recess: the middle COLS columns removed, the two halves slide together (the middle of the magenta is flat: no seam)
    xc = (x0 + x1) // 2; L = S[y0:y1, x0:xc - COLS // 2]; R = S[y0:y1, xc + COLS // 2:x1]
    img[y0:y1, x0 + COLS // 2:x0 + COLS // 2 + L.shape[1]] = L; img[y0:y1, x0 + COLS // 2 + L.shape[1]:x0 + COLS // 2 + L.shape[1] + R.shape[1]] = R
    for patch, m, nx, ny in sprites:
        h, w = m.shape; reg = img[ny:ny + h, nx:nx + w]; reg[m > 0] = patch[m > 0]
    return img
def insert_rows(img, y, n, band):
    b0, b1 = band; blk = img[b0:b1]; k = len(blk); seq = []
    i = 0; step = 1
    for _ in range(n):   # mirror back and forth through the band's own rows (keeps the grain, no repeat of one row)
        seq.append(blk[i]); i += step
        if i >= k: i = k - 2; step = -1
        elif i < 0: i = 1; step = 1
    return np.concatenate([img[:y], np.array(seq), img[y:]])
def build(plan):
    P = PLANS[plan]; S = np.array(Image.open(SRC).convert('RGB')); H, W = S.shape[:2]
    img = steps_captain(S); img = insert_rows(img, SEAM_Y, P['N'], BAND)
    img = img[P['top']:img.shape[0] - P['bottom']]; hh = img.shape[0]
    if P['mode'] == 'scale':
        s = H / hh; nw = int(round(W * s)); img = cv2.resize(img, (nw, H), interpolation=cv2.INTER_LANCZOS4); pad = W - nw; pl = pad // 2
        img = cv2.copyMakeBorder(img, 0, 0, pl, pad - pl, cv2.BORDER_REFLECT_101)
    elif P['mode'] == 'squash':   # only the height is squeezed (about 4%): the sides stay as drawn, nothing is mirrored in
        s = H / hh; pl = 0; img = cv2.resize(img, (W, H), interpolation=cv2.INTER_LANCZOS4)
    else:
        s = 1.0; pl = 0; img = img[:H] if img.shape[0] >= H else np.pad(img, ((0, H - img.shape[0]), (0, 0), (0, 0)), 'edge')
    def mp(x, y):   # a point of the SOURCE picture mapped to the final picture
        yy = y + (P['N'] if y >= SEAM_Y else 0) - P['top']; return ((x * s + pl) if P['mode'] == 'scale' else x, yy * s)
    return img, mp, s
def main():
    plan = next((a for a in sys.argv[1:] if a in PLANS), 'p3'); img, mp, s = build(plan); H, W = img.shape[:2]
    a = img.astype(int); mags = components(a); out = img.copy(); boxes = {}
    ratios = {'MAIN': (8, 3), 'NOTIFICATION': (8, 1), 'CAPTAIN_SCREEN': (4, 3)}; steel = {'MAIN': 30, 'NOTIFICATION': 14, 'CAPTAIN_SCREEN': 8}
    for nm, (M, core) in mags.items():
        x, y, w, h = largest_rect(core, *ratios[nm]); out = repaint(out, M, (x, y, w, h), steel[nm]); boxes[nm] = (x, y, w, h)
    if '--final' in sys.argv:   # not run until the owner has seen the preview
        OUT = os.path.join(ROOT, 'tablet', 'retro', 'assets'); holes = np.zeros((H, W), bool)
        for (x, y, w, h) in boxes.values(): holes[y:y + h, x:x + w] = True
        Image.fromarray(np.dstack([out, np.where(holes, 0, 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, 'bridge5_original.webp'), quality=95, method=6)
        fill = out.copy(); fill[holes] = (11, 16, 32); small = crew_art.snap(Image.fromarray(fill).resize((320, 240), Image.LANCZOS))
        cut = cv2.resize(holes.astype(np.float32), (320, 240), interpolation=cv2.INTER_AREA) > 0.5
        Image.fromarray(np.dstack([np.array(small), np.where(cut, 0, 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, 'bridge5.png')); print('final files written')
    pv = Image.fromarray(out); d = ImageDraw.Draw(pv); f = ImageFont.truetype(os.path.join(ROOT, 'tablet', 'assets', 'fonts', 'aqpixel.ttf'), 22) if os.path.exists(os.path.join(ROOT, 'tablet', 'assets', 'fonts', 'aqpixel.ttf')) else ImageFont.load_default()
    for nm, (x, y, w, h) in boxes.items():
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=(255, 0, 255))
        lines = [nm.replace('_SCREEN', ''), f'{w} x {h}', f'{w / h:.3f} : 1', f'{100 * w / W:.1f}% x {100 * h / H:.1f}%'] if h > 100 else [f'{nm}  {w} x {h}  =  {w / h:.3f} : 1']
        ff = f if h > 100 else ImageFont.truetype(os.path.join(ROOT, 'tablet', 'assets', 'fonts', 'aqpixel.ttf'), 16)
        y0 = y + h / 2 - len(lines) * 12
        for k, t in enumerate(lines): tw = d.textlength(t, font=ff); d.text((x + (w - tw) / 2, y0 + k * 26), t, fill=(255, 255, 255), font=ff)
    os.makedirs(os.path.join(ROOT, 'docs', 'mockups'), exist_ok=True)
    pv.save(os.path.join(ROOT, 'docs', 'mockups', f'bridge5_{plan}_preview.png')); print(plan, 'picture', W, 'x', H, 'scale', round(s, 4))
    for nm, (x, y, w, h) in boxes.items(): print(f'{nm:15} {x},{y}, {w} x {h}  {w / h:.3f}:1  {100 * w / W:.1f}% x {100 * h / H:.1f}%')
if __name__ == '__main__':
    main()
