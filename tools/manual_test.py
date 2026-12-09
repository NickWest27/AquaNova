#!/usr/bin/env python3
"""The book on the bridge opens the Captain's Manual (docs/MANUAL.md) as a paper book: title, contents, pages that turn, no scrolling.
python3 tools/manual_test.py"""
import importlib.util, sys, os
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("manual_test.py", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
SH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots")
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
        page.evaluate("(async()=>{const m=(await import('../game/systems/missionManager.js')).default; m.forceCompleteMission('meetTheCrew');})()"); page.wait_for_timeout(300)
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(400)
        page.locator("[aria-label='MANUAL'], button:has-text('MANUAL')").first.tap(); page.wait_for_timeout(1500)
        check("the book opens", page.locator(".book-st").count() == 1)
        check("title page and contents first", "AQUA NOVA" in page.inner_text(".bk-page.left") and "contents" in page.inner_text(".bk-page.right").lower())
        toc = page.locator(".bk-toc").all_inner_texts()
        check("contents lists the chapters with page numbers, upkeep note hidden", len(toc) >= 17 and all(t.strip().split()[-1].isdigit() for t in toc) and not any("Keeping this manual" in t for t in toc), toc[:3])
        page.screenshot(path=os.path.join(SH, "manual_title.png"))
        r = page.evaluate("[...document.querySelectorAll('.bk-text')].every(t => t.scrollHeight <= t.clientHeight + 2)")
        check("nothing overflows a page (no scrolling)", r)
        page.locator(".bk-toc", has_text="The bridge").first.tap(); page.wait_for_timeout(600)
        check("a contents line turns to its chapter", "4. The bridge" in page.inner_text(".bk-spread"), page.inner_text(".bk-spread")[:120])
        page.screenshot(path=os.path.join(SH, "manual_chapter.png"))
        n0 = page.inner_text(".bk-page.right .bk-foot")
        page.locator(".bk-turn", has_text="Next page").tap(); page.wait_for_timeout(600)
        check("Next page turns the page", page.inner_text(".bk-page.left .bk-foot") == str(int(n0) + 1), (n0, page.inner_text(".bk-page.left .bk-foot")))
        # every page of the book fits
        bad = []; pics = set(); broken = []
        for _ in range(120):
            for a in page.evaluate("[...document.querySelectorAll('.bk-spread img.bk-pic')].map(i => [i.getAttribute('src'), i.complete && i.naturalWidth > 0])"):
                pics.add(a[0]); (not a[1]) and broken.append(a[0])
            if not page.evaluate("[...document.querySelectorAll('.bk-spread .bk-text')].every(t => t.scrollHeight <= t.clientHeight + 2)"): bad.append(page.inner_text(".bk-page.left .bk-foot"))
            if page.locator(".bk-turn", has_text="Next page").is_disabled(): break
            page.locator(".bk-turn", has_text="Next page").tap(); page.wait_for_timeout(380)
        check("every page fits on paper", not bad, bad)
        check("the book shows its screen pictures (with callouts) and every one loads", len(pics) >= 10 and not broken, (len(pics), broken))
        last = page.inner_text(".bk-page.right .bk-foot")
        page.locator(".bk-turn", has_text="Contents").tap(); page.wait_for_timeout(500)
        check("Contents goes back to the start", "contents" in page.inner_text(".bk-page.right").lower())
        print("     pages:", last)
        page.locator("#station .st-head .btn").first.tap(); page.wait_for_timeout(300)
        # a crew member points to their chapter, and the book opens there when the line closes
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(700)
        w = lambda: page.wait_for_timeout(350)
        if page.locator(".comm-tile", has_text="Marcus").count(): page.locator(".comm-tile", has_text="Marcus").first.tap(); w()
        for t in ["I need something"]:
            if page.locator(".comm-line", has_text=t).count(): page.locator(".comm-line", has_text=t).first.tap(); w()
        check("no 'where can I read up' line any more (owner, 2026-12-02)", page.locator(".comm-line", has_text="read up").count() == 0)
        page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(1500)
        page.evaluate("window.__aq.open('helm')"); page.wait_for_timeout(600); page.evaluate("document.querySelector('.st-help').click()"); page.wait_for_timeout(300)
        page.locator(".st-brief button", has_text="Read the manual").tap(); page.wait_for_timeout(1500)
        check("the helm's card opens the book at Helm and navigation", page.locator(".book-st").count() == 1 and "Helm and navigation" in page.inner_text(".bk-spread"))
        check("no errors", not errs, str(errs))
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
main()
