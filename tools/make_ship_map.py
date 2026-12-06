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
LVL = (12, 19)   # the one level in the side view: about 7 m floor to ceiling
ROOMS = [
    # name, kind, plan box, side band, note
    ("BRIDGE", "ops", (278, 294, 37, 58), LVL, "about 16 x 21 m, in the bow; window forward"),
    ("MAIN CORRIDOR", "walk", (182, 278, 45.5, 49.5), LVL, "about 96 x 4 m down the centreline, bridge at the forward end"),
    ("MEDICAL", "crew", (249, 274, 25, 44), LVL, "port, forward; out to the hull for its sea window"),
    ("SCIENCE LAB", "sci", (217, 246, 22, 44), LVL, "port, midway"),
    ("ENGINEERING", "eng", (168, 214, 26, 41), (9, 21), "port, aft, by the hub; the reactor (twin cores) is here, over the port engine"),
    ("QUARTERS", "crew", (249, 274, 51, 70), LVL, "starboard, forward; out to the hull for its curved wall"),
    ("UNUSED", "future", (217, 246, 51, 74), LVL, "starboard: room for a future room"),
    ("UNUSED ", "future", (168, 214, 51, 70), LVL, "starboard of the hub: room for a future room"),
    ("THE HUB", "walk", (166, 182, 41, 54), LVL, "junction at the aft end of the corridor"),
    ("LAUNCH BAY", "bay", (138, 166, 35, 60), (6, 26), "midships; the full depth of the hull, with a hatch top and bottom"),
    ("AFT PASSAGE", "walk", (128, 138, 45.5, 49.5), LVL, "from the bay aft to the AURA bay"),
    ("AURA BAY", "bay", (112, 128, 41, 54), (9, 23), "base of the tail boom: four AURA tubes point out radially"),
]
TERN, REMORA, AURA_C = (152, 47.5), (152, 47.5), (124, 47.5)   # hatches: Tern up, Remora down; the AURA ring's centre
SCHEMATIC = [("PORT ENGINE", (133, 200, 22, 30)), ("STBD ENGINE", (133, 200, 65, 73))]
OLD_REACTOR = (139, 161, 41, 55)   # where engShip.js draws the reactor today: inside the launch bay now (to move)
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

def main():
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
    for name, b in SCHEMATIC: box(d, Pt, b, COL["eng"], dashed=True)
    for name, kind, b, s, note in ROOMS: box(d, Pt, b, COL[kind], dashed=kind == "future", w=1)
    d.text(Pt(25, 2), "TAIL BOOM", font=F(14), fill=DIM)
    d.text(Pt(150, 90), "ENGINES under the wing roots (dashed)", font=F(14), fill=COL["eng"])
    sy = oy + 96 * k + 20
    draw_hull(d, "side", ox, sy, k); Ps = lambda x, y: (ox + x * k, sy + y * k)
    for name, kind, b, s, note in ROOMS: box(d, Ps, (b[0], b[1], s[0], s[1]), COL[kind], dashed=kind == "future", w=1)
    bx, by = ox, sy + 32 * k + 14
    for i in range(0, 101, 10): d.line([bx + i * k, by, bx + i * k, by + (8 if i % 50 == 0 else 4)], fill=DIM, width=1)
    d.line([bx, by, bx + 100 * k, by], fill=DIM, width=2); d.text((bx + 100 * k + 8, by - 8), "100 m", font=F(14), fill=DIM)

    # ---- 2. the plan, 8 px per metre ----
    k2, x0, x1, y0, y1 = 8, 104, 300, 0, 96
    px0, py0 = 60, by + 64
    d.text((40, py0 - 34), "THE LEVEL (PLAN)", font=F(20, True), fill=TXT)
    draw_hull(d, "top", px0, py0, k2, x0, x1, y0, y1)
    P = lambda x, y: (px0 + (x - x0) * k2, py0 + (y - y0) * k2)
    for name, b in SCHEMATIC: box(d, P, b, COL["eng"], dashed=True, w=1)
    box(d, P, OLD_REACTOR, (255, 0, 77), dashed=True, w=1)
    for name, kind, b, s, note in ROOMS:
        cx, cy = box(d, P, b, COL[kind], dashed=kind == "future", w=3)
        if name == "LAUNCH BAY": cy -= 40
        if name == "AURA BAY": cx -= 24
        if name not in ("AFT PASSAGE",): label(d, cx, cy, name, kind, k2)
    t = P(*TERN); d.ellipse([t[0] - 22, t[1] - 22, t[0] + 22, t[1] + 22], outline=COL["ops"], width=3)
    d.text((t[0] - 52, t[1] + 26), "TERN hatch (top)", font=F(12, True), fill=COL["ops"])
    d.text((t[0] - 72, t[1] + 42), "REMORA hatch (bottom)", font=F(12, True), fill=COL["crew"])
    c = P(*AURA_C); d.ellipse([c[0] - 10, c[1] - 10, c[0] + 10, c[1] + 10], outline=TXT, width=2)
    for yy in (37, 58):   # port and starboard tubes
        e = P(AURA_C[0], yy); d.line([c[0], c[1], e[0], e[1]], fill=COL["bay"], width=6)
    d.text((c[0] - 70, c[1] + 104), "AURA tubes", font=F(12, True), fill=COL["bay"])
    r = P(OLD_REACTOR[0] - 3, 60.6); d.text(r, "red dashed: the reactor on the engineering screen today (to move)", font=F(11), fill=(255, 0, 77))
    d.text(P(134, 18.5), "PORT ENGINE (under the wing)", font=F(12), fill=COL["eng"])
    d.text(P(134, 74), "STBD ENGINE (under the wing)", font=F(12), fill=COL["eng"])

    # ---- 3. section along the centreline, 8 px per metre ----
    sy2 = py0 + 96 * k2 + 50
    d.text((40, sy2 - 34), "SIDE (CENTRELINE)", font=F(20, True), fill=TXT)
    draw_hull(d, "side", px0, sy2, k2, x0, x1, 0, 32)
    Q = lambda x, y: (px0 + (x - x0) * k2, sy2 + y * k2)
    for name, kind, b, s, note in ROOMS:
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
    items = [(n.strip(), kd, note) for n, kd, b, s, note in ROOMS if n != "UNUSED "]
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
