#!/usr/bin/env python3
"""Chief Doyle stands in Engineering and Lt. Washington in the launch bay; a tap on them opens the line, and they turn to talk.
python3 tools/crew_sprite_test.py"""
import importlib.util, sys, os
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("crew_sprite_test.py", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:200])); page.on("response", lambda r: r.status >= 400 and errs.append(f"{r.status} {r.url}"))
        page.goto(base + "?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        page.evaluate("(async()=>{const m=(await import('../game/systems/missionManager.js')).default; m.forceCompleteMission('meetTheCrew');})()"); page.wait_for_timeout(300)
        for room, label, cid in (("engineering", "CHIEF DOYLE", "engineering"), ("launchbay", "LT. WASHINGTON", "security")):
            page.evaluate(f"window.__aq.scene('{room}')"); page.wait_for_timeout(700)
            spr = page.locator(f"[aria-label='{label}']")
            check(f"{label} stands in the {room}", spr.is_visible() and page.evaluate(f"document.querySelector(\"[aria-label='{label}'] img\").naturalWidth") > 0)
            spr.tap(); page.wait_for_timeout(900)
            check(f"a tap on {label} opens the line to them", page.is_visible("#comm-pop"))
            src = page.evaluate(f"document.querySelector(\"[aria-label='{label}'] img\").src")
            check(f"{label} turns to talk", src.endswith(f"{cid}_2.webp") or src.endswith(f"{cid}_5.webp"), src)
            page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(500)
            src = page.evaluate(f"document.querySelector(\"[aria-label='{label}'] img\").src")
            check(f"{label} back to standing when the line closes", src.endswith(f"{cid}_0.webp"), src)
        check("no errors", not errs, str(errs))
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
main()
