#!/usr/bin/env python3
"""The comm buoy on its 1,100 m tether (owner, 2026-12-01): floats to the surface and stays there, takes more tether at speed, is pulled under
when the tether is not long enough, parts over 10 kt, and Engineering fit the spare.   python3 tools/buoy_test.py"""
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
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const C=await import('./js/commsModel.js'); sim.pause(); " + code + "})()")
        run = "const steps=(n)=>{ for(let i=0;i<n;i++) for (const h of sim.hooks) h(0.5); };"
        r = js(run + "Object.assign(sim.s,{docked:false, depth:100, targetDepth:100, speed:3, throttle:0.2}); C.deployBuoy(); steps(200); return {ext: C.ant('buoy').ext, d: C.buoyDepth(), st: C.buoyState(), uhf: C.bandWhy('UHF')}")
        check("floated at 100 m and 3 kt: about 144 m of tether, the buoy on the surface, UHF open", 135 < r["ext"] < 155 and r["d"] <= 0.5 and r["st"] == "surface" and r["uhf"] is None, r)
        r = js(run + "sim.s.depth = 60; steps(100); return {ext: C.ant('buoy').ext, st: C.buoyState()}")
        check("coming shallower, the winch takes tether in and the buoy stays up", r["ext"] < 100 and r["st"] == "surface", r)
        r = js(run + "Object.assign(sim.s,{depth:300, speed:10}); steps(600); const at300={ext: C.ant('buoy').ext, st: C.buoyState()}; Object.assign(sim.s,{depth:450}); steps(200); return {at300, ext: C.ant('buoy').ext, d: C.buoyDepth(), st: C.buoyState(), uhf: C.bandWhy('UHF')}")
        check("300 m down at 10 kt the buoy still reaches the surface", r["at300"]["st"] == "surface" and r["at300"]["ext"] < 1100, r)
        check("450 m at 10 kt needs more than 1,100 m: all of it out and the buoy pulled under", r["ext"] >= 1099 and r["d"] > 20 and r["st"] == "under" and r["uhf"] is not None, r)
        r = js(run + "sim.s.speed = 11; steps(2); return {st: C.buoyState(), broken: !!C.ant('buoy').broken, ok: C.deployBuoy()}")
        check("over 10 kt it parts, and cannot be floated until the spare is fitted", r["st"] == "fixing" and r["broken"] and r["ok"] is False, r)
        r = js(run + "sim.s.speed = 0; steps(7300); return {st: C.buoyState()}")
        check("an hour later the spare is fitted", r["st"] == "stowed", r)
        # too fast: Nicole says slow down, and floats it herself once we are slow enough (owner, 2026-12-02)
        r = js(run + "C.stowBuoy(); sim.s.speed = 12; sim.s.targetSpeed = 12; const ok = C.deployBuoy(); steps(5); const a = C.buoyState(); sim.s.speed = 6; steps(5); return {ok, a, b: C.buoyState(), on: C.ant('buoy').on}")
        check("refused at 12 kt, then floated by itself at 6 kt", r["ok"] is False and r["a"] == "stowed" and r["on"] is True, r)
        # super cruise needs 10 m of water over her (owner, 2026-12-02)
        r = js("sim.s.depth = 3; sim.s.targetDepth = 3; sim.s.docked = false; const x = sim.setCruise(true); return {ok: x.ok, why: x.why}")
        check("super cruise refused above 10 m", r["ok"] is False and r["why"] == "surface", r)
        check("no page errors", not errs, errs[:2]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
