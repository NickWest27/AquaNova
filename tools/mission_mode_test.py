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
    r = js("const g=G.getProperty('mission.gen')||{}; return {nextAt:g.nextAt, now:s.clock, offer:!!g.offer}")
    check("the generator has the first offer on a short timer", r["nextAt"] is not None and 0 < r["nextAt"] - r["now"] <= 700, r)
    js("s.speed=0; for(let i=0;i<30;i++) sim.step(30); return 1"); pg.wait_for_timeout(500)
    r = js("const g=G.getProperty('mission.gen')||{}; return {offer:!!g.offer, held:!!g.held, name:(g.held||{}).subject||null}")
    check("a random mission offer has been made", r["offer"] or r["held"], r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
