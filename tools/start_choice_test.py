#!/usr/bin/env python3
"""The start choice, Campaign or Free Play: on the title screen only (PED > Settings holds no NEW GAME: a standing rule). A first run with no progress starts the other kind at once; a game with progress asks first.
python3 tools/start_choice_test.py   (screenshots: tools/shots/start_choice.png, start_choice_confirm.png)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); ctx = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.wait_for_timeout(500)
        shelved = pg.evaluate("(async()=>{const N=await import('./js/newGame.js'); return N.MISSION_SHELVED})()")
        if shelved:   # Mission mode is shelved (owner, 2026-12-16): one button on the title screen
            btns = pg.evaluate("()=>[...document.querySelectorAll('#splash button')].filter(b=>b.offsetParent!==null).map(b=>b.textContent.trim())")
            check("the title screen has only one button: Board the Aqua Nova", btns == ["Board the Aqua Nova"], btns)
            check("no Campaign / Free Play buttons on the title screen", pg.locator("#start-choice .kind-btn").count() == 0)
            check("the running game is a Campaign", pg.evaluate("(async()=>{const N=await import('./js/newGame.js'); return N.activeKind()})()") == "campaign")
            pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "start_choice.png"))
            check("no page errors", not errs, errs[:3]); b.close(); server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
        kinds = pg.evaluate("()=>[...document.querySelectorAll('#start-choice .kind-btn')].map(b=>({k:b.dataset.kind,on:b.classList.contains('on'),h:b.getBoundingClientRect().height}))")
        check("the title screen offers Campaign and Free Play, Campaign lit", [k["k"] for k in kinds] == ["campaign", "freeplay"] and kinds[0]["on"] and not kinds[1]["on"], kinds)
        check("the buttons are large enough to tap", all(k["h"] >= 44 for k in kinds), kinds)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "start_choice.png"))
        # a first run: Free Play starts at once (the page reloads with the Free Play logbook)
        with pg.expect_navigation(timeout=30000):
            pg.tap('#start-choice .kind-btn[data-kind="freeplay"]')
        pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.wait_for_timeout(800)
        act = pg.evaluate("()=>[...document.querySelectorAll('#start-choice .kind-btn.on')].map(b=>b.dataset.kind)")
        check("after the start the Free Play button is the lit one", act == ["freeplay"], act)
        check("the active logbook says it is a Free Play game", pg.evaluate("(async()=>{const P=await import('./js/persist.js'); return (P.saveManager.getActiveLogbook()||{}).kind})()") == "freeplay")
        # board; PED > Settings must NOT hold a new-game button (standing rule, ped_test)
        pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pg.evaluate("window.__aq.open('ped')"); pg.wait_for_timeout(600)
        pg.evaluate("()=>{const t=[...document.querySelectorAll('#ped-pop .tabs .btn, #ped-pop button')].find(b=>/Settings/i.test(b.textContent)); if(t) t.click()}"); pg.wait_for_timeout(500)
        check("PED > Settings has no Campaign / Free Play buttons (a destructive button does not sit in Settings)", pg.locator("#ped-pop .kind-btn").count() == 0)
        # a game with progress asks before it is replaced
        pg.evaluate("(async()=>{const P=await import('./js/persist.js'); const l=P.saveManager.getActiveLogbook(); l.entries=[...(l.entries||[]), {}, {}];})()")
        pg.evaluate("(async()=>{const N=await import('./js/newGame.js'); window.__chosen = N.chooseKind('campaign');})()"); pg.wait_for_timeout(500)
        check("with progress, choosing the other kind asks first (a held screen)", pg.locator(".modal h3", has_text="Start a new Campaign game?").count() == 1)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "start_choice_confirm.png"))
        pg.locator(".modal .btn", has_text="Cancel").click(); pg.wait_for_timeout(300)
        check("Cancel leaves the game as it is", pg.evaluate("(async()=>{const N=await import('./js/newGame.js'); return N.activeKind()})()") == "freeplay")
        check("choosing the kind that is running does nothing", pg.evaluate("(async()=>{const N=await import('./js/newGame.js'); return N.chooseKind('mission')})()") is False)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
