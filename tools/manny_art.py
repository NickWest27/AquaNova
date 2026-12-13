#!/usr/bin/env python3
"""Manny Tavares (yard foreman, a contact; key `yardForeman` in art.js) from the owner's two pictures in art_src/crew/manny/:
  manny_tavares_portrait.png (1254 x 1254)      -> crew/yardForeman_original.jpg (512 x 512), crew/yardForeman.png (64 x 64 palette copy)
  manny_tavares_dialogue_frame.png (1448 x 1086) -> crew/yardForeman_scene_original.jpg (1024 x 765), crew/yardForeman_scene.png (320 x 240 palette copy)
The owner did not like the chalk anchor on the hull in the dialogue frame: it is wiped (OpenCV inpaint) and a clean, symmetric one is drawn,
the same chalk white but fainter on the steel (art_src/crew/manny/manny_tavares_dialogue_frame_clean.png is the result; the original stays).
Needs: pip install opencv-python-headless numpy.   python3 tools/manny_art.py"""
import os, sys
import numpy as np, cv2
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import crew_art
ROOT = crew_art.ROOT; SRC = os.path.join(ROOT, 'art_src', 'crew', 'manny'); OUT = crew_art.OUT
ANCHOR_BOX = (1250, 275, 1356, 420)   # where the owner's anchor is, in the 1448 x 1086 frame

def clean_frame():
    im = Image.open(os.path.join(SRC, 'manny_tavares_dialogue_frame.png')).convert('RGB'); a = np.array(im)
    x0, y0, x1, y1 = ANCHOR_BOX; box = a[y0:y1, x0:x1].astype(int)
    chalk = (box.min(-1) > 105) | ((box.sum(-1) > 330) & (box[..., 0] - box[..., 2] < 25))   # the grey-white strokes
    m = cv2.dilate(chalk.astype(np.uint8) * 255, np.ones((5, 5), np.uint8))
    full = np.zeros(a.shape[:2], np.uint8); full[y0:y1, x0:x1] = m
    fixed = cv2.inpaint(cv2.cvtColor(a, cv2.COLOR_RGB2BGR), full, 6, cv2.INPAINT_TELEA); fixed = Image.fromarray(cv2.cvtColor(fixed, cv2.COLOR_BGR2RGB))
    # a simple symmetric anchor in chalk white, faint on the steel (about 45% strength), drawn big and set down so the lines are soft pixels
    S = 4; w, h = (x1 - x0), (y1 - y0); ov = Image.new('L', (w * S, h * S), 0); d = ImageDraw.Draw(ov); cx = (1304 - x0) * S; lw = 3 * S
    top = (292 - y0) * S; r = 9 * S
    d.ellipse((cx - r, top, cx + r, top + 2 * r), outline=255, width=lw)                       # ring
    d.line((cx, top + 2 * r, cx, (398 - y0) * S), fill=255, width=lw)                          # shaft
    d.line((cx - 24 * S, (324 - y0) * S, cx + 24 * S, (324 - y0) * S), fill=255, width=lw)     # stock
    ay = (372 - y0) * S; rx, ry = 33 * S, 26 * S
    d.arc((cx - rx, ay - ry, cx + rx, ay + ry), 0, 180, fill=255, width=lw)                    # the crescent of the arms: its bottom meets the foot of the shaft (y 398)
    for sx in (-1, 1):                                                                          # a fluke at the tip of each arm, pointing up and out
        ex = cx + sx * rx
        d.polygon([(ex + sx * 2 * S, ay - 15 * S), (ex + sx * 11 * S, ay + 4 * S), (ex - sx * 7 * S, ay + 4 * S)], fill=255)
    ov = ov.resize((w, h), Image.LANCZOS).point(lambda v: int(v * 0.45))
    patch = fixed.crop(ANCHOR_BOX); chalkc = Image.new('RGB', (w, h), (205, 210, 220)); patch.paste(chalkc, (0, 0), ov); fixed.paste(patch, ANCHOR_BOX[:2])
    fixed.save(os.path.join(SRC, 'manny_tavares_dialogue_frame_clean.png')); return fixed

def main():
    scene = clean_frame()
    scene.resize((1024, 765), Image.LANCZOS).save(os.path.join(OUT, 'yardForeman_scene_original.jpg'), quality=90, optimize=True)
    crew_art.snap(scene.resize((320, 240), Image.LANCZOS)).save(os.path.join(OUT, 'yardForeman_scene.png'))
    face = Image.open(os.path.join(SRC, 'manny_tavares_portrait.png')).convert('RGB')
    face.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, 'yardForeman_original.jpg'), quality=90, optimize=True)
    crew_art.snap(face.resize((64, 64), Image.LANCZOS)).save(os.path.join(OUT, 'yardForeman.png')); print('made yardForeman')
if __name__ == '__main__':
    main()
