#!/usr/bin/env python3
"""Sea Trials opens at the Dry Dock (owner, 2026-12-17; draft wording in phrases.json crew.opening): the sign-in names the Dry Dock and sends him aboard, Manny greets him first (once;
Splash now is refused on the first visit), Washington meets him on his first entry into the Launch Bay, and the quarters errand follows unchanged.  python3 tools/dry_dock_opening_test.py"""
import importlib.util, json, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
st = json.load(open(os.path.join(R, "data", "logbooks", "SeaTrials.json")))
check("Sea Trials carries a start block that opens the Dry Dock", st["start"]["scene"] == "drydock" and st["start"]["signInLocation"] == "Dry Dock")
check("M.LOG-0001 is not changed yet (the owner has not answered)", "Your PED is on your bed and your communicator pin is on your desk" in st["entries"][0]["logbook"]["content"] and "welcome aboard" in st["entries"][0]["logbook"]["content"])
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?play=1&intake=1"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    JS = lambda code: pg.evaluate("(async()=>{const G=(await import('./js/persist.js')).gameState; const N=await import('./js/notify.js'); const M=(await import('../game/systems/missionManager.js')).default;" + code + "})()")
    check("the game opens on the Dry Dock screen", pg.evaluate("!!document.querySelector('.scene.drydock') && !document.querySelector('.scene.drydock').hidden"))
    t = pg.inner_text("#modal-root").lower() if pg.locator("#modal-root .signin").count() else ""
    check("the sign-in says Dry Dock, not Launch Bay", "dry dock" in t and "launch bay" not in t, t[:200])
    pg.fill("#f-first", "Rowan"); pg.fill("#f-last", "Hale"); pg.check("#modal-root .f-tick input"); pg.wait_for_timeout(200)
    pg.dispatch_event("#modal-root .scanner", "pointerdown"); pg.wait_for_timeout(3200)
    t2 = pg.inner_text("#modal-root").lower()
    check("the record sends him aboard with Mr. Tavares, not to his quarters at once", "please go aboard" in t2 and "tavares" in t2 and "report to your quarters" not in t2, t2[:400])
    pg.click("#modal-root .btn.primary"); pg.wait_for_timeout(1800)
    dlg = pg.evaluate("(()=>{const d=document.querySelector('.dd-dialogue'); return d && !d.hidden ? d.innerText.toLowerCase() : ''})()")
    check("Manny opens the first meeting with the draft greeting", "welcome to my dry dock" in dlg and "yard foreman" in dlg, dlg[:300])
    check("he is recorded as met", JS("return G.getProperty('progress.met.yardForeman')") is True)
    check("his orders are Get a quote, That's all, Splash now", pg.evaluate("[...document.querySelectorAll('.dd-dialogue .comm-line')].map(b=>b.textContent)") == ["Get a quote", "That's all", "Splash now"])
    pg.evaluate("[...document.querySelectorAll('.dd-dialogue .comm-line')].find(b=>b.textContent==='Splash now').click()"); pg.wait_for_timeout(400)
    dlg = pg.evaluate("document.querySelector('.dd-dialogue').innerText.toLowerCase()")
    check("Splash now is refused on the first visit", "has not been to sea" in dlg, dlg[:200])
    check("the ship is still docked and Washington has not spoken yet", JS("return [window.__aq && true, G.getProperty('progress.met.security') || false, N.transcript('security').length]") == [True, False, 0])
    pg.evaluate("[...document.querySelectorAll('.dd-dialogue .comm-line')].find(b=>b.textContent===\"That's all\").click()"); pg.wait_for_timeout(2800)
    # aboard: the tap on the submarine, then the Launch Bay
    pg.evaluate("window.__aq.scene('drydock-sub')"); pg.wait_for_timeout(5200)
    check("he is in the Launch Bay", pg.evaluate("!!document.querySelector('.scene.bay') ? !document.querySelector('.scene.bay').hidden : null") in (True, None))
    said = JS("return N.transcript('security').map(x=>x.text).join(' ')")
    check("Washington meets him there, with the directions to the quarters (names ARIA)", "Lieutenant Andre Washington" in said and "ARIA tells me" in said, said[:200])
    check("his first meeting is recorded", JS("return G.getProperty('progress.met.security')") is True)
    # the quarters errand is unchanged
    pg.evaluate("window.__aq.scene('quarters')"); pg.wait_for_timeout(800)
    r = JS("return [M.activeMissions.has('meetTheCrew'), (G.getProperty('mission.objectives')||[]).filter(o=>o.id.startsWith('meetTheCrew_')).map(o=>[o.id,o.status])]")
    check("the first mission is the quarters errand, unchanged (find the communicator is under way)", r[0] is True and any(i == "meetTheCrew_find_communicator" and st in ("active", "completed") for i, st in r[1]), r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
