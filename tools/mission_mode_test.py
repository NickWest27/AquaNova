#!/usr/bin/env python3
"""Mission start (owner, 2026-12-13): the starting logbook seed opens every room, station and crew member, puts the Aqua Nova over deep water,
leaves no story mission running, and hands the first random offer to the generator.   python3 tools/mission_mode_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?play=1"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
    pg.evaluate("(async()=>{const P=await import('./js/persist.js'); await P.saveManager.restartFresh('mission');})()")   # what "Start a Mission game" does before the reload
    pg.reload(); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    js = lambda code: pg.evaluate("(async()=>{const M=await import('./js/sim.js'); const sim=M.sim; const s=sim.s; const G=(await import('./js/persist.js')).gameState; const R=await import('./js/rooms.js'); const U=await import('./js/unlocks.js'); const MG=await import('./js/missionGen.js');" + code + "})()")
    check("the logbook is the Mission start", js("return G.getProperty('progress.mode')") == "mission" and js("return (await import('./js/persist.js')).saveManager.getActiveLogbook().kind") == "mission")
    r = js("return ['science','medbay','engineering','bridge','quarters','launchbay'].filter(x=>!R.isOpen(x))")
    check("every room is open", r == [], r)
    r = js("return ['helm','nav','sys','sensors','comms','lab','remora','aura','bay','eng','cruise'].filter(x=>!U.isCommissioned(x))")
    check("every station is commissioned", r == [], r)
    r = js("const c=G.getProperty('contacts.crew')||{}; return Object.entries(c).filter(([k,v])=>!v.known).map(([k])=>k)")
    check("every crew member is known", r == [], r)
    r = js("const S=(await import('./js/seafloor.js')).seafloor; return {d:S.depthAt(s.lat,s.lon), docked:s.docked, depth:s.depth}")
    check("the ship is at sea over deep water (3000 m or more under her)", r["d"] is not None and r["d"] >= 3000 and not r["docked"] and r["depth"] < 300, r)
    check("no story mission is running or waiting", js("const m=await import('../game/systems/missionManager.js'); return m.default.activeMissions.size") == 0)
    r = js("const E=await import('./js/economy.js'); return {funds:E.funds(), start:E.START_FUNDS, supplies:E.supplies()}")
    check("money is the default and supplies are full (the seed does not touch them)", r["funds"] == r["start"] and r["supplies"] >= 99.9, r)   # full, less a few seconds at sea
    r = js("const g=G.getProperty('mission.gen')||{}; return {nextAt:g.nextAt, now:s.clock, offer:!!g.offer}")
    check("the generator has the first offer one game minute after the start", r["nextAt"] is not None and 0 < r["nextAt"] - r["now"] <= 75, r)
    js("s.speed=0; for(let i=0;i<30;i++) sim.step(30); return 1"); pg.wait_for_timeout(500)
    r = js("const g=G.getProperty('mission.gen')||{}; return {offer:!!g.offer, held:!!g.held, name:(g.held||{}).subject||null}")
    check("a random mission offer has been made", r["offer"] or r["held"], r)
    check("the test start has a name without the form", js("return G.getProperty('progress.player.surname')") == "Mercer")
    # the Captain signs in on the PED (intake=1 plays the form), in place-neutral words
    pg.goto(base + "&intake=1"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.evaluate("(async()=>{const P=await import('./js/persist.js'); await P.saveManager.restartFresh('mission');})()")
    pg.reload(); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    t = pg.inner_text("#modal-root").lower() if pg.locator("#modal-root .signin").count() else ""
    check("Mission start shows the sign-in on the PED", "personnel sign-in" in t and "mission start" in t, t[:200])
    check("the sign-in does not mention the Launch Bay, quarters or Voss", not any(w in t for w in ["launch bay", "quarters", "voss"]), t[:300])
    check("the Captain's name is asked for", pg.locator("#f-first").count() == 1 and pg.locator("#f-last").count() == 1)
    pg.fill("#f-first", "Rowan"); pg.fill("#f-last", "Hale"); pg.check("#modal-root .f-tick input"); pg.wait_for_timeout(200)
    pg.dispatch_event("#modal-root .scanner", "pointerdown"); pg.wait_for_timeout(3200)
    t2 = pg.inner_text("#modal-root").lower()
    check("the record names him and sends him nowhere", "rowan hale" in t2 and "quarters" not in t2 and "comms" in t2, t2[:300])
    pg.click("#modal-root .btn.primary"); pg.wait_for_timeout(400)
    check("his own name is kept", pg.evaluate("(async()=>{const P=await import('./js/persist.js'); return P.gameState.getProperty('progress.player.surname')})()") == "Hale")
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
