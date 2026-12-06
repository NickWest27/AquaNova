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

# ---- the rooms (owner's game, 2026-12-06). Main deck plan: x0, x1 (stern->bow), y0, y1 (port->starboard). Side: deck band y0, y1. ----
# Sizes read off the room pictures (doors ~2.1 m, people ~1.8 m); placement from the scene links (scene.js) and the manual.
ROOMS = [
    # name, kind, plan box, side band, note
    ("BRIDGE", "ops", (284, 296, 41, 55), (11, 17), "14 x 12 m. Window forward: the dark band on the blueprint's nose"),
    ("MAIN CORRIDOR", "walk", (260, 284, 46, 49), (13, 17), "24 x 3 m. Bridge at the end"),
    ("MEDICAL", "crew", (274, 282, 38, 46), (13, 17), "8 x 8 m. Far left"),
    ("SCIENCE LAB", "sci", (261, 272, 34, 46), (13, 17), "11 x 12 m. Near left"),
    ("QUARTERS", "crew", (261, 266, 49, 54), (13, 17), "5 x 5 m. Near right (Captain)"),
    ("(SPARE DOOR)", "future", (276, 282, 49, 55), (13, 17), "far right door: not used yet"),
    ("THE HUB", "walk", (236, 260, 45, 50), (13, 17), "24 x 5 m, round junction with the ladder"),
    ("ENGINEERING", "eng", (241, 254, 31, 45), (9, 17), "13 x 14 m, two decks high (power cores). Near right, facing aft"),
    ("(SPARE DOOR)", "future", (241, 250, 50, 56), (13, 17), "near left door: not used yet"),
    ("LAUNCH BAY", "bay", (218, 236, 39, 56), (13, 21), "18 x 17 m, two decks high. Far end of the hub"),
    ("DOCKING PORTS 1-6", "bay", (212, 242, 36, 59), (21, 25), "below the bay, in the belly bulge: 4 AURAs, Tern, Remora"),
]
LADDER = (256, 46.5)   # the hub's ladder: a trunk through every deck
DECKS = [(5, 9, "DECK 1"), (9, 13, "DECK 2"), (13, 17, "DECK 3 (MAIN)"), (17, 21, "DECK 4"), (21, 26, "DECK 5 (BELLY)")]
SCHEMATIC = [("REACTOR (schematic)", (139, 161, 41, 55)), ("PORT ENGINE", (133, 200, 22, 30)), ("STBD ENGINE", (133, 200, 65, 73))]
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

def main():
    W, H = 1800, 1660
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    for x in range(0, W, 25): d.line([x, 0, x, H], fill=GRID)
    for y in range(0, H, 25): d.line([0, y, W, y], fill=GRID)
    d.text((40, 22), "AQUA NOVA: GENERAL ARRANGEMENT (BASIC)", font=F(30, True), fill=TXT)
    d.text((40, 60), "Rooms in the game, sized from their pictures and placed by how the scenes connect. 307 m long. Bow to the right, port up.", font=F(17), fill=DIM)

    # ---- 1. whole ship, top view and side view, 5 px per metre ----
    k, ox, oy = 5, 100, 110
    d.text((40, oy - 4), "TOP", font=F(16, True), fill=DIM)
    draw_hull(d, "top", ox, oy, k)
    Pt = lambda x, y: (ox + x * k, oy + y * k)
    for fx in FRAMES:
        for y in range(0, 96 * k, 10): d.line([ox + fx * k, oy + y, ox + fx * k, oy + y + 5], fill=(53, 79, 107), width=2)
    for name, b in SCHEMATIC: box(d, Pt, b, COL["eng"], dashed=True)
    for name, kind, b, s, note in ROOMS: box(d, Pt, b, COL[kind], dashed=kind == "future", w=1)
    d.text(Pt(30, 2), "TAIL BOOM: 8-15 m wide, 8 m deep", font=F(15), fill=DIM)
    d.text(Pt(60, 78), "WING ROOTS: the two engines, the reactor (as on the engineering schematic)", font=F(15), fill=COL["eng"])
    d.text(Pt(205, 88), "ROOMS IN THE GAME TODAY: the forward 80 m", font=F(15, True), fill=TXT)
    sy = oy + 96 * k + 30
    d.text((40, sy - 4), "SIDE", font=F(16, True), fill=DIM)
    draw_hull(d, "side", ox, sy, k)
    Ps = lambda x, y: (ox + x * k, sy + y * k)
    for name, kind, b, s, note in ROOMS:
        if kind != "future": box(d, Ps, (b[0], b[1], s[0], s[1]), COL[kind], w=1)
    for y0, y1, lbl in DECKS:
        d.line([*Ps(206, y1), *Ps(298, y1)], fill=(53, 79, 107), width=1)
    lx, ly = Ps(LADDER[0], 5); lx2, ly2 = Ps(LADDER[0], 25); d.line([lx, ly, lx2, ly2], fill=TXT, width=3)
    # scale bar
    bx, by = ox, sy + 32 * k + 18
    for i in range(0, 101, 10): d.line([bx + i * k, by, bx + i * k, by + (8 if i % 50 == 0 else 4)], fill=DIM, width=1)
    d.line([bx, by, bx + 100 * k, by], fill=DIM, width=2); d.text((bx + 100 * k + 8, by - 8), "100 m", font=F(14), fill=DIM)

    # ---- 2. forward body close up: main deck plan (deck 3), 13 px per metre ----
    k2, x0, x1, y0, y1 = 11, 208, 300, 24, 72
    px0, py0 = 70, by + 70
    d.text((40, py0 - 34), "MAIN DECK (DECK 3), FORWARD BODY", font=F(20, True), fill=TXT)
    draw_hull(d, "top", px0, py0, k2, x0, x1, y0, y1)
    P = lambda x, y: (px0 + (x - x0) * k2, py0 + (y - y0) * k2)
    for fx in (FRAMES[1],):
        a, b = P(fx, y0), P(fx, y1)
        for y in range(int(a[1]), int(b[1]), 12): d.line([a[0], y, a[0], y + 6], fill=(53, 79, 107), width=3)
    for name, kind, b, s, note in ROOMS:
        if name.startswith("DOCKING"): box(d, P, b, COL[kind], dashed=True); continue
        cx, cy = box(d, P, b, COL[kind], dashed=kind == "future", w=3)
        fs = 15 if (b[1] - b[0]) * k2 > 120 else 12
        lines = name.split(" ") if (b[1] - b[0]) * k2 < 110 and kind != "walk" else [name]
        if name.startswith("("): lines = ["SPARE", "DOOR"]
        hh = len(lines) * (fs + 3)
        for i, t in enumerate(lines):
            w = d.textlength(t, font=F(fs, True)); d.text((cx - w / 2, cy - hh / 2 + i * (fs + 3)), t, font=F(fs, True), fill=TXT if kind != "future" else DIM)
    a = P(*LADDER); d.ellipse([a[0] - 9, a[1] - 9, a[0] + 9, a[1] + 9], outline=TXT, width=3); d.text((a[0] - 30, a[1] + 14), "LADDER", font=F(11, True), fill=TXT)
    t = P(214, 59.6); d.text(t, "DOCKING PORTS 1-6 (deck 5, below)", font=F(13), fill=COL["bay"])
    t = P(233, 25.5); d.text(t, "BULKHEAD (FWD)", font=F(12), fill=DIM)
    # notes column
    nx, ny = px0 + (x1 - x0) * k2 + 30, py0 - 4
    d.text((nx, ny), "ROOMS (approx. size, from the art)", font=F(16, True), fill=TXT); ny += 28
    for name, kind, b, s, note in ROOMS:
        if kind == "future": continue
        d.rectangle([nx, ny + 3, nx + 12, ny + 15], fill=COL[kind]); d.text((nx + 20, ny), name, font=F(14, True), fill=TXT)
        words, line, out = note.split(" "), "", []
        for wd in words:
            if d.textlength(line + " " + wd, font=F(12)) > W - nx - 40: out.append(line); line = wd
            else: line = (line + " " + wd).strip()
        out.append(line)
        for i, t in enumerate(out): d.text((nx + 20, ny + 18 + i * 15), t, font=F(12), fill=DIM)
        ny += 26 + 15 * len(out)
    ny += 6
    d.text((nx, ny), "DECKS (forward body, about 4 m each)", font=F(16, True), fill=TXT); ny += 24
    for y0_, y1_, lbl in DECKS: d.text((nx + 20, ny), lbl, font=F(13), fill=DIM); ny += 18
    ny += 14; d.text((nx, ny), "TO DECIDE", font=F(16, True), fill=COL["ops"]); ny += 24
    for t in ["Engineering's power cores sit here, 90 m", "forward of the reactor on the engineering", "schematic (dashed orange, wing roots).", "Move one of them.", "",
              "Medical's sea window and the curved wall", "in Quarters need the outer hull: both rooms", "would run outboard to the ship's side.", "",
              "Everything aft of the launch bay (200 m)", "has no rooms yet: room to grow."]:
        d.text((nx + 4, ny), t, font=F(12), fill=DIM); ny += 16
    im.save(os.path.join(R, "docs/ship_map.png"))
    print("docs/ship_map.png", im.size)

if __name__ == "__main__":
    main()
