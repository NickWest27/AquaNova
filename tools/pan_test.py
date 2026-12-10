#!/usr/bin/env python3
"""B-002: the NAV PAN arrows follow the screen. With north up the up arrow pans north; with heading up it pans ahead.  python3 tools/pan_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        R = lambda heading, up, dx, dy: pg.evaluate("""async([h,up,dx,dy])=>{const sim=(await import('./js/sim.js')).sim; const P=await import('./js/pxPage.js'); Object.assign(sim.s,{heading:h,lat:40,lon:-70}); P.setNavPan(null);
          const c=P.panCentre(dx,dy,60,up); return {n:+(c.lat-40).toFixed(3), e:+((c.lon+70)*Math.cos(40*Math.PI/180)).toFixed(3)}}""", [heading, up, dx, dy])
        r = R(90, 'north', 0, 1); check("north up: the up arrow pans north", r["n"] > 0.99 and abs(r["e"]) < 0.01, r)
        r = R(90, 'north', 1, 0); check("north up: the right arrow pans east", r["e"] > 0.99 and abs(r["n"]) < 0.01, r)
        r = R(90, 'hdg', 0, 1); check("heading 090 up: the up arrow pans east (ahead)", r["e"] > 0.99 and abs(r["n"]) < 0.01, r)
        r = R(90, 'hdg', 1, 0); check("heading 090 up: the right arrow pans south (to starboard)", r["n"] < -0.99 and abs(r["e"]) < 0.01, r)
        r = R(180, 'hdg', 0, 1); check("heading 180 up: the up arrow pans south", r["n"] < -0.99, r)
        r = R(0, 'hdg', -1, 0); check("heading 000 up: the left arrow pans west", r["e"] < -0.99, r)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
