#!/usr/bin/env python3
"""Dry dock (owner, 2026-12-09): out of the water, so no sonar; leaving before the yard is done gets Doyle's warning: Finish the dock work / Splash now (stops the work, stays docked) / Undock anyway (leaves; B-060).  python3 tools/dry_dock_test.py"""
import importlib.util, os
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/"
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const C=await import('./js/stations/crew.js');const D=await import('./js/dock.js');const E=await import('./js/economy.js');const N=await import('./js/notify.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, h=sim.dockPoi(); Object.assign(s,{lat:h.lat,lon:h.lon,docked:true,at:h,damage:40,yardHull:true,sonar:true,sonarActive:false}); sim.step(1); sim.step(1)")
    check("at the dry dock the ship is out of the water", js("return sim.outOfWater()") is True)
    check("the sonar is switched off there", js("return sim.s.sonar") is False)
    js("sim.setSonarMode('active')")
    check("the sonar cannot be switched on there", js("return sim.s.sonar") is False)
    r = js("return C.runOrder('Go passive','helm')")
    check("the crew refuse a sonar order there", js("return sim.s.sonar") is False)
    check("the yard has work left", js("return E.yardWork().left") > 0)
    # leaving early: Doyle asks
    js("C.runOrder('Undock','helm')"); pg.wait_for_timeout(1500)
    check("leaving before the yard is done asks first (still docked)", js("return sim.s.docked") is True and js("return D.splashPending()") is True)
    check("Doyle offers the three answers", sorted(js("return N.waitingCallers().flatMap((id)=>N.heldChoices(id))")) == ["Finish the dock work", "Splash now", "Undock anyway"], str(js("return N.waitingCallers().map((id)=>[id,N.heldChoices(id)])")))
    js("C.runOrder('Finish the dock work','engineering')"); pg.wait_for_timeout(1500)
    check("Finish the dock work: still docked, nothing pending", js("return sim.s.docked") is True and js("return D.splashPending()") is False)
    # B-060: Splash now never undocks: the yard work stops and the ship stays alongside
    js("C.runOrder('Undock','helm')"); pg.wait_for_timeout(500)
    js("C.runOrder('Splash now','engineering')"); pg.wait_for_timeout(12500)
    check("Splash now: the yard work stops and she stays docked", js("return sim.s.docked") is True and js("return !sim.s.yardHull && !sim.s.yardDoors && !sim.s.yardSystems"))
    # only Undock leaves: with work still outstanding (a fitting is queued), Undock anyway takes her out
    js("const s=sim.s; s.yardHull=true; s.hull=60; sim.step(1)")
    js("C.runOrder('Undock','helm')"); pg.wait_for_timeout(500)
    js("C.runOrder('Undock anyway','engineering')"); pg.wait_for_timeout(12500)
    check("Undock anyway: she leaves the dock with the work outstanding", js("return sim.s.docked") is False)
    check("no page errors", not errs, str(errs))
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
