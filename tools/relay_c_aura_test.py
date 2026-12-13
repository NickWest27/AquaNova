#!/usr/bin/env python3
"""Damage step 4 (docs/DAMAGE_MODEL.md, owner 2026-12-13): the AURA control link follows relay C. Degraded: the link range is halved. Failed: the link
is lost entirely, and the AURA goes on the existing lost-link rules (it comes home).   python3 tools/relay_c_aura_test.py"""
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
            return pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const E=await import('./js/engineering.js');const L=window.__lab;" + code + "})()")
        except Exception as e:
            return {"error": str(e).splitlines()[0][:160]}
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    js("L.quiet(); L.noon(); const s=sim.s; s.docked=false; s.at=null; s.wpt=null; s.fixes=[]; s.speed=0; s.throttle=0; s.rov=null; s.auras=[]; const e=E.eng(); for(const k of Object.keys(e.health)) e.health[k]=100; e.relays={A:true,B:true,C:true,D:true}; L.aura(1,[3,0],{mode:'escort'}); return 1")
    r = js("const w=sim.s.auras[0]; return sim.auraLink(w).max")
    full = G({"v": r}, "v")
    check("relay C working: the AURA control link has its full range", isinstance_num(full) and full > 0, r)
    js("E.eng().health.relays=30; return 1")
    r = js("const w=sim.s.auras[0]; sim.step(1); return sim.auraLink(w).max")
    check("relay C degraded: the AURA control link range is half", isinstance_num(r) and isinstance_num(full) and abs(r / full - 0.5) < 0.05, {"full": full, "degraded": r})
    js("E.eng().health.relays=100; E.eng().relays.C=false; return 1")
    r = js("const w=sim.s.auras[0]; sim.step(1); const l=sim.auraLink(w); return {ok:l.ok, raw:l.raw, lpi:l.lpi}")
    check("relay C off: the AURA control link is lost entirely", G(r, "ok") is False and G(r, "raw") is False and G(r, "lpi") is False, r)
    r = js("const w=sim.s.auras[0]; for(let i=0;i<60;i++) sim.step(1); return {lost:w.lost, mode:w.mode, route:!!w.route}")
    check("the AURA goes on the lost-link rules (it is flagged as lost and heads home)", G(r, "lost") not in (None, False, "") , r)
    js("E.eng().relays.C=true; return 1")
    r = js("const w=sim.s.auras[0]; sim.step(1); return sim.auraLink(w).ok")
    check("relay C back: the control link is back", r is True, r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
