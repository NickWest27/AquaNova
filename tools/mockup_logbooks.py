#!/usr/bin/env python3
"""The LOGBOOKS page of the Log station (a logbook is a campaign: the player text says logbook; a file browser: LOADED or EJECTED): mockups on the 320 x 240 grid at 3x (the 1180 x 820 iPad view), HD look. Writes docs/mockups/logbooks_*.png.  python3 tools/mockup_campaigns.py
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
    ('SEA TRIALS', 'The Aqua Nova in the dry dock: sea trials and a first look at the ship.', 'J. MERCER  DAY 12  14 ENTRIES', True),
    ('FREE PLAY', 'The whole ship is open and the crew are at their posts. No story to follow.', 'J. MERCER  DAY 3  2 ENTRIES', False),
    ('THE LONG DIVE', 'A logbook from another Captain.', 'NEVER LOADED  1 ENTRY', False),
    ('NORTHERN BANKS', 'Survey the cold banks before the ice returns.', 'NEVER LOADED  1 ENTRY', False),
]
def one(s, t, text, cols, col):   # one line, cut with two dots when it is too long
    s.t(t[0], t[1], text if len(text) <= cols else text[: cols - 2] + '..', col)
def files(loaded=True):
    p = Pg(); p.chrome(); p.t(6, 40, 'LOGBOOK FILES ON THIS DEVICE', LBL)
    if not loaded: p.t(300, 40, 'NONE LOADED', AMB, 1, 'right')
    for i, (n, d, st, on) in enumerate(ROWS[:4]):
        on = on and loaded; y = 49 + i * 40; p.box(3, y, 299, 38, OK if on else RING, '#0C213D' if on else PANEL, 2 if on else 1)
        p.t(8, y + 4, n, WHITE)
        tag = 'LOADED' if on else 'EJECTED'
        p.box(8 + 6 * len(n) + 6, y + 3, 6 * len(tag) + 6, 11, OK if on else DIM, OK if on else '#283040', 0); p.t(8 + 6 * len(n) + 9 + 3 * len(tag), y + 5, tag, '#0B0F1A' if on else TXT, 1, 'c', 6 * len(tag) + 6)
        one(p, (8, y + 15), d, 31, TXT); p.t(8, y + 26, st, LBL)
        bx = 186
        if on: p.btn(bx, y + 3, 112, 15, 'EJECT', '#0B0F1A', AMB, AMB)
        else: p.btn(bx, y + 3, 112, 15, 'LOAD', '#0B0F1A', OK, OK)
        p.btn(bx, y + 20, 54, 15, 'EXPORT'); p.btn(bx + 56, y + 20, 56, 15, 'REMOVE', DIM if on else BAD, RING if on else BAD, '#0C213D' if on else KEY)
    p.box(304, 49, 7, 158, RINGO, '#071324'); p.box(305, 56, 5, 70, RINGO, RINGO, 0)
    p.btn(3, 211, 148, 16, 'IMPORT A FILE', LBL); p.btn(155, 211, 147, 16, 'ADD FROM THE LIBRARY', LBL)
    p.t(6, 230, 'Load one logbook at a time.' if loaded else 'Load a logbook to play.', DIM)
    p.save('logbooks_files' if loaded else 'logbooks_none_loaded')
def entries(none=False):
    p = Pg(); p.chrome('ENTRIES')
    if none:
        p.box(3, 40, 314, 120, RING, PANEL); p.t(160, 62, 'NO LOGBOOK LOADED', AMB, 2, 'c', 300); p.para(20, 90, 'The Entries tab shows the entries of the logbook that is loaded. Load one from the LOGBOOKS tab: its entries appear here and the game returns to the latest.', 46, TXT, 4, 9)
        p.btn(20, 130, 150, 17, 'GO TO LOGBOOKS', '#0B0F1A', OK, OK); p.save('logbooks_entries_none'); return
    p.t(6, 40, 'SEA TRIALS', WHITE); p.btn(190, 37, 112, 13, '+ NEW ENTRY', '#0B0F1A', OK, OK)
    pts = [('M.LOG-0014', 'Survey filed: Mystic Reef', 'DAY 12  16:40', 'GAME', True), ('J.NOTE-0013', 'Check the starboard thruster', 'DAY 12  11:02', 'YOU', False), ('M.LOG-0012', 'Orders accepted', 'DAY 11  09:05', 'GAME', False), ('M.LOG-0001', 'Welcome aboard, Captain', 'DAY 1  06:00', 'GAME', False)]
    for i, (e, t, d, who, now) in enumerate(pts):
        y = 52 + i * 38; p.box(3, y, 299, 36, OK if now else RING, '#0C213D' if now else PANEL, 2 if now else 1); p.t(8, y + 4, e, YEL); p.box(8 + 6 * len(e) + 6, y + 3, 6 * len(who) + 6, 10, RING, '#1D2B53', 0); p.t(8 + 6 * len(e) + 9 + 3 * len(who), y + 4, who, LBL, 1, 'c', 6 * len(who) + 6)
        p.t(8, y + 15, t, WHITE); p.t(8, y + 25, d + ('  LATEST' if now else '') + ('  FIRST' if e == 'M.LOG-0001' else ''), OK if now else LBL)
        p.btn(212, y + 10, 84, 16, 'YOU ARE HERE', DIM, RING, '#0C213D') if now else p.btn(212, y + 10, 84, 16, 'RESTORE', '#0B0F1A', AMB, AMB)
    p.box(304, 52, 7, 156, RINGO, '#071324'); p.box(305, 54, 5, 40, RINGO, RINGO, 0)
    p.t(6, 212, 'Every entry is a restore point.', DIM); p.t(6, 222, 'RESTORE M.LOG-0001 restarts the logbook.', DIM)
    p.save('logbooks_entries')
def what(dup):
    p = Pg(); p.chrome(); p.box(3, 40, 314, 196, RINGO, '#0C213D', 2); p.t(10, 45, 'WHAT IS THIS LOGBOOK?', AMB); p.t(10, 56, 'THE LONG DIVE', WHITE, 2)
    n = p.para(10, 76, 'A logbook from another Captain. The Aqua Nova leaves Woods Hole for the northern banks with a new crew roster and a harder first month.', 49, TXT, 3, 9)
    y = 76 + n * 9 + 4
    p.t(10, y, 'OPENING', LBL); p.t(60, y, '"Captain, the Alliance has ch.."', YEL); y += 10
    p.t(10, y, 'STORY MISSIONS', LBL); p.t(100, y, '12', WHITE); p.t(130, y, 'ENTRIES', LBL); p.t(172, y, '1', WHITE); y += 10
    p.t(10, y, 'FILE', LBL); p.t(40, y, 'LB-LongDive-741020  VERSION 1.2', TXT); y += 12
    if dup:
        p.box(8, y, 304, 38, AMB, '#2B2A33'); p.t(13, y + 5, 'YOU ALREADY HAVE A COPY OF THIS LOGBOOK', AMB); p.t(13, y + 16, 'THE LONG DIVE, DAY 5, ON THIS DEVICE.', TXT); p.t(13, y + 27, 'Keep both files, or load the one you have.', DIM); y += 42
    else:
        p.t(10, y, 'It is added ejected. Tap LOAD to play it.', DIM); y += 12
    if dup:
        p.btn(8, 212, 98, 17, 'KEEP BOTH', '#0B0F1A', OK, OK); p.btn(108, 212, 130, 17, 'LOAD THE ONE I HAVE'); p.btn(240, 212, 72, 17, 'NOT NOW', DIM)
    else:
        p.btn(8, 212, 150, 17, 'ADD TO THE LIST', '#0B0F1A', OK, OK); p.btn(162, 212, 100, 17, 'NOT NOW', DIM)
    p.save('logbooks_what_is_this_dup' if dup else 'logbooks_what_is_this')
def bad_file():
    p = Pg(); p.chrome(); p.box(3, 40, 314, 110, BAD, '#2B2A33', 2); p.t(10, 45, 'THIS FILE CANNOT BE ADDED', BAD); p.t(10, 60, 'This logbook has no opening entry (M.LOG-0001).', WHITE)
    p.t(10, 76, 'Nothing was changed.', TXT); p.btn(10, 120, 100, 17, 'OK', '#0B0F1A', OK, OK); p.save('logbooks_error')
def confirm(kind):
    entries_tab = kind.startswith('restore')
    p = Pg(); p.chrome('ENTRIES' if entries_tab else 'LOGBOOKS'); p.t(6, 40, 'SEA TRIALS' if entries_tab else 'LOGBOOK FILES ON THIS DEVICE', DIM)
    for i in range(2): y = 49 + i * 40; p.box(3, y, 299, 38, RING, PANEL)
    col = BAD if kind in ('remove', 'eject') else AMB
    p.box(10, 62, 300, 140, col, '#0C213D', 2)
    if kind == 'eject':
        p.t(18, 68, 'EJECT SEA TRIALS?', BAD); p.para(18, 82, 'The game stops and the ship is put away. Everything since your last entry is lost: the ship, its position, its money and its missions, as they are now.', 46, TXT, 4, 9)
        p.para(18, 122, 'Only what is saved as a logbook entry stays in the file. No logbook is loaded until you load one.', 46, DIM, 3, 9); p.btn(18, 172, 120, 17, 'EJECT', '#0B0F1A', BAD, BAD); p.btn(144, 172, 80, 17, 'NOT NOW', DIM)
    elif kind == 'load':
        p.t(18, 68, 'LOAD FREE PLAY?', AMB); p.para(18, 82, 'Sea Trials is loaded: it is ejected first, and anything in it that is not saved as an entry is lost.', 46, TXT, 3, 9)
        p.para(18, 112, 'Free Play: 2 entries go into the Entries tab and the game returns to the latest, M.LOG-0002, day 3. It asks for your name the first time.', 46, DIM, 3, 9); p.btn(18, 172, 120, 17, 'LOAD FREE PLAY', '#0B0F1A', OK, OK); p.btn(144, 172, 80, 17, 'NOT NOW', DIM)
    elif kind == 'restore':
        p.t(18, 68, 'RESTORE M.LOG-0012?', AMB); p.para(18, 82, 'Sea Trials returns to day 11, 09:05: the ship and its missions as they were. The entries after it, M.LOG-0013 and M.LOG-0014, are removed.', 46, TXT, 4, 9)
        p.para(18, 122, 'This cannot be undone. Export the logbook first if you want a copy.', 46, DIM, 2, 9); p.btn(18, 172, 120, 17, 'RESTORE', '#0B0F1A', AMB, AMB); p.btn(144, 172, 80, 17, 'NOT NOW', DIM)
    elif kind == 'restore_first':
        p.t(18, 68, 'RESTART SEA TRIALS?', AMB); p.para(18, 82, 'M.LOG-0001 is the first entry: restoring it restarts the logbook. The ship goes back to the beginning and every later entry is removed.', 46, TXT, 4, 9)
        p.para(18, 122, 'This cannot be undone. Export the logbook first if you want a copy.', 46, DIM, 2, 9); p.btn(18, 172, 120, 17, 'RESTART', '#0B0F1A', AMB, AMB); p.btn(144, 172, 80, 17, 'NOT NOW', DIM)
    else:
        p.t(18, 68, 'REMOVE FREE PLAY?', BAD); p.para(18, 82, 'The logbook file is deleted from this device, with all its entries. Export it first if you want to keep it. A fresh copy of a shipped logbook can be added again from the library.', 46, TXT, 5, 9)
        p.btn(18, 172, 120, 17, 'REMOVE', '#0B0F1A', BAD, BAD); p.btn(144, 172, 80, 17, 'NOT NOW', DIM)
    p.save('logbooks_confirm_' + kind)
def library():
    p = Pg(); p.chrome(); p.t(6, 40, 'LIBRARY: THE LOGBOOKS THAT COME WITH THE GAME', LBL)
    for i, (n, d, on) in enumerate([('SEA TRIALS', 'The Aqua Nova in the dry dock: sea trials and a first look at the ship.', True), ('FREE PLAY', 'The whole ship is open and the crew are at their posts. No story to follow.', True)]):
        y = 50 + i * 50; p.box(3, y, 314, 46, RING, PANEL); p.t(8, y + 4, n, WHITE); p.para(8, y + 14, d, 34, TXT, 2, 9)
        p.t(8, y + 35, 'ON THIS DEVICE', OK) if on else None
        p.btn(206, y + 6, 104, 15, 'ADD FRESH COPY'); p.btn(206, y + 25, 104, 15, 'WHAT IS THIS?', DIM)
    p.t(6, 156, 'A fresh copy starts at M.LOG-0001 and is added ejected.', DIM)
    p.btn(3, 194, 108, 17, 'BACK TO THE LIST'); p.save('logbooks_library')
files(True); files(False); entries(False); entries(True); what(False); what(True); bad_file(); [confirm(k) for k in ('eject', 'load', 'restore', 'restore_first', 'remove')]; library(); print('wrote docs/mockups/logbooks_*.png')
