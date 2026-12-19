#!/usr/bin/env python3
"""B-064: ARIA's ship tour says each thing where it applies, in whatever order the Captain walks: the quarters tour only when he is in the quarters, the bridge speech (and the helm
and systems stations) only when he is on the bridge, and neither twice.   python3 tools/ship_tour_order_test.py"""
import importlib.util, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
QUARTERS, BRIDGE = "These are your quarters", "This is the bridge"
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
def fresh(p):
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    return b, pg, errs
def J(pg, code): return pg.evaluate("(async()=>{const M=(await import('../game/systems/missionManager.js')).default; const G=(await import('./js/persist.js')).gameState; const N=await import('./js/notify.js');" + code + "})()")
def said(pg): return J(pg, "N.takeHeld('executiveOfficer'); return N.transcript('executiveOfficer').map(x=>x.text).join(' || ')")
def go(pg, room, wait=1800): pg.evaluate("window.__aq.scene('" + room + "')"); pg.wait_for_timeout(wait)
def start_tour(pg): J(pg, "M.startMission('shipTour'); return 1"); pg.wait_for_timeout(800)
def quarters_tasks(pg):
    J(pg, "G.updateProperty('tutorial.opened_log', true); G.updateProperty('progress.read_welcome', true); return 1"); pg.wait_for_timeout(500)
    J(pg, "G.updateProperty('tutorial.opened_ped', true); G.updateProperty('progress.got_ped', true); return 1"); pg.wait_for_timeout(500)
    go(pg, "walkway")
with sync_playwright() as p:
    # 1. the Captain goes to the bridge before the quarters tasks
    b, pg, errs = fresh(p); go(pg, "quarters"); start_tour(pg)
    s = said(pg); check("1. in the quarters: the quarters tour is said", QUARTERS in s and BRIDGE not in s, s[:200])
    go(pg, "bridge"); s = said(pg)
    check("1. he walks to the bridge first: the bridge speech comes on the bridge", BRIDGE in s, s[-200:])
    check("1. the helm and systems stations are his on the bridge", J(pg, "return ['helm','sys'].every(x=>(G.getProperty('progress.stationsUnlocked')||[]).includes(x))") is True)
    check("1. the tour is not over (logbook, PED and corridor are left)", J(pg, "return M.completedMissions.has('shipTour')") is False)
    go(pg, "quarters"); quarters_tasks(pg); s = said(pg)
    check("1. then the quarters tasks finish the tour without ARIA saying 'This is the bridge' again", J(pg, "return M.completedMissions.has('shipTour')") is True and s.count(BRIDGE) == 1 and s.count(QUARTERS) == 1, [s.count(BRIDGE), s.count(QUARTERS)])
    check("1. no page errors", not errs, errs); b.close()
    # 2. the quarters first, the bridge last
    b, pg, errs = fresh(p); go(pg, "quarters"); start_tour(pg)
    quarters_tasks(pg); s = said(pg)
    check("2. quarters first: the quarters tour was said, the bridge speech has not come in the corridor", QUARTERS in s and BRIDGE not in s, s[:200])
    check("2. the tour is not over until he reaches the bridge", J(pg, "return M.completedMissions.has('shipTour')") is False)
    go(pg, "bridge"); s = said(pg)
    check("2. on the bridge: the bridge speech, once, and the tour is over", s.count(BRIDGE) == 1 and J(pg, "return M.completedMissions.has('shipTour')") is True, s[-200:])
    check("2. no page errors", not errs, errs); b.close()
    # 3. the tour starts while he is already on the bridge
    b, pg, errs = fresh(p); go(pg, "bridge"); start_tour(pg); s = said(pg)
    check("3. started on the bridge: the quarters tour is held back (he is not in the quarters)", QUARTERS not in s, s[:200])
    check("3. and the bridge speech comes at once, where he is", BRIDGE in s, s[-200:])
    go(pg, "quarters"); s = said(pg)
    check("3. when he walks into the quarters the quarters tour is said", QUARTERS in s, s[:200])
    check("3. no page errors", not errs, errs); b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
