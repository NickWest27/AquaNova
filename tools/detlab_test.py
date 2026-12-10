#!/usr/bin/env python3
"""T-14: the deterministic lab (tools/detlab.py): the real sea is silenced for good (also after a move to a new cell), the clock is fixed,
test vessels and listeners are injected, the dice are fixed.   python3 tools/detlab_test.py"""
import os, sys, importlib.util
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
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
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=await import('./js/traffic.js');const L=window.__lab;" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg); detlab.install(pg)
    SET = "const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:20,targetDepth:20,heading:0,targetHeading:0,auras:[],hull:100}); "
    # a busy spot: find one where the real sea has ships, so the test is meaningful
    r = js(SET + "let n=0; for(const [la,lo] of [[39.8,-58.0],[s.lat,s.lon],[s.lat+0.5,s.lon+0.5],[s.lat-0.5,s.lon]]){ s.lat=la; s.lon=lo; T.traffic.cells.clear(); T.traffic.ferries=null; T.traffic.candKey=''; sim.step(1); n=Math.max(n,T.allVessels().length); } return n")
    check("without the lab the real sea puts vessels round the ship (so the lab has something to silence)", r > 0, r)
    r = js(SET + "L.quiet(); sim.step(1); const a=L.leaks(); s.lat+=0.5; s.lon+=0.5; sim.step(1); sim.step(1); const b=L.leaks(); s.lat-=1; sim.step(1); const d=L.leaks(); return {a,b,c:d}")
    check("quiet: no real vessel, also after the ship moves to another cell", not r["a"] and not r["b"] and not r["c"], r)
    r = js(SET + "L.quiet(); sim.s.clock+=7*3600; L.noon(); const m=(await import('./js/daylight.js')).daylight(sim.s.clock); L.noon(0); const n=(await import('./js/daylight.js')).daylight(sim.s.clock); L.noon(); return {m,n,h:(sim.s.clock/3600)%24}")
    check("noon: full daylight; hour 0 is night; and back to noon", r["m"] > 0.99 and r["n"] < 0.05 and r["h"] == 12, r)
    r = js(SET + "L.quiet(); const v=L.vessel({id:'t:a', at:[3,0], size:2}); L.aura(2,[0,4]); for(let i=0;i<3;i++) sim.step(1); const w=sim.s.auras[0]; return {n:T.traffic.cand.length, id:v.id, north:+((v.A.lat-sim.s.lat)*60).toFixed(2), aura:w&&w.n, leaks:L.leaks()}")
    check("vessel and aura are injected where asked, and nothing else comes", r["n"] == 1 and abs(r["north"] - 3) < 0.05 and r["aura"] == 2 and not r["leaks"], r)
    r = js("return [T.traffic.rand(), T.traffic.rand(), T.traffic.cfg.sensing.check_s, T.traffic.cfg.sensing.drop_misses]")
    check("the dice are fixed (0.5) with no check delay", r == [0.5, 0.5, 0, 1], r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
