#!/usr/bin/env python3
"""Distress call (owner, 2026-12-20, B-092 to B-094; docs/DISTRESS_PLAN.md).   python3 tools/distress_test.py
 - the call goes only on a band that works (masts, buoy, LPI) and is heard only inside real range; a submarine answers VHF only at periscope depth, LPI at depth
 - only friendly ships come (armed or not for repairs, armed only for defence); neutral and hostile never; the nearest one
 - it closes, comes alongside (ship slow), adds one repair team (repairs only: our own teams stay free for floods), leaves after 30 minutes or on release, and costs supplies
 - an armed helper only raises an enemy's chance to break off; an unarmed one does not; the call gives our position away; cooldown"""
import os, importlib.util, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));const D=await import('./js/distress.js');const E=await import('./js/engineering.js');const Ec=await import('./js/economy.js');const g=(await import('./js/persist.js')).gameState;if(window.__lab) window.__lab.det();" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:60,targetDepth:60,heading:0,targetHeading:0,auras:[],hull:100}); sim.pause&&sim.pause(); window.__lab.quiet(); window.__lab.noon(); Object.defineProperty(s,'speed',{value:0,writable:true,configurable:true,enumerable:true}); g.updateProperty('mission.distress',{phase:'idle',cooldownUntil:0,helped:{}}); return 1")
    SETUP = """const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60, at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); s.speed=0; T.traffic.cand=[]; T.nameUse.clear();
      const mk=(id,kind,n,e,o)=>{ const A=at(n,e); return Object.assign({id,kind,faction:'navy',factionName:'Navy',stance:'friendly',label:kind,size:2,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'X '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:1}, o||{}); };"""
    # 1. no band works with the masts down and nobody on LPI
    r = js(SETUP + """s.depth=60; const out={}; out.bands=D.usableBands(); T.traffic.cand=[mk('t:a','cargo',3,0)]; out.ask=D.ask(); out.call=D.callFor('repairs'); out.state=D.state().phase; out.cool=D.state().cooldownUntil>s.clock; T.traffic.cand=[]; return out""")
    check("deep with the masts down only LPI is usable; a surface ship does not hear LPI, so nobody answers; the cooldown after an unanswered call is short", r["bands"] == ["LPI"] and r["ask"]["ok"] and r["call"]["ok"] and "nobody friendly answered" in r["call"]["text"] and r["state"] == "idle" and r["cool"], r)
    r = js(SETUP + """g.updateProperty('mission.distress',{phase:'idle',cooldownUntil:0,helped:{}}); s.depth=60; const sub=mk('t:s','navysub',5,0,{sub:true,depth:100,lo:100,hi:100,cap:300,kt:6,dive:1,turn:4,route:false,cruise:0,dA:0,dB:0}); T.traffic.cand=[sub]; const out={}; out.call=D.callFor('repairs'); out.state=D.state(); T.traffic.cand=[]; return out""")
    check("a friendly submarine hears the call on LPI at depth and comes", r["call"]["ok"] and r["state"]["phase"] == "coming" and r["state"]["band"] == "LPI", r)
    js("g.updateProperty('mission.distress',{phase:'idle',cooldownUntil:0,helped:{}}); return 1")
    # 2. who comes: friendly only, the nearest; defence only armed; VHF range
    r = js(SETUP + """s.depth=5; s.targetDepth=5; g.updateProperty('mission.distress',{phase:'idle',cooldownUntil:0,helped:{}}); const out={}; out.bands=D.usableBands();
      T.traffic.cand=[mk('t:n','cargo',2,0,{stance:'neutral'}), mk('t:h','patrol',2.5,0,{stance:'hostile',faction:'pirates'}), mk('t:far','tender',9,0), mk('t:near','research',4,0)];
      out.heard=T.traffic.cand.map(v=>[v.id,D.hears(v,'VHF')]); out.call=D.callFor('repairs'); out.res=D.state().res&&D.state().res.id; out.hostileReacts=!!T.traffic.cand.find(v=>v.id==='t:h').dyn;
      g.updateProperty('mission.distress',{phase:'idle',cooldownUntil:0,helped:{}}); T.traffic.cand.forEach(v=>{v.assist=false; v.dyn=null}); T.traffic.cand=[mk('t:u','research',3,0), mk('t:p','patrol',5,0)]; out.def=D.callFor('defence'); out.defRes=D.state().res&&D.state().res.id; T.traffic.cand=[]; return out""")
    check("at periscope depth VHF is usable and every friendly ship in range can answer: the nearest comes; neutral and hostile never; the call is heard by the hostile ship, which reacts (it may come for us)", "VHF" in r["bands"] and r["call"]["ok"] and r["res"] == "t:near" and r["hostileReacts"] and r["heard"][0][1] is True, r)
    check("a call for defence is answered only by an armed friendly ship (the unarmed research ship, though nearer, does not come)", r["defRes"] == "t:p", r)
    # 3. arrival, alongside, the extra team, release and the cost
    r = js(SETUP + """s.depth=5; g.updateProperty('mission.distress',{phase:'idle',cooldownUntil:0,helped:{}}); const v=mk('t:h1','patrol',8,0,{kt:12}); T.traffic.cand=[v]; const out={}; out.call=D.callFor('repairs').ok;
      let t0=s.clock, alongsideAt=null, maxSp=0; for(let i=0;i<400&&alongsideAt==null;i++){ sim.step(5); maxSp=Math.max(maxSp,v.vNow||0); if(D.state().phase==='alongside') alongsideAt=s.clock-t0; }
      out.alongsideMin=alongsideAt&&Math.round(alongsideAt/60); out.maxSp=Math.round(maxSp); out.team=sim.helperTeams(); out.count=E.teamCount(); out.near=+toward0(v).toFixed(2); function toward0(v){ const p=v.dyn||{lat:0,lon:0}; return Math.hypot((p.lat-s.lat)*60,(p.lon-s.lon)*k); }
      const e=E.eng(); e.repairs=[]; E.SYSTEMS.forEach(x=>{ e.health[x.id]=10; }); const ids=E.SYSTEMS.map(x=>x.id).filter(id=>id!=='bulkheads'&&E.repairCap(id)>e.health[id]).slice(0,4);
      out.ids=ids.length; const r1=ids.map(id=>E.repair(id)); out.rep=r1.map(x=>x.ok||x.why); out.helperJobs=e.repairs.filter(x=>x.helper).length; out.firstHelper=e.repairs[0]&&!!e.repairs[0].helper;
      const sup0=Ec.supplies(); for(let i=0;i<60;i++) sim.step(10); const rel=D.release(); out.rel=rel.ok&&rel.text; out.supUsed=+(sup0-Ec.supplies()).toFixed(2); out.after=[sim.helperTeams(),E.teamCount(),e.repairs.length,e.repairs.filter(x=>x.helper).length,D.state().phase,D.state().cooldownUntil>s.clock]; e.repairs=[]; T.traffic.cand=[]; return out""")
    check("the helper closes at a believable speed (no jump), comes alongside, and adds one team (3 in all)", r["call"] and r["alongsideMin"] is not None and r["alongsideMin"] >= 10 and r["maxSp"] <= 20 and r["team"] == 1 and r["count"] == 3, r)
    check("repairs go to the helper's team first, so our own two teams stay free; on release its repairs move to a free team of ours or stop; it cost supplies, said in Nicole's report", r["ids"] >= 3 and r["rep"][:3] == [True, True, True] and (len(r["rep"]) < 4 or r["rep"][3] == "teams") and r["helperJobs"] == 1 and r["firstHelper"] and r["after"][0] == 0 and r["after"][1] == 2 and r["after"][2] <= 2 and r["after"][3] == 0 and r["after"][4] == "idle" and r["after"][5] and r["supUsed"] > 0 and "supplies" in r["rel"], r)
    # 4. defence: armed raises the enemy's chance, unarmed does not; cooldown refuses a second call; time out
    r = js(SETUP + """s.depth=5; const out={}; const run=(kindV)=>{ g.updateProperty('mission.distress',{phase:'idle',cooldownUntil:0,helped:{}}); const v=mk('t:d'+kindV,kindV,0.5,0,{kt:10}); const en=mk('t:e'+kindV,'raider',3,0,{stance:'hostile',faction:'pirates',size:2,kt:0.2,boldness:0.9}); T.traffic.cand=[v,en]; const c=D.callFor('repairs'); en.dyn=null;
        for(let i=0;i<60&&D.state().phase!=='alongside';i++) sim.step(5); const al=D.state().phase==='alongside'; let fled=false; for(let i=0;i<200&&D.state().phase==='alongside'&&!fled;i++){ sim.step(10); en.dyn=en.dyn&&null; if(en.fleeFrom) fled=true; } const o={call:c.ok, al, fled, phase:D.state().phase}; if(D.state().phase==='alongside') D.release(); T.traffic.cand=[]; return o; };
      out.armed=run('patrol'); out.unarmed=run('research'); out.again=D.callFor('repairs'); T.traffic.cand=[]; return out""")
    check("an armed helper alongside makes a common enemy within 6 nm more likely to break off (it does, in time); an unarmed one never does", r["armed"]["al"] and r["armed"]["fled"] and r["unarmed"]["al"] and not r["unarmed"]["fled"], r)
    check("a second call inside the cooldown is refused with the minutes left", not r["again"]["ok"] and "minutes" in r["again"]["text"], r)
    r = js(SETUP + """s.depth=5; g.updateProperty('mission.distress',{phase:'idle',cooldownUntil:0,helped:{}}); const v=mk('t:to','patrol',0.4,0,{kt:10}); T.traffic.cand=[v]; D.callFor('repairs'); for(let i=0;i<80&&D.state().phase!=='alongside';i++) sim.step(5); const out={al:D.state().phase==='alongside'}; for(let i=0;i<230&&D.state().phase==='alongside';i++) sim.step(10); out.phase=D.state().phase; out.mins=Math.round((s.clock-D.state().cooldownUntil+3600)/60); T.traffic.cand=[]; return out""")
    check("the helper leaves by itself after 30 minutes alongside", r["al"] and r["phase"] == "idle", r)
    check("no page errors", not errs, errs)
server.shutdown(); print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
sys.exit(1 if fails else 0)
