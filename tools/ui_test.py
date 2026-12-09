#!/usr/bin/env python3
"""No station bar; back button names the room you came from; PED button; map range buttons.  python3 tools/ui_test.py"""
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
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        browser = smoke.launch(p)
        ctx = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True)
        page = ctx.new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const P=await import('./js/persist.js');" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        js("const m=(await import('../game/systems/missionManager.js')).default; m.forceCompleteMission('meetTheCrew')"); page.wait_for_timeout(300)
        check("no station button bar", page.locator(".dbtn, .dock-buttons").count() == 0)
        # quarters: the logbook opens from the laptop hotspot, and Back says Quarters
        page.evaluate("window.__aq.scene('quarters')"); page.wait_for_timeout(400)
        page.locator('.hs[aria-label="LOGBOOK"]:visible').tap(force=True); page.wait_for_timeout(600)
        check("logbook opens from its hotspot", page.is_visible("#station .st-head"))
        check("back button says Quarters", "quarters" in page.inner_text("#station .st-back").strip().lower(), page.inner_text("#station .st-back"))
        check("PED button stays in its corner inside a station", page.is_visible("#ped-btn"))
        page.tap("#station .st-back"); page.wait_for_timeout(300)
        check("back returns to the quarters", page.is_visible('.hs[aria-label="SLEEP"]'))
        # bridge: nav opens from its hotspot, Back says Bridge
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(400)
        check("PED button visible on the bridge", page.is_visible("#ped-btn"))
        page.tap("#ped-btn"); page.wait_for_timeout(500)
        check("PED button opens the PED", page.is_visible("#ped-pop .ped-panel"))
        page.evaluate("document.querySelector(\'#ped-pop\').click()"); page.wait_for_timeout(300)
        # the Main display is a pixel page: its range keys sit on the canvas
        page.evaluate("window.__aq.open('main')"); page.wait_for_timeout(700)
        check("a pixel page has the floating back button (an arrow only)", page.is_visible("#station .st-back"))
        HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
        ids = page.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        check("the page has range keys", "key.RNG+" in ids and "key.RNG-" in ids, ids)
        page.mouse.click(*page.evaluate(HB, "key.RNG+")); page.wait_for_timeout(200)
        page.mouse.click(*page.evaluate(HB, "key.RNG-")); page.wait_for_timeout(200)
        check("no page errors", not errors, errors)
        browser.close()
    server.shutdown()
    print("\nFAILED: " + ", ".join(fails) if fails else "\nAll checks passed.")
    sys.exit(1 if fails else 0)
main()
