#!/usr/bin/env python3
"""Hull under 60% and deep water (docs/DAMAGE_MODEL.md, the owner's decisions 2026-12-13): below 100 m the water gets in (more damage), she climbs
more slowly, and she can sink; the Emergency blow brings her up. Hull at or above 60%, or shallow water: no change.   python3 tools/hull_deep_test.py"""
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
def isinstance_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)
def G(d, k):
    return d.get(k) if isinstance(d, dict) else None
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    def js(code):
        try:
            return pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const E=await import('./js/engineering.js');const {seafloor}=await import('./js/seafloor.js');const L=window.__lab;" + code + "})()")
        except Exception as e:
            return {"error": str(e).splitlines()[0][:160]}
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    # a spot in deep water, away from the harbour, so the floor does not lift her
    js("L.quiet(); L.noon(); const s=sim.s; s.docked=false; s.at=null; s.wpt=null; s.fixes=[]; s.speed=0; s.throttle=0; s.heading=0; s.targetHeading=0; s.auras=[]; s.hull=100; s.damage=0; s.battery=100; s.oxygen=100; s.rov=null; s.sonar=false;"
       "const c=s.pois.find(p=>p.type==='dock'); let spot=null; for(let r=0;r<40&&!spot;r++) for(let a=0;a<8&&!spot;a++){ const la=c.lat+(r*0.05)*Math.cos(a*0.785), lo=c.lon+(r*0.05)*Math.sin(a*0.785)/Math.cos(c.lat*Math.PI/180); const d=seafloor.depthAt(la,lo); if(d!=null&&d>=600&&seafloor.inside(la,lo)) spot={la,lo}; } if(spot){s.lat=spot.la; s.lon=spot.lo;} return !!spot")
    js("const s=sim.s; s.depth=200; s.targetDepth=200; s.depth=200; return 1")
    def setup(damage, depth=200, ordered=None):
        return js(f"const s=sim.s; s.damage={damage}; s.hull={100 - damage}; s.depth={depth}; s.targetDepth={depth if ordered is None else ordered}; s.speed=0; s.throttle=0; s.docked=false; const e=E.eng(); e.sinking=false; e.hullWater=false; e.blowing=false; sim.rand=()=>0.99; return 1")
    # 1: water gets in: deep, hull 55%
    setup(45)
    r = js("const s=sim.s; const d0=s.damage; sim.step(60); return {d0, d1:s.damage, depth:s.depth}")
    check("deep and the hull under 60%: the water gets in (more damage over time)", (G(r, "d1") or 0) > (G(r, "d0") or 0) + 0.01, r)
    # 2: shallow with the same hull: nothing
    setup(45, depth=50, ordered=50)
    r = js("const s=sim.s; const d0=s.damage; sim.step(60); return {d0, d1:s.damage}")
    check("shallow (under 100 m) with the hull under 60%: no extra damage", abs((G(r, "d1") or 0) - (G(r, "d0") or 0)) < 0.001, r)
    # 3: deep with the hull at 90%: nothing
    setup(10)
    r = js("const s=sim.s; const d0=s.damage; sim.step(60); const e=E.eng(); return {d0, d1:s.damage, sinking:!!e.sinking}")
    check("deep with the hull at 90%: no flooding (a flood at 55% is about 0.04 a minute) and no sinking", abs((G(r, "d1") or 0) - (G(r, "d0") or 0)) < 0.02 and not G(r, "sinking"), r)
    # 4: a slower climb below 100 m when the hull is under 60%
    setup(0, ordered=0)
    healthy = js("const s=sim.s; const d0=s.depth; sim.step(20); return d0-s.depth")
    setup(45, ordered=0)
    weak = js("const s=sim.s; const d0=s.depth; sim.step(20); return d0-s.depth")
    check("with the hull under 60% and below 100 m she climbs about half as fast", isinstance_num(healthy) and isinstance_num(weak) and healthy > 1 and 0.35 < weak / healthy < 0.65, {"healthy": healthy, "weak": weak})
    # 5: sinking: the roll succeeds, then she goes down whatever the helm orders
    setup(45, ordered=0)
    r = js("sim.rand=()=>0; const s=sim.s; const d0=s.depth; sim.step(30); const e=E.eng(); return {sinking:!!e.sinking, d0, d1:s.depth}")
    check("a sinking starts, and she goes down although the helm orders her up", G(r, "sinking") is True and (G(r, "d1") or 0) > (G(r, "d0") or 0), r)
    # 6: the Emergency blow stops the sinking and brings her up
    r = js("const ok=E.blow(); sim.step(150); const e=E.eng(); return {ok:ok.ok, sinking:!!e.sinking, depth:sim.s.depth}")
    check("the Emergency blow stops the sinking and brings her up to the surface", G(r, "ok") is True and G(r, "sinking") is False and G(r, "depth") is not None and G(r, "depth") < 5, r)
    # 7: hull at 60% exactly: no change (the rule is under 60)
    setup(40)
    r = js("sim.rand=()=>0; const s=sim.s; const d0=s.damage; sim.step(60); const e=E.eng(); return {d0, d1:s.damage, sinking:!!e.sinking}")
    check("hull at 60% exactly: no flooding and no sinking", abs((G(r, "d1") or 0) - (G(r, "d0") or 0)) < 0.001 and not G(r, "sinking"), r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
