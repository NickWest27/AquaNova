#!/usr/bin/env python3
"""Helm orders wait for the communicator to close; the latest order of each kind wins, other orders go too.  python3 tools/order_queue_test.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("order_queue_test.py", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:200]))
        js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        js("const m=(await import('../game/systems/missionManager.js')).default; m.forceCompleteMission('meetTheCrew'); const s=sim.s; const c=s.pois.find(p=>p.name==='Deep Trench Alpha'); Object.assign(s,{lat:c.lat,lon:c.lon,docked:false,at:null,wpt:null,cruise:false,hug:false,speed:0,throttle:0,depth:200,targetDepth:200,heading:90,targetHeading:90})")
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(300)
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(700)
        w = lambda: page.wait_for_timeout(350)
        page.locator(".comm-tile", has_text="Helm").first.tap(); w()
        if page.locator(".comm-reply:visible", has_text="Marcus Chen").count(): page.locator(".comm-line", has_text="I need something").first.tap(); w()
        def order(folder, item, opt=None):
            if page.locator(".comm-line", has_text="I need something").count(): page.locator(".comm-line", has_text="I need something").first.tap(); w()
            page.locator(".comm-line", has_text="Orders").first.tap(); w()
            page.locator(".comm-line", has_text=folder).first.tap(); w()
            page.locator(".comm-line", has_text=item).first.tap(); w()
            if opt: page.locator(".comm-line", has_text=opt).first.tap(); w()
        order("Speed", "Make our speed", "10 knots")
        order("Speed", "Make our speed", "5 knots")
        order("Depth", "Take us to", "300 m")
        order("Speed", "Make our speed", "8 knots")
        order("Heading", "Come left", "10°")
        order("Heading", "Come left", "10°")
        r = js("const s=sim.s; return {thr:s.throttle, td:s.targetDepth, th:s.targetHeading}")
        check("nothing happens while the communicator is open", r == {"thr": 0, "td": 200, "th": 90}, r)
        check("the reply builds on earlier orders (second come left reads 070)", "070" in page.inner_text(".comm-reply:visible"), page.inner_text(".comm-reply:visible"))
        page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(500)
        r = js("const s=sim.s; return {thr:Math.round(s.throttle*14*10)/10, td:s.targetDepth, th:s.targetHeading, open:!document.getElementById('comm-pop').hidden}")
        check("communicator closed", not r["open"], r)
        check("on close: the last speed order (8 kt)", r["thr"] == 8, r)
        check("and the depth order given between them (300 m)", r["td"] == 300, r)
        check("and both turns (070)", r["th"] == 70, r)
        # every other order: acknowledged now, done on close; picking the opposite cancels it
        js("sim.s.sonar=true; sim.s.sonarActive=false; sim.s.speed=0; sim.s.throttle=0; return 1")
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(700)
        if page.locator(".comm-line", has_text="Ask someone else").count(): page.locator(".comm-line", has_text="Ask someone else").first.tap(); w()
        page.locator(".comm-tile", has_text="Alex").first.tap(); w()
        for t in ["I need something"]:
            if page.locator(".comm-line", has_text=t).count(): page.locator(".comm-line", has_text=t).first.tap(); w()
        def go(*path):
            if page.locator(".comm-line", has_text="I need something").count(): page.locator(".comm-line", has_text="I need something").first.tap(); w()
            page.locator(".comm-line", has_text="Orders").first.tap(); w()
            for t in path:
                exact = page.locator(".comm-line").filter(has_text=t)
                if t in ("Sonar", "AURAs") and not page.locator(".comm-line", has_text=t).filter(has_not_text=".").count(): continue   # a short list has no folders
                exact.first.tap(); w()
        go("Sonar", "Go active.")
        check("Alex acknowledges", "Aye" in page.inner_text(".comm-reply:visible"), page.inner_text(".comm-reply:visible"))
        check("sonar not active yet", js("return sim.s.sonarActive") in (False, None, 0))
        go("AURAs", "Launch the AURAs")
        go("AURAs")
        opts = page.locator(".comm-line").all_inner_texts()
        check("the menu now offers the opposite (bring them home)", any("Bring the AURAs home" in o for o in opts) and not any("Launch the AURAs" in o for o in opts), opts)
        page.locator(".comm-line", has_text="Bring the AURAs home").first.tap(); w()
        check("picking it cancels the launch", "Belay" in page.inner_text(".comm-reply:visible"), page.inner_text(".comm-reply:visible"))
        page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(800)
        r = js("return {active: !!sim.s.sonarActive, out: sim.s.auras.length, bayq: JSON.stringify((await import('./js/bayops.js')).bay())}")
        check("on close: sonar goes active", r["active"], r)
        check("and no AURAs launch", r["out"] == 0 and '"launchAll":false' in r["bayq"], r)
        check("the communicator stayed closed (nothing failed)", js("return document.getElementById('comm-pop').hidden") is True)
        check("no page errors", not errs, str(errs))
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
main()
