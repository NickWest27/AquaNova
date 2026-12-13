#!/usr/bin/env python3
"""Damage step 3 (docs/DAMAGE_MODEL.md, owner 2026-12-13): relay C carries the sensors and comms. Degraded: the ship's sonar and the radio have half
range. Failed or off: the sonar is out and there is no radio carrier. Doyle says so once when it changes.   python3 tools/relay_c_test.py"""
import importlib.util, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/?intake=0"
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
def G(d, k):
    return d.get(k) if isinstance(d, dict) else None
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    def js(code):
        try:
            return pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const E=await import('./js/engineering.js');const T=await import('./js/traffic.js');const M=await import('./js/commsModel.js');const L=window.__lab;" + code + "})()")
        except Exception as e:
            return {"error": str(e).splitlines()[0][:160]}
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    js("L.quiet(); L.noon(); const s=sim.s; s.docked=false; s.at=null; s.wpt=null; s.fixes=[]; s.speed=0; s.throttle=0; s.auras=[]; s.rov=null; s.sonar=true; const e=E.eng(); for(const k of Object.keys(e.health)) e.health[k]=100; e.relays={A:true,B:true,C:true,D:true}; return 1")
    r = js("return {f:E.relayCFactor(), st:E.relayCState(), sonar:T.sonarNm(sim.s), full:T.traffic.cfg.sensing.sonar_nm, radio:M.rangeOf({band:'VHF', range:60})}")
    check("relay C working: the sonar and the radio at full range", G(r, "f") == 1 and G(r, "st") == "ok" and G(r, "sonar") == G(r, "full") and G(r, "radio") == 60, r)
    js("window.__rc=[]; sim.on((t,d)=>{ if(t==='eng-relayc') window.__rc.push(d.state); }); E.eng().health.relays=30; return 1")
    r = js("sim.step(1); return {f:E.relayCFactor(), sonar:T.sonarNm(sim.s), full:T.traffic.cfg.sensing.sonar_nm, radio:M.rangeOf({band:'VHF', range:60}), lpi:M.rangeOf({band:'LPI', range:9})}")
    check("relay C degraded: the ship's sonar and the radio are at half range (LPI is acoustic and not changed)", G(r, "f") == 0.5 and abs((G(r, "sonar") or 0) - G(r, "full") / 2) < 0.01 and G(r, "radio") == 30 and G(r, "lpi") != 0, r)
    r = js("return window.__rc")
    check("Doyle is told when relay C degrades", r == ["degraded"], r)
    js("E.eng().health.relays=100; E.eng().relays.C=false; return 1")
    r = js("sim.step(1); return {f:E.relayCFactor(), sonar:T.sonarNm(sim.s), radio:M.rangeOf({band:'VHF', range:60})}")
    check("relay C off: the sonar is out and the radio has no range", G(r, "f") == 0 and G(r, "sonar") == 0 and G(r, "radio") == 0, r)
    r = js("return M.canTransmit().ok")
    check("with no carrier the ship cannot transmit", r is False, r)
    r = js("return window.__rc")
    check("Doyle is told when relay C fails", r == ["degraded", "failed"], r)
    js("E.eng().relays.C=true; E.eng().health.relays=100; return 1")
    js("sim.step(1); return 1")
    r = js("return window.__rc")
    check("when relay C is back, Doyle says so", r[-1:] == ["ok"], r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
