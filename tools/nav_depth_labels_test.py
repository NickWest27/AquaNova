#!/usr/bin/env python3
"""B-098: depth numbers on the major contours of the NAV chart, at the left and right edges. Labels follow CONTOURS on/off, N UP / HDG UP, thin out when zoomed out,
never overlap and stay clear of the corners.  python3 tools/nav_depth_labels_test.py   Shots: tools/shots/navdepth_*.png"""
import importlib.util, sys, os
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("nav_depth_labels_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const s=sim.s; const nav=await import('./js/pxNav.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    # the shelf edge south of Cape Cod: 100 m, 200 m ... lines run across the chart
    js("Object.assign(s,{lat:39.75,lon:-70.9,docked:false,at:null,wpt:null,fixes:[],depth:40,targetDepth:40,heading:0,targetHeading:0,throttle:0,speed:0}); return 1")
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(600); pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(700)
    HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
    tap = lambda k: (pg.mouse.click(*pg.evaluate(HB, k)), pg.wait_for_timeout(400))
    def state(): return js("return JSON.parse(JSON.stringify(nav.navDepth))")
    def shot(n): pg.screenshot(path=os.path.join(ROOT, "tools", "shots", f"navdepth_{n}.png"))
    def view(**kw): js("const v=JSON.parse(localStorage.getItem('aquaNova_navView')||'{}'); Object.assign(v," + __import__('json').dumps(kw) + "); localStorage.setItem('aquaNova_navView', JSON.stringify(v)); return 1")
    pg.wait_for_timeout(2500)
    def setrange(r): js(f"const sv=await import('./js/sonarView.js'); sv.setSnrRangeAll({r}); return 1"); pg.wait_for_timeout(1200)
    setrange(8); d = state(); shot("r8")
    check("8 nm: labels are placed on the chart", len(d["placed"]) >= 2, d)
    check("8 nm: every number is a multiple of 100 m", all(q["l"] < 0 and q["l"] % 100 == 0 for q in d["placed"]), d["placed"])
    ys = sorted((q["right"], q["y"]) for q in d["placed"])
    check("no two numbers on the same edge overlap (9 px apart at least)", all(b[1] - a[1] >= 9 for a, b in zip(ys, ys[1:]) if a[0] == b[0]), ys)
    check("no number sits in the top or bottom corner zones (art y 41-193)", all(41 <= q["y"] <= 193 for q in d["placed"]), d["placed"])
    check("numbers sit on the left or right edge", all(q["x"] <= 8 or q["right"] for q in d["placed"]), d["placed"])
    n8 = len(d["placed"])
    setrange(16); d16 = state(); shot("r16")
    check("16 nm: only multiples of 500 m", all(q["l"] % 500 == 0 for q in d16["placed"]), d16["placed"])
    setrange(64); d64 = state(); shot("r64")
    check("64 nm: only multiples of 1000 m", all(q["l"] % 1000 == 0 for q in d64["placed"]), d64["placed"])
    check("zoomed out there are fewer numbers than zoomed in (thinned)", len(d64["placed"]) <= max(n8, 1), (len(d64["placed"]), n8))
    setrange(8); tap("key.NUP"); pg.wait_for_timeout(500); dh = state(); shot("hdgup")
    check("HDG up: labels still sit at the screen edges", all(q["x"] <= 8 or q["right"] for q in dh["placed"]) and len(dh["placed"]) >= 1, dh)
    tap("key.HDG"); pg.wait_for_timeout(300)   # back to N UP
    tap("key.SHW"); tap("show.contours"); pg.wait_for_timeout(600); doff = state(); shot("off")
    check("CONTOURS off: no depth numbers", doff["hits"] == 0 and not doff["placed"], doff)
    tap("show.contours"); pg.wait_for_timeout(600); dback = state()
    check("CONTOURS on again: the numbers return", len(dback["placed"]) >= 2, dback)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
