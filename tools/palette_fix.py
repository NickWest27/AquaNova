#!/usr/bin/env python3
"""Move colour literals onto the 64-colour palette.  python3 tools/palette_fix.py [--root DIR] (--subtle | --big) [--dry]
--subtle: colours within SUBTLE of a palette colour (and black) go to the nearest one.  --big: everything left, with the overrides below.
Works on CSS, JS and HTML under tablet/ and ped/ of the root. Keeps alpha in rgba() and #RRGGBBAA."""
import json, re, sys, os
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
if "--root" in sys.argv: root = os.path.abspath(sys.argv[sys.argv.index("--root") + 1])
pal = [c.upper() for g in json.load(open(os.path.join(here, "..", "data/palette.json")))["groups"] for c in g["colors"]]
rgb = lambda h: tuple(int(h[i:i+2], 16) for i in (1, 3, 5))
dist = lambda a, b: sum((x-y)**2 for x, y in zip(a, b)) ** 0.5
def near(h): return min(pal, key=lambda p: dist(rgb(p), rgb(h)))
SUBTLE = 36
# big changes: where the nearest palette colour would lose the meaning (greens have no light palette green)
GREENS = ["#3DDC84", "#7DFFB0", "#6EE7A1", "#6FD36F", "#3FBF7F", "#A6F2C9", "#2F8F6D", "#1D4A2C"]
OVER = {g: "#3DDC84" for g in GREENS}   # slot 58 (owner, 2026-12-04)
OVER.update({"#64FFDA": "#5CD1D4"})
pat = re.compile(r"#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?=\s*[,)])")
def norm(h):
    h = h.upper()
    if len(h) == 4: h = "#" + "".join(c*2 for c in h[1:])
    return h
def target(h, mode):
    if h in pal: return None
    d = dist(rgb(h), rgb(near(h)))
    subtle = d <= SUBTLE or h == "#000000"
    if mode == "subtle": return near(h) if subtle else None
    if subtle: return near(h)
    return OVER.get(h) or near(h)
def sub(m, mode):
    s = m.group(0)
    if s.startswith("#"):
        h6 = norm(s[:7] if len(s) != 4 else s)[:7]; t = target(h6, mode)
        return s if t is None else t + (s[7:] if len(s) == 9 else "")
    n = [int(x) for x in re.findall(r"\d+", s)[:3]]; h = "#%02X%02X%02X" % tuple(n); t = target(h, mode)
    return s if t is None else s[:s.index("(") + 1] + ", ".join(str(int(t[i:i+2], 16)) for i in (1, 3, 5))
mode = "subtle" if "--subtle" in sys.argv else "big"; changed = {}
for base in ("tablet", "ped"):
    for d, _, fs in os.walk(os.path.join(root, base)):
        if "/assets" in d: continue
        for f in fs:
            if not f.endswith((".css", ".js", ".html")): continue
            p = os.path.join(d, f); s = open(p, errors="ignore").read(); n = pat.sub(lambda m: sub(m, mode), s)
            if n != s:
                changed[os.path.relpath(p, root)] = sum(1 for a, b in zip(pat.findall(s), pat.findall(n)) if a != b)
                if "--dry" not in sys.argv: open(p, "w").write(n)
print(f"{mode}: {sum(changed.values())} values in {len(changed)} files" + (" (dry run)" if "--dry" in sys.argv else ""))
