#!/usr/bin/env python3
"""Owner, 2026-12-04: a tap outside a dialogue goes on to the next queued line before it ends the call; the developer pencil rewrites a line.   python3 tools/edit_test.py"""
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
        page.evaluate("(async()=>{const g=(await import('./js/persist.js')).gameState; g.updateProperty('contacts.crew.sensors.known', true); g.updateProperty('progress.met.sensors', true);})()")
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(800)
        page.locator(".comm-tile", has_text="Alex").first.tap(); page.wait_for_timeout(600)
        js("N.say('sensors', 'Alpha one.', 'mission'); N.say('sensors', 'Bravo two.', 'mission'); N.say('sensors', 'Charlie three.', 'mission'); return 1"); page.wait_for_timeout(600)
        page.locator("#comm-pop .comm-line", has_text="Continue").first.tap(); page.wait_for_timeout(300)
        t = page.inner_text("#comm-pop"); check("Continue shows the first queued line", "Alpha one" in t, t[:200])
        page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(2300)
        t = page.inner_text("#comm-pop") if page.is_visible("#comm-pop") else ""
        check("a tap outside goes to the next queued line", "Bravo two" in t, t[:200])
        page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(2300)
        t = page.inner_text("#comm-pop") if page.is_visible("#comm-pop") else ""
        check("and the one after", "Charlie three" in t, t[:200])
        page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(2300)
        check("with none left, a tap outside ends the call", not page.is_visible("#comm-pop"))
        # the pencil
        page.evaluate("localStorage.setItem('aquaNova_editText','true')")
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(800)
        page.locator(".comm-tile", has_text="Alex").first.tap(); page.wait_for_timeout(600)
        js("N.say('sensors', 'Delta four.', 'mission'); return 1"); page.wait_for_timeout(500)
        page.locator("#comm-pop .comm-line", has_text="Continue").first.tap(); page.wait_for_timeout(300)
        check("the pencil shows with the developer toggle on", page.locator("#comm-pop .comm-pencil").count() == 1)
        page.locator("#comm-pop .comm-pencil").tap(); page.wait_for_timeout(300)
        page.fill(".edit-box textarea", "Delta, rewritten."); page.locator(".edit-box .btn.primary").tap(); page.wait_for_timeout(300)
        t = page.inner_text("#comm-pop"); check("the new wording shows at once", "Delta, rewritten." in t and "Delta four" not in t, t[:200])
        notes = page.evaluate("JSON.parse(localStorage.getItem('aquaNova_bugnotes')||'[]')")
        check("a REWRITE bug note carries old and new", any("Delta four." in n["text"] and "Delta, rewritten." in n["text"] and n["text"].startswith("REWRITE") for n in notes), notes)
        page.evaluate("localStorage.setItem('aquaNova_editText','false')"); page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(2300)
        check("no page errors", not errors, errors)
        browser.close()
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
main()
