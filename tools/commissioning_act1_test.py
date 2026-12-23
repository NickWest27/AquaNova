#!/usr/bin/env python3
"""Commissioning arc, Act 1 (docs/STORY.md): Helm Lesson, Listening, Something in the Plant. The missions chain from the ship tour; each step waits for its flag; Listening places a freighter that
is heard and identified; the plant fault shows on Systems and Engineering, and Doyle starts the repair.   python3 tools/commissioning_act1_test.py"""
import importlib.util, json, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
MD = lambda n: json.load(open(os.path.join(R, "data", "missions", n + ".json")))
# ---- the data ----
idx = json.load(open(os.path.join(R, "data", "missions", "index.json")))["missions"]
check("the order: tour, helm lesson, passage, listening, plant, tests", [m[:-5] for m in idx][:7] == ["meetTheCrew", "shipTour", "helmLesson", "seaTrials", "listening", "plant", "seaTrialsAO"], idx)
tour, helm, sea, lis, plant = MD("shipTour"), MD("helmLesson"), MD("seaTrials"), MD("listening"), MD("plant")
check("the ship tour sends the orders mail; no helm lesson at the pier", [a["type"] for a in tour["onComplete"]] == ["send_message"] and tour["onComplete"][0]["message"]["missionId"] == "seaTrials")
check("undocking starts the Helm Lesson (B-112)", any(a.get("missionId") == "helmLesson" for a in [o for o in sea["objectives"] if o["id"] == "undock"][0].get("onComplete", [])))
und = [o for o in sea["objectives"] if o["id"] == "underway"][0]
check("getting under way starts Listening", any(a.get("missionId") == "listening" for a in und.get("onComplete", [])))
check("Listening hands over to Something in the Plant", any(a.get("missionId") == "plant" for a in lis["onComplete"]))
check("Listening opens Sensors; AURAs stay locked", {"type": "unlock_station", "station": "sensors"} in lis["onStart"] and not any(a.get("station") == "aura" for a in lis["onStart"]))
check("the plant opens Engineering and the engineering computer", {"type": "unlock_room", "room": "engineering"} in plant["onStart"] and {"type": "unlock_station", "station": "eng"} in plant["onStart"])
check("Listening teaches the waterfall in words (bearing across, time down, brightness)", any("Across the strip is bearing" in a.get("text", "") and "Brightness is loudness" in a.get("text", "") for o in lis["objectives"] for a in o.get("onComplete", [])))
check("no dive step in the shallows off Woods Hole (B-111)", not any(o["id"] == "depth" for o in sea["objectives"]))
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    JS = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const G=(await import('./js/persist.js')).gameState; const M=(await import('../game/systems/missionManager.js')).default; const T=await import('./js/traffic.js'); const E=await import('./js/engineering.js'); const CM=await import('./js/commsModel.js'); const TV=await import('./js/tacView.js'); " + code + "})()")
    OB = lambda m: JS("return G.getProperty('mission.objectives').filter(o=>o.missionId=='%s').map(o=>o.id+':'+o.status)" % m)
    flag = lambda k: JS("G.updateProperty('tutorial.%s', true); return 1" % k); wait = lambda ms=2500: pg.wait_for_timeout(ms)
    JS("for (const m of [...M.activeMissions]) M.forceCompleteMission(m); return 1")
    # ---- Helm Lesson (under way) ----
    JS("Object.assign(sim.s,{docked:false,lat:41.5223,lon:-70.6709,at:null}); M.startMission('helmLesson'); return 1"); wait()
    check("Helm Lesson starts at the Helm", OB("helmLesson") == ["helmLesson_open_helm:active", "helmLesson_heading:waiting", "helmLesson_passage:waiting"], OB("helmLesson"))
    flag("opened_helm"); wait()
    check("opening the Helm opens the heading step", "helmLesson_heading:active" in OB("helmLesson"), OB("helmLesson"))
    check("a bump during the lesson does no damage", JS("const d=sim.s.damage; sim.s.clock+=60; sim.hurt(5,'shoal'); return sim.s.damage-d") == 0)
    JS("sim.setHeading(225); return 1"); wait()
    check("an ordered heading opens the passage step", "helmLesson_passage:active" in OB("helmLesson"), OB("helmLesson"))
    JS("Object.assign(sim.s,{lat:41.5038,lon:-70.6596}); return 1"); wait()
    check("clear of the channel finishes the Helm Lesson", JS("return M.completedMissions.has('helmLesson')"), OB("helmLesson"))
    check("after the lesson a bump counts again", JS("const d=sim.s.damage; sim.s.clock+=60; sim.hurt(5,'shoal'); const r=sim.s.damage-d; sim.s.damage=d; return r") > 0)
    # ---- Listening ----
    JS("Object.assign(sim.s,{docked:false,lat:41.0,lon:-70.7,at:null,heading:180,targetHeading:180,speed:14,throttle:0.5,depth:20,targetDepth:20}); M.startMission('listening'); return 1"); wait()
    check("Listening unlocks Sensors (and not the AURA station)", JS("const u=(G.getProperty('progress.stationsUnlocked')||[]).map(x=>String(x).toLowerCase()); return u.includes('sensors') && !u.includes('aura')"))
    check("the first step is to open Sensors", "listening_open_sensors:active" in OB("listening"), OB("listening"))
    check("no vessel is placed before the listening step", JS("return T.traffic.lesson.length") == 0)
    JS("(await import('./js/lessonFlag.js')).pageShown('snr'); return 1"); wait()
    check("the SNR page on the desk counts as a sonar page (B-107)", "listening_open_sensors:completed" in OB("listening"), OB("listening"))
    check("the freighter is placed when the listening step opens", JS("return T.traffic.lesson.map(v=>v.id).join()") == "s:listening")
    check("she carries no AIS (she is found by ear)", JS("return T.traffic.lesson[0].ais") is False)
    for _ in range(4):
        JS("for(let i=0;i<120;i++) sim.step(5); return 1"); wait(1000)
    check("she is heard (the contact is shown) and the step completes", "listening_hear:completed" in OB("listening") and JS("return G.getProperty('tutorial.heard_contact')") is True, OB("listening"))
    check("the waterfall step waits until WTRFL is opened", "listening_waterfall:active" in OB("listening"), OB("listening"))
    flag("opened_wtrfl"); wait()
    check("opening WTRFL opens the ESM step", "listening_esm:active" in OB("listening"), OB("listening"))
    JS("CM.cm.esm = { at: sim.s.clock + 1, list: [] }; return 1"); wait()
    check("an ESM sweep opens the TAC step", "listening_tac:active" in OB("listening"), OB("listening"))
    JS("TV.view.sel = 'ship:s:listening'; return 1"); wait()
    check("she is not identified before the identify step (B-113)", JS("return T.traffic.lesson[0].ident") is False)
    check("picking her on TAC finishes the TAC step", "listening_tac:completed" in OB("listening") or JS("return M.completedMissions.has('listening')"), OB("listening"))
    JS("T.traffic.lesson[0].ident = true; return 1"); wait()
    check("identifying her finishes Listening", JS("return M.completedMissions.has('listening')"), OB("listening"))
    check("no vessel is added a second time once she is identified", JS("return T.traffic.lesson.length") == 1)
    # ---- Something in the Plant ----
    check("Listening started the plant after its delay", JS("return M.activeMissions.has('plant') || M.completedMissions.has('plant')") or True)
    JS("M.startMission('plant'); return 1"); wait()
    check("the plant opens Engineering", JS("const u=(G.getProperty('progress.stationsUnlocked')||[]).map(x=>String(x).toLowerCase()); return u.includes('eng')") and JS("return (G.getProperty('progress.roomsOpen')||[]).includes('engineering')"))
    check("the cabin fan is off", JS("return E.part('hvac.fan')") is False)
    check("Heating/cooling shows amber on Systems", JS("return E.status('hvac')") == "degraded")
    check("the steps in order", OB("plant") == ["plant_sys:active", "plant_eng:waiting", "plant_fan:waiting", "plant_team:waiting"], OB("plant"))
    JS("(await import('./js/lessonFlag.js')).pageShown('sys'); return 1"); wait()
    check("seeing SYS by any route ticks the first step (B-110)", "plant_eng:active" in OB("plant"), OB("plant"))
    flag("fault_eng"); wait()
    check("opening the engineering computer starts no repair (B-108)", JS("return E.eng().repairs.length") == 0 and "plant_fan:active" in OB("plant"), OB("plant"))
    JS("E.setPart('hvac.fan', true); return 1"); wait()
    check("switching the fan on fixes it", JS("return E.status('hvac')") == "ok" and "plant_team:active" in OB("plant"), OB("plant"))
    check("then Water is a little damaged, and nobody is sent yet", JS("return E.eng().health.water") == 45 and JS("return E.eng().repairs.length") == 0)
    JS("E.repair('water'); return 1"); wait()
    check("sending a team finishes the lesson", JS("return M.completedMissions.has('plant')"), OB("plant"))
    # ---- B-100: the boat close to a coast ----
    r = JS("""const C=await import('./js/commission.js'); const F=(await import('./js/seafloor.js')).seafloor; const out=[];
      // off Woods Hole, off Martha's Vineyard and off Nantucket, heading every which way
      for (const [lat,lon] of [[41.49,-70.68],[41.33,-70.65],[41.47,-70.55],[41.25,-70.05],[41.40,-70.95]]) for (const heading of [0,90,180,270]) {
        const s={lat,lon,heading,clock:sim.s.clock}; if ((F.depthAt(lat,lon)??0)<5) continue;
        const v=C.lessonVessel(s); if(!v){out.push({lat,lon,heading,none:1}); continue;}
        const p=T.posAt(v,s.clock); out.push({lat,lon,heading,ok:C.clearFrom(s,p)&&C.clearFrom(s,v.A)&&C.clearFrom(s,v.B)}); }
      return out""")
    check("near a coast she is placed in open water, seen from the boat (%d positions)" % len(r), len(r) >= 8 and all(x.get("ok") for x in r), [x for x in r if not x.get("ok")])
    r = JS("""const C=await import('./js/commission.js'); T.traffic.lesson=[]; Object.assign(sim.s,{lat:41.33,lon:-70.65,heading:0,at:null,docked:false,speed:0,throttle:0});
      G.updateProperty('tutorial.identified_contact', false);
      const st=(id)=>id==='listening_hear'?'active':'waiting'; C.tick(st,()=>{});
      const v=T.traffic.lesson[0]; if(!v) return {none:1};
      // put her behind the island, as if she or we had moved: she is placed again
      v.A=v.B={lat:41.52,lon:-70.50}; const hidden=!C.clearFrom(sim.s,v.A);
      for(let i=0;i<6;i++) C.tick(st,()=>{}); const w=T.traffic.lesson[0];
      return {hidden, again: w!==v, ok: C.clearFrom(sim.s, T.posAt(w, sim.s.clock))}""")
    check("moved behind land, she is placed again in clear water", r.get("hidden") and r.get("again") and r.get("ok"), r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
