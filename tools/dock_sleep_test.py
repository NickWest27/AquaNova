#!/usr/bin/env python3
"""Docking and sleep (time warp): dock and undock on the Helm, sleep in quarters, early wake-up.
Run from repo root:  python3 tools/dock_sleep_test.py
"""
import os, sys, shutil, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
SHOTS = os.path.join(ROOT, "tools", "shots"); os.makedirs(SHOTS, exist_ok=True)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)

def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    errors = []
    with sync_playwright() as p:
        browser = smoke.launch(p)
        ctx = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True, device_scale_factor=2)
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append("uncaught " + str(e)[:200]))
        js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;" + code + "})()")
        tap_hs = lambda label: page.locator(f'.hs[aria-label="{label}"]:visible').tap(force=True)
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=15000)
        page.tap("#board-btn"); page.wait_for_timeout(900)
        page.is_visible(".modal .btn") and page.tap(".modal .btn")

        # --- docked at the start ---
        check("new game starts docked at the dock", js("return [sim.s.docked, sim.s.at && sim.s.at.type]") == [True, "dock"])
        import re
        check("dock status shows the game date and time (not Day N) and DOCKED", re.search(r"\d\d [A-Z]{3} 06:", page.inner_text(".dock-status").upper()) and "DAY" not in page.inner_text(".dock-status").upper() and "DOCKED" in page.inner_text(".dock-status"))
        js("sim.setThrottle(1)"); check("throttle is refused while docked", js("return sim.s.throttle") == 0)

        # --- sleep while docked: time passes, shore power charges, a save comes first ---
        js("sim.s.battery = 50; sim.s.oxygen = 60")
        c0 = js("return sim.s.clock")
        BRIEF = lambda: page.evaluate("(async()=>{const N=await import('./js/notify.js'); const h=N.takeHeld('executiveOfficer'); if(h.length) return h.join(' '); const t=N.transcript('executiveOfficer'); const x=t[t.length-1]; return x? (x.text||String(x)) : ''})()")   # the briefing is ARIA on the communicator (B-008)
        tap_hs("SLEEP"); page.wait_for_timeout(400)
        check("sleep dialog opens", page.is_visible('.modal h3:text-is("Sleep")'))
        page.screenshot(path=f"{SHOTS}/d-1sleep.png")
        page.locator('.modal button:text-is("Time warp")').tap(); page.wait_for_timeout(200)   # Sleep (real time) is the default now
        page.locator('.modal .sl-row').first.locator('button:text-is("4 h")').tap()   # Jump ahead 4 h: one tap
        page.wait_for_timeout(1500)
        c1 = js("return sim.s.clock")
        check("4 hours pass", abs((c1 - c0) - 4 * 3600) < 120, c1 - c0)
        check("shore power charged the ship while docked", js("return [sim.s.battery, sim.s.oxygen]")[0] > 90 and js("return sim.s.oxygen") > 90)
        check("the briefing (ARIA, on the communicator) says how long you slept", "You slept 4 hours" in BRIEF())
        has = page.evaluate("import('./js/persist.js').then(m => !!m.saveManager.getActiveLogbook().checkpoint)")
        check("a save was written before sleeping", has)
        page.screenshot(path=f"{SHOTS}/d-2woke.png")

        # --- undock and dock (a spoken order to Marcus since 2026-11-30: the Helm page has the console's ten keys) ---
        dockJs = "(async()=>{const d=await import('./js/dock.js'); d.toggleDock(()=>{});})()"
        page.evaluate("window.__aq.open('helm')"); page.wait_for_timeout(500)
        # (the Helm page is a pixel page now: hlm_test.py covers its keys)
        page.evaluate(dockJs); page.wait_for_timeout(6500)
        check("undocked after the sequence", js("return sim.s.docked") is False)
        js("sim.setThrottle(0.5)"); check("throttle works once undocked", js("return sim.s.throttle") == 0.5)
        js("sim.setThrottle(0); sim.s.speed = 0")
        page.evaluate(dockJs); page.wait_for_timeout(6500)
        check("docked again at the dock", js("return sim.s.docked") is True)
        page.screenshot(path=f"{SHOTS}/d-3docked-helm.png")
        # owner, 2026-12-01: ARIA says we are docked, then asks before buying supplies
        r = js("const A=await import('./js/aria.js'); return A.pendingDecisions().map(d=>d.id)")
        check("after docking ARIA asks about a resupply (or we are full)", js("return (await import('./js/quote.js')).quoteOpen()") or js("return (await import('./js/economy.js')).supplies()") >= 99.5, r)
        # Marcus's Dock order at depth and speed: he surfaces, slows and docks
        page.evaluate(dockJs); page.wait_for_timeout(6500)
        js("sim.s.depth=60; sim.s.targetDepth=60; sim.setThrottle(0.4); sim.s.speed=6; return 1")
        said = js("const C=await import('./js/stations/crew.js'); return C.runOrder('Dock','helm')")
        check("Marcus answers that he is surfacing and slowing", "Surfacing" in str(said), said)
        page.evaluate("import('./js/sim.js').then(m=>m.setTimeScale(60))")
        for _ in range(80):   # surfacing, slowing and docking take real time: wait for it, up to 40 s
            page.wait_for_timeout(500)
            if js("return sim.s.docked"): break
        r = js("return {docked:sim.s.docked, depth:Math.round(sim.s.depth), kt:sim.s.speed, at:sim.s.at&&sim.s.at.type, pend:!!sim.s.dockWhenReady}")
        check("Marcus's Dock order: he surfaces, slows and docks", r["docked"] is True, r)
        page.evaluate("import('./js/sim.js').then(m=>m.setTimeScale(1))")
        # not at a dock: refused
        js("const g=(await import('./js/persist.js')).gameState; g.updateProperty('contacts.crew.helm.known', true); return 1")   # the Captain has met Marcus (unmet crew speak through ARIA)
        page.evaluate(dockJs); page.wait_for_timeout(6500)
        js("sim.s.at = null; sim.s.lat += 0.5")
        page.evaluate(dockJs); page.wait_for_timeout(500)
        said = page.evaluate("(async()=>{const n=await import('./js/notify.js'); return [...(n.takeHeld('helm')||[]), ...n.transcript('helm').map(l=>l.text)].join(' ')})()")   # Marcus says why: held for his dialogue (it opens), or in his log
        check("docking away from a dock is refused", js("return sim.s.docked") is False and "dock" in said.lower(), said)
        if page.query_selector("#station .st-head .btn"): page.tap("#station .st-head .btn")
        page.evaluate("window.__aq.scene('quarters')"); page.wait_for_timeout(300)

        # --- early wake-up: oxygen falls below 30% during a long sleep ---
        js("sim.s.docked = false; sim.s.oxygen = 45; sim.s.scrubbers = 0; sim.s.autoAvoid = false; sim.s.depth = 200; sim.s.targetDepth = 200")
        c0 = js("return sim.s.clock")
        tap_hs("SLEEP"); page.locator('.modal button:text-is("Time warp")').tap(); page.locator('.modal .sl-row').first.locator('button:text-is("8 h")').tap(); page.wait_for_timeout(2500)   # jump ahead 8 h
        slept = (js("return sim.s.clock") - c0) / 3600
        check("low air: the crew brought her up and held, and the briefing says so (owner, 2026-11-28: the XO manages the passage)", ("air reserves were low" in (b := BRIEF())) or ("CO2 scrubbers were nearly used up" in b), slept)
        check("the full 8 hours passed, with the crew in charge", 7.5 < slept < 8.5, slept)
        page.screenshot(path=f"{SHOTS}/d-4early.png")
        page.wait_for_timeout(200)

        # --- the ship keeps travelling while the player sleeps ---
        js("sim.s.scrubbers = 100; sim.s.depth = 0; sim.s.targetDepth = 0; (await import('./js/engineering.js')).eng().co2x = 0; sim.s.oxygen = 100; sim.s.battery = 100; sim.s.docked = false; sim.s.lat = 40.0; sim.s.lon = -73.0; sim.s.at = null; sim.s.wpt = null; sim.s.heading = 90; sim.s.targetHeading = 90; sim.setThrottle(0.5); sim.s.speed = 7;")
        start = js("return [sim.s.lat, sim.s.lon]")
        tap_hs("SLEEP"); page.locator('.modal button:text-is("Time warp")').tap(); page.locator('.modal .sl-row').first.locator('button:text-is("2 h")').tap(); page.wait_for_timeout(1500)
        moved = js("const t=(await import('./js/sim.js')).toward; return t({lat:" + str(start[0]) + ",lon:" + str(start[1]) + "}, sim.s).nm")
        check("ship covered about 14 nm in 2 hours of sleep at 7 knots", 10 < moved < 18, moved)
        page.wait_for_timeout(200)

        # --- arrival wakes the player; the dialog offers "Until arrival" ---
        js("sim.s.docked = false; const d = sim.dockPoi(); const r = sim.s.pois.find(p => p.name === 'Mystic Reef'); r.lat = 40.9; r.lon = -71.4; sim.s.lat = r.lat - 0.6; sim.s.lon = r.lon; sim.s.at = null; sim.setWpt(r); sim.setThrottle(1); sim.s.speed = 14; sim.s.depth = 100; sim.s.targetDepth = 100; sim.s.scrubbers = 100;")   # submerged (the low-air step left her on the surface, 7 kt)
        tap_hs("SLEEP"); page.wait_for_timeout(300); page.locator('.modal button:text-is("Time warp")').tap(); page.wait_for_timeout(200)
        check("sleep dialog offers Until arrival", page.is_visible('.modal button:has-text("Until arrival")'))
        page.screenshot(path=f"{SHOTS}/d-5until-arrival.png")
        page.locator('.modal button:has-text("Until arrival")').tap(); page.wait_for_timeout(1500)
        check("the XO's briefing reports the arrival", "we arrived at Mystic Reef" in (bb := BRIEF()), bb[:300])
        page.screenshot(path=f"{SHOTS}/d-6arrived.png")
        page.wait_for_timeout(200)

        # --- the clock and docked flag survive a reload ---
        js("sim.s.oxygen = 100; sim.s.docked = false")
        before = js("return sim.s.clock")
        page.evaluate("import('./js/persist.js').then(m => m.checkpoint())")   # what the exit save does when the app is hidden
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=15000)
        after = js("return sim.s.clock")
        check("clock restored after reload", abs(after - before) < 60, (before, after))
        browser.close()
    server.shutdown(); shutil.rmtree(site, ignore_errors=True)
    check("no console errors", not errors, errors)
    print(f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
if __name__ == "__main__":
    main()
