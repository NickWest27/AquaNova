#!/usr/bin/env python3
"""Where the game leaves the 64-colour palette (data/palette.json).  python3 tools/palette_audit.py [--png]
Scans CSS/JS/HTML colour literals under tablet/ and ped/, and the pixels of PNGs. Reports per file, with the nearest palette colour."""
import json, re, sys, os, collections
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pal = [c.upper() for g in json.load(open(os.path.join(ROOT, "data/palette.json")))["groups"] for c in g["colors"]]
rgb = lambda h: tuple(int(h[i:i+2], 16) for i in (1, 3, 5))
P = [(h, rgb(h)) for h in pal]
def near(c):
    return min(P, key=lambda p: sum((a-b)**2 for a, b in zip(p[1], c)))
def dist(c, h): return sum((a-b)**2 for a, b in zip(c, rgb(h))) ** 0.5
NAMED = {"white": "#FFFFFF", "black": "#000000", "red": "#FF0000", "gray": "#808080", "grey": "#808080", "transparent": None}
def norm(h):
    h = h.upper()
    if len(h) == 4: h = "#" + "".join(ch*2 for ch in h[1:])
    return h[:7]
pat = re.compile(r"#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)")
def parse(m):
    if m.startswith("#"): return norm(m)
    n = [int(float(x)) for x in re.findall(r"[\d.]+", m)[:3]]; return "#%02X%02X%02X" % tuple(n)
report = collections.defaultdict(collections.Counter)
for base in ("tablet", "ped"):
    for d, _, fs in os.walk(os.path.join(ROOT, base)):
        if "/assets" in d: continue
        for f in fs:
            if not f.endswith((".css", ".js", ".html")): continue
            p = os.path.join(d, f)
            for line in open(p, errors="ignore"):
                for m in pat.findall(line):
                    h = parse(m)
                    if h not in pal: report[os.path.relpath(p, ROOT)][h] += 1
tot = 0
print("== colour literals outside the palette (file: distinct / uses) ==")
for f, c in sorted(report.items(), key=lambda x: -sum(x[1].values())):
    print(f"{f}: {len(c)} / {sum(c.values())}"); tot += sum(c.values())
    for h, n in c.most_common(6): print(f"    {h} x{n}  nearest {near(rgb(h))[0]} (off {dist(rgb(h), near(rgb(h))[0]):.0f})")
print(f"TOTAL uses {tot}")
if "--png" in sys.argv:
    from PIL import Image
    print("\n== PNGs: pixels outside the palette ==")
    S = set(rgb(h) for h in pal); bad = 0
    for d, _, fs in os.walk(os.path.join(ROOT, "tablet")):
        for f in fs:
            if not f.endswith(".png"): continue
            p = os.path.join(d, f); im = Image.open(p).convert("RGBA"); cnt = collections.Counter(px[:3] for px in im.getdata() if px[3] > 8)
            off = {c: n for c, n in cnt.items() if c not in S}; n_off = sum(off.values()); n_all = sum(cnt.values()) or 1
            if n_off: bad += 1; print(f"{os.path.relpath(p, ROOT)} {im.size}: {len(off)} colours, {100*n_off/n_all:.0f}% of pixels off")
    print(f"{bad} PNGs off palette")
