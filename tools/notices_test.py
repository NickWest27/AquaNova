#!/usr/bin/env python3
"""Notices on the upper display, crew calls elsewhere, safe course out, AURAs, sonar detail.  python3 tools/notices_test.py"""
import os, re, sys, importlib.util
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
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const sf=(await import('./js/seafloor.js')).seafloor;const N=await import('./js/notify.js');const g=(await import('./js/persist.js')).gameState;" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(1500)
        page.evaluate("import('./js/sim.js').then(m=>m.setTimeScale(30))"); page.wait_for_timeout(200)   # these tests were written for the old 30x pace
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        js("const m=(await import('../game/systems/missionManager.js')).default; m.forceCompleteMission('meetTheCrew')")
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(500)

        # 1. bridge: notices go to the upper display (a canvas now): they arrive as 'notice' events, not as pop-ups
        shown0 = page.evaluate("window.__aq.notify.shown")
        page.evaluate("window.__notes=[]; document.addEventListener('notice',e=>window.__notes.push(e.detail.text))")
        js("N.say('helm', 'Test notice one'); (await import('./js/util.js')).toast('Test toast two')"); page.wait_for_timeout(700)
        nt = " | ".join(page.evaluate("window.__notes")).upper()
        check("notice reaches the upper display", "TEST TOAST TWO" in nt or "TEST NOTICE ONE" in nt, nt)
        check("no pop-up toast on the bridge", page.locator("#console-line .toast").count() == 0)
        page.evaluate("window.__notes=[]")
        js("const U=await import('./js/util.js'); U.toast('Disconnecting shore power'); await new Promise(r=>setTimeout(r,300)); U.toast('Releasing the clamps'); N.say('helm','Crew speech is never a notice','',{action:true})"); page.wait_for_timeout(500)
        nt = " | ".join(page.evaluate("window.__notes")).upper()
        check("ship notices are sent in order, newest last", "DISCONNECTING SHORE POWER" in nt and "RELEASING THE CLAMPS" in nt and nt.index("DISCONNECTING") < nt.index("RELEASING"), nt)
        check("crew speech never goes to the overhead panel (owner, 2026-11-29)", "CREW SPEECH" not in nt, nt)
        # undock with no modal
        js("sim.s.docked = true; sim.s.at = sim.dockPoi(); (await import('./js/dock.js')).toggleDock()"); page.wait_for_timeout(1500)
        check("undock sequence shows no modal", page.locator(".modal").count() == 0)
        page.wait_for_timeout(3500)
        check("undocked", js("return sim.s.docked") is False)

        # 2. in a station: chirp message, coalesced
        page.evaluate("window.__aq.open('helm')"); page.wait_for_timeout(500)
        c0 = page.evaluate("window.__aq.notify.chirps")
        js("N.say('helm', 'One'); N.say('helm', 'Two'); N.say('sensors', 'Three'); N.say('engineering', 'Four'); N.say('aria', 'Five')"); page.wait_for_timeout(400)
        check("crew message does not show at the foot of the screen", not page.is_visible("#console-line.on"))
        check("no floating crew cards", page.locator(".crew-card, .toast").count() == 0)
        check("one chirp for a burst of messages", page.evaluate("window.__aq.notify.chirps") - c0 <= 1, page.evaluate("window.__aq.notify.chirps") - c0)
        page.tap("#station .st-head .btn"); page.wait_for_timeout(300)

        # 3. safe course out of the harbour
        r = js("""const s=sim.s; const d=sim.dockPoi(); s.lat=d.lat; s.lon=d.lon; s.at=d; s.docked=true; s.depth=0; s.targetDepth=0; s.speed=0; s.throttle=0; s.damage=0;
          const c=sim.safeHeading(); return c;""")
        check("a safe heading exists from the dock", r and r["clearNm"] >= 1, r)
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(600)
        page.locator(".comm-tile", has_text="ARIA").first.tap(); page.wait_for_timeout(300)
        if page.locator(".comm-line", has_text="Orders").count() == 0: page.locator(".comm-line", has_text=re.compile("Something eling|I need something")).first.tap(); page.wait_for_timeout(300)
        page.locator(".comm-line", has_text="Orders").first.tap(); page.wait_for_timeout(300)
        page.locator(".comm-line", has_text="take her to sea").first.tap(); page.wait_for_timeout(300)
        page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(5500)   # orders run once the communicator closes
        r = js("const s=sim.s; return {docked:s.docked, thr:s.throttle, td:s.targetDepth, hdg:s.targetHeading}")
        check("take her to sea: undocked, surface, slow", r["docked"] is False and r["thr"] <= 0.4 and r["td"] == 0, r)   # 5 knots (B-062)
        r2 = js("""const s=sim.s; const pts=(s.route||[]); let min=1e9; for(const q of pts){ const f=sf.depthAt(q.lat,q.lon); min=Math.min(min,f); } return {min, n:pts.length, wpt:!!s.wpt}""")
        check("course out (B-062: by the channel) stays in water, every point of the route 8 m or more", r2["wpt"] and r2["n"] >= 3 and r2["min"] >= 8, r2)
        # dive clamp
        r = js("""const s=sim.s; s.docked=false; s.lat=41.2; s.lon=-70.7; s.at=null; s.speed=0; s.depth=0; s.targetDepth=0; return sim.deepest()""")
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(700)   # the communicator closed to run the order: open it again
        page.locator(".comm-tile").filter(has_text="Marcus").first.tap() if page.locator(".comm-tile", has_text="Marcus").count() else None
        page.wait_for_timeout(300)
        if page.locator(".comm-line", has_text="Orders").count() == 0: page.locator(".comm-line", has_text=re.compile("Something eling|I need something")).first.tap(); page.wait_for_timeout(300)   # first meeting intro
        page.locator(".comm-line", has_text="Orders").first.tap(); page.wait_for_timeout(300)
        page.locator(".comm-line", has_text="Depth").first.tap(); page.wait_for_timeout(300)
        page.locator(".comm-line", has_text="Take us to").first.tap(); page.wait_for_timeout(300)
        page.locator(".comm-line", has_text="1000 m").first.tap(); page.wait_for_timeout(400)
        page.locator(".comm-line", has_text="That is all").first.tap(); page.wait_for_timeout(600)   # closing the communicator runs the order
        td = js("return sim.s.targetDepth"); dp = js("return sim.s.depth")
        check("a deep order in shallow water: the ship stays off the floor, the order stays (owner, 2026-11-28)", r is not None and dp <= r and (td == 1000 or td <= r), (td, dp, r))
        check("That is all closes the communicator", not page.is_visible("#comm-pop .comm-page"))

        # 3b. held messages: a missed message waits in the communicator
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(300)
        page.evaluate("window.__notes=[]")
        js("sim.cancelCourse({quiet:true}); sim.stop(); return 1"); page.wait_for_timeout(1500)   # she is still under way from the course out (B-062): stop her, so no other officer speaks while we wait
        js("N.clearHeld && N.clearHeld(); N.say('comms', 'Captain, sorry to interrupt, but we have an incoming message.', 'mission', { notice: 'INCOMING MESSAGE', keep: 'We have an incoming message from Test. It is waiting at the Comms station.' })"); page.wait_for_timeout(500)
        check("upper display says Incoming message", "INCOMING MESSAGE" in " ".join(page.evaluate("window.__notes")).upper(), page.evaluate("window.__notes"))
        page.wait_for_timeout(6500)
        check("pin glows while a message is unread", "unread" in page.get_attribute("#pin", "class"))
        js("for (const id of ['captain','executiveOfficer','helm','science','engineering','security','sensors']) N.takeHeld(id); return 1")   # any other officer's line (Alex hears something while she is under way) is read, so only the Comms message is waiting
        js("g.updateProperty('progress.met.communications', true)")   # already introduced: the held message comes first
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(600)
        check("communicator says messages are waiting", "waiting" in page.inner_text("#comm-pop"), page.inner_text("#comm-pop"))
        check("badge on the Comms officer", page.locator(".tile-badge").count() == 1, (page.locator(".tile-badge").count(), js("return Object.values(g.getProperty('contacts.crew')).map(c=>c.id+':'+c.known).join()")))
        page.locator(".comm-tile").filter(has=page.locator(".tile-badge")).first.tap(); page.wait_for_timeout(400)
        check("held message shown in the dialogue area", "incoming message from Test" in page.inner_text(".comm-reply:visible"), page.inner_text(".comm-reply:visible"))
        check("pin stops glowing once read", "unread" not in page.get_attribute("#pin", "class"))
        check("first line offers I need something", page.locator(".comm-line", has_text="I need something").count() == 1)
        check("Call another station label", page.locator(".comm-line", has_text="Ask someone else").count() == 1 and page.locator(".comm-line", has_text="Put me through").count() == 0)
        page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(400)
        check("tap outside closes the communicator", not page.is_visible("#comm-pop .comm-page"))

        # 3c. objectives are not held in the communicator
        n0 = js("return N.unreadCount()")
        page.evaluate("document.dispatchEvent(new CustomEvent('mission-notify', { detail: { title: 'Test objective', subtitle: 'New Objective' } }))"); page.wait_for_timeout(300)
        check("mission objectives are not held for the communicator", js("return N.unreadCount()") == n0)

        # 4. sonar sets map detail
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(500)
        # the mapping sonar charts a fixed 4 nm round the ship at once; a map sweep reaches further as its pulse spreads (sim.fineNm, sonar.js)
        js("sim.s.sonar=true"); on = js("return sim.fineNm(sim.s)"); js("sim.s.sonar=false"); off = js("return sim.fineNm(sim.s)"); js("sim.s.sonar=true")
        check("the mapping sonar charts 4 nm round the ship", on == 4 and off == 4, (on, off))
        # 5. AURAs
        r = js("""const s=sim.s; s.docked=false; s.lat=39.45; s.lon=-72.25; s.at=null; s.speed=0; s.throttle=0; s.depth=0; s.targetDepth=0; s.auras=[]; s.sonar=true;
          for (let i=0;i<3;i++) sim.deployAura(); for(let i=0;i<400;i++) sim.step(0.2);
          const T=await import('./js/sim.js'); return {d:s.auras.map(w=>+T.toward(s,w).nm.toFixed(2)), want:T.formationRadius('loose',s.auras[0])}""")
        check("three AURAs hold the loose ring round the ship", len(r["d"]) == 3 and all(abs(d - r["want"]) < 0.4 * r["want"] + 0.5 for d in r["d"]), r)
        r = js("""const s=sim.s; const p=s.pois.find(q=>q.name==='Deep Trench Alpha'); const w=sim.taskAura(p); const n=w.n; for(let i=0;i<900;i++) sim.step(0.2);
          const fd=(await import('./js/findings.js')); return {scanned:fd.scanned(p), mode:s.auras.find(q=>q.n===n).mode}""")
        check("a tasked AURA investigates, files the scan and rejoins", r["scanned"] and r["mode"] == "escort", r)
        r = js("sim.recallAuras(); for(let i=0;i<600;i++) sim.step(0.2); return sim.s.auras.length")
        check("recalled AURAs come home", r == 0, r)
        page.evaluate("window.__aq.open('sensors')"); page.wait_for_timeout(500)
        check("the Sensors station opens (a canvas page now: its keys are tested in aura_page_test)", page.is_visible("#station canvas.px-screen"))
        page.screenshot(path=os.path.join(ROOT, "tools", "shots", "sensors_aura.png"))
        check("no console errors", not errors, errors)
        browser.close()
    server.shutdown()
    print("\nFAILED: " + ", ".join(fails) if fails else "\nAll checks passed.")
    sys.exit(1 if fails else 0)
main()
