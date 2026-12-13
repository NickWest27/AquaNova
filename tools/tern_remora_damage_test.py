#!/usr/bin/env python3
"""Damage step 6 (docs/DAMAGE_MODEL.md): the Tern's hull (a knock on the shallows; under 60% she is slower; at 0% she is disabled; the bay mends her)
and Remora's tether (it wears out; over 50% it takes half its line; at 100% it parts; the bay mends it).   python3 tools/tern_remora_damage_test.py"""
import importlib.util, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/?intake=0"
fails = []
def isinstance_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)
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
            return pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const B=await import('./js/bayops.js');const R=await import('./js/rov.js');const L=window.__lab;" + code + "})()")
        except Exception as e:
            return {"error": str(e).splitlines()[0][:160]}
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    js("L.quiet(); L.noon(); const s=sim.s; s.docked=false; s.at=null; s.wpt=null; s.fixes=[]; s.speed=0; s.throttle=0; s.auras=[]; s.rov=null; s.depth=20; s.targetDepth=20; s.damage=0; s.hull=100; s.battery=100; s.oxygen=100; const sh=B.shuttle(); sh.state='bay'; sh.hull=100; sh.dead=false; sh.deadHull=false; s.bay.rovWear=0; window.__ev=[]; sim.on((t,d)=>{ if(t==='tern-hull'||t==='rov-wear'||t==='rov-snapped'||t==='eng-repaired') window.__ev.push([t,d.kind||d.id||'']); }); return 1")
    r = js("B.hitTern(5); return {hull:B.shuttle().hull, ev:window.__ev}")
    check("a knock on the shallows takes a little hull and is said", abs((G(r, 'hull') or 0) - 95) < 0.01 and ["tern-hull", "knock"] in (G(r, 'ev') or []), r)
    js("window.__ev=[]; B.hitTern(40); return 1")
    r = js("return {hull:B.shuttle().hull, f:B.ternHullFactor(B.shuttle()), ev:window.__ev}")
    check("under 60% she is slower (60% of her speed), and it is said once as 'degraded'", G(r, 'f') == 0.6 and ["tern-hull", "degraded"] in (G(r, 'ev') or []), r)
    js("window.__ev=[]; B.hitTern(100); return 1")
    r = js("return {hull:B.shuttle().hull, dead:B.shuttle().dead, ev:window.__ev}")
    check("at zero hull she is disabled and drifts", G(r, 'hull') == 0 and G(r, 'dead') is True and ["tern-hull", "failed"] in (G(r, 'ev') or []), r)
    r = js("const h0=B.shuttle().hull; sim.step(1200); return {h0, h1:B.shuttle().hull, dead:B.shuttle().dead}")
    check("in the bay she is mended at 20% an hour (20 minutes give about 6.7 points), and comes back into service when her hull is above zero", isinstance_num(G(r, 'h1')) and abs(G(r, 'h1') - 20 * 1200 / 3600) < 0.5 and G(r, 'dead') is False, r)
    js("B.shuttle().hull=90; window.__ev=[]; return 1")
    r = js("sim.step(1800); return {hull:B.shuttle().hull, ev:window.__ev}")
    check("fully mended: back to full, and the repair is recorded (supplies charge on completion)", G(r, 'hull') == 100 and any(x[0] == 'eng-repaired' and x[1] == 'tern' for x in (G(r, 'ev') or [])), r)
    # Remora's tether
    js("window.__ev=[]; L.aura(9,[0,0],{mode:'escort'}); return 1")
    r = js("const b=sim.s.bay; b.rovWear=60; return {len:R.tetherLen()}")
    check("a worn tether (over 50%) takes half its line", G(r, 'len') == 250, r)
    r = js("sim.s.bay.rovWear=52; sim.step(1200); return {wear:sim.s.bay.rovWear, len:R.tetherLen()}")
    check("aboard, the bay mends the tether below 50%: its full line is back", G(r, 'len') == 500 and isinstance_num(G(r, 'wear')) and G(r, 'wear') < 50, r)
    js("sim.s.bay.rovWear=0; window.__ev=[]; sim.s.rov={lat:sim.s.lat, lon:sim.s.lon, depth:20, heading:0, cargo:[], cmd:{thr:0,turn:0,dive:0}, job:null, lost:false, home:false, auto:false, go:null, thrSet:0, hdgTo:null, depTo:null}; return 1")
    r = js("sim.step(3600); return {wear:sim.s.bay.rovWear}")
    check("out on her tether, Remora wears the tether (about 2% an hour)", isinstance_num(G(r, 'wear')) and 1 < G(r, 'wear') < 3.5, r)
    r = js("sim.s.bay.rovWear=100; sim.step(1); return {lost:!!sim.s.rov.lost, ev:window.__ev}")
    check("a tether worn through parts, and Remora is out of contact", G(r, 'lost') is True and any(x[0] == 'rov-snapped' for x in (G(r, 'ev') or [])), r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
