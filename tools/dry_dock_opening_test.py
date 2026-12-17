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
ORIGINAL = "{captain},\n\nOn behalf of the United Oceans Alliance, welcome aboard, and congratulations on your new command of the world's most advanced submarine ever built. The Aqua Nova Deep Sea Vessel (DSV) represents mankind's desire for exploration and discovery, not of distant stars, but of the depths of our oceans at our feet. Your mission is to seek out new life where no light has ever reached. To explore, rescue, and protect. You are to become the guardian of the ocean, for beneath the waves lies our future.\n\nThis is your digital logbook. Mission orders, results and discoveries are recorded here, and each mission entry is also a save point you can return to. Please keep it up to date.\n\nYour PED is on your bed and your communicator pin is on your desk. Collect both. Put the pin on and call ARIA, your Executive Officer. She will show you the ship. Your orders will follow.\n\nWith confidence,\nAdmiral Catherine Okafor\nDirector of Operations, United Oceans Alliance (U.O.A.)"
check("M.LOG-0001 is exactly the live text (owner: welcome aboard is fine)", st["entries"][0]["logbook"]["content"] == ORIGINAL)
ORDER = "You have a message waiting for you in your quarters, along with your PED and Communicator pin."
FIRST = "Good morning Captain, Manny Tavares, yard foreman, welcome to my dry dock. She's finished: every weld chalked, hull sound, and I signed her off myself. She's ready to splash and start her sea trials. If you ever need any supplies, or repairs that Mr. Doyle can't handle, let me know. Lt. Washington is waiting for you in the launch bay and A.R.I.A can tell you more, she's something else that one! Head on in when you are ready."
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?play=1&intake=1"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    JS = lambda code: pg.evaluate("(async()=>{const G=(await import('./js/persist.js')).gameState; const N=await import('./js/notify.js'); const M=(await import('../game/systems/missionManager.js')).default;" + code + "})()")
    check("the game opens on the Dry Dock screen", pg.evaluate("!!document.querySelector('.scene.drydock') && !document.querySelector('.scene.drydock').hidden"))
    dlg = pg.evaluate("(()=>{const d=document.querySelector('.dd-dialogue'); return d && !d.hidden ? d.innerText : ''})()")
    check("Manny speaks first and asks him to sign in (draft line)", "yard foreman" in dlg.lower() and "sign in" in dlg.lower(), dlg[:300])
    check("his one order is Sign in", pg.evaluate("[...document.querySelectorAll('.dd-dialogue .comm-line')].map(b=>b.textContent)") == ["Sign in"])
    check("nobody tells him to tap the hull", "tap" not in dlg.lower() and "hull" not in dlg.lower().replace("hull sound", ""))
    check("no sign-in page yet", pg.locator("#modal-root .signin").count() == 0)
    pg.evaluate("[...document.querySelectorAll('.dd-dialogue .comm-line')].find(b=>b.textContent==='Sign in').click()"); pg.wait_for_timeout(3600)
    t = pg.inner_text("#modal-root").lower() if pg.locator("#modal-root .signin").count() else ""
    check("then the sign-in page, saying Dry Dock, not Launch Bay", "dry dock" in t and "launch bay" not in t, t[:200])
    pg.fill("#f-first", "Rowan"); pg.fill("#f-last", "Hale"); pg.check("#modal-root .f-tick input"); pg.wait_for_timeout(200)
    pg.dispatch_event("#modal-root .scanner", "pointerdown"); pg.wait_for_timeout(3200)
    t2 = pg.inner_text("#modal-root")
    check("the accepted page carries the owner's order line, word for word", ORDER in t2 and "report to your quarters" not in t2.lower(), t2[:500])
    pg.click("#modal-root .btn.primary"); pg.wait_for_timeout(1800)
    dlg = pg.evaluate("(()=>{const d=document.querySelector('.dd-dialogue'); return d && !d.hidden ? d.innerText : ''})()")
    check("Manny's first-meeting greeting is the owner's, word for word", FIRST in dlg.replace("\n", " ").replace("  ", " ") or FIRST in dlg, dlg[:300])
    check("the greeting has no hull-tap instruction and no Voss", "tap" not in dlg.lower() and "voss" not in dlg.lower(), dlg[:300])
    check("he is recorded as met and the opening is over", JS("return [G.getProperty('progress.met.yardForeman'), G.getProperty('progress.opening') || null]") == [True, None])
    check("his orders are Get a quote, That's all, Splash now", pg.evaluate("[...document.querySelectorAll('.dd-dialogue .comm-line')].map(b=>b.textContent)") == ["Get a quote", "That's all", "Splash now"])
    pg.evaluate("[...document.querySelectorAll('.dd-dialogue .comm-line')].find(b=>b.textContent==='Splash now').click()"); pg.wait_for_timeout(400)
    dlg = pg.evaluate("document.querySelector('.dd-dialogue').innerText.toLowerCase()")
    check("Splash now is refused until the crew are aboard", "crew are not aboard" in dlg, dlg[:200])
    check("Washington has not spoken yet", JS("return [window.__aq && true, G.getProperty('progress.met.security') || false, N.transcript('security').length]") == [True, False, 0])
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
