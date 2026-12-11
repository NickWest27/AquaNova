#!/usr/bin/env python3
"""Crews of ships put out of action: distress, the Tern, landing, the clock and standing (owner, 2026-12-04).  python3 tools/crew_rescue_test.py"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
import smoke as sm
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
SHOTS = os.environ.get("TAC_SHOTS")
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(T.traffic.cfg&&!window.__det){window.__det=1;T.traffic.rand=()=>0.5;T.traffic.ocean=null;T.traffic.level='expert';Object.assign(T.traffic.cfg.sensing,{check_s:0,drop_misses:1});}const S=await import('./js/sonar.js');const D=await import('./js/defense.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:0,targetDepth:0,heading:0,targetHeading:0,auras:[],hull:100}); sim.setSonarMode('passive'); return 1")
    js("const traffic=T.traffic, s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); window.__at=at; const A=at(2.5,0), B2=at(1.5,-1.5); const mk=(id,nm,A,st)=>({id,kind:'raider',faction:'raiders',factionName:'Raiders',stance:st,label:'Raider',size:1,kt:12,A,B:A,L:1,phase:0,boldness:1,ais:true,bias:0,name:nm,mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9}); traffic.cand=[mk('t:1','Test Raider',A,'hostile'),mk('t:2','MV Quiet',B2,'neutral')]; traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); return 1")
    js("for(let i=0;i<3;i++) sim.step(1); return 1"); pg.wait_for_timeout(200)
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(500)
    pg.evaluate("document.querySelector('button.hs[aria-label=\"MAIN DISPLAY\"]').style.pointerEvents='none'")
    js("const D=await import('./js/defense.js'); const R=await import('./js/crewRescue.js'); window.__R=R; window.__D=D; return 1") if False else None
    J = lambda code: js("const R=await import('./js/crewRescue.js'); const rep=await import('./js/reputation.js'); " + code)
    hostile = js("const v=T.traffic.cand.find(x=>x.id==='t:1'); const D2=await import('./js/defense.js'); D2.disable(v, null, 'us', true); const e=T.traffic.disabled.get('t:1'); return {crew:e.crew, fkey:e.fkey, byUs:e.byUs, sub:e.sub}")
    check("disabling records the crew, faction, depth class and who did it", hostile["crew"] >= 2 and hostile["byUs"] is True and "fkey" in hostile, hostile)
    r = J("for(let i=0;i<30;i++) sim.step(1); const e=T.traffic.disabled.get('t:1'); return {stage:e.rs&&e.rs.stage, n:e.rs&&e.rs.n, hostile:e.rs&&e.rs.hostile, st:R.crewStatus('t:1')}")
    check("the crew call for help, the Tern is offered (the lines run in order)", r["stage"] >= 1 and r["n"] >= 2, r)
    js("sim.s.clock+=90; for(let i=0;i<3;i++) sim.step(1); return 1")
    r = J("const e=T.traffic.disabled.get('t:1'); return {stage:e.rs.stage, st:R.crewStatus('t:1')}")
    check("then Washington offers the Tern and Dr. Patel readies sick bay", r["stage"] == 3 and "WAITING" in r["st"], r)
    r = J("const c=R.crewTarget(); return c?{id:c.id, nm:c.nm}:null")
    check("the Tern's search and rescue picks the ship with a crew waiting", r and r["id"] == "t:1", r)
    # the Tern alongside: four at a time, then land, then the rest
    r = J("const sh=sim.s.shuttle||(sim.s.shuttle={}); const e=T.traffic.disabled.get('t:1'); Object.assign(sh,{state:'out', mode:'station', lat:e.lat, lon:e.lon, depth:0, moving:false, pax:0, bat:100}); let n=0; for(let i=0;i<70 && !e.rs.aboard;i++){ sim.s.clock+=2; sim.step(1); n++ } return {aboard:e.rs.aboard, waiting:e.rs.waiting, pax:sh.pax}")
    check("alongside for a minute: four board the Tern", r["aboard"] == min(4, hostile["crew"]), r)
    r = J("const sh=sim.s.shuttle, e=T.traffic.disabled.get('t:1'); sh.state='bay'; sim.step(1); return {saved:e.rs.saved, aboard:e.rs.aboard, pax:sh.pax}")
    check("home in the bay: they are landed and counted", r["saved"] == min(4, hostile["crew"]) and r["aboard"] == 0, r)
    r = J("const sh=sim.s.shuttle, e=T.traffic.disabled.get('t:1'); let rounds=0; while(!e.rs.done && rounds<6){ Object.assign(sh,{state:'out', mode:'station', lat:e.lat, lon:e.lon, depth:0, moving:false, pax:0}); for(let i=0;i<70 && e.rs.waiting>0;i++){ sim.s.clock+=2; sim.step(1);} sh.state='bay'; sim.step(1); rounds++; } return {done:e.rs.done, saved:e.rs.saved, n:e.rs.n, st:R.crewStatus('t:1')}")
    check("everyone is saved and the rescue is closed", r["done"] and r["saved"] == r["n"], r)
    r = J("const l=(await import('./js/persist.js')).gameState.getProperty('standing')||{}; const st=rep.rep ? rep.rep('pirates') : null; return {pirates: rep.rep ? rep.rep('raiders') : null, log:(l.log||[]).slice(-3)}") if False else None
    # a civil ship we disabled and left: the window closes, civil standing falls
    js("const v=T.traffic.cand.find(x=>x.id==='t:2'); v.stance='neutral'; v.faction='cargo'; const D2=await import('./js/defense.js'); D2.disable(v, null, 'us', true); return 1")
    before = J("return rep.rep('civil')")
    r = J("sim.step(1); const e=T.traffic.disabled.get('t:2'); sim.s.clock=e.at+7*3600; let lost=null; sim.on((t,d)=>{ if(t==='crew-lost') lost=d; }); for(let i=0;i<4;i++) sim.step(1); return {lost, st:R.crewStatus('t:2')}")
    after = J("return rep.rep('civil')")
    check("left behind: the window closes with the crew lost", r["lost"] and r["lost"]["lost"] >= 2 and "LOST" in r["st"], r)
    check("a civil crew we disabled and left costs civil standing", after < before, (before, after))
    check("no page errors", not errs, errs[:2])
    b.close()
server.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
