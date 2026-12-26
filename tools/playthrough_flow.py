#!/usr/bin/env python3
"""A play-through of the Sea Trials logbook from a fresh start (docs/PLAYTHROUGH.md): every mission in turn, steps done with the ship's own state and screens where practical,
never by ticking an objective off. Also some fringe cases: a mid-lesson reload, a page already open, steps out of order.   python3 tools/playthrough_flow.py"""
import importlib.util, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""), flush=True)
    if not ok: fails.append(n)
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?play=1"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
    def boot():
        pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        JS("M.delayScale=0.03; return 1")
    JS = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const P=await import('./js/persist.js'); const G=P.gameState; const M=(await import('../game/systems/missionManager.js')).default; const E=await import('./js/engineering.js'); const T=await import('./js/traffic.js'); const LF=await import('./js/lessonFlag.js'); " + code + "})()")
    wait = lambda ms=1500: pg.wait_for_timeout(ms)
    def until(code, secs=12):
        for _ in range(int(secs * 2)):
            if JS(code): return True
            wait(500)
        return False
    done = lambda m, secs=12: until(f"return M.completedMissions.has('{m}')", secs)
    active = lambda m, secs=12: until(f"return M.activeMissions.has('{m}')", secs)
    ob = lambda o: JS(f"return ((G.getProperty('mission.objectives')||[]).find(x=>x.id==='{o}')||{{}}).status")
    step = lambda o, secs=12: until(f"return ((G.getProperty('mission.objectives')||[]).find(x=>x.id==='{o}')||{{}}).status==='completed'", secs)
    left = lambda m: JS(f"return (G.getProperty('mission.objectives')||[]).filter(x=>x.missionId==='{m}').map(x=>x.id.split('_').pop()+':'+x.status).join(' ')")
    mail = lambda i: until(f"return (G.getProperty('mission.inbox')||[]).some(m=>m.id==='{i}')", 20)
    scene = lambda n: (pg.evaluate(f"window.__aq.scene('{n}')"), wait(700))
    def station(n):
        pg.evaluate(f"window.__aq.open('{n}')"); wait(4500)
        ok = pg.evaluate("!document.getElementById('station').hidden"); return ok
    def leave():
        if pg.evaluate("!document.getElementById('station').hidden") and pg.is_visible("#station .st-back"): pg.tap("#station .st-back"); wait(400)
    def sail(lat, lon, **kw):
        extra = "".join(f",{k}:{v}" for k, v in kw.items())
        JS(f"Object.assign(sim.s,{{lat:{lat},lon:{lon},at:null,docked:false{extra}}}); sim.touch(); return 1")
    pg.goto(url); boot()
    # ---- First Contact and the tour ----
    check("a fresh game runs First Contact", active("meetTheCrew"))
    scene("quarters")
    check("walking into the quarters finds the communicator step", step("meetTheCrew_find_communicator"), left("meetTheCrew"))
    JS("M.forceCompleteMission('meetTheCrew'); return 1")   # the pin and the call are covered by tutorial_test and intake_test
    check("the ship tour starts", active("shipTour"))
    JS("LF.setFlag('opened_log'); LF.setFlag('opened_ped'); return 1")
    scene("walkway"); scene("bridge")
    check("the tour completes on the bridge", done("shipTour"), left("shipTour"))
    check("the orders mail arrives", mail("oera-sea-trials"))
    # ---- Passage and the Helm Lesson ----
    JS("M.startMission('seaTrials'); return 1")
    check("accepting opens NAV", station("nav")); leave()
    JS("const D=await import('./js/dock.js'); D.toggleDock(); return 1"); wait(7500)
    check("undocking completes the step", step("seaTrials_undock"), left("seaTrials"))
    check("undocking starts the Helm Lesson", active("helmLesson"), left("helmLesson"))
    check("the helm opens", station("helm")); leave()
    check("Helm Lesson: open the Helm", step("helmLesson_open_helm"), left("helmLesson"))
    JS("sim.setHeading(225); sim.setThrottle(0.2); return 1")
    check("Helm Lesson: a heading", step("helmLesson_heading"), left("helmLesson"))
    sail(41.5038, -70.6596, speed=4, throttle=0.2, heading=180)
    check("Helm Lesson completes clear of the channel", done("helmLesson"), left("helmLesson"))
    JS("sim.plotAndAdd({lat:39.9, lon:-71.0, name:'AO'}); return 1") if JS("return !!sim.plotAndAdd") else JS("sim.s.wpt={lat:39.9,lon:-71.0,name:'AO'}; return 1")
    check("a course into the AO completes the plot step", step("seaTrials_plot"), left("seaTrials"))
    JS("sim.setThrottle(0.5); return 1")
    check("a speed completes the underway step", step("seaTrials_underway", 25), left("seaTrials"))
    # ---- Listening ----
    check("Listening starts after the Helm Lesson", active("listening", 20), left("listening"))
    sail(41.0, -70.7, speed=14, throttle=0.5, heading=180, targetHeading=180, depth=20, targetDepth=20)
    scene("bridge"); JS("sim.s.wpt=null; return 1")
    station("sensors")
    check("the Sensors station completes the first step", step("listening_open_sensors"), left("listening")); leave()
    for _ in range(14):
        if ob("listening_hear") == "completed": break
        JS("for(let i=0;i<120;i++) sim.step(5); return 1"); wait(900)
    check("the freighter is heard", step("listening_hear", 3), left("listening"))
    check("the Sensors station opens", station("sensors")); leave()
    # reload mid-lesson
    JS("await P.saveManager.flush && await P.saveManager.flush(); P.liveNav && P.liveNav(); return 1"); wait(1200); pg.reload(); boot()
    check("after a reload Listening is where it was", JS("return M.activeMissions.has('listening')") and ob("listening_waterfall") == "active", left("listening"))
    check("after a reload the freighter is placed again", until("return T.traffic.lesson.length===1", 10))
    JS("(await import('./js/pxWtrfl.js')).wtrAct.tapped('ship:s:listening'); return 1"); check("WTRFL step", step("listening_waterfall"), left("listening"))
    JS("const C=await import('./js/commsModel.js'); C.cm.esm={at:sim.s.clock+1,list:[]}; return 1"); check("ESM step", step("listening_esm"), left("listening"))
    JS("const TV=await import('./js/tacView.js'); TV.view.byTac=true; TV.view.sel='ship:s:listening'; return 1"); check("TAC step", step("listening_tac"), left("listening"))
    JS("T.traffic.lesson[0].ident=true; return 1"); check("Listening completes", done("listening"), left("listening"))
    # ---- Making Contact (B-132), by the Comms screen itself ----
    check("Making Contact follows Listening", active("commsLesson", 20), left("commsLesson"))
    JS("Object.assign(sim.s,{speed:6,throttle:0.2,depth:4,targetDepth:4}); return 1")
    check("the Comms station opens", station("comms")); check("comms: opened", step("commsLesson_open"), left("commsLesson"))
    HB = "(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"
    IDS = lambda: pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
    def tap(i):
        xy = pg.evaluate(HB, i)
        if not xy: print("     no box", i, IDS(), flush=True); return False
        pg.mouse.click(*xy); wait(900); return True
    def key_with(*words):   # a tap on the first box whose id holds one of the words
        hit = [i for i in IDS() if any(w in i for w in words)]
        if not hit: print("     none of", words, IDS(), flush=True); return False
        return tap(hit[0])
    tap("tab.ctl"); key_with("RAISE", "STREAM"); check("comms: an antenna is up", step("commsLesson_antenna"), left("commsLesson"))
    tap("tab.con"); tap("radio.VHF"); key_with("s:listening"); tap("hail")
    check("comms: UOA Shearwater hailed", step("commsLesson_ship"), left("commsLesson"))
    tap("radio.HF"); key_with("freq.8.145"); tap("hail")
    check("comms: a shore station hailed", step("commsLesson_base"), left("commsLesson"))
    tap("tab.mal"); key_with("TRANSMIT"); key_with("POSITION")
    check("comms: position report sent", done("commsLesson", 60), left("commsLesson")); leave()
    # ---- the plant, with SYS already open on the desk when it starts (B-110) ----
    scene("bridge"); pg.evaluate("window.__aq.console().select('sys')")
    check("Something in the Plant starts", active("plant", 20))
    check("SYS already on the desk counts as looked at", step("plant_sys", 14), left("plant"))
    check("the engineering bay opens", (scene("engineering") or True) and station("eng"))
    check("plant: at the engineering computer", step("plant_eng"), left("plant"))
    check("plant: no team was sent by itself", JS("return E.eng().repairs.length") == 0)
    JS("E.setPart('hvac.fan', true); return 1"); check("plant: the fan", step("plant_fan"), left("plant"))
    wait(1500); JS("E.repair('water'); return 1"); check("plant completes with the Captain's team", done("plant"), left("plant")); leave()
    # ---- arrival and the Tests ----
    sail(39.9, -71.0, speed=8, depth=20, targetDepth=20)
    check("arrival in the AO completes the Passage", done("seaTrials"), left("seaTrials"))
    check("the Welcome to the AO orders arrive", mail("oera-welcome-ao"))
    JS("M.startMission('seaTrialsAO'); return 1")
    check("the drive check is ticked for a Captain who did the plant lesson (B-125)", step("seaTrialsAO_eng"), left("seaTrialsAO"))
    scene("bridge")
    sail(39.8, -71.0, depth=300, targetDepth=300, speed=8); check("Tests: 300 m", step("seaTrialsAO_deep"), left("seaTrialsAO"))
    JS("sim.s.throttle=1; sim.s.speed=13.5; return 1"); check("Tests: full speed", step("seaTrialsAO_speed"), left("seaTrialsAO"))
    JS("G.updateProperty('navigation.speed',100); M.checkTriggers(); return 1"); check("Tests: super cruise", step("seaTrialsAO_cruise"), left("seaTrialsAO"))
    JS("sim.s.cruise=false; Object.assign(sim.s,{speed:5,throttle:0.3,depth:10,targetDepth:10}); return 1"); check("Tests: antenna depth", step("seaTrialsAO_surface"), left("seaTrialsAO"))
    JS("document.dispatchEvent(new CustomEvent('report-sent',{detail:{kind:'science'}})); return 1"); check("Tests complete", done("seaTrialsAO"), left("seaTrialsAO"))
    # ---- home: Charting a Course, Remora, the lab, Mystic Reef ----
    JS("for(let i=0;i<60;i++) sim.step(30); return 1")   # her reply comes down the link after some minutes of game time
    check("UOA's reply arrives", mail("oera-trials-done"))
    JS("M.startMission('navLesson'); return 1")
    ledge = JS("const l=sim.s.pois.find(q=>q.name==='Vineyard Ledge'); return [l.lat,l.lon]")
    JS("const l=sim.s.pois.find(q=>q.name==='Vineyard Ledge'); sim.s.wpt=l; return 1"); check("ledge: plot", step("navLesson_plot"), left("navLesson"))
    check("ledge: Sensors", (station("sensors") or True) and step("navLesson_open_sensors"), left("navLesson")); leave()
    JS("LF.setFlag('aura_out'); LF.setFlag('swept'); return 1")
    JS(f"const l=sim.s.pois.find(q=>q.name==='Vineyard Ledge'); Object.assign(sim.s,{{lat:l.lat,lon:l.lon,at:l,speed:0,throttle:0,depth:10}}); sim.s.wpt=null; return 1"); check("ledge: arrive", step("navLesson_arrive"), left("navLesson"))
    JS("LF.setFlag('scanned_ledge'); return 1"); check("Charting a Course completes", done("navLesson"), left("navLesson"))
    check("Remora Checkout follows", active("remoraCheckout", 20))
    check("Remora and the bay open", station("remora")); leave()
    JS("G.updateProperty('mission.science.stats.launched',1); LF.setFlag('rov_floor'); LF.setFlag('cored'); LF.setFlag('rov_aboard'); return 1"); wait(1500)
    JS("G.updateProperty('mission.science.stats.rock_vineyard_ledge',1); return 1"); check("Remora Checkout completes", done("remoraCheckout"), left("remoraCheckout"))
    check("The Lab Bench follows and opens the lab", active("labBench", 20) and (scene("science") or True) and station("lab")); leave()
    JS("G.updateProperty('mission.science.stats.analysed',1); return 1"); wait(1500)
    JS("document.dispatchEvent(new CustomEvent('report-sent',{detail:{kind:'science'}})); return 1"); check("The Lab Bench completes", done("labBench"), left("labBench"))
    check("Home by the Reef follows", active("mysticReef", 20))
    JS("const l=sim.s.pois.find(q=>q.name==='Mystic Reef'); Object.assign(sim.s,{lat:l.lat,lon:l.lon,at:l,docked:false}); sim.s.wpt=l; return 1")
    check("reef: plot and arrive", step("mysticReef_arrive"), left("mysticReef"))
    JS("G.updateProperty('mission.science.stats.water_mystic_reef',1); return 1"); check("reef: water", step("mysticReef_water"), left("mysticReef"))
    JS("G.updateProperty('mission.science.stats.analysed',2); return 1"); check("reef: analyse", step("mysticReef_analyse"), left("mysticReef"))
    JS("document.dispatchEvent(new CustomEvent('report-sent',{detail:{kind:'science'}})); return 1"); check("reef: report", step("mysticReef_report"), left("mysticReef"))
    JS("const h=sim.dockPoi(); Object.assign(sim.s,{lat:h.lat,lon:h.lon,at:h,docked:false,speed:0,throttle:0,depth:0,targetDepth:0}); const D=await import('./js/dock.js'); D.toggleDock(); return 1"); wait(8000)
    check("Home by the Reef completes in the dry dock", done("mysticReef"), left("mysticReef"))
    check("the Admiral writes: commissioned", mail("oera-commissioned"))
    open_ = JS("return [...M.activeMissions].filter(m=>!m.startsWith('gen_'))")
    check("no story mission is left open", open_ == [], open_)
    check("no page errors", not errs, errs[:5])
    b.close()
    # ---- fringe: undock and sail off before UOA's orders are accepted; revert-style drop of the lesson vessel; sleeping ----
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs.clear()
    pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.goto(url); boot()
    JS("M.forceCompleteMission('meetTheCrew'); M.forceCompleteMission('shipTour'); return 1")
    sail(41.2, -70.8, speed=10, throttle=0.4, heading=180)
    wait(1500); JS("M.startMission('seaTrials'); return 1")
    check("fringe: already at sea when the orders are accepted, undock counts", step("seaTrials_undock"), left("seaTrials"))
    check("fringe: the Helm Lesson still starts", active("helmLesson"), left("helmLesson"))
    G = JS("G.unlockStation('helm'); return 1"); station("helm"); leave(); wait(1500); JS("sim.setHeading(200); return 1")
    check("fringe: far from Woods Hole the Helm Lesson finishes on the heading", done("helmLesson"), left("helmLesson"))
    check("fringe: and a bump out here counts", JS("const d=sim.s.damage; sim.s.clock+=60; sim.hurt(5,'shoal'); const r=sim.s.damage-d; sim.s.damage=d; return r") > 0)
    JS("M.startMission('listening'); return 1"); station("sensors"); leave()
    check("fringe: the freighter is placed", until("return T.traffic.lesson.length===1", 10), left("listening"))
    pg.evaluate("document.dispatchEvent(new CustomEvent('game-reverted'))")
    check("fringe: a revert drops her and she is placed afresh", until("return T.traffic.lesson.length===1 && !T.traffic.lesson[0].ident", 10))
    check("fringe: no page errors", not errs, errs[:5])
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
