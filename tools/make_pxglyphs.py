#!/usr/bin/env python3
"""Writes tablet/js/pxglyphs.js: the AQ Pixel glyph table (from tools/make_font.py) as a JS module, for screens drawn on a native
320x240 canvas (the engineering computer). Run after editing a glyph in make_font.py.   python3 tools/make_pxglyphs.py"""
import os, json
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(R, "tools/make_font.py"), encoding="utf-8").read()
i = src.index("G = {"); j = src.index("\n}", i) + 2
ns = {}; exec(src[i:j], ns)
G = {k: [v[0], v[1]] for k, v in ns["G"].items()}
out = os.path.join(R, "tablet/js/pxglyphs.js")
open(out, "w", encoding="utf-8").write("// Made by tools/make_pxglyphs.py from tools/make_font.py: do not edit. char: [first row, 'rows of 5 / ...']. Cell 5 x 8, advance 6.\n"
    "export const GLYPHS = " + json.dumps(G, ensure_ascii=False, separators=(",", ":")) + ";\n")
print(len(G), "glyphs ->", os.path.relpath(out, R))
