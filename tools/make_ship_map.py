#!/usr/bin/env python3
"""A basic general arrangement of the Aqua Nova: the rooms the game has, sized from their pictures and placed by how the scenes connect,
fitted into the hull from the owner's blueprint (tablet/assets/eng/hull.json: 1 art pixel is about 1 metre; 307 m long, 57 m beam,
23 m deep).   python3 tools/make_ship_map.py  ->  docs/ship_map.png   (see docs/SHIP_LAYOUT.md)
Coordinates are metres in the hull pictures: x from the stern (0) to the bow (299), top view y across (centreline 47.5, port = up),
side view y down from the top of the tail fin (main deck floor at 17)."""
import os, json
from PIL import Image, ImageDraw, ImageFont
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HULL = json.load(open(os.path.join(R, "tablet/assets/eng/hull.json")))
F = lambda s, b=False: ImageFont.truetype(f"/usr/share/fonts/truetype/dejavu/DejaVuSans{'-Bold' if b else ''}.ttf", s)
BG, GRID, EDGE, FILL, TXT, DIM = (11, 15, 26), (22, 32, 51), (130, 155, 179), (22, 32, 51), (216, 230, 242), (130, 155, 179)
COL = {"crew": (61, 168, 227), "sci": (92, 209, 212), "ops": (255, 184, 56), "eng": (242, 142, 43), "bay": (61, 220, 132), "walk": (166, 188, 207), "future": (74, 101, 130)}

# ---- the rooms (owner, 2026-12-06): ONE level, rough sizes. Plan box x0, x1 (stern->bow), y0, y1 (port->starboard); side band y0, y1. ----
# Pattern: bridge forward, a corridor down the middle, Medical / Science / Engineering to port, Quarters and unused rooms to starboard,
# the launch bay midships (Tern out of a top hatch, Remora out of a bottom hatch), the AURA bay at the base of the tail boom (radial tubes).
LVL = (12, 20)   # the one level in the side view (ceiling, floor)
WALK = (46, 49)  # the hub and the main corridor across the hull
# Same as tablet/js/shipLayout.js (keep them the same): a stretch along the hull and a side; each room fills its share of the pressure hull,
# clear of the wings and the engines. side: port | stbd | full | walk.  name, kind, (x0, x1), side, side-view band, note
ROOM_DEF = [
    ("BRIDGE", "ops", (281, 296), "full", LVL, "in the bow; window forward"),
    ("MAIN CORRIDOR", "walk", (220, 279), "walk", LVL, "the same width as the hub; Science to the bridge"),
    ("MEDICAL", "crew", (252, 279), "port", LVL, "port, forward; out to the hull for its sea window"),
    ("SCIENCE LAB", "sci", (220, 250), "port", LVL, "port, midway"),
    ("ENGINEERING", "eng", (168, 218), "port", (9, 21), "port, by the hub; the reactor (twin cores), inboard of the port engine"),
    ("QUARTERS", "crew", (252, 279), "stbd", LVL, "starboard, forward; out to the hull for its curved wall"),
    ("UNUSED", "future", (220, 250), "stbd", LVL, "starboard: room for a future room"),
    ("UNUSED ", "future", (168, 218), "stbd", LVL, "starboard of the hub: room for a future room"),
    ("THE HUB", "walk", (168, 218), "walk", LVL, "the corridor's width, from the launch bay to the forward end of Engineering"),
    ("LAUNCH BAY", "bay", (138, 166), "full", (6, 26), "midships, between the engines; the full depth of the hull, a hatch top and bottom"),
    ("AFT PASSAGE", "walk", (130, 136), "walk", LVL, "from the bay aft to the AURA bay"),
    ("AURA BAY", "bay", (108, 128), "full", (9, 23), "base of the tail boom: four AURA tubes point out radially"),
]
_M = None
def core(x):   # the pressure hull's [top, bottom] at x (engShip.js core)
    global _M
    if _M is None: _M = mask("top")
    if x <= 140 or x >= 232:
        ys = [y for y in range(len(_M)) if _M[y][x]]; return (ys[0], ys[-1]) if ys else (-1, -1)
    return (round(30 - (x - 140) * 16 / 92), round(65 + (x - 140) * 17 / 92))
def rows(x01, side):
    import math
    out = []
    for x in range(x01[0], x01[1] + 1):
        a, b = core(x)
        if a < 0: continue
        a += 2; b -= 2
        if 133 <= x <= 202:
            xe = min(x, 200); a = max(a, math.floor(25 + (200 - xe) * 10 / 67 + 3) + 1); b = min(b, math.ceil(70 - (200 - xe) * 10 / 67 - 3) - 1)
        y0, y1 = {"walk": WALK, "port": (a, WALK[0] - 2), "stbd": (WALK[1] + 2, b)}.get(side, (a, b))
        if y0 <= y1: out.append((x, y0, y1))
    return out
ROOMS = []   # filled in main(): name, kind, rows, side band, note, bounding box
TERN, REMORA, AURA_C = (152, 47.5), (152, 47.5), (118, 47.5)   # hatches: Tern up, Remora down; the AURA ring's centre
ENGINES = [[(200, 23), (133, 33), (133, 37), (200, 27)], [(200, 72), (133, 62), (133, 58), (200, 68)]]   # engShip.js ENGINE.port / .stbd axes, 4 m wide
REACTOR = (179, 201, 32, 44)   # engShip.js REACTOR: in Engineering, twin cores
FRAMES = (170, 232)

NACELLE = [(126, 18), (136, 28), (196, 28), (204, 18)]   # the conformal engine under the wing (engShip.js ENGINE.nacelle)

def mask(view):
    v = HULL[view]; h = v["h"] + (0 if view == "top" else 0); m = [[0] * v["w"] for _ in range(h)]
    for y, r in enumerate(v["runs"]):
        for i in range(0, len(r), 2):
            for x in range(r[i], r[i] + r[i + 1]): m[y][x] = 1
    if view == "side":   # add the nacelle (whole-pixel fill, as the game does)
        for y in range(18, min(29, h)):
            yc = y + 0.5; xs = []
            for i in range(4):
                (x0, y0), (x1, y1) = NACELLE[i], NACELLE[(i + 1) % 4]
                if (y0 <= yc) != (y1 <= yc): xs.append(x0 + (yc - y0) * (x1 - x0) / (y1 - y0))
            xs.sort()
            if len(xs) >= 2:
                for x in range(round(xs[0]), round(xs[1])): m[y][x] = 1
    return m

def draw_hull(d, view, ox, oy, k, x0=0, x1=300, y0=0, y1=None):
    m = mask(view); h = len(m); y1 = h if y1 is None else y1
    for y in range(y0, y1):
        for x in range(x0, x1):
            if m[y][x]:
                edge = any(not (0 <= y + dy < h and 0 <= x + dx < 300 and m[y + dy][x + dx]) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                d.rectangle([ox + (x - x0) * k, oy + (y - y0) * k, ox + (x - x0 + 1) * k - 1, oy + (y - y0 + 1) * k - 1], fill=EDGE if edge else FILL)

def box(d, P, b, col, dashed=False, w=2):
    x0, y0 = P(b[0], b[2]); x1, y1 = P(b[1], b[3])
    if dashed:
        for x in range(int(x0), int(x1), 8): d.line([x, y0, min(x + 4, x1), y0], fill=col, width=w); d.line([x, y1, min(x + 4, x1), y1], fill=col, width=w)
        for y in range(int(y0), int(y1), 8): d.line([x0, y, x0, min(y + 4, y1)], fill=col, width=w); d.line([x1, y, x1, min(y + 4, y1)], fill=col, width=w)
    else:
        d.rectangle([x0, y0, x1, y1], fill=tuple(int(c * 0.28 + b2 * 0.72) for c, b2 in zip(col, BG)), outline=col, width=w)
    return (x0 + x1) / 2, (y0 + y1) / 2

def label(d, cx, cy, name, kind, k):
    lines = name.strip().split(" ") if kind not in ("walk",) else [name.strip()]
    fs = 14; hh = len(lines) * (fs + 3)
    for i, t in enumerate(lines):
        w = d.textlength(t, font=F(fs, True)); d.text((cx - w / 2, cy - hh / 2 + i * (fs + 3)), t, font=F(fs, True), fill=TXT if kind != "future" else DIM)

def wrap(d, text, font, width):
    out, line = [], ""
    for wd in text.split(" "):
        if line and d.textlength(line + " " + wd, font=font) > width: out.append(line); line = wd
        else: line = (line + " " + wd).strip()
    return out + [line]

def region(d, P, k, rws, col, dashed=False, w=2, fill=True):
    """a room: its floor pixels filled (dim) and outlined; returns its centre in screen px"""
    at = {x: (a, b) for x, a, b in rws}; has = lambda x, y: x in at and at[x][0] <= y <= at[x][1]
    fc = tuple(int(c * 0.28 + b2 * 0.72) for c, b2 in zip(col, BG)); n = sx = sy = 0
    for x, a, b in rws:
        x0, y0 = P(x, a); x1, y1 = P(x + 1, b + 1)
        if fill and not dashed: d.rectangle([x0, y0, x1 - 1, y1 - 1], fill=fc)
        for y in range(a, b + 1):
            n += 1; sx += x; sy += y
            px, py = P(x, y)
            if not has(x - 1, y): d.rectangle([px, py, px + w - 1, py + k - 1], fill=col) if not dashed or y % 2 else None
            if not has(x + 1, y): d.rectangle([px + k - w, py, px + k - 1, py + k - 1], fill=col) if not dashed or y % 2 else None
            if not has(x, y - 1): d.rectangle([px, py, px + k - 1, py + w - 1], fill=col) if not dashed or x % 2 else None
            if not has(x, y + 1): d.rectangle([px, py + k - w, px + k - 1, py + k - 1], fill=col) if not dashed or x % 2 else None
    return P(sx / n + 0.5, sy / n + 0.5)

def main():
    for name, kind, x01, side, band, note in ROOM_DEF:
        rw = rows(x01, side); ROOMS.append((name, kind, rw, band, note, (x01[0], x01[1] + 1, min(r[1] for r in rw), max(r[2] for r in rw) + 1)))
    W, H = 1800, 2030
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    for x in range(0, W, 25): d.line([x, 0, x, H], fill=GRID)
    for y in range(0, H, 25): d.line([0, y, W, y], fill=GRID)
    d.text((40, 22), "AQUA NOVA: GENERAL ARRANGEMENT (ROUGH)", font=F(30, True), fill=TXT)
    d.text((40, 60), "One level. Rough sizes. 307 m long. Bow to the right, port up.", font=F(17), fill=DIM)

    # ---- 1. whole ship, 4 px per metre ----
    k, ox, oy = 4, 140, 110
    d.text((40, oy - 4), "WHOLE SHIP", font=F(16, True), fill=DIM)
    draw_hull(d, "top", ox, oy, k); Pt = lambda x, y: (ox + x * k, oy + y * k)
    for e in ENGINES: d.polygon([Pt(x, y) for x, y in e], outline=COL["eng"], width=2)
    for name, kind, rw, s, note, b in ROOMS: region(d, Pt, k, rw, COL[kind], dashed=kind == "future", w=1)
    d.text(Pt(25, 2), "TAIL BOOM", font=F(14), fill=DIM)
    d.text(Pt(150, 90), "ENGINES under the wing roots (orange)", font=F(14), fill=COL["eng"])
    sy = oy + 96 * k + 20
    draw_hull(d, "side", ox, sy, k); Ps = lambda x, y: (ox + x * k, sy + y * k)
    for name, kind, rw, s, note, b in ROOMS:
        if b[3] - b[2] <= 6 or name in ("BRIDGE", "LAUNCH BAY", "AURA BAY"): box(d, Ps, (b[0], b[1], s[0], s[1]), COL[kind], w=1)
    bx, by = ox, sy + 32 * k + 14
    for i in range(0, 101, 10): d.line([bx + i * k, by, bx + i * k, by + (8 if i % 50 == 0 else 4)], fill=DIM, width=1)
    d.line([bx, by, bx + 100 * k, by], fill=DIM, width=2); d.text((bx + 100 * k + 8, by - 8), "100 m", font=F(14), fill=DIM)

    # ---- 2. the plan, 8 px per metre ----
    k2, x0, x1, y0, y1 = 8, 104, 300, 0, 96
    px0, py0 = 60, by + 64
    d.text((40, py0 - 34), "THE LEVEL (PLAN)", font=F(20, True), fill=TXT)
    draw_hull(d, "top", px0, py0, k2, x0, x1, y0, y1)
    P = lambda x, y: (px0 + (x - x0) * k2, py0 + (y - y0) * k2)
    for e in ENGINES: d.polygon([P(x, y) for x, y in e], outline=COL["eng"], width=2)
    for name, kind, rw, s, note, b in ROOMS:
        cx, cy = region(d, P, k2, rw, COL[kind], dashed=kind == "future", w=3)
        if name == "LAUNCH BAY": cy -= 40
        if name == "AURA BAY": cx -= 24
        if name not in ("AFT PASSAGE",): label(d, cx, cy, name, kind, k2)
    box(d, P, REACTOR, COL["eng"], dashed=True, w=2)
    t = P(*TERN); d.ellipse([t[0] - 22, t[1] - 22, t[0] + 22, t[1] + 22], outline=COL["ops"], width=3)
    d.text((t[0] - 52, t[1] + 26), "TERN hatch (top)", font=F(12, True), fill=COL["ops"])
    d.text((t[0] - 72, t[1] + 42), "REMORA hatch (bottom)", font=F(12, True), fill=COL["crew"])
    c = P(*AURA_C); d.ellipse([c[0] - 10, c[1] - 10, c[0] + 10, c[1] + 10], outline=TXT, width=2)
    for yy in (37, 58):   # port and starboard tubes
        e = P(AURA_C[0], yy); d.line([c[0], c[1], e[0], e[1]], fill=COL["bay"], width=6)
    d.text((c[0] - 70, c[1] + 104), "AURA tubes", font=F(12, True), fill=COL["bay"])
    r = P(REACTOR[0] + 1, REACTOR[2] + 0.3); d.text(r, "REACTOR", font=F(11, True), fill=COL["eng"])
    d.text(P(134, 18.5), "PORT ENGINE (under the wing)", font=F(12), fill=COL["eng"])
    d.text(P(134, 74), "STBD ENGINE (under the wing)", font=F(12), fill=COL["eng"])

    # ---- 3. section along the centreline, 8 px per metre ----
    sy2 = py0 + 96 * k2 + 50
    d.text((40, sy2 - 34), "SIDE (CENTRELINE)", font=F(20, True), fill=TXT)
    draw_hull(d, "side", px0, sy2, k2, x0, x1, 0, 32)
    Q = lambda x, y: (px0 + (x - x0) * k2, sy2 + y * k2)
    for name, kind, rw, s, note, b in ROOMS:
        if kind == "future" or name in ("MEDICAL", "SCIENCE LAB", "QUARTERS", "ENGINEERING"): continue
        box(d, Q, (b[0], b[1], s[0], s[1]), COL[kind], w=2)
    a, b2 = Q(TERN[0] - 3, 6), Q(TERN[0] + 3, 3); d.rectangle([a[0], b2[1], b2[0], a[1]], fill=COL["ops"])
    a, b2 = Q(TERN[0] - 3, 26), Q(TERN[0] + 3, 28); d.rectangle([a[0], a[1], b2[0], b2[1]], fill=COL["crew"])
    d.text(Q(TERN[0] + 4, 1), "TERN up", font=F(12, True), fill=COL["ops"])
    d.text(Q(TERN[0] + 4, 27.5), "REMORA down", font=F(12, True), fill=COL["crew"])
    for yy in (4, 28):
        e = Q(AURA_C[0], yy); c = Q(AURA_C[0], 16); d.line([c[0], c[1], e[0], e[1]], fill=COL["bay"], width=6)
    d.text(Q(AURA_C[0] + 2, 0.5), "AURA tubes", font=F(12, True), fill=COL["bay"])

    # ---- 4. notes, two columns ----
    ny0 = sy2 + 32 * k2 + 30; colw = 520
    cols = [(40, ny0), (40 + colw + 40, ny0), (40 + 2 * (colw + 40), ny0)]
    items = [(n.strip(), kd, note) for n, kd, rw, s, note, b in ROOMS if n != "UNUSED "]
    per = (len(items) + 2) // 3
    for i, (n, kd, note) in enumerate(items):
        x, y = cols[i // per]
        d.rectangle([x, y + 3, x + 12, y + 15], fill=COL[kd]); d.text((x + 20, y), n, font=F(14, True), fill=TXT)
        out = wrap(d, note, F(12), colw - 30)
        for j, t in enumerate(out): d.text((x + 20, y + 18 + j * 15), t, font=F(12), fill=DIM)
        cols[i // per] = (x, y + 26 + 15 * len(out))
    im.save(os.path.join(R, "docs/ship_map.png"))
    print("docs/ship_map.png", im.size)

if __name__ == "__main__":
    main()
