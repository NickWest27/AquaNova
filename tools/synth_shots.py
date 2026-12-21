#!/usr/bin/env python3
"""Synthetic vision screenshots at a coast and at open sea, for comparing before and after a change to how the chart is mapped (B-069).
  python3 tools/synth_shots.py <tag>      -> tools/shots/sv_<place>_<tag>.png
Places: vineyard (Vineyard Sound off Woods Hole, facing the Elizabeth Islands), woodshole (facing the land at the passage), sea (open sea south of the shelf)."""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
tag = sys.argv[1] if len(sys.argv) > 1 else "now"
V2 = "v2" in tag   # tags containing v2 draw the new floor (the SV 3D key)
LOSONLY = tag == "losonly"   # what synthetic vision would look like if it drew only the line-of-sight chart (holes behind land): the rejected option
PLACES = {"vineyard": (41.488, -70.70, 250, 12, 4), "woodshole": (41.49, -70.665, 350, 10, 4), "sea": (40.0, -70.5, 180, 60, 4), "owner": (39.5533, -71.0733, 20, 100, 4), "slope": (39.30, -72.00, 11, 750, 4), "canyon": (39.45, -72.05, 330, 400, 4)}
server, site = smoke.start_server()
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page()
    js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const sf=(await import('./js/seafloor.js')).seafloor;" + code + "})()")
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); page.tap("#board-btn"); page.wait_for_timeout(1000)
    if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
    page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(400)
    HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
    for name, (la, lo, hdg, depth, nm) in PLACES.items():
        if os.environ.get("PLACE") and os.environ["PLACE"] != name: continue
        js(f"const s=sim.s; Object.assign(s,{{lat:{la},lon:{lo},heading:{hdg},targetHeading:{hdg},depth:{depth},targetDepth:{depth},docked:false,at:null,speed:0,throttle:0,wpt:null,sonar:true}}); sf.fineFor([{{lat:{la},lon:{lo},nm:{nm}+1}}]); return 1"); page.wait_for_timeout(2500)
        js(f"sf.mark('shot', {la}, {lo}, {nm}); sf.mark('shot2', {la}, {lo}, {nm}+0.01); " + ("sf.isSeen = sf.isCharted; " if LOSONLY else "") + "return 1"); page.wait_for_timeout(300)
        page.evaluate(f"window.__sv2 = {'true' if V2 else 'false'}")
        page.evaluate("window.__aq.open('main')"); page.wait_for_timeout(700)
        page.mouse.click(*page.evaluate(HB, "tab.vw")); page.wait_for_timeout(1500)
        page.screenshot(path=os.path.join(ROOT, "tools", "shots", f"sv_{name}_{tag}.png")); print("shot", name)
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(400)
    b.close()
server.shutdown()
