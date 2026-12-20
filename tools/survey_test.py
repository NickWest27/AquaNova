#!/usr/bin/env python3
"""Commissioning science on the way home (owner, 2026-12-02), played with the real controls so every trigger is proved:
Remora Checkout at Vineyard Ledge (launch, To floor, core drill, Auto return and recover, unload), The Lab Bench (analyse, report),
Home by the Reef (course, water sample, analysis, report, dock), then the Admiral's letter and the first generated-work timer.
python3 tools/survey_test.py"""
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
        page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        js = lambda code: page.evaluate("(async()=>{const T=await import('./js/sim.js');const sim=T.sim;const B=await import('./js/bayops.js');const sc=await import('./js/science.js');const g=(await import('./js/persist.js')).gameState;const M=(await import('../game/systems/missionManager.js')).default;M.delayScale=0;const wait=(ms)=>new Promise(r=>setTimeout(r,ms));" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        st = lambda mid: js(f"return (g.getProperty('mission.objectives')||[]).filter(o=>o.missionId==='{mid}').map(o=>o.id.split('_').pop()+':'+o.status)")
        # finish the trials and the ledge lesson by hand; the checkout starts at the ledge
        r = js("""M.startMission('seaTrials'); for (const o of ['undock','plot','underway','rest','crew','arrive']) M.completeObjective('seaTrials',o); await wait(300); M.startMission('seaTrialsAO'); for (const o of ['eng','deep','speed','cruise','surface','report']) M.completeObjective('seaTrialsAO',o); await wait(300);
                  const early=M.activeMissions.has('navLesson'); const offer=(g.getProperty('mission.incoming')||[]).find(x=>x.msg.id==='oera-trials-done'); M.startMission('navLesson'); await wait(300);   // the Captain accepts UOA's orders (owner, 2026-12-05: the lesson does not start by itself)
                  for (const o of ['plot','open_sensors','aura','sweep','arrive','scan']) M.completeObjective('navLesson',o); await wait(600);
                  return {early, offered: offer && offer.msg.missionId, trials:M.completedMissions.has('seaTrials') && M.completedMissions.has('seaTrialsAO'), lesson:M.completedMissions.has('navLesson'), co:M.activeMissions.has('remoraCheckout'), mail:(g.getProperty('mission.incoming')||[]).find(x=>x.msg.id==='oera-trials-done')?.msg.subject}""")
        check("trials, UOA's orders (accepted), the ledge lesson, then Remora Checkout starts by itself", not r["early"] and r["offered"] == "navLesson" and r["trials"] and r["lesson"] and r["co"] and "science" in (r["mail"] or ""), r)
        # at the ledge: launch through the bay
        r = js("""T.setTimeScale(1); const s=sim.s, l=s.pois.find(p=>p.name==='Vineyard Ledge'); Object.assign(s,{lat:l.lat,lon:l.lon,docked:false,speed:0,throttle:0,depth:5,targetDepth:5,rov:null,auras:[]}); s.bay={op:null,doorDmg:0,base:0,rearm:null,tubes:{},relaunch:{}};
                  const x=B.launchRemora(); for(let i=0;i<120&&!s.rov;i++) sim.step(1); await wait(300); return {ok:x.ok, out:!!s.rov}""")
        check("Remora launches through the bay", r["ok"] and r["out"], r)
        r = js("""const s=sim.s; sim.rovToFloor(); for(let i=0;i<400;i++){ sim.step(0.5); if (s.rov.depTo==null && s.rov.depth>20) break; } await wait(1500); return {d:Math.round(s.rov.depth), to:Math.round(s.rov.depTo)}""")
        check("To floor completes the floor step", any(x.startswith("floor:completed") for x in st("remoraCheckout")), [r, st("remoraCheckout")])
        r = js("""const s=sim.s; const x=sim.rovUse('drill'); let n=0; while(s.rov.job&&n<20000){ sim.step(0.5); n++; } await wait(1500); return {ok:x&&x.ok, cargo:s.rov.cargo.length}""")
        check("the core drill completes the core step", r["ok"] and any(x.startswith("core:completed") for x in st("remoraCheckout")), [r, st("remoraCheckout")])
        r = js("""const s=sim.s; Object.assign(s.rov,{lat:s.lat,lon:s.lon,depth:s.depth,floorHold:null,depTo:s.depth}); const x=B.recoverRemora(); for(let i=0;i<200&&s.rov;i++) sim.step(1); await wait(300);
                  for(let i=0;i<4000&&s.bay.rearm;i++) sim.step(1); await wait(600); return {ok:x.ok, aboard:!s.rov, rock:(g.getProperty('mission.science')||{}).stats.rock_vineyard_ledge}""")
        check("recovered alongside and unloaded: the checkout completes", r["ok"] and r["aboard"] and M_done(js, "remoraCheckout"), [r, st("remoraCheckout")])
        # the lab bench
        page.wait_for_timeout(400)
        r = js("""await wait(200); const act=M.activeMissions.has('labBench'); const q=sc.samples().find(x=>x.kind==='rock'); sc.startAnalysis(q.id); sim.s.clock+=20000; sc.tickLab(); await wait(500); return {act}""")
        check("The Lab Bench starts and an analysis completes its first step", r["act"] and any(x.startswith("analyse:completed") for x in st("labBench")), [r, st("labBench")])
        page.evaluate("document.dispatchEvent(new CustomEvent('report-sent'))"); page.wait_for_timeout(800)
        check("the report completes the lab bench and Mystic Reef starts", M_done(js, "labBench") and js("return M.activeMissions.has('mysticReef')"), st("labBench"))
        # Mystic Reef: arrive, water sample, analyse, report, dock
        js("""const s=sim.s, reef=s.pois.find(p=>p.name==='Mystic Reef'); Object.assign(s,{lat:reef.lat,lon:reef.lon,at:reef}); s.wpt={name:reef.name,lat:reef.lat,lon:reef.lon}; await wait(1500); return 1""")
        check("course and arrival at the reef", st("mysticReef")[:2] == ["plot:completed", "arrive:completed"], st("mysticReef"))
        r = js("""const s=sim.s; s.bay.rearm=null; const x=B.launchRemora(); for(let i=0;i<120&&!s.rov;i++) sim.step(1); const y=sim.rovUse('collector','water'); let n=0; while(s.rov&&s.rov.job&&n<20000){ sim.step(0.5); n++; }
                  Object.assign(s.rov,{lat:s.lat,lon:s.lon,depth:s.depth}); B.recoverRemora(); for(let i=0;i<200&&s.rov;i++) sim.step(1); for(let i=0;i<4000&&s.bay.rearm;i++) sim.step(1); await wait(600);
                  return {y:y&&y.ok, water:(g.getProperty('mission.science')||{}).stats.water_mystic_reef}""")
        check("a reef water sample brought home completes the water step", r["water"] == 1 and any(x.startswith("water:completed") for x in st("mysticReef")), [r, st("mysticReef")])
        js("""const q=sc.samples().find(x=>x.kind==='water'&&x.status==='raw'); sc.startAnalysis(q.id); sim.s.clock+=20000; sc.tickLab(); await wait(500); return 1""")
        page.evaluate("document.dispatchEvent(new CustomEvent('report-sent'))"); page.wait_for_timeout(800)
        r = js("""const s=sim.s, d=sim.dockPoi(); Object.assign(s,{lat:d.lat,lon:d.lon,at:d,speed:0,throttle:0,depth:0,targetDepth:0,rov:null}); const D=await import('./js/dock.js'); D.toggleDock(()=>{}); await wait(6500);
                  return {docked:s.docked, done:M.completedMissions.has('mysticReef'), mail:(g.getProperty('mission.inbox')||[]).some(x=>x.id==='oera-commissioned'), flag:g.getProperty('progress.firstSurveyComplete')}""")
        check("docking at Woods Hole completes the commissioning, and the Admiral writes", r["docked"] and r["done"] and r["mail"] and r["flag"], [r, st("mysticReef")])
        r = js("const G=g.getProperty('mission.gen')||{}; return {next:G.nextAt!=null, bonus:sc.awardSurveyBonus()}")
        check("generated work starts its timer; the survey grant is given once", r["next"] and r["bonus"] == 0, r)
        check("no page errors", not errors, errors[:3])
        browser.close()
    server.shutdown()
    print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
def M_done(js, mid): return js(f"return M.completedMissions.has('{mid}')")
main()
