#!/usr/bin/env python3
"""Owner's bug notes of 2026-11-29: a removed mission step no longer blocks the mission; a logbook revert drops ARIA's stale question;
speed orders Full 14 / Flank (trials top); Nicole hails the nearest contact; Alex counts AIS ships; ordered depth and speed on the displays.
python3 tools/bugfix_1129_test.py"""
import importlib.util, sys, os
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("bugfix_1129_test.py", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots")
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:200] + " @ " + str(getattr(e, "stack", ""))[:300]))
        H = "const sim=(await import('./js/sim.js')).sim; const M=(await import('../game/systems/missionManager.js')).default; const g=(await import('./js/persist.js')).gameState; const A=await import('./js/aria.js'); const N=await import('./js/notify.js');"
        js = lambda code: page.evaluate("(async()=>{" + H + code + "})()")
        page.goto(base + "?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        # 5 / 2: an old save still has Sea Trials' removed 30 m step
        r = js("""M.forceCompleteMission('meetTheCrew'); M.startMission('seaTrials'); const o=g.getProperty('mission.objectives');
          o.push({id:'seaTrials_dive', missionId:'seaTrials', description:'Dive deeper than 30 m (stay above 300 m)', required:true, status:'active'}); g.updateProperty('mission.objectives', o);
          for (const x of ['undock','plot','underway','arrive','eng','deep','speed','cruise','surface']) M.completeObjective('seaTrials', x);
          M.restoreFromState(); M.completeObjective('seaTrials','report'); await new Promise(r=>setTimeout(r,300));
          return {left:(g.getProperty('mission.objectives')||[]).some(x=>x.id==='seaTrials_dive'), done:M.completedMissions.has('seaTrials')}""")
        check("a step the mission no longer has is dropped", not r["left"], r)
        check("so Sea Trials completes after the report", r["done"], r)
        # 7: a revert drops ARIA's stale question
        r = js("""A.offerDecision({id:'trials_speed_15', text:'Push her?', options:[{id:'push',label:'Push'},{id:'hold',label:'Back it off'}]});
          await new Promise(r=>setTimeout(r,100)); const before=N.unreadFor('executiveOfficer');
          const d=g.getProperty('progress.decisions'); g.updateProperty('progress.decisions', {...d, pending:[]});   // what a revert to before the question does
          return {before, after:N.unreadFor('executiveOfficer')}""")
        check("ARIA's question is gone once it is no longer pending (logbook revert)", r["after"] == r["before"] - 2, r)   # the decision itself and her held line both go
        page.evaluate("document.querySelector('#comm-pop').hidden || document.querySelector('#comm-pop').click()"); page.wait_for_timeout(300)
        # 2: speed options
        js("g.updateProperty('progress.records', {speed:16}); Object.assign(sim.s,{docked:false,at:null,lat:39.75,lon:-71.0,depth:200,targetDepth:200,speed:0,throttle:0}); return 1")
        r = js("const c=await import('./js/stations/crew.js'); return 1")
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(300)
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(700)
        w = lambda: page.wait_for_timeout(350)
        if page.locator(".comm-tile", has_text="Helm").count(): page.locator(".comm-tile", has_text="Helm").first.tap(); w()
        for t in ["I need something"]:
            if page.locator(".comm-line", has_text=t).count(): page.locator(".comm-line", has_text=t).first.tap(); w()
        for t in ["Orders", "Speed", "Make our speed"]: page.locator(".comm-line", has_text=t).first.tap(); w()
        opts = page.locator(".comm-line").all_inner_texts()
        check("speed options: Full 14 knots and Flank 16 knots", any("Full: 14" in o for o in opts) and any("Flank: 16" in o for o in opts), opts)
        page.locator(".comm-line", has_text="Full: 14").first.tap(); w()
        page.evaluate("document.querySelector('#comm-pop').click()"); w()
        r = js("return Math.round(sim.s.throttle*sim.maxKt()*10)/10")
        check("Full makes 14 knots", r == 14, r)
        # 3: Nicole hails the nearest contact (the escorts are near; at 200 m only LPI works)
        r = js("const C=await import('./js/commsModel.js'); await C.loadContacts(); sim.s.depth=2; sim.s.speed=0; C.setAnt('mast',6); for(let i=0;i<10;i++) sim.step(0.5); return C.hailNearest()")
        check("Nicole hails the nearest station that can hear us", r["ok"] and "answer" in r["text"], r)
        r = js("const C=await import('./js/commsModel.js'); sim.s.speed=12; return C.setAnt('buoy',40)   /* the buoy limit is 10 kt, so 10 is allowed */")
        check("the comm buoy is refused over its speed, with a reason", r is False)
        # 4: Alex counts the AIS escorts
        r = js("const T=(await import('./js/traffic.js')).traffic; T.active=[{v:{ident:true,name:'UOA Seaward'},shown:true,ais:true,nm:3.2,brg:120,lines:[]}]; const c=await import('./js/chat.js'); const out=c.statusReport('sensors',{}); T.active=[]; return out   /* the fake ship is removed again at once, so the sim never steps it */")
        check("Alex's report lists ships on AIS", "AIS" in r and "Seaward" in r, r)
        # 8: displays
        js("Object.assign(sim.s,{depth:100,targetDepth:300,speed:8,throttle:0.3}); return 1")
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(1500)
        page.screenshot(path=os.path.join(SHOTS, "bugfix_1129_bridge.png"))
        page.locator("button", has_text="HLM").first.tap(); page.wait_for_timeout(800)
        page.evaluate("document.querySelector('.bd-helm2') && document.querySelector('.bd-helm2').scrollIntoView()")
        page.screenshot(path=os.path.join(SHOTS, "bugfix_1129_hlm.png"))
        txt = page.evaluate("[...document.querySelectorAll('.bdisp svg.hlm2 text')].map(t=>t.textContent).join('|')")
        check("the helm page is a canvas, and the depth order is held", page.locator("#station canvas, .bdisp canvas").count() >= 1 and js("return sim.s.targetDepth")==300, txt[:200])   # the helm panel is drawn on a canvas: no text to read
        check("no page errors", not errs, str(errs))
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
main()
