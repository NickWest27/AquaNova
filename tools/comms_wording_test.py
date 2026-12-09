#!/usr/bin/env python3
"""Batch 2 (owner bug reports 2026-12-09): reports only offered when there is something to say; three plain report names; the UOA pays the first dry-dock bill once.  python3 tools/comms_wording_test.py"""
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
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const C=await import('./js/stations/crew.js');const Rp=await import('./js/reports.js');const Q=await import('./js/quote.js');const {gameState}=await import('./js/persist.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    menu = "const t=C.orderTables().TREE.communications(); return t.flatMap(f=>f.items.filter(i=>i.show()).map(i=>i.text))"
    js("Object.assign(sim.s,{damage:0})")
    m = js(menu)
    check("a quiet ship is offered only the position report", "Send a position report" in m and "Send an action report" not in m and "Send a science report" not in m, str(m))
    js("sim.s.damage=15; sim.step(1)")
    check("damage makes an action report worth sending", "Send an action report" in js(menu))
    check("the old wording is gone", "Transmit a report" not in js("return Object.keys(C.orderTables().ORDERS)"))
    # the first dock bill
    js("const h=sim.dockPoi(), s=sim.s; Object.assign(s,{lat:h.lat,lon:h.lon,docked:true,at:h,damage:30}); gameState.updateProperty('progress.dockBillPaid', false)")
    it = js("return Q.quoteItems('ship').find(i=>i.id==='hull')")
    check("the first yard bill is free (UOA pays)", it and it["amount"] == 0 and it["uoa"] is True, str(it))
    r = js("const items=Q.quoteItems('ship'); return Q.acceptQuote(items, new Set(), {where:'the dry dock'})")
    check("accepting it costs nothing and is recorded", r["ok"] and r["total"] == 0 and js("return gameState.getProperty('progress.dockBillPaid')") is True, str(r))
    js("sim.s.yardHull=false; sim.s.damage=30")
    it = js("return Q.quoteItems('ship').find(i=>i.id==='hull')")
    check("the next one is billed", it and it["amount"] > 0, str(it))
    check("no page errors", not errs, str(errs))
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
