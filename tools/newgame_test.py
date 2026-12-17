#!/usr/bin/env python3
"""A new game as a real player plays it (owner, 2026-12-02): the sign-in form, Washington's greeting with the way to the quarters, the
stations locked, the developer switch that opens everything, and the first-use briefing card.   python3 tools/newgame_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
SHOTS = os.path.join(ROOT, "tools", "shots")
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=1&play=1&brief=1"
    with sync_playwright() as p:
        browser = smoke.launch(p)
        page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        js = lambda code: page.evaluate("(async()=>{const g=(await import('./js/persist.js')).gameState;const U=await import('./js/unlocks.js');" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(1500)
        page.evaluate("[...document.querySelectorAll('.dd-dialogue .comm-line')].find(b=>b.textContent==='Sign in').click()"); page.wait_for_timeout(3600)   # Manny asks him to sign in first
        check("a new game opens on the sign-in form", page.is_visible(".sign"))
        page.fill("#f-first", "Jordan"); page.fill("#f-last", "Reyes"); page.locator(".f-tick input").check(); page.wait_for_timeout(200)
        page.evaluate("document.querySelector('.scanner').click()"); page.wait_for_timeout(3200)
        page.locator("button", has_text="Acknowledged").tap()
        # Sea Trials opens at the Dry Dock (owner, 2026-12-17): Manny greets him first, then he goes aboard and Washington meets him in the Launch Bay
        page.wait_for_timeout(1500)
        if page.locator(".dd-dialogue:not([hidden])").count(): page.evaluate("[...document.querySelectorAll('.dd-dialogue .comm-line')].find(b=>b.textContent===\"That's all\").click()"); page.wait_for_timeout(2800)
        page.evaluate("window.__aq.scene('drydock-sub')"); page.wait_for_timeout(5400)
        page.wait_for_timeout(1500)
        txt = page.inner_text("#comm-pop") if page.is_visible("#comm-pop") else ""
        check("Washington greets him in the bay and points the way to his quarters", "quarters" in txt.lower() and "corridor" in txt.lower(), txt[:300])
        page.screenshot(path=f"{SHOTS}/newgame_washington.png")
        if page.is_visible("#comm-pop"): page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(500)
        # owner, 2026-12-02: the bridge stays locked until the communicator pin is picked up
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(600)
        where = page.evaluate("(async()=>{const S=(await import('./js/rooms.js')); return S.isOpen('bridge')})()")
        check("the bridge is locked before the pin (and ARIA stays silent)", where is False and "communicator pin" not in page.inner_text("body"), where)   # the door stays shut and ARIA is silent before the pin (owner, 2026-12-04)
        r = js("return {gated:g.getProperty('progress.gated'), lock:U.stationGates()}")
        check("a new game starts with the stations locked", r["gated"] is True and r["lock"] is True, r)
        page.evaluate("window.__aq.open('helm')"); page.wait_for_timeout(500)
        check("the helm will not open yet", not page.is_visible("#station"))
        # developer switch: everything open
        js("U.setDevOpen(true); return 1")
        page.evaluate("window.__aq.open('helm')"); page.wait_for_timeout(900)
        check("with the developer switch on, the helm opens", page.is_visible("#station"))
        check("the first time, Marcus shows the controls on a card", page.is_visible(".st-brief") and "compass" in page.inner_text(".st-brief").lower())
        page.screenshot(path=f"{SHOTS}/newgame_brief_helm.png")
        page.locator(".st-brief button", has_text="Got it").tap(); page.wait_for_timeout(300)
        check("Got it closes it", not page.is_visible(".st-brief"))
        page.tap(".st-help"); page.wait_for_timeout(300)
        check("the ? in the header shows it again", page.is_visible(".st-brief"))
        page.evaluate("document.querySelector('#station .st-head .btn').click()"); page.wait_for_timeout(300)
        page.evaluate("window.__aq.open('helm')"); page.wait_for_timeout(900)
        check("the second time it does not pop up by itself", page.is_visible("#station") and not page.is_visible(".st-brief"))
        page.evaluate("document.querySelector('#station .st-head .btn').click()"); page.wait_for_timeout(300)
        js("U.setDevOpen(false); return 1")
        page.evaluate("window.__aq.open('helm')"); page.wait_for_timeout(500)
        check("switch off: the story locks are back", not page.is_visible("#station"))
        r = js("return {rooms:(await import('./js/rooms.js')).isOpen('science')}")
        check("rooms stay locked too", r["rooms"] is False, r)
        r = js("const M=(await import('../game/systems/missionManager.js')).default; M.completeObjective('meetTheCrew','find_communicator'); M.completeObjective('meetTheCrew','pickup_communicator'); await new Promise(r=>setTimeout(r,300)); return (await import('./js/rooms.js')).isOpen('bridge')")
        check("with the pin picked up, the bridge opens", r is True, r)
        check("no page errors", not errors, errors[:3])
        browser.close()
    server.shutdown()
    print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
main()
