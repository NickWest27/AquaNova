#!/usr/bin/env python3
"""Crew on an away mission are in no room (B-021): the Tern out with two pilots takes Washington and Doyle; a third person takes Dr. Patel.  python3 tools/crew_away_test.py"""
import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(n)
def main():
    server, _ = smoke.start_server(); errors = []
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.goto(base + "?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=15000)
        page.tap("#board-btn"); page.wait_for_timeout(900)
        page.is_visible(".modal .btn") and page.tap(".modal .btn")
        vis = lambda: page.evaluate("Object.fromEntries(Object.entries(window.__crewSprites).map(([k, v]) => [k, !v.hidden]))")
        def room(r, shuttle):
            page.evaluate(f"(async () => {{ const {{ sim }} = await import('./js/sim.js'); sim.s.shuttle = {shuttle}; window.__aq.scene('{r}'); }})()"); page.wait_for_timeout(500)
        room('launchbay', "{ state: 'bay', bat: 100, mode: 'follow' }")
        check("everyone home: all three in their rooms", all(vis().values()), str(vis()))
        room('launchbay', "{ state: 'out', pilots: 2, pax: 0, bat: 90, mode: 'follow' }")
        v = vis(); check("Tern out with two pilots: Washington and Doyle away, Patel home", not v['security'] and not v['engineering'] and v['science'], str(v))
        room('science', "{ state: 'out', pilots: 2, pax: 1, bat: 90, mode: 'follow' }")
        check("a third person: Dr. Patel away too", not vis()['science'], str(vis()))
        room('science', "{ state: 'bay', bat: 100, mode: 'follow' }")
        check("Tern back: all three return", all(vis().values()), str(vis()))
        check("no page errors", not errors, str(errors)); b.close()
    print("\nall ok" if not fails else f"\n{len(fails)} failed"); raise SystemExit(1 if fails else 0)
main()
