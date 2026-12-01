#!/usr/bin/env python3
"""Owner's notes of 2026-11-29 (second list): docking without dialogue, sonar off at a new game, contact notes, held warnings, antennas,
waypoints, the Vineyard Ledge plot, station introductions, Alex's grouped contacts.   python3 tools/bugfix_1129b_test.py"""
import importlib.util, sys, os
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("bugfix_1129b_test.py", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:200]))
        H = "const sim=(await import('./js/sim.js')).sim; const M=(await import('../game/systems/missionManager.js')).default; const g=(await import('./js/persist.js')).gameState; const N=await import('./js/notify.js');"
        js = lambda c: page.evaluate("(async()=>{" + H + c + "})()")
        page.goto(base + "?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        check("a new game starts with the sonar off", js("return sim.s.sonar") is False)
        js("M.forceCompleteMission('meetTheCrew'); return 1"); page.wait_for_timeout(300)
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(400)
        # docking: notices and sounds, then ARIA
        js("window.__notes=[]; document.addEventListener('notice', e=>window.__notes.push(e.detail.text)); N.clearHeld(); return 1")
        js("const d=await import('./js/dock.js'); sim.s.docked=true; sim.s.at=sim.dockPoi(); d.toggleDock(); return 1"); page.wait_for_timeout(4500)
        r = js("return {docked: sim.s.docked, notes: window.__notes, helm: N.unreadFor('helm'), aria: N.unreadFor('executiveOfficer')}")
        check("undocking shows its steps on the overhead panel", "CLAMPS RELEASED" in r["notes"] and "SHORE POWER DISCONNECTED" in r["notes"], r)
        check("no helm dialogue; ARIA says we are clear", not r["docked"] and r["helm"] == 0 and (r["aria"] >= 1 or page.is_visible("#comm-pop")), r)
        page.evaluate("document.querySelector('#comm-pop').hidden || document.querySelector('#comm-pop').click()"); page.wait_for_timeout(300)
        # the sonar is saved
        r = js("sim.setSonarMode('passive'); (await import('./js/persist.js')).snapshotSim(); return g.getProperty('navigation.sonarMode')")
        check("the sonar mode is saved", r == "passive", r)
        # a held warning
        page.evaluate("document.dispatchEvent(new CustomEvent('notice', {detail:{text:'DAMAGE: PROPULSION 12%', kind:'error'}}))"); page.wait_for_timeout(13500)
        t = page.inner_text(".bt-place") if page.locator(".bt-place").count() else ""
        check("a damage notice is still up after 13 s", "DAMAGE" in t, t)
        check("the alarm key flashes red", page.locator(".alarm-lamp.on").count() == 1)
        page.locator("[aria-label='ALARM']").dispatch_event("click"); page.wait_for_timeout(500)
        check("first press silences: the warning stays up, the key lit and steady (owner, 2026-11-30)", "DAMAGE" in page.inner_text(".bt-place") and page.locator(".alarm-lamp.on.steady").count() == 1, page.inner_text(".bt-place"))
        page.locator("[aria-label='ALARM']").dispatch_event("click"); page.wait_for_timeout(500)
        check("pressing it again cancels the warning", "DAMAGE" not in page.inner_text(".bt-place") and page.locator(".alarm-lamp.on").count() == 0, page.inner_text(".bt-place"))
        page.locator("[aria-label='ALARM']").dispatch_event("click"); page.wait_for_timeout(500)
        check("pressed when dark, it sounds general quarters", js("return (await import('./js/engineering.js')).alarmOn()") is True and page.locator(".alarm-lamp.on").count() == 1)
        page.locator("[aria-label='ALARM']").dispatch_event("click"); page.wait_for_timeout(500)
        check("pressed again, it secures general quarters", js("return (await import('./js/engineering.js')).alarmOn()") is False)
        # antennas
        r = js("const C=await import('./js/commsModel.js'); Object.assign(sim.s,{depth:10,targetDepth:10,speed:5}); const ok=C.setAnt('buoy',40); C.setAnt('mast',12); for(let i=0;i<20;i++) sim.step(0.5); return {buoy: ok, mastDepth: C.antDepth('mast')}")
        check("the comm buoy goes out at 5 knots", r["buoy"] is True, r)
        check("at periscope depth the raised mast clears the surface", r["mastDepth"] == 0, r)
        # waypoints
        r = js("sim.s.fixes=[]; const a=sim.newFix({lat:40,lon:-71}); sim.s.fixes=[a]; const b2=sim.newFix({lat:40.1,lon:-71}); sim.s.fixes=[b2]; const c=sim.newFix({lat:40.2,lon:-71}); return [a.name,b2.name,c.name, a.id!==b2.id]")
        check("a reached waypoint's name is used again, ids stay unique", r[0] == "WP1" and r[1] == "WP2" and r[2] == "WP1" and r[3], r)
        r = js("Object.assign(sim.s,{lat:40.5,lon:-71,wpt:null}); const f=sim.newFix({lat:40.5,lon:-71}); sim.s.fixes=[f]; sim.step(0.5); return sim.s.fixes.length")
        check("steering by hand, a waypoint we reach drops off the Route", r == 0, r)
        # the Vineyard Ledge plot with a waypoint at the ledge
        r = js("M.startMission('navLesson'); await new Promise(r=>setTimeout(r,300)); const L=sim.s.pois.find(p=>p.name==='Vineyard Ledge'); Object.assign(sim.s,{lat:39.9,lon:-71,docked:false,at:null}); sim.setWpt(sim.newFix({lat:L.lat+0.003,lon:L.lon})); await new Promise(r=>setTimeout(r,2500)); return g.getProperty('tutorial.plotted_ledge')")
        check("a waypoint at Vineyard Ledge counts as plotting to it", r is True, r)
        # station introduction
        js("N.clearHeld(); g.updateProperty('tutorial.opened_eng', false); return 1")
        page.evaluate("window.__aq.open('eng')"); page.wait_for_timeout(1500)
        # since 2026-12-02 the first-use explanation is a card (tests do not pop it up by themselves: the ? shows it)
        page.evaluate("document.querySelector('.st-help').click()"); page.wait_for_timeout(300)
        t = page.inner_text(".st-brief") if page.is_visible(".st-brief") else ""
        check("Chief Doyle explains the engineering computer on its card", "doyle" in t.lower() and "repair" in t.lower(), t[:160])
        page.evaluate("document.querySelector('#comm-pop').hidden || document.querySelector('#comm-pop').click()"); page.wait_for_timeout(300)
        page.evaluate("document.querySelector('#station .st-head .btn') && document.querySelector('#station .st-head .btn').click()"); page.wait_for_timeout(300)
        # Alex groups the unidentified
        r = js("const T=(await import('./js/traffic.js')).traffic; const c=await import('./js/chat.js'); T.active=[{v:{ident:true,name:'CGC Vigilant'},shown:true,ais:true,nm:3.2,brg:120,pos:{}},{v:{ident:false},shown:true,nm:6,brg:123,pos:{}},{v:{ident:false},shown:true,nm:9,brg:60,pos:null}]; return c.statusReport('sensors',{})")
        check("Alex groups the unidentified contacts", "two unidentified contacts, bearing 123° at 6 nm and 060°, range unknown" in r, r)
        check("no page errors", not errs, str(errs))
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
main()
