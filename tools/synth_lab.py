#!/usr/bin/env python3
"""Synthetic vision laboratory: draws the view over analytic sea floors (flat, a ramp, a mound) so the lattice, the contours and the 3D can be checked against known geometry.
  python3 tools/synth_lab.py [tag]      -> tools/shots/lab_<terrain>_<heading>_<tag>.png"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
tag = sys.argv[1] if len(sys.argv) > 1 else "now"
V2 = "v2" in tag   # tags containing v2 draw the new floor
TERRAINS = {"flat": "40", "ramp": "30 + 0.04*n", "mound": "40 - 18*Math.exp(-((n-700)**2+(e-100)**2)/(2*180*180))"}
server, site = smoke.start_server()
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 960, "height": 560}).new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1&intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); page.wait_for_timeout(1000)
    for name, expr in TERRAINS.items():
        for hdg in (0, 37):
            page.evaluate("""async ([expr, hdg, v2]) => { window.__sv2 = v2; const { createSynth } = await import('./js/synth.js'); const { seafloor: sf } = await import('./js/seafloor.js');
              const lat0 = 40.0, lon0 = -70.0, kx = Math.cos(lat0*Math.PI/180);
              sf.depthAt = (la, lo) => { const n = (la-lat0)*111120, e = (lo-lon0)*111120*kx; return eval(expr); };
              sf.isSeen = () => true; sf.fineFor = () => {}; sf.tiles = { get: () => true }; sf.inside = () => true;
              document.body.innerHTML = '<div id="h" style="background:#071324;width:960px;height:540px"></div>'; const host = document.getElementById('h');
              const syn = createSynth(host, { overlay: false, scale: 1.5 }); syn.setAspect(960/540); window.__syn = syn;
              syn.draw({ lat: lat0, lon: lon0, heading: hdg, depth: 10, pitch: 0, roll: 0, speed: 0 }); }""", [expr, hdg, V2])
            page.locator(".synth-canvas").screenshot(path=os.path.join(ROOT, "tools", "shots", f"lab_{name}_{hdg}_{tag}.png")); print("shot", name, hdg)
    print("errors", errs)
    b.close()
server.shutdown()
