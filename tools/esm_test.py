#!/usr/bin/env python3
"""The ESM detector is on Alex's Sensors station (owner, 2026-12-05), not on the Comms page.   python3 tools/esm_test.py"""
import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, d=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {d}")); (ok or fails.append(n))
server, site = smoke.start_server()
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
    page.tap("#board-btn"); page.wait_for_timeout(1200)
    if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
    page.evaluate("window.__aq.open('comms')"); page.wait_for_timeout(700)
    t = page.inner_text("#station")
    check("Comms has no Scan band button", "Scan band" not in t and "Carriers found" not in t, t[:200])
    page.evaluate("window.__aq.open('sensors')"); page.wait_for_timeout(700)
    check("Sensors has an ESM page", page.locator("#station .tabs .btn", has_text="ESM").count() == 1)
    page.locator("#station .tabs .btn", has_text="ESM").tap(); page.wait_for_timeout(400)
    page.locator('#station .bbtn[data-k="ESM SWEEP"]').tap(); page.wait_for_timeout(500)
    t = page.inner_text("#station")
    check("a sweep lists what is transmitting", "EMITTER" in t and "BRG" in t, t[:300])
    check("the page carries no instructions", "Listens on every" not in t and "Move the ship" not in t)
    page.locator("#station .snr-row:visible").first.tap(); page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(ROOT, "tools", "shots", "esm_detail.png"))
    page.locator("#station .bbtn:visible", has_text="Tune radio").tap(); page.wait_for_timeout(300)
    check("Tune radio sets the Comms dial", page.evaluate("(async()=>{const m=await import('./js/commsModel.js'); return m.cm.mhz>0})()"))
    page.locator("#station .bbtn:visible", has_text="Deselect").tap(); page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(ROOT, "tools", "shots", "esm_page.png"))
    r = page.evaluate("(async()=>{const m=await import('./js/commsModel.js'); return m.cm.esm && m.cm.esm.list.length})()")
    check("the sweep stored its list", r is not None, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown(); print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
