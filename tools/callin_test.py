#!/usr/bin/env python3
"""Crew calls are not missed (owner, 2026-12-02): a call that arrives while the communicator is busy comes on when it closes; a short reply
shows at the foot of the screen with who said it; a long one wraps instead of being cut off.   python3 tools/callin_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?callin=1"
    with sync_playwright() as p:
        browser = smoke.launch(p)
        page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        js = lambda code: page.evaluate("(async()=>{const N=await import('./js/notify.js');" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(1200)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        page.evaluate("(async()=>{const m=(await import('../game/systems/missionManager.js')).default; for (const id of ['meetTheCrew','shipTour']) m.forceCompleteMission(id);})()"); page.wait_for_timeout(500)
        page.evaluate("window.__aq.scene('quarters')"); page.wait_for_timeout(400)
        if page.is_visible("#comm-pop"): page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(2500)
        while page.is_visible("#comm-pop"): page.wait_for_timeout(800); page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(2500)
        # ARIA's line is open; Nicole calls meanwhile
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(800)
        js("N.say('comms', 'Captain, sorry to interrupt, but we have an incoming message. It is waiting at the Comms station.', 'mission'); return 1"); page.wait_for_timeout(400)
        page.wait_for_timeout(500); page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(2500)
        t = page.inner_text("#comm-pop") if page.is_visible("#comm-pop") else ""
        check("a call that came in while the line was busy comes on when it closes", "incoming message" in t.lower(), t[:200])
        while page.is_visible("#comm-pop"): page.wait_for_timeout(800); page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(2500)
        js("N.tell('sensors', 'The sonar is off, Captain. Turn it on first.'); return 1"); page.wait_for_timeout(400)
        line = page.inner_text("#console-line") if page.is_visible("#console-line") else ""
        check("a short reply shows at the foot of the screen with who said it", "sonar is off" in line.lower() and ("ALEX" in line.upper() or "ARIA" in line.upper()), line)   # Alex not met yet: ARIA relays it
        long = "Captain, " + "this is a long message that has to wrap onto more than one line at the foot of the screen so nothing is cut off. " * 2
        page.evaluate(f"(async()=>{{const U=await import('./js/util.js'); U.toast({long!r});}})()"); page.wait_for_timeout(400)   # notes (a locked door, a station not ready) are the long ones down here
        r = page.evaluate("(()=>{const b=document.getElementById('console-line'); return {h:b.offsetHeight, sw:b.scrollWidth, cw:b.clientWidth, text:b.textContent.length}})()")
        check("a long line wraps instead of being cut off", r["h"] > 50 and r["sw"] <= r["cw"] + 2, r)
        page.screenshot(path=os.path.join(ROOT, "tools", "shots", "callin_long_line.png"))
        check("no page errors", not errors, errors)
        browser.close()
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
    sys.exit(1 if fails else 0)
main()
