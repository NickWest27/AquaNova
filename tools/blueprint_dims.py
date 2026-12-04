#!/usr/bin/env python3
"""Draw dimensions on the Aqua Nova blueprint (owner's picture, 1152x864).  python3 tools/blueprint_dims.py
Length 307 m is the sister ship SeaQuest DSV 4600's (docs/SHIP_AND_PROPULSION.md); every other number is measured off the drawing with that scale.
Pixel positions were measured from the picture (hull mask): top view hull x 62-1003, wing tips y 52-351, hull beam y 118-292 at x 860, tail span y 140-264;
side view x 48-1026, tail height y 407-509, hull depth y 417-489 at x 700; front view span x 37-640, fin y 645-815."""
import os
from PIL import Image, ImageDraw, ImageFont
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 2   # draw at double size so the text is crisp
im = Image.open(os.path.join(R, "art_src/ship/aqua_nova_blueprint.jpg")).convert("RGB"); im = im.resize((im.width * S, im.height * S), Image.LANCZOS)
PAD = 70 * S; big = Image.new("RGB", (im.width, im.height + PAD), (12, 33, 61)); big.paste(im, (0, 0)); im = big
d = ImageDraw.Draw(im); LINE = (135, 220, 255); TXT = (255, 253, 245); BG = (12, 33, 61)
F = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 13 * S); Fs = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 10 * S)
P = lambda *v: [x * S for x in v]
def arrow(x, y, dx, dy):   # head at (x, y) pointing along (dx, dy)
    n = (dx * dx + dy * dy) ** .5; dx, dy = dx / n, dy / n; L, W = 9 * S, 3.2 * S
    d.polygon([(x, y), (x - dx * L - dy * W, y - dy * L + dx * W), (x - dx * L + dy * W, y - dy * L - dx * W)], fill=LINE)
def label(cx, cy, text, font=F):
    w = d.textlength(text, font=font); h = font.size
    d.rectangle([cx - w / 2 - 4 * S, cy - h / 2 - 2 * S, cx + w / 2 + 4 * S, cy + h / 2 + 3 * S], fill=BG); d.text((cx - w / 2, cy - h / 2 - S), text, font=font, fill=TXT)
def rlabel(cx, cy, text, font=F):
    w = int(d.textlength(text, font=font)) + 10 * S; h = font.size + 6 * S
    t = Image.new("RGBA", (w, h), BG + (255,)); ImageDraw.Draw(t).text((5 * S, 2 * S), text, font=font, fill=TXT); t = t.rotate(90, expand=True)
    im.paste(t.convert("RGB"), (int(cx - t.width / 2), int(cy - t.height / 2)))
def hdim(x0, x1, y, text, ext=None):
    """horizontal dimension between x0 and x1 at height y; ext = (y_from_0, y_from_1) extension line starts"""
    if ext:
        for x, e in ((x0, ext[0]), (x1, ext[1])): d.line(P(x, e, x, y + (6 if y > e else -6)), fill=LINE, width=S)
    d.line(P(x0, y, x1, y), fill=LINE, width=S); arrow(x0 * S, y * S, -1, 0); arrow(x1 * S, y * S, 1, 0); label((x0 + x1) / 2 * S, y * S, text)
def vdim(x, y0, y1, text, ext=None, font=None):
    if ext:
        for y, e in ((y0, ext[0]), (y1, ext[1])): d.line(P(e, y, x + (6 if x > e else -6), y), fill=LINE, width=S)
    d.line(P(x, y0, x, y1), fill=LINE, width=S); arrow(x * S, y0 * S, 0, -1); arrow(x * S, y1 * S, 0, 1); rlabel(x * S, (y0 + y1) / 2 * S, text, font or F)
def bar(x, y, px, m):
    d.line(P(x, y, x + px, y), fill=LINE, width=2 * S)
    for k in (0, .5, 1): d.line(P(x + px * k, y - 4, x + px * k, y + 4), fill=LINE, width=S)
    d.text(((x) * S, (y - 17) * S), f"0", font=Fs, fill=TXT); d.text(((x + px - 9) * S, (y - 17) * S), f"{m} m", font=Fs, fill=TXT)
# ---- top view (0.3262 m per px) ----
vdim(1120, 52, 351, "SPAN 98 m")
d.line(P(580, 52, 1120 + 6, 52), fill=LINE, width=S); d.line(P(580, 351, 1120 + 6, 351), fill=LINE, width=S)
vdim(1060, 118, 292, "BEAM 57 m"); d.line(P(860, 118, 1060 + 6, 118), fill=LINE, width=S); d.line(P(860, 292, 1060 + 6, 292), fill=LINE, width=S)
vdim(26, 140, 264, "TAIL SPAN 41 m"); d.line(P(100, 140, 26 + 6, 140), fill=LINE, width=S); d.line(P(100, 264, 26 + 6, 264), fill=LINE, width=S)
bar(200, 330, 153, 50)
# ---- side view (0.3139 m per px) ----
hdim(48, 1026, 548, "LENGTH OVERALL 307 m", ext=(500, 500))
vdim(1075, 417, 489, "DEPTH 23 m", font=Fs); d.line(P(700, 417, 1075 + 6, 417), fill=LINE, width=S); d.line(P(700, 489, 1075 + 6, 489), fill=LINE, width=S)
vdim(20, 407, 509, "TAIL 32 m"); d.line(P(100, 407, 20 + 6, 407), fill=LINE, width=S); d.line(P(100, 509, 20 + 6, 509), fill=LINE, width=S)
bar(200, 400, 159, 50)
# ---- front view (0.1641 m per px, set by the span) ----
hdim(37, 640, 840, "SPAN 98 m", ext=(735, 735))
bar(60, 800, 305, 50)
# ---- title block ----
tx, ty = 8, 868
d.rectangle(P(tx, ty, 1144, 858 + 70 - 6), outline=LINE, width=S, fill=BG)
d.text(((tx + 10) * S, (ty + 4) * S), "AQUA NOVA  ·  DEEP SEA RESEARCH SUBMARINE  ·  DIMENSIONS IN METRES", font=F, fill=TXT)
d.text(((tx + 10) * S, (ty + 24) * S), "Length 307 m is the sister ship's (SeaQuest DSV 4600). Every other figure is scaled from this drawing.", font=Fs, fill=LINE)
out = os.path.join(R, "art_src/ship/aqua_nova_blueprint_dims.png"); im.save(out); print(out, im.size)
