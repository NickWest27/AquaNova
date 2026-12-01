#!/usr/bin/env python3
"""The 120 m depth line for the whole map (owner, 2026-12-01: super cruise needs 120 m of water; mark that contour on the chart).
The rough layer only has 100 m steps and the fine 10 m tiles load only near the ship, so this collects the 120 m line from every fine tile
into one small file, data/seafloor/c120.json (the same encoding as rough.json), loaded at start with the rough layer. Tiny loops (a single
sounding) are dropped: from far away they are noise.   python3 tools/make_c120.py"""
import glob, json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FINE = os.path.join(ROOT, 'data', 'seafloor', 'fine')
OUT = os.path.join(ROOT, 'data', 'seafloor', 'c120.json')
LEVEL, MIN_PTS = -120, 6

def main():
    q, lines = None, []
    for f in sorted(glob.glob(os.path.join(FINE, '*.json'))):
        d = json.load(open(f)); q = q or d['q']
        for lv in d['levels']:
            if lv['l'] == LEVEL: lines += [p for p in lv['p'] if len(p) // 2 >= MIN_PTS]
    json.dump({'q': q, 'levels': [{'l': LEVEL, 'p': lines}]}, open(OUT, 'w'), separators=(',', ':'))
    print('c120.json:', len(lines), 'lines,', os.path.getsize(OUT) // 1024, 'KB')

if __name__ == '__main__':
    main()
