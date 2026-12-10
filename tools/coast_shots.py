#!/usr/bin/env python3
"""Screenshots of the NAV chart at the harbours, to look at the coast fit by eye: tools/shots/coast_<name>.png.  python3 tools/coast_shots.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("coast_shots.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
PLACES = {"woodshole": (41.5223, -70.6709, 0.7), "boston": (42.33, -70.95, 0.7), "newport": (41.5, -71.33, 0.7), "ny": (40.55, -74.0, 1.0)}
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page()
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const sf=(await import('./js/seafloor.js')).seafloor; const s=sim.s;" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(600)
    for name, (la, lo, nm) in PLACES.items():
        js(f"Object.assign(s,{{lat:{la},lon:{lo},docked:false,at:null,wpt:null,fixes:[],depth:0,targetDepth:0,heading:0,targetHeading:0,throttle:0,speed:0}}); sf.fineFor([{{lat:{la},lon:{lo},nm:6}}]); return 1")
        pg.wait_for_timeout(3500)
        pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(1200)
        pg.screenshot(path=f"tools/shots/coast_{name}.png"); print("shot", name)
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(500)
    b.close()
server.shutdown()
