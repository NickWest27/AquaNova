#!/usr/bin/env python3
"""Rounds coming at the ship (owner, 2026-12-03, #76): a hostile surface ship that is drawn to us sends a round; a decoy takes it; a hit costs hull; subs and a moored ship send none.   python3 tools/incoming_test.py"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
import smoke as sm
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(T.traffic.cfg&&!window.__det){window.__det=1;T.traffic.rand=()=>0.5;Object.assign(T.traffic.cfg.sensing,{check_s:0,drop_misses:1});}const S=await import('./js/sonar.js');const D=await import('./js/defense.js');const E=await import('./js/economy.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:0,targetDepth:0,heading:0,targetHeading:0,auras:[],hull:100,damage:0}); sim.setSonarMode('passive'); return 1")
    js("const traffic=T.traffic, s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); window.__at=at; const A=at(3,0); const mk=(id,nm,A,st)=>({id,kind:'raider',faction:'raiders',factionName:'Raiders',stance:st,label:'Raider',size:1,kt:12,A,B:A,L:1,phase:0,boldness:1,ais:true,bias:0,name:nm,mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9}); traffic.cand=[mk('t:1','Test Raider',at(3,0),'hostile'),{...mk('t:3','Test Sub',at(2,2),'hostile'),sub:true,depth:150}]; window.__at=at; traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); return 1")
    js("sim.s.docked=true; D.def(); D.rng.f=()=>0.5; for(let i=0;i<3;i++) sim.step(1); return 1")
    run = lambda n: js("for(let i=0;i<" + str(n) + ";i++){sim.s.clock+=1; sim.step(1);} return 1")
    # moored: nothing is sent
    run(20)
    r = js("return {n:D.incomingNow().length, m:D.incomingMarks().length, dk:sim.s.docked}")
    check("nothing is sent at a ship moored at a pier", r["n"] == 0 and r["m"] == 0, r)
    js("sim.s.docked=false; return 1"); run(5)
    r = js("return {n:D.incomingNow().length, from:D.incomingNow().map(x=>x.from)}")
    check("a hostile surface ship in reach sends a round, the submarine does not", r["n"] == 1 and r["from"] == ["t:1"], r)
    run(10)
    check("it reloads before sending another", js("return D.incomingNow().length + D.incomingMarks().length") == 1, "")
    # a hit: forced roll, ship stopped
    js("D.rng.f=()=>0; return 1"); run(60)
    r = js("return {dmg:sim.s.damage, left:D.incomingNow().length}")
    check("a round that meets the ship costs 15% hull", r["dmg"] == 15 and r["left"] == 0, r)
    # a decoy: the next round goes for it
    js("D.def().reload={}; D.def().incoming=[]; D.rng.f=()=>0.5; sim.s.damage=0; return 1"); run(3)
    js("const r=D.incomingNow()[0]; for(let i=0;i<400&&r.state==='run';i++){ const k=Math.cos(sim.s.lat*Math.PI/180); if(Math.hypot((r.lat-sim.s.lat)*60,(r.lon-sim.s.lon)*60*k)<1.2) break; sim.s.clock+=1; sim.step(1);} D.send('D1',null); return 1")
    r = js("return {dec:D.decoysOut().length, inc:D.incomingNow().length}")
    check("the decoy is out while the round runs", r["dec"] == 1 and r["inc"] == 1, r)
    run(40)
    r = js("return {dmg:sim.s.damage, marks:D.incomingMarks().map(x=>x.why)}")
    check("the round went for the decoy, the ship is unharmed", r["dmg"] == 0 and "decoy" in r["marks"], r)
    # a forced miss
    js("D.def().reload={}; D.def().incoming=[]; D.rng.f=()=>0.999; sim.s.damage=0; return 1"); run(80)
    r = js("return {dmg:sim.s.damage, marks:D.incomingMarks().map(x=>x.why)}")
    check("a forced miss leaves no damage", r["dmg"] == 0 and "miss" in r["marks"], r)
    # saved
    js("D.def().reload={}; D.rng.f=()=>0.5; return 1"); run(5)
    r = js("const o=D.saveDef(); return {inc:o.incoming.length, rel:Object.keys(o.reload).length}")
    check("incoming rounds and reload times are saved", r["inc"] >= 1 and r["rel"] >= 1, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
