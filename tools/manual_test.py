#!/usr/bin/env python3
"""The book on the bridge opens the Captain's Manual (docs/MANUAL.md), chapter by chapter.  python3 tools/manual_test.py"""
import importlib.util, sys, os
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("manual_test.py", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:200]))
        page.on("response", lambda r: r.status >= 400 and errs.append(f"{r.status} {r.url}"))
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(400)
        page.locator("[aria-label='MANUAL'], button:has-text('MANUAL')").first.tap(); page.wait_for_timeout(1200)
        check("the book opens the manual", page.locator(".manual-st").count() == 1)
        chs = page.locator(".mn-ch").all_inner_texts()
        check("chapters listed, contents and upkeep note hidden", len(chs) >= 17 and "Contents" not in chs and "Keeping this manual current" not in chs, chs)
        page.locator(".mn-ch", has_text="The bridge").first.tap(); page.wait_for_timeout(300)
        check("a chapter shows with its headings", "The main screen" in page.inner_text(".mn-page"))
        page.locator(".mn-ch", has_text="Communications").first.tap(); page.wait_for_timeout(300)
        check("tables render", page.locator(".mn-table").count() >= 1)
        page.locator(".mn-ch", has_text="Captain's Manual").first.tap(); page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots", "manual.png"))
        page.locator("#station .st-head .btn").first.tap(); page.wait_for_timeout(300)
        check("back to the bridge", page.locator(".manual-st").count() == 0)
        check("no errors", not errs, str(errs))
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
main()
