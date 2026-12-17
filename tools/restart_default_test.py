#!/usr/bin/env python3
"""While Mission mode is shelved (owner, 2026-12-16) a restart always goes back to Sea Trials, even from an old Mission save, and the logbook is LB-SeaTrials-740816.
python3 tools/restart_default_test.py"""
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
        b = smoke.launch(p); ctx = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        ready = lambda: (pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000), pg.wait_for_timeout(500))
        info = "(async()=>{const P=await import('./js/persist.js'); const l=P.saveManager.getActiveLogbook(); return [l.kind||'campaign', l.id, l.name]})()"
        pg.goto(base); ready()
        check("a new install is Sea Trials", pg.evaluate(info) == ["campaign", "LB-SeaTrials-740816", "Sea Trials"], pg.evaluate(info))
        # make the save an old Mission one (what the owner's iPad had)
        with pg.expect_navigation(timeout=30000):
            pg.evaluate("(async()=>{const P=await import('./js/persist.js'); await P.saveManager.restartFresh('mission'); location.reload()})()")
        ready(); k = pg.evaluate(info)
        check("the test save is now a Mission save", k[0] == "mission", k)
        with pg.expect_navigation(timeout=30000):
            pg.evaluate("(async()=>{const P=await import('./js/persist.js'); P.restartGame()})()")
        ready(); k = pg.evaluate(info)
        check("restart from a Mission save goes back to Sea Trials", k == ["campaign", "LB-SeaTrials-740816", "Sea Trials"], k)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
