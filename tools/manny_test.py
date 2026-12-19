#!/usr/bin/env python3
"""B-054 (owner, 2026-12-14): Manny Tavares' dialogue in the dry dock: a greeting, then Get a quote / That's all / Splash now. With work under way, Splash now gets his
warning and the answers Splash anyway / Wait.   B-051: Washington's first greeting names ARIA.   python3 tools/manny_test.py"""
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
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const M=await import('./js/manny.js');const E=await import('./js/economy.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    pg.evaluate("(async()=>{const G=(await import('./js/persist.js')).gameState; G.updateProperty('progress.met.yardForeman', true); G.updateProperty('progress.met.security', true)})()")   # the first meeting and the first visit are over (dry_dock_opening_test covers them)
    src = pg.evaluate("fetch('js/stations/crew.js').then(r=>r.text())")
    check("B-051: Washington's first greeting names ARIA (no bare 'She asks')", "ARIA tells me your communicator pin" in src and "ARIA asks that you put the pin on" in src and "She asks" not in src)
    js("const s=sim.s, h=sim.dockPoi(); Object.assign(s,{lat:h.lat,lon:h.lon,docked:true,at:h,damage:40,hull:60,yardHull:false,sonar:false}); sim.step(1); sim.step(1)")
    g = js("return M.greeting()")
    check("damaged and not yet quoted: he greets the Captain and mentions the damage", "Tavares" in g and "damage" in g.lower(), g)
    check("his first orders are Get a quote, That's all, Splash now", js("return M.orders()") == ["Get a quote", "That's all", "Splash now"])
    r = js("return M.run('Get a quote')")
    check("Get a quote opens the quote and he says so", r["ok"] is True and len(r["text"]) > 10, r)   # one of several lines: not all say "quote"
    js("document.querySelectorAll('.modal-back').forEach(m=>m.remove())")
    js("sim.s.yardHull=true; sim.step(1)")
    check("the yard has work under way", js("return E.yardWork().left") > 0)
    g = js("return M.greeting()")
    check("he names the work under way", "Tavares" in g and "Hull" in g, g)
    r = js("return M.run('Splash anyway')")
    check("Splash anyway is not on offer before the warning", r.get("ok") is False, r)
    r = js("return M.run('Splash now')")
    check("Splash now with work under way gets his warning, still docked", r["ok"] is True and not r.get("done") and "not done" in r["text"].lower() or "not yet" in r["text"].lower(), r)
    check("the answers are now Splash anyway / Wait", js("return M.orders()") == ["Splash anyway", "Wait"])
    check("still docked", js("return sim.s.docked") is True)
    r = js("return M.run('Wait')")
    check("Wait returns to the first orders", js("return M.orders()") == ["Get a quote", "That's all", "Splash now"], r)
    js("M.run('Splash now')"); r = js("return M.run('Splash anyway')")
    check("Splash anyway ends the dialogue", r["done"] is True and ("patch is not a repair" in r["text"].lower() or "stop the crews" in r["text"].lower()) and "goes out" not in r["text"].lower() and "lines" not in r["text"].lower(), r)
    check("B-060: the yard's repair work stops at once", js("return !sim.s.yardHull && !sim.s.yardDoors && !sim.s.yardSystems"))
    pg.wait_for_timeout(4000)
    check("B-060: she stays docked (Splash does not undock her)", js("return sim.s.docked") is True and js("return sim.s.speed") == 0)
    js("const s=sim.s, h=sim.dockPoi(); Object.assign(s,{lat:h.lat,lon:h.lon,docked:true,at:h,damage:0,hull:100,yardHull:false}); return 1")
    r = js("return M.run(\"That's all\")")
    check("That's all ends the dialogue", r["done"] is True, r)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
