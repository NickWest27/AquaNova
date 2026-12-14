#!/usr/bin/env python3
"""B-056 mockups: the Comms contacts page as a modern aircraft radio head (two options), drawn on the 320 x 240 grid at 3x (the 1180 x 820 iPad view). Writes docs/mockups/radio_a.png and radio_b.png.  python3 tools/mockup_radio.py"""
import os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
BG, PANEL, RING, RINGO, LBL, TXT, WHITE, DIM, AMB, YEL, OK, BAD = '#0B0F1A', '#162033', '#1C7082', '#36B0BA', '#87DCFF', '#A6BCCF', '#D8E6F2', '#4A6582', '#FFA300', '#FFEC27', '#00E436', '#FF004D'
PIC = 'file://' + R + '/tablet/retro/assets/contacts/okafor_tight.png'
class Pg:
    def __init__(s): s.h = []
    def box(s, x, y, w, h, bd=RING, fill=PANEL, bw=1, r=0): s.h.append(f'<div style="left:{x*3}px;top:{y*3}px;width:{w*3-2*bw*3}px;height:{h*3-2*bw*3}px;border:{bw*3}px solid {bd};background:{fill};border-radius:{r*3}px"></div>')
    def t(s, x, y, txt, col=WHITE, sz=1, al='left', w=None):
        fs = 8 * sz * 3 * 1.18; pos = f'left:{x*3}px' if al == 'left' else (f'right:{(320-x)*3}px' if al == 'right' else f'left:{(x-(w or 100)/2)*3}px;width:{(w or 100)*3}px;text-align:center')
        s.h.append(f'<span style="{pos};top:{y*3}px;color:{col};font-size:{fs}px;line-height:{8*sz*3}px">{txt}</span>')
    def img(s, x, y, w, h): s.h.append(f'<img src="{PIC}" style="left:{x*3}px;top:{y*3}px;width:{w*3}px;height:{h*3}px;object-fit:cover;border:3px solid {RINGO};box-sizing:border-box;image-rendering:pixelated">')
    def btn(s, x, y, w, h, txt, col=LBL, bd=RING, fill='#1D2B53', sz=1): s.box(x, y, w, h, bd, fill); s.t(x + w / 2, y + (h - 8 * sz) / 2, txt, col, sz, 'c', w)
    def chrome(s, tab='CONTACTS'):
        s.box(0, 0, 320, 240, BG, BG, 0)
        for i, n in enumerate(['LINKS', 'CONTROLS', 'CONTACTS', 'COMMS']): s.btn(i * 60 + 22, 3, 58, 14, n, '#0B0F1A' if n == tab else LBL, RING, '#29ADFF' if n == tab else '#1D2B53')
        s.btn(0, 3, 9, 14, '&lsaquo;'); s.btn(11, 3, 9, 14, '?')
        for r in range(2):
            for c in range(5): s.box(c * 64 + 1, 197 + r * 22, 62, 20, '#162033', '#10192b', 1)
    def save(s, name):
        html = f'<html><body style="margin:0;background:#05080f;width:1180px;height:820px;display:flex;align-items:center;justify-content:center"><div style="position:relative;width:960px;height:720px;font-family:\'DejaVu Sans Mono\',monospace;font-weight:700;overflow:hidden;background:{BG}"><style>div>div,span,img{{position:absolute;box-sizing:content-box;white-space:pre}}</style>' + ''.join(s.h) + '</div></body></html>'
        open('/tmp/mk.html', 'w').write(html)
        with sync_playwright() as p:
            b = smoke.launch(p); pg = b.new_page(viewport={'width': 1180, 'height': 820}); pg.goto('file:///tmp/mk.html'); pg.wait_for_timeout(300); pg.screenshot(path=f'{R}/docs/mockups/{name}.png'); b.close()
def head(p, x, y, w, band, act, sby, rng):
    p.box(x, y, w, 70, RING, '#0C213D'); p.t(x + 4, y + 3, band, LBL); p.t(x + w - 4, y + 3, rng, DIM, 1, 'right')
    p.t(x + 4, y + 16, 'ACTIVE', DIM); p.t(x + 60, y + 13, act, AMB, 2); p.t(x + 4, y + 36, 'STANDBY', DIM); p.t(x + 60, y + 33, sby, '#59C3F7', 2)
    p.btn(x + w - 30, y + 20, 26, 28, '&#8645;<br>', YEL, RINGO); p.t(x + w - 17, y + 52, 'FLIP', DIM, 1, 'c', 30)
def tune(p, x, y, w):
    labs = ['-5', '-.5', '-.05', '+.05', '+.5', '+5']; bw = (w - 2) // 6
    for i, l in enumerate(labs): p.btn(x + i * bw + 1, y, bw - 1, 17, l, LBL)
def mock_a():
    p = Pg(); p.chrome()
    p.box(3, 21, 68, 172, RING, PANEL); p.t(7, 24, 'RADIOS', LBL)
    for i, (n, st, f, sel) in enumerate([('VHF', 'OPRTV', '156.800', 0), ('HF', 'OPRTV', '8.145', 1), ('UHF SAT', 'ANT DOWN', '--', 0), ('LPI', 'OPRTV', '12.4 kHz', 0)]):
        y = 33 + i * 39; p.box(6, y, 62, 36, YEL if sel else RING, '#1D2B53' if sel else '#0C213D', 1 + sel); p.t(10, y + 4, n, YEL if sel else WHITE); p.t(10, y + 13, st, OK if st == 'OPRTV' else BAD); p.t(10, y + 23, f, TXT)
    head(p, 74, 21, 152, 'HF  3-30 MHZ', '8.145', '6.215', 'TX/RX'); tune(p, 74, 93, 152)
    for i, (n, f) in enumerate([('UOA', '8.145'), ('NAVSTA', '6.215'), ('MAYDAY', '2.182')]): p.btn(74 + i * 51, 112, 49, 15, f'{n} {f}' if False else n, TXT)
    p.btn(74, 131, 152, 22, 'HAIL', '#0B0F1A', OK, '#00A83A', 2)
    p.box(230, 21, 88, 132, RING, PANEL); p.t(234, 24, 'CONTACT', LBL); p.img(244, 34, 40, 40); p.t(274, 78, 'UOA OPERATIONS', WHITE, 1, 'c', 86); p.t(274, 88, 'HF 8.145 MHZ', LBL, 1, 'c', 86); p.t(274, 98, 'BRG 062  214 NM', YEL, 1, 'c', 86); p.t(274, 112, 'ANSWERED', OK, 1, 'c', 86); p.t(274, 122, '06:04', DIM, 1, 'c', 86)
    p.box(74, 156, 244, 37, RING, PANEL); p.t(78, 158, 'TRANSCRIPT', LBL); p.t(314, 158, 'LINK 3  47 DB', DIM, 1, 'right')
    p.t(78, 167, '&gt; AQUA NOVA, UOA OPERATIONS. COMMS CHECK', TXT); p.t(78, 176, '&lt; AQUA NOVA, LOUD AND CLEAR. GO AHEAD.', WHITE); p.t(78, 185, '&gt; STANDING BY FOR ORDERS.', TXT)
    p.save('radio_a')
def mock_b():
    p = Pg(); p.chrome()
    for i, (n, sel, ok) in enumerate([('VHF', 0, 1), ('HF', 1, 1), ('SAT', 0, 0), ('LPI', 0, 1)]): p.btn(3 + i * 41, 21, 39, 17, n, '#0B0F1A' if sel else (LBL if ok else DIM), YEL if sel else RING, '#FFEC27' if sel else '#1D2B53')
    p.t(170, 25, 'RADIO: HF   ANTENNA UP', OK)
    p.box(3, 41, 166, 98, RING, PANEL); p.t(7, 44, 'FREQUENCIES  HF', LBL)
    rows = [('8.145', 'UOA OPERATIONS', 1), ('6.215', 'NAVSTA WOODS HOLE', 0), ('2.182', 'DISTRESS WATCH', 0), ('11.175', 'HEARD: UNKNOWN', 0), ('14.300', 'MERIDIAN', 0)]
    for i, (f, n, sel) in enumerate(rows):
        y = 53 + i * 17; p.box(6, y, 148, 16, YEL if sel else RING, '#1D2B53' if sel else '#0C213D'); p.t(10, y + 4, f, YEL if sel else WHITE); p.t(46, y + 4, n, TXT if not sel else WHITE)
    p.box(158, 52, 9, 84, RING, '#0C213D'); p.box(158, 52, 9, 20, RINGO, RINGO)
    p.box(172, 41, 146, 98, RING, '#0C213D'); p.t(176, 44, 'ACTIVE', DIM); p.t(222, 41, '8.145', AMB, 2); p.t(176, 62, 'STANDBY', DIM); p.t(222, 59, '6.215', '#59C3F7', 2)
    p.btn(284, 41, 30, 30, '&#8645;', YEL, RINGO); tune(p, 174, 80, 142); p.btn(174, 100, 66, 17, 'SECURE OFF', DIM); p.btn(242, 100, 74, 17, 'SCAN BAND', LBL)
    p.btn(174, 120, 142, 17, 'HAIL', '#0B0F1A', OK, '#00A83A', 2)
    p.box(3, 142, 315, 51, RING, PANEL); p.img(6, 146, 40, 43); p.t(50, 145, 'UOA OPERATIONS  ANSWERED 06:04', WHITE); p.t(314, 145, 'BRG 062  214 NM', YEL, 1, 'right')
    p.t(50, 156, '&gt; AQUA NOVA, UOA OPERATIONS. COMMS CHECK.', TXT); p.t(50, 166, '&lt; AQUA NOVA, LOUD AND CLEAR. GO AHEAD.', WHITE); p.t(50, 176, '&gt; STANDING BY FOR ORDERS.', TXT)
    p.save('radio_b')
mock_a(); mock_b(); print('wrote docs/mockups/radio_a.png, radio_b.png')
