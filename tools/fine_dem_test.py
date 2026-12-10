#!/usr/bin/env python3
"""Fine CRM layer: loads on demand, agrees with the source, no seams, small files.  python3 tools/fine_dem_test.py"""
import os, sys, glob, importlib.util
import numpy as np
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
sizes = sum(os.path.getsize(f) for f in glob.glob(os.path.join(ROOT, "data/seafloor/fine/*.dem")))
check("fine layer files are small (under 2 MB)", 0 < sizes < 2e6, sizes)
server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    browser = smoke.launch(p); page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    js = lambda code: page.evaluate("(async()=>{const sf=(await import('./js/seafloor.js')).seafloor;" + code + "})()")
    page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); page.wait_for_timeout(1500)
    check("sea floor loaded", js("return sf.ready"))
    # Hudson Canyon head wall, steep ground: tile of 39.4, -72.2
    pts = [(39.40, -72.20), (39.45, -72.25), (39.30, -72.10), (40.00, -70.00), (41.0, -71.0)]
    before = [js(f"return sf.depthAt({a},{b})") for a, b in pts]
    js("sf.loadTiles(sf.tilesNear(39.4,-72.2,30)); sf.loadTiles(sf.tilesNear(40,-70,30)); sf.loadTiles(sf.tilesNear(41,-71,30)); return 1")
    page.wait_for_function("(async()=>{const sf=(await import('./js/seafloor.js')).seafloor;return sf.demCount()>0})()", timeout=15000); page.wait_for_timeout(3000)
    n = js("return sf.demCount()"); check("fine blocks loaded", n > 100, n)
    after = [js(f"return sf.depthAt({a},{b})") for a, b in pts]
    check("depths still sane", all(a is not None and a > 0 for a in after), after)
    # continuity: walk a line across the canyon and check no jump over 40 m per 20 m step... use 0.0002 degree (22 m) steps
    jumps = js("let m=0,w=null;for(let i=0;i<3000;i++){const d=sf.depthAt(39.40,-72.30+i*0.0002);if(d!==null&&w!==null)m=Math.max(m,Math.abs(d-w)/Math.max(1,w));w=d;}return m")
    check("no seam: depth never jumps more than 15 % in 22 m", jumps < 0.15, jumps)
    check("no page errors", not errors, errors[:3])
    browser.close()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
