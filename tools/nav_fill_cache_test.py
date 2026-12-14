#!/usr/bin/env python3
"""The bridge draws several NAV screens of different sizes at once; each needs its own land-fill cache (pxNavFill.js). With one shared cache the HD fill was rebuilt (about 400 ms) on every draw and a station took
4 s to open (bridge_test and main_display_test timed out, 2026-12-14). Opening Sensors and the Main display on the bridge must take well under 2 s.  python3 tools/nav_fill_cache_test.py"""
import os, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
def main():
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(900)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        pg.evaluate("window.__aq.toggleQuarters()"); pg.wait_for_timeout(1500)
        pg.evaluate("window.__lt=[]; new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__lt.push(Math.round(e.duration)))).observe({entryTypes:['longtask']})")
        for lab in ("SENSORS", "MAIN DISPLAY"):
            pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(500)
            pg.locator(f'.hs[aria-label="{lab}"]:visible').tap(force=True); t0 = time.time()
            try: pg.wait_for_selector("#station canvas.px-screen", timeout=15000)
            except Exception: pass
            dt = time.time() - t0
            check(f"{lab}: the station opens in under 2 s", dt < 2.0, round(dt, 2))
            pg.evaluate("document.querySelector('#station .st-back').click()"); pg.wait_for_timeout(300)
        lt = pg.evaluate("window.__lt")
        check("no run of 400 ms long tasks (the fill is not rebuilt every draw)", sum(1 for d in lt if d > 300) < 3, lt[:20])
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
