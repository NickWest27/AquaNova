#!/usr/bin/env python3
"""B-019 and B-023 (owner, 2026-12-12): crew never order the Captain. The Tern alongside is a request through Nicole (orders: Cleared to dock / Tern: stand by);
Remora alongside is a request from Dr. Patel (Bring her aboard / Remora: stand by).   python3 tools/alongside_request_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const M=await import('./js/sim.js'); const sim=M.sim; const s=sim.s; const B=await import('./js/bayops.js'); const N=await import('./js/notify.js'); const C=await import('./js/stations/crew.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const c=sim.dockPoi(); Object.assign(s,{lat:c.lat-0.3,lon:c.lon,docked:false,at:null,speed:0,throttle:0,depth:20}); const G=(await import('./js/persist.js')).gameState; for (const id of Object.keys(G.getProperty('contacts.crew')||{})) G.updateProperty('contacts.crew.'+id+'.known', true); sim.pause&&sim.pause(); Object.assign(B.shuttle(),{state:'out',mode:'follow',bringIn:true,awaitClear:true,lat:s.lat,lon:s.lon,depth:20}); sim.emit('shuttle-alongside',{...B.shuttle(),slow:true,ask:true}); return 1")
    pg.wait_for_timeout(300)
    r = js("return N.heldChoices('communications')")
    check("Nicole holds the Tern's request with the answer orders", "Cleared to dock" in r and "Tern: stand by" in r, r)
    r = js("N.takeHeld('communications'); return (await C.runOrder('Tern: stand by','communications'))")
    check("standing by keeps her waiting", js("return B.shuttle().awaitClear") is True, r)
    r = js("return await C.runOrder('Cleared to dock','communications')")
    check("clearing her lets Washington bring her in", js("return B.shuttle().awaitClear") is False and "cleared to dock" in str(r).lower(), r)
    r = js("return await C.runOrder('Cleared to dock','communications')")
    check("with nothing waiting the order is refused", "Nothing is waiting" in str(r), r)
    js("s.rov={lat:s.lat,lon:s.lon,depth:s.depth,home:true,cargo:[]}; sim.emit('rov-home',s.rov); return 1"); pg.wait_for_timeout(300)
    r = js("return N.heldChoices('science')")
    check("Dr. Patel asks 'Request to bring her aboard?' with two orders", "Bring her aboard" in r and "Remora: stand by" in r, r)
    r = js("return await C.runOrder('Remora: stand by','science')")
    check("standing by leaves Remora alongside", js("return !!s.rov") is True, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
