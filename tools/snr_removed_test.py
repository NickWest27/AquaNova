#!/usr/bin/env python3
"""B-107 (owner, 2026-12-23): no SNR page on the Captain's desk or Main display (NAV HLM TAC VW SYS); an old save with SNR picked falls back to NAV; sonar stays on the Sensors console.  python3 tools/snr_removed_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots")
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
def main():
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=2, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        def board():
            pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
            if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        pg.goto(base); board()
        pg.evaluate("(async()=>{const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll();})()")
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(1500)
        labels = pg.evaluate("[...document.querySelectorAll('.bleft .selector .bbtn')].map(b=>b.textContent)")
        check("the desk's page keys are NAV HLM TAC VW SYS", labels == ["NAV", "HLM", "TAC", "VW", "SYS"], labels)
        g = pg.evaluate("(()=>{const s=document.querySelector('.bleft .selector'), r=[...s.children].map(c=>c.offsetLeft+c.offsetWidth); return {last:Math.max(...r), w:s.clientWidth}})()")
        check("the five keys fill the pad (no hole where SNR was)", g["w"] - g["last"] < 30, g)
        pg.screenshot(path=os.path.join(OUT, "bridge_no_snr.png"))
        pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(1200)
        tabs = lambda: pg.evaluate("document.querySelector('#station canvas.px-screen').hitBoxes().map(b=>b.id).filter(i=>i&&i.startsWith('tab.'))")
        check("the Main display's tabs have no SNR", tabs() == ["tab.nav", "tab.hlm", "tab.tac", "tab.vw", "tab.sys"], tabs())
        pg.screenshot(path=os.path.join(OUT, "main_no_snr.png"))
        # an old save with SNR picked on the desk
        pg.evaluate("localStorage.setItem('aquaNova_bridgeDisplay','snr')")
        pg.reload(); board(); pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(1200)
        cur = pg.evaluate("window.__aq.console().current")
        check("an old SNR choice falls back to NAV", cur == "nav", cur)
        pg.evaluate("window.__aq.open('sensors')"); pg.wait_for_timeout(900)
        check("the Sensors console still has SONAR", "tab.snr" in tabs(), tabs())
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
