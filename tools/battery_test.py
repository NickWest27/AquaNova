#!/usr/bin/env python3
"""The ship's battery (owner, 2026-12-01): the plant (or shore power) charges it; it only runs down with the plant off line, carrying the
hotel load and recharging craft in the bay; it holds just enough to recharge four AURAs from empty.   python3 tools/battery_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    errors = []
    with sync_playwright() as p:
        browser = smoke.launch(p)
        page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        js = lambda code: page.evaluate("(async()=>{const T=await import('./js/sim.js');const sim=T.sim;const B=await import('./js/bayops.js');const E=await import('./js/engineering.js');" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        js("T.setTimeScale(1); const s=sim.s; Object.assign(s,{docked:false,speed:0,throttle:0,depth:50,targetDepth:50,auras:[]}); return 1")
        r = js("const s=sim.s; s.battery=40; for(let i=0;i<60;i++) sim.step(60); return s.battery")
        check("at sea the fusion plant charges the battery", r > 50, r)
        r = js("const s=sim.s; E.eng().on.fusion=false; s.battery=80; for(let i=0;i<60;i++) sim.step(60); const b=s.battery; E.eng().on.fusion=true; return b")
        check("plant off line: the hotel load runs the battery down", r < 80, r)
        r = js("const s=sim.s; E.eng().on.fusion=false; s.battery=100; const rk={get rack(){return B.rack();}}; Object.assign(B.rack(),{1:0,2:0,3:0,4:0}); for(let i=0;i<20000&&s.battery>0;i++){ sim.step(5); s.power=0; } const full=Object.values(rk.rack).map(v=>Math.round(v)); E.eng().on.fusion=true; return {bat:s.battery, full}")
        check("plant off line: the battery recharges four flat AURAs, about all it holds", r["full"] and min(r["full"]) >= 85 and r["bat"] < 12, r)
        r = js("const s=sim.s; E.eng().on.fusion=false; s.battery=0; const rk={get rack(){return B.rack();}}; Object.assign(B.rack(),{1:10}); for(let i=0;i<200;i++){ sim.step(5); s.power=0; } const v=rk.rack[1]; E.eng().on.fusion=true; return v")
        check("plant off line and the battery flat: no charging", r < 11, r)
        check("no page errors", not errors, errors)
        browser.close()
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
    sys.exit(1 if fails else 0)
main()
