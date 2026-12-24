#!/usr/bin/env python3
"""Cuts the owner's sheets of radio faces (art_src/radio/radio_faces_<n>.png, 4 x 2 square cells) into the small pictures the radio head shows for ships at sea:
tablet/retro/assets/radio/<name>_original.jpg (128 px, smooth) and <name>.png (64 px, 64-colour palette). Which ship shows which face: tablet/js/art.js RADIO_FACES."""
import os, sys
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import crew_art
SRC = os.path.join(crew_art.ROOT, 'art_src', 'radio'); OUT = os.path.join(crew_art.ROOT, 'tablet', 'retro', 'assets', 'radio')
SHEETS = {'radio_faces_1': ['pirate_captain', 'poacher_bold', 'yacht_owner', 'merchant_master', 'habitat_chief', 'ridgeline_boss', 'patrol_captain', 'young_hand'],
          'radio_faces_2': ['old_fisher', 'fisherwoman', 'deckhand', 'ship_mate', 'tanker_captain', 'radio_officer', 'research_scientist', 'research_pilot'],
          'radio_faces_3': ['ferry_pilot', 'colony_elder', 'yacht_captain', 'smuggler_skipper', 'sub_pilot', 'supply_hand', 'harbour_inspector', 'raider_hand']}   # reading order
def main():
    os.makedirs(OUT, exist_ok=True)
    for sheet, names in SHEETS.items():
        im = Image.open(os.path.join(SRC, sheet + '.png')).convert('RGB'); w, h = im.width / 4, im.height / 2
        for i, n in enumerate(names):
            x, y = (i % 4) * w, (i // 4) * h; c = im.crop((round(x) + 6, round(y) + 6, round(x + w) - 6, round(y + h) - 6))   # inside the black lines
            c.resize((128, 128), Image.LANCZOS).save(os.path.join(OUT, f'{n}_original.jpg'), quality=90, optimize=True)
            crew_art.snap(c.resize((64, 64), Image.LANCZOS)).save(os.path.join(OUT, f'{n}.png')); print('made', n)
if __name__ == '__main__':
    main()
