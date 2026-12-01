#!/usr/bin/env python3
"""Owner's notes of 2026-11-30: small depth changes are ballast or a gentle pitch, big ones pitch steeply; NAV is plotted then engaged;
the alarm key silences a warning, which then stays up (steady) until the danger is over.   python3 tools/depth_feel_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke

fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)

# depth change at 8 kt in deep water: the pitch the HLM model shows, and how long it takes
DIVE = """async([d0, d1])=>{const S=await import('./js/sim.js'); const sim=S.sim, s=sim.s;
  Object.assign(s,{docked:false,lat:39,lon:-63,heading:90,targetHeading:90,throttle:8/14,speed:8,depth:d0,targetDepth:d0,cruise:false,hug:false,wpt:null,route:[]});
  sim.step(0.2); sim.setDepth(d1); let mx=0, t=0, v=8*0.5144;
  for(let i=0;i<3000 && Math.abs(s.depth-d1)>0.5;i++){ const z=s.depth; sim.step(0.2); t+=0.2; const vs=Math.abs(s.depth-z)/0.2; mx=Math.max(mx, Math.atan2(Math.max(0, vs-S.BALLAST_MPS), v)*180/Math.PI); }   // the pitch the HLM shows (helmDisplay.js)
  return {mx, t, depth:s.depth, floor:s.floor}}"""

def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); page.tap("#board-btn"); page.wait_for_timeout(1500)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        page.wait_for_function("(async()=>{const sf=(await import('./js/seafloor.js')).seafloor; return sf.ready})()", timeout=30000)
        page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; sim.pause();})()")
        small = page.evaluate(DIVE, [50, 55]); print("    5 m:", small)
        check("5 m deeper at 8 kt: ballast, almost no pitch (under 2.5 degrees with the sea)", small["mx"] < 2.5 and abs(small["depth"] - 55) < 1, small)
        mid = page.evaluate(DIVE, [50, 80]); print("    30 m:", mid)
        check("30 m deeper: a gentle dive, a few degrees (3 to 12)", 3 <= mid["mx"] <= 12, mid)
        big = page.evaluate(DIVE, [50, 400]); print("    350 m:", big)
        check("350 m deeper: a steep dive, about 20 degrees", big["mx"] >= 15, big)
        # NAV: plotted, then engaged; a hand turn disengages and keeps the plot
        r = page.evaluate("""(async()=>{const sim=(await import('./js/sim.js')).sim; const K=await import('./js/helmKeys.js'); const s=sim.s;
          Object.assign(s,{lat:39,lon:-63}); sim.clearRoute(); s.fixes=[sim.newFix({lat:39.1,lon:-62.9})];
          const p=sim.plotOnly(); const a=[!!p.ok, s.wpt, s.route.length>0]; K.toggleNav(); const b=[!!s.wpt]; K.turn(10); const c=[!!s.wpt, s.plotted, s.route.length>0]; sim.step(0.2); const d=s.route.length>0;
          return {a, b, c, d}})()""")
        check("Plot draws the route without steering it", r["a"][0] and r["a"][1] is None and r["a"][2], r)
        check("NAV steers it", r["b"][0], r)
        check("a hand turn takes it off NAV and keeps the route plotted", r["c"][0] is False and r["c"][1] and r["c"][2] and r["d"], r)
        # the alarm key: silence, then the warning clears itself once out of danger
        page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; sim.s.depth=50; sim.s.targetDepth=50; sim.onBottom=false; sim.start();})()")
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(600)
        page.evaluate("document.dispatchEvent(new CustomEvent('notice', {detail: {text: 'TEST WARNING', kind: 'error'}}))"); page.wait_for_timeout(300)
        st = lambda: page.evaluate("({w: window.__aq.console().warning, s: window.__aq.console().sounding})")
        check("a warning sounds", st() == {"w": True, "s": True}, st())
        page.evaluate("window.__aq.console().silence()"); page.wait_for_timeout(300)
        check("silenced: it stays up but no longer sounds", st() == {"w": True, "s": False}, st())
        page.wait_for_function("!window.__aq.console().warning", timeout=20000)
        check("out of danger, the silenced warning clears itself", st()["w"] is False, st())
        check("no page errors", not errors, errors[:2]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)

main()
