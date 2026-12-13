#!/usr/bin/env python3
"""Damage step 2 (docs/DAMAGE_MODEL.md): the hull and the systems shown in a few words on the bridge's status strip, and the most the crew can
mend at sea (the cap) on the engineering board.   python3 tools/eng_states_test.py"""
import importlib.util, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/?intake=0"
fails = []
def isinstance_str(x):
    return isinstance(x, str)
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    def js(code):
        try:
            return pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const E=await import('./js/engineering.js');const L=window.__lab;" + code + "})()")
        except Exception as e:
            return {"error": str(e).splitlines()[0][:160]}
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    js("L.quiet(); L.noon(); const s=sim.s; s.docked=false; s.at=null; s.wpt=null; s.fixes=[]; s.speed=0; s.throttle=0; s.auras=[]; s.rov=null; s.damage=0; s.hull=100; s.depth=20; s.targetDepth=20; const e=E.eng(); e.sinking=false; e.blowing=false; for(const k of Object.keys(e.health)) e.health[k]=100; return 1")
    r = js("return E.stateLine(sim.s)")
    check("a healthy ship: the hull and 'SYSTEMS OK' in the strip line", isinstance_str(r) and "HULL 100%" in r and "SYSTEMS OK" in r, r)
    js("const s=sim.s; s.damage=45; s.hull=55; s.depth=200; s.targetDepth=200; return 1")
    r = js("return E.stateLine(sim.s)")
    check("hull under 60%: 'DAMAGED', and in deep water 'WATER GETTING IN'", isinstance_str(r) and "HULL 55% DAMAGED" in r and "WATER GETTING IN" in r, r)
    js("const e=E.eng(); e.sinking=true; return 1")
    r = js("return E.stateLine(sim.s)")
    check("a sinking is said plainly", isinstance_str(r) and "SINKING" in r, r)
    js("const e=E.eng(); e.sinking=false; e.health.propulsion=30; sim.s.damage=0; sim.s.hull=100; sim.s.depth=20; return 1")
    r = js("return E.stateLine(sim.s)")
    check("one system not OK: '1 SYSTEM NOT OK'", isinstance_str(r) and "1 SYSTEM NOT OK" in r, r)
    r = js("sim.s.docked=false; return [E.seaCapOf('propulsion'), E.seaCapOf('relays'), E.seaCapOf('hvac')]")
    check("at sea the cap shows: propulsion 70, power relays 85, a system with no cap 100", r == [70, 85, 100], r)
    r = js("sim.s.docked=true; const v=E.seaCapOf('propulsion'); sim.s.docked=false; return v")
    check("in the dry dock the cap is 100", r == 100, r)
    js("const e=E.eng(); e.health.propulsion=100; sim.s.damage=0; sim.s.hull=100; return 1"); pg.wait_for_timeout(400)
    js("const s=sim.s; s.damage=45; s.hull=55; s.depth=200; s.targetDepth=200; return 1"); pg.wait_for_timeout(900)
    txt = pg.evaluate("(()=>{const d=document.querySelector('.dock-status'); return d? d.textContent : null})()")
    check("the bridge's status strip shows the hull state", txt is not None and "HULL 55% DAMAGED" in txt, (txt or "")[:200])
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
