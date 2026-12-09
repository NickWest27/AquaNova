#!/usr/bin/env python3
"""Bridge NAV view toggles (owner, 2026-11-30): CTR / AHD (ship in the middle, or drawn back so more chart shows ahead; the ship does not
move) and N UP / HDG / TRK (north up, heading up, track up).   python3 tools/nav_view_test.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("nav_view_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const s=sim.s;" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("Object.assign(s,{lat:40.25,lon:-70.9,docked:false,at:null,wpt:null,fixes:[],depth:40,targetDepth:40,heading:90,targetHeading:90,throttle:0,speed:0}); return 1")
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(600)
    pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(700)
    HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
    IDS = lambda: pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
    view = lambda: pg.evaluate("JSON.parse(localStorage.getItem('aquaNova_navView') || '{}')")
    tap = lambda k: (pg.mouse.click(*pg.evaluate(HB, k)), pg.wait_for_timeout(250))
    check("the right desk has CTR and N UP next to PAN and SHW", all(k in IDS() for k in ["key.PAN", "key.SHW", "key.CTR", "key.NUP"]), IDS())
    lat0 = js("return [s.lat, s.lon]")
    tap("key.CTR")
    check("CTR becomes AHD: the chart looks ahead (saved)", view().get("ahead") is True, view())
    check("the ship itself has not moved", js("return [s.lat, s.lon]") == lat0)
    tap("key.NUP"); u1 = view().get("up")
    tap("key.HDG"); u2 = view().get("up")   # the up key is named for the mode it is in
    check("N UP -> HDG -> N UP (the TRK up-mode is no longer offered, owner)", (u1, u2) == ("hdg", "north"), (u1, u2))
    tap("key.AHD")   # the key is called AHD while the chart looks ahead
    check("AHD back to CTR", view().get("ahead") is False, view())
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
