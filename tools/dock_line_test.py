#!/usr/bin/env python3
"""B-059: docking in the dry dock at Woods Hole. ARIA says we are docked and in dry dock and the crew have gone ashore; the FIRST time only she says Manny Tavares gives the quote. She no
longer opens the yard quote herself. (Another pier keeps its own line and quote.)   python3 tools/dock_line_test.py"""
import importlib.util, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    JS = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const G=(await import('./js/persist.js')).gameState; const D=await import('./js/dock.js'); const N=await import('./js/notify.js'); const Q=await import('./js/quote.js');" + code + "})()")
    def dock_again():
        JS("const h=sim.dockPoi(), s=sim.s; Object.assign(s,{lat:h.lat,lon:h.lon,at:h,docked:false,speed:0,throttle:0,depth:0,targetDepth:0,damage:30,hull:70,yardHull:false}); sim.step(1); D.toggleDock(); return 1")
        pg.wait_for_timeout(7500)
        return JS("N.takeHeld('executiveOfficer'); return N.transcript('executiveOfficer').map(x=>x.text)")
    t1 = dock_again(); last = [x for x in t1 if "docked at" in x]
    check("the first time ARIA says we are docked and in dry dock and the crew have gone ashore", last and "in dry dock" in last[-1] and "gone ashore" in last[-1], last)
    check("the first time she points to Manny for repairs or supplies", "Manny Tavares" in last[-1] and "quote" in last[-1].lower(), last[-1] if last else "")
    check("she does not give the yard quote herself", JS("return Q.quoteOpen()") is False)
    check("she does not talk about shore power or the away team here", "shore power" not in last[-1].lower() and "away team" not in last[-1].lower(), last[-1])
    t2 = dock_again(); last2 = [x for x in t2 if "docked at" in x]
    check("the second time she does not repeat Manny", len(last2) >= 2 and "Manny" not in last2[-1] and "in dry dock" in last2[-1], last2)
    check("still no quote opens by itself", JS("return Q.quoteOpen()") is False)
    check("the Manny sentence is remembered once", JS("return G.getProperty('progress.mannyTold')") is True)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
