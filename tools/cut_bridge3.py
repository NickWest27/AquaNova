#!/usr/bin/env python3
"""Bridge frame v3 (owner, 2026-12-14): art_src/bridge2/bridge_frame_v3_original.png (1448 x 1086). The image generator does not hold ratios, so the geometry is
fixed IN CODE: each flat-magenta opening is replaced by the largest axis-aligned rectangle of the wanted ratio that fits inside it (MAIN 8:3, CAPTAIN 4:3,
NOTIFICATION 8:1, centred in the magenta); the magenta that is left over is painted over with bezel (the colour of the steel next to it, a dark outline and a light
edge round the new opening). The four dim screens are polygons measured on the picture, as in cut_bridge2.py.
  tablet/retro/assets/bridge3_original.webp (1448 x 1086, alpha, not resampled)   tablet/retro/assets/bridge3.png (320 x 240 Retro, palette, hard holes)
Not wired into the game.   python3 tools/cut_bridge3.py [v3|v4] [--wide] [--preview]   (default v4; --wide keeps MAIN as the generator's wide rectangle and writes <name>w)  (prints the opening table; --preview writes tools/shots/bridge3_*.png)"""
import os, sys
import numpy as np, cv2
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import crew_art
from cut_bridge2 import poly_mask
ROOT = crew_art.ROOT; OUT = os.path.join(ROOT, 'tablet', 'retro', 'assets'); AS = os.path.join(ROOT, 'art_src', 'bridge2')
INSET = 2
RATIO = {'MAIN': (8, 3), 'NOTIFICATION': (8, 1), 'CAPTAIN_SCREEN': (4, 3)}   # exact w : h
POLYS_V3 = {   # picture px (1448 x 1086), measured on v3; kept clear of the crew in front of the glass
    'NICOLE_SCREEN': [(252, 543), (375, 543), (375, 641), (296, 641), (268, 620), (256, 604), (252, 598)],
    'ALEX_SCREEN':   [(1071, 543), (1190, 543), (1190, 596), (1172, 614), (1158, 632), (1150, 641), (1071, 641)],
    'LEFT_MINI':     [(180, 804), (369, 802), (322, 917), (122, 917)],
    'RIGHT_MINI':    [(1077, 803), (1264, 813), (1322, 917), (1124, 917)],
}
VERSIONS = {
  'v3': dict(src=os.path.join(AS, 'bridge_frame_v3_original.png'), out='bridge3', steel={'MAIN': 34, 'NOTIFICATION': 16, 'CAPTAIN_SCREEN': 9}, polys=POLYS_V3),
  # v4 (owner's latest, 1152 x 864 JPEG): polygons measured on the picture
  'v4': dict(src=os.path.join(AS, 'bridge_frame_v4_original.jpg'), out='bridge4', steel={'MAIN': 28, 'NOTIFICATION': 13, 'CAPTAIN_SCREEN': 8}, polys={
    'NICOLE_SCREEN': [(196, 430), (298, 430), (298, 508), (236, 508), (218, 494), (205, 484), (196, 476)],
    'ALEX_SCREEN':   [(851, 430), (955, 430), (955, 468), (945, 478), (930, 492), (915, 508), (851, 508)],
    'LEFT_MINI':     [(142, 644), (296, 637), (259, 733), (102, 732)],
    'RIGHT_MINI':    [(858, 637), (1011, 643), (1055, 732), (898, 732)]}),
}
def components(a):
    m = ((a[..., 0] > 190) & (a[..., 2] > 190) & (a[..., 1] < 120)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, connectivity=4); out = {}
    for i in range(1, n):
        x, y, w, h, area = st[i]
        if area < 3000: continue
        nm = 'NOTIFICATION' if y < 0.1 * a.shape[0] else 'MAIN' if y < 0.2 * a.shape[0] else 'CAPTAIN_SCREEN'
        core = cv2.erode((lab == i).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0   # inside the magenta, clear of the pink fringe: the new opening must fit in this
        out[nm] = (cv2.dilate((lab == i).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0, core)   # (the magenta and its fringe: repainted; the core: where the opening may go)
    return out
def largest_rect(M, rw, rh):
    """The largest axis-aligned rectangle of ratio rw : rh (integer sides) fully inside the mask M, nearest the mask's centre of area."""
    H, W = M.shape; I = np.pad(M.astype(np.int32).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    ys, xs = np.nonzero(M); cx, cy = xs.mean(), ys.mean(); k = max(rw, rh) // min(rw, rh) if False else 1
    for t in range(int(min(W / rw, H / rh)), 0, -1):
        w, h = rw * t, rh * t
        if h > ys.max() - ys.min() + 1 or w > xs.max() - xs.min() + 1: continue
        S = I[h:, w:] - I[:-h, w:] - I[h:, :-w] + I[:-h, :-w]; ok = np.argwhere(S == w * h)
        if len(ok):
            d = (ok[:, 1] + w / 2 - cx) ** 2 + (ok[:, 0] + h / 2 - cy) ** 2; y, x = ok[d.argmin()]; return int(x), int(y), w, h
    raise SystemExit('no rectangle fits')
def repaint(img, M, R, off):
    """Paint the leftover magenta (M minus the new opening R) with bezel: the steel colour found in the same row beside the magenta, then a dark outline and a light top-left edge round R."""
    H, W = M.shape; x, y, w, h = R; opening = np.zeros_like(M); opening[y:y + h, x:x + w] = True
    left = M & ~opening; out = img.copy(); ys, xs = np.nonzero(M); rows = np.unique(ys)
    cl = {}; 
    for r in rows:
        cols = np.nonzero(M[r])[0]; xl, xr = cols.min(), cols.max()
        cl[r] = (img[r, max(0, xl - off - 3):max(1, xl - off + 2)].reshape(-1, 3).mean(0), img[r, min(W - 1, xr + off - 2):min(W, xr + off + 3)].reshape(-1, 3).mean(0))
    for r, c in zip(*np.nonzero(left)):
        a, b = cl.get(r, cl[min(cl, key=lambda q: abs(q - r))]); out[r, c] = a if c < x + w / 2 else b
    # the edge round the new opening: 2 px dark outline outside it, then 1 px light on the top and left (light from the upper left), 1 px shade on the bottom and right
    dark = np.array([8, 12, 28]); ring = lambda n: (np.pad(opening, n) | False)
    def band(n0, n1):
        k0 = cv2.dilate(opening.astype(np.uint8), np.ones((2 * n0 + 1, 2 * n0 + 1), np.uint8)) > 0 if n0 else opening
        k1 = cv2.dilate(opening.astype(np.uint8), np.ones((2 * n1 + 1, 2 * n1 + 1), np.uint8)) > 0
        return k1 & ~k0
    paint = band(0, 2) & left
    out[paint] = dark
    hi = np.zeros_like(opening); hi[y - 3:y - 2, x - 3:x + w + 3] = True; hi[y - 3:y + h + 3, x - 3:x - 2] = True; hi &= left | M
    sh = np.zeros_like(opening); sh[y + h + 2:y + h + 3, x - 3:x + w + 3] = True; sh[y - 3:y + h + 3, x + w + 2:x + w + 3] = True; sh &= left
    out[hi & left] = np.clip(out[hi & left] * 1.35 + 12, 0, 255); out[sh] = out[sh] * 0.7
    return out
def main():
    ver = next((a for a in sys.argv[1:] if a in VERSIONS), 'v4'); V = VERSIONS[ver]; STEEL_AT = V['steel']; POLYS = V['polys']; WIDE = '--wide' in sys.argv; name = V['out'] + ('w' if WIDE else '')   # STEEL_AT: how far outside the magenta (px) the bezel colour is sampled, past the thin dark rim
    im = Image.open(V['src']).convert('RGB'); a = np.array(im).astype(int); H, W = a.shape[:2]; img = np.array(im)
    mags = components(a); holes = {}; table = []
    for nm, (M, core) in mags.items():
        ys, xs = np.nonzero(core); rw, rh = RATIO[nm]
        if nm == 'MAIN' and WIDE:   # --wide: keep the generator's wide opening (its straight rectangle: the bounding box, shrunk until it lies fully inside the magenta); UI fits 8:3 pages with side bars
            x0, y0, bw, bh = int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)
            x, y, w, h = next((x0 + d, y0 + d, bw - 2 * d, bh - 2 * d) for d in range(0, 20) if core[y0 + d:y0 + bh - d, x0 + d:x0 + bw - d].all())
        else: x, y, w, h = largest_rect(core, rw, rh)
        img = repaint(img, M, (x, y, w, h), STEEL_AT[nm]); m = np.zeros((H, W), bool); m[y:y + h, x:x + w] = True; holes[nm] = m
        table.append((nm, (xs.min(), ys.min(), xs.max() - xs.min() + 1, ys.max() - ys.min() + 1), (x, y, w, h)))
    for nm, poly in POLYS.items(): holes[nm] = poly_mask((W, H), poly, INSET)
    allm = np.zeros((H, W), bool)
    for m in holes.values(): allm |= m
    rgba = np.dstack([img, np.where(allm, 0, 255).astype(np.uint8)]); Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, name + '_original.webp'), quality=95, method=6)
    fill = img.copy(); fill[allm] = (11, 16, 32)
    small = crew_art.snap(Image.fromarray(fill).resize((320, 240), Image.LANCZOS)); cut = np.zeros((240, 320), bool)
    for m in holes.values(): cut |= cv2.resize(m.astype(np.float32), (320, 240), interpolation=cv2.INTER_AREA) > 0.5
    Image.fromarray(np.dstack([np.array(small), np.where(cut, 0, 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, name + '.png'))
    print(f'{"opening":15} {"generator magenta (x,y,w x h)":32} {"opening now (picture px)":28} {"art px":18} aspect')
    for nm in ['MAIN', 'NOTIFICATION', 'CAPTAIN_SCREEN', 'NICOLE_SCREEN', 'ALEX_SCREEN', 'LEFT_MINI', 'RIGHT_MINI']:
        ys, xs = np.nonzero(holes[nm]); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        ya, xa = np.nonzero(cv2.resize(holes[nm].astype(np.float32), (320, 240), interpolation=cv2.INTER_AREA) > 0.5)
        gm = next((t[1] for t in table if t[0] == nm), None)
        print(f'{nm:15} {str(tuple(int(v) for v in gm)) if gm else "(polygon)":32} {x0},{y0}, {x1 - x0} x {y1 - y0}'.ljust(60) + f'{xa.min()},{ya.min()}, {xa.max() + 1 - xa.min()} x {ya.max() + 1 - ya.min()}'.ljust(20) + f'{(x1 - x0) / (y1 - y0):.3f}:1')
    if '--preview' in sys.argv:
        pv = os.path.join(ROOT, 'tools', 'shots'); os.makedirs(pv, exist_ok=True)
        o = Image.open(os.path.join(OUT, name + '_original.webp')).convert('RGBA'); g = Image.new('RGBA', o.size, (0, 255, 0, 255)); g.alpha_composite(o); g.convert('RGB').save(os.path.join(pv, name + '_holes.png'))
        r = Image.open(os.path.join(OUT, name + '.png')).convert('RGBA'); g2 = Image.new('RGBA', r.size, (0, 255, 0, 255)); g2.alpha_composite(r); g2.convert('RGB').resize((1280, 960), Image.NEAREST).save(os.path.join(pv, name + '_retro_holes.png'))
if __name__ == '__main__':
    main()
