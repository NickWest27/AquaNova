#!/usr/bin/env python3
"""Too fast to launch an AURA (owner, 2026-12-01): the button says so, and one tap slows the ship to 8 kt and launches when slow enough.
   python3 tools/launch_slow_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const B=await import('./js/bayops.js'); " + code + "})()")
        js("const s=sim.s; Object.assign(s,{docked:false, at:null, lat:40.6, lon:-70.4, depth:50, targetDepth:50, speed:12, throttle:12/14, auras:[]}); s.bay={op:null,doorDmg:0,tubes:{}}; sim.touch(); return 1")
        pg.evaluate("window.__aq.open('bay')"); pg.wait_for_timeout(700)
        n = pg.locator("#station button", has_text="Slow to 8 kt & launch").count()
        check("too fast: the launch bay's AURA buttons say 'Slow to 8 kt & launch'", n >= 1, n)
        pg.locator("#station button", has_text="Slow to 8 kt & launch").first.tap(); pg.wait_for_timeout(300)
        r = js("return {pend: !!B.bay().pendingLaunch, thr: sim.s.throttle * sim.maxKt()}")
        check("one tap: Marcus slows us to 8 kt and the launch waits", r["pend"] and abs(r["thr"] - 8) < 0.3, r)
        r = js("for (let i=0;i<600 && B.bay().pendingLaunch;i++) sim.step(0.5); return {pend: !!B.bay().pendingLaunch, tubes: Object.keys(B.bay().tubes).length, kt: sim.s.speed}")
        check("once at 8 kt the AURA goes out", not r["pend"] and r["tubes"] == 1 and r["kt"] <= 8.01, r)
        check("no page errors", not errs, errs[:2]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
