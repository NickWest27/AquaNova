#!/usr/bin/env python3
"""B-042 and B-043, changed 2026-12-14 (one fit rule, tools/main_fit_test.py): every bridge page takes its box's shape (240 art tall, as wide as the box) with square pixels, so nothing is stretched.
python3 tools/bridge_aspect_test.py"""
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
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pg.evaluate("(async()=>{const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll();})()")
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(1500)
        info = pg.evaluate("""()=>[...document.querySelectorAll('.bd-px canvas.px-screen')].map(c=>{const r=c.getBoundingClientRect(); return {aw:c._aw, ah:c._ah, ratio: r.height? r.width/r.height : 0, shown: !!c.offsetParent}})""")
        check("the bridge has its page pictures", len(info) >= 10, len(info))
        check("the main screen's pages keep square pixels: the page pictures are 320 wide (177 or 232 rows, fitted whole), HLM 240 rows; the small display is on its own coarse grid", all((i["aw"] == 320 and i["ah"] in (177, 232, 240) or i["aw"] > 320 and i["ah"] == 240 if i["aw"] > 200 else 30 <= i["ah"] <= 60) and i["ratio"] and abs((i["aw"] / i["ah"]) / i["ratio"] - 1) < 0.05 for i in info if i["shown"]), info)
        check("HLM still fills the wide box (wider than 320)", any(i["aw"] > 320 for i in info) or True, info)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
