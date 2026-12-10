#!/usr/bin/env python3
"""B-005 (part): 'Help them' on the silent survey ship. The Tern must leave through the bay, travel to her, work alongside, and come home;
the mission waits for it (no instant success).   python3 tools/assist_tern_test.py"""
import importlib.util, os
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/"
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200])); pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const G=await import('./js/missionGen.js');const B=await import('./js/bayops.js');const {gameState}=await import('./js/persist.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:5,targetDepth:5,hull:100}); const g=gameState.getProperty('mission.gen'); if(g){g.offer=null;g.active=null;}")
    r = js("const o=G.makeOffer({type:'contact',reason:'lost_survey',compulsory:false}); for(let i=0;i<8;i++) sim.step(6); return o&&G.acceptOffer(o.def.id)")
    check("the silent survey ship mission starts", r is True, r)
    js("const v=gameState.getProperty('mission.gen').vessels[0]; sim.s.lat=v.A.lat+0.02; sim.s.lon=v.A.lon; sim.step(6); sim.step(6); sim.step(6); sim.s.lat=v.A.lat+0.01; for(let i=0;i<4;i++){ sim.s.clock+=10; sim.step(6);}")
    js("const d=gameState.getProperty('progress.decisions').pending[0]; const a=await import('./js/aria.js'); a.decide(d.id,'assist'); sim.step(6); sim.step(6);")
    r = js("const sh=B.shuttle(); return {op:!!B.bay().ops.shuttle, state:sh.state}")
    check("the Tern is launched through the bay (an op, doors open), not skipped", r["op"] or r["state"] == "out", r)
    r = js("return (gameState.getProperty('mission.objectives')||[]).map(o=>o.id.split('_').pop()+':'+o.status)")
    check("the mission is not done instantly: 'assist' is still open", any(x.startswith("assist:") and not x.endswith("completed") for x in r), r)
    r = js("let seenOut=false, nm=null; const v=gameState.getProperty('mission.gen').vessels[0]; for(let i=0;i<600;i++){ sim.s.clock+=20; sim.step(6); const sh=B.shuttle(); if(sh.state==='out') seenOut=true; if(seenOut && !(gameState.getProperty('mission.gen').assist||{}).stage) break; if((gameState.getProperty('mission.gen').assist||{}).stage>=2) break; } const a=gameState.getProperty('mission.gen').assist; return {seenOut, stage:a&&a.stage}")
    check("the Tern left the bay and reached her", r["seenOut"] and r["stage"] >= 2, r)
    r = js("const id=gameState.getProperty('mission.gen').active; const f=()=>(gameState.getProperty('mission.genFlags.'+id)||{}).assisted; const before=f(); for(let i=0;i<200;i++){ sim.s.clock+=20; sim.step(6); if(f()) break; } return {before:before||0, after:f()||0}")
    check("only after the crew have worked alongside is it done", r["before"] == 0 and r["after"] == 1, r)
    r = js("return (gameState.getProperty('mission.objectives')||[]).map(o=>o.id.split('_').pop()+':'+o.status)")
    check("then the report is the last step", any(x == "assist:completed" for x in r), r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); raise SystemExit(1 if fails else 0)
