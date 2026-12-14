#!/usr/bin/env python3
"""B-052: no UP / DOWN keys anywhere in Comms; lists scroll by their scroll bars. python3 tools/comms_scroll_test.py"""
import os, sys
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
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pg.evaluate("window.__aq.open('comms')"); pg.wait_for_timeout(800)
        ev = lambda code: pg.evaluate("(async()=>{const V=await import('./js/commsView.js');" + code + "})()")
        labels = lambda: ev("const k=V.commands(); return [...k.top,...k.bottom].map(x=>x.l)")
        for name, setup in (("links", "V.ui.tab='lnk'"), ("controls", "V.ui.tab='ctl'"), ("contacts list", "V.ui.tab='con'; V.ui.contact=null"), ("a contact open", "V.ui.tab='con'; V.ui.contact='x'"),
                            ("message list", "V.ui.tab='mal'; V.ui.reading=null; V.ui.rep=false"), ("a letter open", "V.ui.tab='mal'; V.ui.reading='x'; V.ui.rep=false")):
            ev(setup + "; return 1")
            l = labels(); check(f"{name}: no UP or DOWN key", "UP" not in l and "DOWN" not in l, l)
        ev("V.ui.reading=null; return 1")
        pg.evaluate("window.__aq.open('comms')"); pg.wait_for_timeout(300)
        check("no page errors", not errs, errs)
        b.close()
    print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
main()
