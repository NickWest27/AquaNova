#!/usr/bin/env python3
"""B-006: an AURA alongside while we are over 8 kt. Marcus offers 'Slow for the recovery' on the communicator (no dialogue). The ship slows
to bay speed, the AURA comes aboard, and the ordered speed returns by itself.   python3 tools/aura_recover_slow_test.py"""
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
    js = lambda code: pg.evaluate("(async()=>{const M=await import('./js/sim.js'); const sim=M.sim; const s=sim.s; const B=await import('./js/bayops.js'); const N=await import('./js/notify.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const g=(await import('./js/persist.js')).gameState; g.updateProperty('contacts.crew.helm.known', true); return 1")   # the Captain has met Marcus (since 2026-12-20 he is unknown until then, and an unknown crew member's calls go through ARIA)
    SETUP = "const c=sim.dockPoi(); Object.assign(s,{lat:c.lat-0.3,lon:c.lon,docked:false,at:null,wpt:null,fixes:[],speed:14,throttle:0.8,depth:50,targetDepth:50,heading:0,targetHeading:0,rov:null}); s.auras=[{n:1,lat:s.lat,lon:s.lon,mode:'escort',arrived:true,busy:0,bat:60,heading:0}]; s.bay.override=false; s.bay.slowOrder=false;"
    r = js(SETUP + "let said=0; const off=sim.on((t)=>{ if(t==='bay-wait') said++; }); for(let i=0;i<3;i++) sim.step(0.5); return {said, speed:s.speed, held:!!(s.bay.tubes&&Object.keys(s.bay.tubes).length), waiting:B.aurasWaiting()}")
    check("too fast: the AURA waits, nothing slows by itself", r["said"] >= 1 and r["speed"] > 8 and not r["held"] and r["waiting"], r)
    r = js("return N.heldChoices('helm')")
    check("Marcus holds the question with the answer 'Slow for the recovery'", "Slow for the recovery" in r, r)
    r = js("return B.slowForRecovery() && s.bay.slowOrder === true")
    check("the order sets the slow-down", r is True, r)
    r = js("let top=0; for(let i=0;i<400;i++){ sim.step(1); if(Object.keys(s.bay.tubes||{}).length) top=Math.max(top,s.speed); if(!s.auras.length) break; } return {gone:!s.auras.length, speed:s.speed, top, thr:s.throttle}")
    check("she slowed to bay speed and took the AURA aboard", r["gone"] and r["top"] <= 8.6, r)
    r = js("for(let i=0;i<300;i++) sim.step(1); return {speed:s.speed, thr:s.throttle, order:s.bay.slowOrder, tubes:Object.keys(s.bay.tubes||{}).length}")
    check("after the doors close the old speed comes back", r["speed"] > 10 and r["thr"] == 0.8 and not r["order"] and r["tubes"] == 0, r)
    r = js("return B.slowForRecovery()")
    check("with nothing waiting the order is refused", r is False, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
