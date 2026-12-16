#!/usr/bin/env python3
"""Speed order on the waypoint approach (deep open water 4 nm from Deepcut Station: near a dock the planner now starts with the buoyed channel and snaps a waypoint on shoal or land to safe water, B-057): Marcus asks on the communicator (no popup) and the answers are offered.  python3 tools/approach_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:200]))
        js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;" + code + "})()")
        page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1&intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        js("const m=(await import('../game/systems/missionManager.js')).default; m.forceCompleteMission('meetTheCrew'); const s=sim.s; const sf=(await import('./js/seafloor.js')).seafloor, dc=s.pois.find(p=>p.name==='Deepcut Station'); if (!dc) throw new Error('no Deepcut'); Object.assign(s,{lat:dc.lat-4/60,lon:dc.lon}); sf.loadTiles(sf.tilesNear(s.lat,s.lon,4)); await new Promise(r=>setTimeout(r,2000)); Object.assign(s,{docked:false,at:null,depth:12,targetDepth:12,speed:8,throttle:0.6,heading:0,targetHeading:0,wpt:null,autoAvoid:false}); sim.setWpt({lat:s.lat+0.5/60,lon:s.lon,name:'Mystic Reef',type:'waypoint'}); sim.engageNav(); s.route=[s.route[s.route.length-1]];")
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(3500)
        check("she eases down on the approach", js("return sim.s.speed") < 4, js("return sim.s.speed"))
        js("sim.orderSpeed(0.6)"); page.wait_for_timeout(800)
        check("the order is held, not obeyed", js("return !!sim.s.speedAsk && sim.s.speed < 4"))
        check("no popup", not page.is_visible(".modal"))
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(700)
        page.locator(".comm-tile", has_text="Helm").first.tap(); page.wait_for_timeout(500)
        if not page.locator(".comm-line", has_text="Hold the speed").count(): page.locator(".comm-line").first.tap(); page.wait_for_timeout(400)
        check("the answers are offered", page.locator(".comm-line", has_text="Keep slowing").count() == 1 and page.locator(".comm-line", has_text="Hold the speed").count() == 1)
        page.locator(".comm-line", has_text="Hold the speed").first.tap(); page.wait_for_timeout(600)
        js("(await import('./js/stations/crew.js')).flushOrders()"); page.wait_for_timeout(5500)
        check("hold: she picks the ordered speed back up", js("return sim.s.speed") > 6 and js("return sim.s.speedFree"), js("return sim.s.speed"))
        js("const s=sim.s; s.lat=s.wpt.lat-0.12/60; s.lon=s.wpt.lon; return 0")
        for _ in range(40):
            if not js("return !!sim.s.wpt"): break
            page.wait_for_timeout(1000)
        arrived = not js("return !!sim.s.wpt")
        page.wait_for_timeout(3000)
        check("hold: she carries on through the waypoint at the ordered speed", arrived and js("return sim.s.speed") > 6 and js("return sim.s.throttle") > 0.5, js("return [sim.s.speed, sim.s.throttle, !!sim.s.wpt]"))
        check("no page errors", not errs, errs)
        b.close()
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
main()
