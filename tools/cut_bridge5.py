#!/usr/bin/env python3
"""Bridge frame v5 (owner, 2026-12-14): CUT AND SPLICE to the exact ratios, not shrinking inside the generator's openings.
Source: art_src/bridge2/bridge_frame_v5_original.png (1448 x 1086). Steps, in this order (see docs/ASSETS.md "Bridge frame v5, cut and splice"):
 1. CAPTAIN: the recess round the Captain screen loses COLS columns out of its middle (flat magenta, no seam), the ten side buttons slide inward by COLS / 2, the five top
    and five bottom buttons close in by TB_SCALE about the centre; the vacated plate is filled by inpainting (steel from the picture). The 20 buttons stay 20, with even spacing.
 2. MAIN: N rows are inserted through the middle of the main magenta (y = SEAM_Y, in a band where the wing walls are vertically uniform: the new rows are the band's own rows
    mirrored back and forth, so the texture continues).
 3. 4:3 again: 6 rows are cropped off the top and 40 off the bottom (picture edge only: no splice), then the height is squeezed by 4% (p3) so the picture is 1448 x 1086
    again (p1 inserts only 46 rows and needs no scaling). Mirroring extra sides in was tried and dropped: it made chevrons of the corner lights.
 6. Plans a, b, s ("p4", owner's markup of 2026-12-14: no squeeze, rows added = rows cut): R rows are CARVED out of the band between the crew and the console lip (horizontal
    seam carving: wavy paths through the cheapest pixels, keyboards, hands and the lip protected), M rows are added to the main screen, C rows to the Captain recess (inserted at
    the four gaps between the side buttons, C / 4 each), and 6 + 40 rows are cropped off the edges: R + 46 = M + C.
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
PLANS = {'f': dict(cut=(740, 780), M=40, mode='owner'), 'o': dict(cut=(740, 780), M=40, mode='owner'), 'c': dict(R=80, M=90, C=36, top=6, bottom=40, mode='carve'), 'a': dict(R=60, M=90, C=16, top=6, bottom=40, mode='carve'), 'b': dict(R=60, M=70, C=36, top=6, bottom=40, mode='carve'), 's': dict(R=40, M=70, C=16, top=6, bottom=40, mode='carve'),
  'p3': dict(N=92, top=6, bottom=40, mode='squash'), 'p1': dict(N=46, top=6, bottom=40, mode='none')}   # p3 (default): the owner's 92 rows, then the height squeezed by 4% to be 4:3 again; p1: 46 rows, no scaling at all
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

GAPS = [862, 903, 945, 989]   # rows between the side buttons (picture px): where the Captain's recess gets its extra rows
CARVE = (700, 800)            # the band the seams may use (picture px): between the crew's lower bodies and the console lip
def protect_mask(H, W):
    """Where seams must not go: the hands and keyboards, and the console lip (the orange edge: y >= lip(x) - 6)."""
    m = np.zeros((H, W), bool)
    for x0, y0, x1, y1 in [(300, 715, 425, 785), (1025, 690, 1150, 770), (470, 690, 560, 760), (880, 690, 990, 760)]: m[y0:y1, x0:x1] = True   # keyboards and the hands on them, Marcus's console ends
    xs = np.arange(W); lip = np.where(xs < 400, 830 - 0.1 * xs, np.where(xs < 1050, 790, 790 + 0.1 * (xs - 1050))).astype(int)
    for x in xs: m[max(0, lip[x] - 6):, x] = True
    return m
def carve_rows(img, R, band=CARVE):
    """Remove R horizontal seams (one pixel per column each, a connected wavy path) from the band, cheapest first, with the protected areas costing a lot."""
    y0, y1 = band; H, W = img.shape[:2]; reg = img[y0:y1].copy(); prot = protect_mask(H, W)[y0:y1].copy()
    for _ in range(R):
        g = cv2.cvtColor(reg, cv2.COLOR_RGB2GRAY).astype(np.float32); e = np.abs(cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)) + np.abs(cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3))
        e = e + prot * 1e5; h, w = e.shape; cost = e.copy(); back = np.zeros((h, w), np.int8)
        for x in range(1, w):
            prev = cost[:, x - 1]; up = np.r_[np.inf, prev[:-1]]; dn = np.r_[prev[1:], np.inf]; st = np.stack([up, prev, dn]); k = st.argmin(0); cost[:, x] = e[:, x] + st[k, np.arange(h)]; back[:, x] = k - 1
        y = int(cost[:, -1].argmin()); path = np.zeros(w, int)
        for x in range(w - 1, -1, -1): path[x] = y; y += int(back[y, x]) if x > 0 else 0
        keep = np.ones((h, w), bool); keep[path, np.arange(w)] = False
        reg = np.stack([reg[keep[:, x], x] for x in range(w)], 1); prot = np.stack([prot[keep[:, x], x] for x in range(w)], 1)
    return np.concatenate([img[:y0], reg, img[y1:]])
def insert_gaps(img, C):
    n = C // len(GAPS); out = img
    for y in sorted(GAPS, reverse=True): out = insert_rows(out, y, n, (y - 3, y + 3))
    return out
def build_carve(plan):
    P = PLANS[plan]; S = np.array(Image.open(SRC).convert('RGB')); H, W = S.shape[:2]
    img = steps_captain(S); img = insert_gaps(img, P['C']); img = carve_rows(img, P['R']); img = insert_rows(img, SEAM_Y, P['M'], BAND)
    img = img[P['top']:img.shape[0] - P['bottom']]; assert img.shape[0] == H, (img.shape, H)
    return img, (lambda x, y: (x, y)), 1.0

CAPTAIN_PANEL = [(437, 799), (1026, 799), (1090, 1054), (375, 1054)]   # the Captain's whole display (screen and its buttons): along the panel's inner rim, where the owner drew the red line
def build_owner(plan):
    """The owner's own instructions (2026-12-14): cut rows 740 to 780 in a straight line, add the same number of rows where the green line is (y = 317), nothing rebuilt
    (no seam carving, no button moves); the whole Captain panel becomes the opening."""
    P = PLANS[plan]; S = np.array(Image.open(SRC).convert('RGB')); a, b = P['cut']
    img = np.concatenate([S[:a], S[b:]]); img = insert_rows(img, SEAM_Y, P['M'], BAND); assert img.shape == S.shape
    return img, (lambda x, y: (x, y)), 1.0

# plan f (owner, 2026-12-14, "do not have to be perfect rectangles"): every opening follows the frame. Polygons measured on v5 (source px); rows below 780 are unchanged
# in the final picture, rows 317 to 740 are 40 lower (the 40 rows added at the green line).
DY = 40
SCREENS_F = {
    'NICOLE_SCREEN': [(246, 572), (377, 572), (377, 674), (292, 674), (272, 660), (262, 650), (246, 640)],
    'ALEX_SCREEN': [(1074, 573), (1192, 573), (1192, 636), (1178, 648), (1165, 662), (1156, 674), (1074, 674)],
}
WINGS_F = {'LEFT_WING': [(176, 842), (374, 830), (326, 947), (121, 948)], 'RIGHT_WING': [(1078, 830), (1274, 842), (1330, 946), (1124, 946)]}
# the Captain display along the panel's inner rim, fitted to the rim measured on 20 rows (left x = 444 - 0.298 (y - 810), right x = 1005 + 0.294 (y - 810)): the top is
# pinched (about 555 wide against 700 at the bottom); the lower frame (below y 1047) stays
CAPTAIN_F = [(448, 803), (1001, 803), (1073, 1046), (375, 1046)]
GLASS = (6, 17, 37)   # the colour of a dark monitor glass; the crew's uniforms are bluer (5, 35, 83), their outlines black
def glass_hole(box, seeds, dy, H, W):
    """The whole monitor glass, cut round the crew in front of it: the connected pixels of glass colour (flood from the seeds) inside box, source rows; shifted down by dy."""
    src = np.array(Image.open(SRC).convert('RGB')).astype(int); x0, y0, x1, y1 = box
    d = np.abs(src - np.array(GLASS)).sum(-1); m = ((d < 24) & (src.sum(-1) > 40)).astype(np.uint8); sub = np.zeros_like(m); sub[y0:y1, x0:x1] = m[y0:y1, x0:x1]
    n, lab = cv2.connectedComponents(sub, connectivity=4); keep = np.zeros(m.shape, bool)
    for sx, sy in seeds:
        if lab[sy, sx]: keep |= lab == lab[sy, sx]
    k = keep.astype(np.uint8); k = cv2.morphologyEx(k, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)); k = cv2.morphologyEx(k, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); keep = k > 0   # tidy the edge: no stray pixels
    out = np.zeros((H, W), bool); out[dy:, :] = keep[:H - dy] if dy else keep; return out

def poly_hole(H, W, poly, dy=0, inset=2):
    from cut_bridge2 import poly_mask
    return poly_mask((W, H), [(x, y + dy) for x, y in poly], inset)
def holes_f(out, mags):
    H, W = out.shape[:2]; holes = {}
    M, core = mags['MAIN']; holes['MAIN'] = M   # the whole main screen along the frame: the magenta and its 2 px fringe
    M, core = mags['NOTIFICATION']; holes['NOTIFICATION'] = M   # the whole strip, all the way to its frame
    holes['CAPTAIN_DISPLAY'] = poly_hole(H, W, CAPTAIN_F, 0, 0)
    holes['NICOLE_SCREEN'] = glass_hole((205, 562, 392, 684), [(300, 620), (330, 600)], DY, H, W)
    holes['ALEX_SCREEN'] = glass_hole((1060, 562, 1250, 684), [(1120, 620), (1100, 600)], DY, H, W)
    for nm, poly in WINGS_F.items(): holes[nm] = poly_hole(H, W, poly)
    return holes
def build(plan):
    if PLANS[plan]['mode'] == 'carve': return build_carve(plan)
    if PLANS[plan]['mode'] == 'owner': return build_owner(plan)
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

def main_f(plan):
    """Plan f: every opening follows the frame (the owner: they need not be rectangles). Writes the preview (green = transparent); --final writes bridge5_original.webp and bridge5.png."""
    img, mp, sc = build(plan); H, W = img.shape[:2]; mags = components(img.astype(int)); out = img.copy()
    holes = holes_f(out, mags)
    allm = np.zeros((H, W), bool)
    for m in holes.values(): allm |= m
    OUT = os.path.join(ROOT, 'tablet', 'retro', 'assets')
    if '--final' in sys.argv:
        Image.fromarray(np.dstack([out, np.where(allm, 0, 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, 'bridge5_original.webp'), quality=95, method=6)
        fill = out.copy(); fill[allm] = (11, 16, 32); small = crew_art.snap(Image.fromarray(fill).resize((320, 240), Image.LANCZOS))
        cut = np.zeros((240, 320), bool)
        for m in holes.values(): cut |= cv2.resize(m.astype(np.float32), (320, 240), interpolation=cv2.INTER_AREA) > 0.5
        Image.fromarray(np.dstack([np.array(small), np.where(cut, 0, 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, 'bridge5.png')); print('final files written')
    pv = out.copy(); pv[allm] = (0, 200, 60); pv = Image.fromarray(pv); d = ImageDraw.Draw(pv); f = ImageFont.truetype(os.path.join(ROOT, 'tablet', 'assets', 'fonts', 'aqpixel.ttf'), 18)
    print(f'{"opening":16} {"bounding box x,y,w x h":28} {"art px":18} area%')
    for nm in ['MAIN', 'NOTIFICATION', 'CAPTAIN_DISPLAY', 'NICOLE_SCREEN', 'ALEX_SCREEN', 'LEFT_WING', 'RIGHT_WING']:
        ys, xs = np.nonzero(holes[nm]); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1; ya, xa = np.nonzero(cv2.resize(holes[nm].astype(np.float32), (320, 240), interpolation=cv2.INTER_AREA) > 0.5)
        print(f'{nm:16} {x0},{y0}, {x1 - x0} x {y1 - y0}'.ljust(45) + f'{xa.min()},{ya.min()}, {xa.max() + 1 - xa.min()} x {ya.max() + 1 - ya.min()}'.ljust(18) + f' {100 * holes[nm].sum() / (W * H):.1f}%')
        d.text((x0 + (x1 - x0) / 2 - d.textlength(nm, font=f) / 2, y0 + (y1 - y0) / 2 - 9), nm, fill=(255, 255, 255), font=f)
    pv.save(os.path.join(ROOT, 'docs', 'mockups', 'bridge5_f_preview.png'))
def main():
    plan = next((a for a in sys.argv[1:] if a in PLANS), 'f')
    if plan == 'f': return main_f(plan)
    plan = next((a for a in sys.argv[1:] if a in PLANS), 'o'); img, mp, s = build(plan); H, W = img.shape[:2]
    a = img.astype(int); mags = components(a); out = img.copy(); boxes = {}
    ratios = {'MAIN': (8, 3), 'NOTIFICATION': (8, 1), 'CAPTAIN_SCREEN': (4, 3)}; steel = {'MAIN': 30, 'NOTIFICATION': 14, 'CAPTAIN_SCREEN': 8}
    own = PLANS[plan]['mode'] == 'owner'; panel = None
    for nm, (M, core) in mags.items():
        if own and nm == 'CAPTAIN_SCREEN': continue   # the whole panel is the opening (below), not the magenta screen
        x, y, w, h = largest_rect(core, *ratios[nm]); out = repaint(out, M, (x, y, w, h), steel[nm]); boxes[nm] = (x, y, w, h)
    if own: panel = np.zeros((H, W), np.uint8); cv2.fillPoly(panel, [np.array(CAPTAIN_PANEL, np.int32)], 1); panel = panel > 0
    if '--final' in sys.argv:   # not run until the owner has seen the preview
        OUT = os.path.join(ROOT, 'tablet', 'retro', 'assets'); holes = np.zeros((H, W), bool)
        for (x, y, w, h) in boxes.values(): holes[y:y + h, x:x + w] = True
        if panel is not None: holes |= panel
        Image.fromarray(np.dstack([out, np.where(holes, 0, 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, 'bridge5_original.webp'), quality=95, method=6)
        fill = out.copy(); fill[holes] = (11, 16, 32); small = crew_art.snap(Image.fromarray(fill).resize((320, 240), Image.LANCZOS))
        cut = cv2.resize(holes.astype(np.float32), (320, 240), interpolation=cv2.INTER_AREA) > 0.5
        Image.fromarray(np.dstack([np.array(small), np.where(cut, 0, 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, 'bridge5.png')); print('final files written')
    pv = Image.fromarray(out); d = ImageDraw.Draw(pv); f = ImageFont.truetype(os.path.join(ROOT, 'tablet', 'assets', 'fonts', 'aqpixel.ttf'), 22) if os.path.exists(os.path.join(ROOT, 'tablet', 'assets', 'fonts', 'aqpixel.ttf')) else ImageFont.load_default()
    if panel is not None:
        d.polygon([tuple(p) for p in CAPTAIN_PANEL], fill=(0, 200, 60)); ff0 = ImageFont.truetype(os.path.join(ROOT, 'tablet', 'assets', 'fonts', 'aqpixel.ttf'), 20)
        xs = [p[0] for p in CAPTAIN_PANEL]; ys = [p[1] for p in CAPTAIN_PANEL]; t = ['CAPTAIN DISPLAY (screen and buttons)', f'top {CAPTAIN_PANEL[1][0] - CAPTAIN_PANEL[0][0]} / bottom {CAPTAIN_PANEL[2][0] - CAPTAIN_PANEL[3][0]} wide, {max(ys) - min(ys)} tall']
        for k, tt in enumerate(t): d.text((400 + (720 - d.textlength(tt, font=ff0)) / 2, 900 + k * 28), tt, fill=(255, 255, 255), font=ff0)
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
