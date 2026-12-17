#!/usr/bin/env python3
"""The LOGBOOKS page of the Log station (a logbook is a campaign: the player text says logbook): mockups on the 320 x 240 grid at 3x (the 1180 x 820 iPad view), HD look. Writes docs/mockups/logbooks_*.png.  python3 tools/mockup_campaigns.py
Static drawings, not the live page."""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BG, PANEL, RING, RINGO, LBL, TXT, WHITE, DIM, AMB, YEL, OK, BAD, KEY = '#0B0F1A', '#12161F', '#1C7082', '#36B0BA', '#87DCFF', '#A6BCCF', '#D8E6F2', '#4A6582', '#FFA300', '#FFEC27', '#3DDC84', '#E04358', '#1D2B53'
class Pg:
    def __init__(s): s.h = []
    def box(s, x, y, w, h, bd=RING, fill=PANEL, bw=1): s.h.append(f'<div style="left:{x*3}px;top:{y*3}px;width:{w*3-2*bw*3}px;height:{h*3-2*bw*3}px;border:{bw*3}px solid {bd};background:{fill}"></div>')
    def t(s, x, y, txt, col=WHITE, sz=1, al='left', w=None):
        txt = txt.replace('&', '&amp;').replace('<', '&lt;'); fs = 8 * sz * 3 * 1.18
        pos = f'left:{x*3}px' if al == 'left' else (f'right:{(320-x)*3}px' if al == 'right' else f'left:{(x-(w or 100)/2)*3}px;width:{(w or 100)*3}px;text-align:center')
        s.h.append(f'<span style="{pos};top:{y*3}px;color:{col};font-size:{fs}px;line-height:{8*sz*3}px">{txt}</span>')
    def btn(s, x, y, w, h, txt, col=LBL, bd=RING, fill=KEY): s.box(x, y, w, h, bd, fill); s.t(x + w / 2, y + (h - 8) / 2, txt[: (w - 2) // 6], col, 1, 'c', w)
    def para(s, x, y, text, cols, col=TXT, max_lines=99, pitch=9):
        lines, line = [], ''
        for w in text.split():
            if not line: line = w
            elif len(line) + 1 + len(w) <= cols: line += ' ' + w
            else: lines.append(line); line = w
        lines.append(line)
        for i, l in enumerate(lines[:max_lines]): s.t(x, y + i * pitch, l, col)
        return len(lines[:max_lines])
    def chrome(s, tab='LOGBOOKS'):
        s.box(0, 0, 320, 240, BG, BG, 0); s.box(0, 0, 320, 19, '#0C213D', '#0C213D', 0); s.box(0, 18, 320, 1, RING, RING, 0)
        s.btn(3, 2, 68, 14, '< QUARTERS'); s.t(78, 6, 'LOGBOOK', WHITE); s.t(250, 6, 'SPD 4.2 DEP 48', DIM, 1, 'right')
        s.btn(276, 1, 34, 16, 'PED', LBL, '#526075', '#12161F')
        for i, n in enumerate(['ENTRIES', 'STANDINGS', 'ACCOUNTS', 'LOGBOOKS']): s.btn(3 + i * 60, 21, 58, 15, n, '#0B0F1A' if n == tab else LBL, RING, '#5CD1D4' if n == tab else KEY)
    def save(s, name):
        html = f'<html><body style="margin:0;background:#05080f;width:1180px;height:820px;display:flex;align-items:center;justify-content:center"><div style="position:relative;width:960px;height:720px;font-family:\'DejaVu Sans Mono\',monospace;font-weight:700;overflow:hidden;background:{BG}"><style>div>div,span{{position:absolute;box-sizing:content-box;white-space:pre}}</style>' + ''.join(s.h) + '</div></body></html>'
        open('/tmp/mk2.html', 'w').write(html)
        with sync_playwright() as p:
            b = smoke.launch(p); pg = b.new_page(viewport={'width': 1180, 'height': 820}); pg.goto('file:///tmp/mk2.html'); pg.wait_for_timeout(300); pg.screenshot(path=f'{R}/docs/mockups/{name}.png'); b.close()
ROWS = [
    ('SEA TRIALS', 'The Aqua Nova in the dry dock: sea trials and a first look at the ship.', 'J. MERCER  DAY 12  14 POINTS', True),
    ('FREE PLAY', 'The whole ship is open and the crew are at their posts. No story to follow.', 'J. MERCER  DAY 3  2 POINTS', False),
    ('THE LONG DIVE', 'A logbook from another Captain.', 'NOT STARTED  1 POINT', False),
    ('NORTHERN BANKS', 'Survey the cold banks before the ice returns.', 'NOT STARTED  1 POINT', False),
]
def one(s, t, text, cols, col):   # one line, cut with two dots when it is too long
    s.t(t[0], t[1], text if len(text) <= cols else text[: cols - 2] + '..', col)
def shelf():
    p = Pg(); p.chrome(); p.t(6, 40, 'LOGBOOKS ON THE SHELF', LBL)
    for i, (n, d, st, on) in enumerate(ROWS[:4]):
        y = 49 + i * 40; p.box(3, y, 299, 38, OK if on else RING, '#0C213D' if on else PANEL, 2 if on else 1)
        p.t(8, y + 4, n, WHITE)
        if on: p.box(8 + 6 * len(n) + 6, y + 3, 44, 11, OK, OK, 0); p.t(8 + 6 * len(n) + 28, y + 5, 'PLAYING', '#0B0F1A', 1, 'c', 44)
        one(p, (8, y + 15), d, 31, TXT); p.t(8, y + 26, st, LBL)
        bx = 186
        if not on: p.btn(bx, y + 3, 112, 15, 'LOAD', '#0B0F1A', OK, OK)
        else: p.btn(bx, y + 3, 112, 15, 'YOU ARE HERE', DIM, RING, '#0C213D')
        p.btn(bx, y + 20, 54, 15, 'RESTART'); p.btn(bx + 56, y + 20, 56, 15, 'EXPORT')
    p.box(304, 49, 7, 158, RINGO, '#071324'); p.box(305, 56, 5, 70, RINGO, RINGO, 0)
    p.btn(3, 211, 148, 16, 'IMPORT A FILE', LBL); p.btn(155, 211, 147, 16, 'ADD FROM THE LIBRARY', LBL)
    p.t(6, 230, 'Tap a logbook for its restore points.', DIM)
    p.save('logbooks_shelf')
def points():
    p = Pg(); p.chrome(); p.t(6, 40, 'FREE PLAY: RESTORE POINTS', LBL); p.btn(230, 37, 72, 13, 'BACK', DIM)
    pts = [('M.LOG-0003', 'Survey filed: Mystic Reef', 'DAY 3  14:20'), ('M.LOG-0002', 'Orders accepted', 'DAY 2  09:05'), ('M.LOG-0001', 'The opening entry', 'DAY 1  06:00')]
    for i, (e, t, d) in enumerate(pts):
        y = 52 + i * 34; p.box(3, y, 299, 32, RING, PANEL); p.t(8, y + 4, e, YEL); p.t(8, y + 14, t, WHITE); p.t(8, y + 23, d, LBL)
        p.btn(212, y + 8, 84, 16, 'RESTORE', '#0B0F1A', OK, OK) if i else p.btn(212, y + 8, 84, 16, 'NEWEST', DIM, RING, '#0C213D')
    p.box(304, 52, 7, 100, RINGO, '#071324'); p.box(305, 54, 5, 40, RINGO, RINGO, 0)
    p.btn(3, 162, 100, 16, 'LOAD THIS ONE', '#0B0F1A', OK, OK); p.btn(106, 162, 90, 16, 'EXPORT'); p.btn(199, 162, 100, 16, 'REMOVE', BAD, BAD)
    p.t(6, 184, 'RESTORE returns the ship to that moment.', DIM); p.t(6, 194, 'Later entries in this logbook are removed.', DIM)
    p.save('logbooks_restore_points')
def what(dup):
    p = Pg(); p.chrome(); p.box(3, 40, 314, 196, RINGO, '#0C213D', 2); p.t(10, 45, 'WHAT IS THIS LOGBOOK?', AMB); p.t(10, 56, 'THE LONG DIVE', WHITE, 2)
    n = p.para(10, 76, 'A logbook from another Captain. The Aqua Nova leaves Woods Hole for the northern banks with a new crew roster and a harder first month.', 49, TXT, 3, 9)
    y = 76 + n * 9 + 4
    p.t(10, y, 'OPENING', LBL); p.t(60, y, '"Captain, the Alliance has ch.."', YEL); y += 10
    p.t(10, y, 'STORY MISSIONS', LBL); p.t(100, y, '12', WHITE); p.t(130, y, 'STARTS', LBL); p.t(172, y, 'FROM THE BEGINNING', WHITE); y += 10
    p.t(10, y, 'FILE', LBL); p.t(40, y, 'LB-LongDive-741020  VERSION 1.2', TXT); y += 12
    if dup:
        p.box(8, y, 304, 38, AMB, '#2B2A33'); p.t(13, y + 5, 'YOU ALREADY HAVE A COPY OF THIS LOGBOOK', AMB); p.t(13, y + 16, 'THE LONG DIVE, DAY 5, ON YOUR SHELF.', TXT); p.t(13, y + 27, 'Keep both, or load the one you have.', DIM); y += 42
    else:
        p.t(10, y, 'It goes on the shelf. It is not loaded until you tap LOAD.', DIM); y += 12
    if dup:
        p.btn(8, 212, 98, 17, 'KEEP BOTH', '#0B0F1A', OK, OK); p.btn(108, 212, 130, 17, 'LOAD THE ONE I HAVE'); p.btn(240, 212, 72, 17, 'NOT NOW', DIM)
    else:
        p.btn(8, 212, 150, 17, 'ADD TO THE SHELF', '#0B0F1A', OK, OK); p.btn(162, 212, 100, 17, 'NOT NOW', DIM)
    p.save('logbooks_what_is_this_dup' if dup else 'logbooks_what_is_this')
def bad_file():
    p = Pg(); p.chrome(); p.box(3, 40, 314, 110, BAD, '#2B2A33', 2); p.t(10, 45, 'THIS FILE CANNOT BE ADDED', BAD); p.t(10, 60, 'This logbook has no opening entry (M.LOG-0001).', WHITE)
    p.t(10, 76, 'Nothing was changed on your shelf.', TXT); p.btn(10, 120, 100, 17, 'OK', '#0B0F1A', OK, OK); p.save('logbooks_error')
def confirm(kind):
    p = Pg(); p.chrome(); p.t(6, 40, 'LOGBOOKS ON THE SHELF', DIM)
    for i, (n, d, st, on) in enumerate(ROWS[:2]): y = 49 + i * 40; p.box(3, y, 299, 38, RING, PANEL); p.t(8, y + 4, n, DIM)
    col = BAD if kind == 'remove' else AMB
    p.box(14, 66, 292, 132, col, '#0C213D', 2)
    if kind == 'load':
        p.t(22, 72, 'LOAD FREE PLAY?', AMB); p.para(22, 86, 'The game you are playing, Sea Trials, day 12, stays in its own logbook exactly as you leave it. Load it again from here.', 44, TXT, 4, 9)
        p.para(22, 126, 'Free Play asks for your name the first time: each logbook keeps its own.', 44, DIM, 2, 9); p.btn(22, 170, 120, 17, 'LOAD FREE PLAY', '#0B0F1A', OK, OK); p.btn(148, 170, 80, 17, 'NOT NOW', DIM)
    elif kind == 'restart':
        p.t(22, 72, 'RESTART SEA TRIALS?', AMB); p.para(22, 86, 'The logbook goes back to its first entry, M.LOG-0001. Every later entry, with its restore point, is lost: the ship, the money, the crew meetings.', 44, TXT, 4, 9)
        p.para(22, 126, 'Export the logbook first if you want a copy.', 44, DIM, 2, 9); p.btn(22, 170, 120, 17, 'RESTART', '#0B0F1A', AMB, AMB); p.btn(148, 170, 80, 17, 'NOT NOW', DIM)
    elif kind == 'restore':
        p.t(22, 72, 'RESTORE M.LOG-0002?', AMB); p.para(22, 86, 'Free Play returns to day 2, 09:05: the ship and its missions as they were. Entry M.LOG-0003 and any later ones are removed.', 44, TXT, 4, 9)
        p.para(22, 126, 'This cannot be undone. Export the logbook first if you want a copy.', 44, DIM, 2, 9); p.btn(22, 170, 120, 17, 'RESTORE', '#0B0F1A', AMB, AMB); p.btn(148, 170, 80, 17, 'NOT NOW', DIM)
    else:
        p.t(22, 72, 'REMOVE FREE PLAY?', BAD); p.para(22, 86, 'The logbook and its game are deleted from this device. A fresh copy can be added again from the library.', 44, TXT, 4, 9)
        p.btn(22, 170, 120, 17, 'REMOVE', '#0B0F1A', BAD, BAD); p.btn(148, 170, 80, 17, 'NOT NOW', DIM)
    p.save('logbooks_confirm_' + kind)
def library():
    p = Pg(); p.chrome(); p.t(6, 40, 'LIBRARY: THE LOGBOOKS THAT COME WITH THE GAME', LBL)
    for i, (n, d, on) in enumerate([('SEA TRIALS', 'The Aqua Nova in the dry dock: sea trials and a first look at the ship.', True), ('FREE PLAY', 'The whole ship is open and the crew are at their posts. No story to follow.', True)]):
        y = 50 + i * 50; p.box(3, y, 314, 46, RING, PANEL); p.t(8, y + 4, n, WHITE); p.para(8, y + 14, d, 34, TXT, 2, 9)
        p.t(8, y + 35, 'ON YOUR SHELF', OK) if on else None
        p.btn(206, y + 6, 104, 15, 'ADD FRESH COPY'); p.btn(206, y + 25, 104, 15, 'WHAT IS THIS?', DIM)
    p.t(6, 156, 'A fresh copy starts at M.LOG-0001 and goes on the shelf.', DIM)
    p.btn(3, 194, 108, 17, 'BACK TO THE SHELF'); p.save('logbooks_library')
shelf(); points(); what(False); what(True); bad_file(); confirm('load'); confirm('restart'); confirm('restore'); confirm('remove'); library(); print('wrote docs/mockups/logbooks_*.png')
