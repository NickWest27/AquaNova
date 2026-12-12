#!/usr/bin/env python3
"""Owner notes B-018, B-029, B-034, B-035, B-036, B-037 (2026-12-12).   python3 tools/owner_1212_test.py"""
import importlib.util, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/?intake=0"
fails = []
def G(d, k):
    return d.get(k) if isinstance(d, dict) else None
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200])); pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
    def _raw(code): return pg.evaluate("(async()=>{const M=await import('./js/sim.js'); const sim=M.sim; const T=await import('./js/traffic.js'); const S=await import('./js/sonar.js'); const D=await import('./js/defense.js'); const B=await import('./js/bayops.js'); const N=await import('./js/notify.js'); const L=window.__lab;" + code + "})()")
    def js(code):   # an error is a failed check, not a crash (so a fail-first run reports every item)
        try: return _raw(code)
        except Exception as e: return {"error": str(e).splitlines()[0][:160]}
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:20,targetDepth:20,heading:0,targetHeading:0,auras:[],hull:100}); L.quiet(); L.noon(); sim.setSonarMode('passive'); return 1")
    # B-034
    r = js("const C=await import('./js/stations/crew.js'); return [C.lcFirst('MAKO-V away at T1.'), C.lcFirst('MAKO away.'), C.lcFirst('Remora is out.'), C.lcFirst('The tube is ready.')]")
    check("B-034: an acronym or a name keeps its capitals after 'Captain, '", r == ["MAKO-V away at T1.", "MAKO away.", "Remora is out.", "the tube is ready."], r)
    # B-018
    r = js("for(let i=0;i<15;i++) N.tell('science','No site is within her tether.','error'); const n=N.unreadFor('executiveOfficer'); N.takeHeld('executiveOfficer'); return n")
    check("B-018: the same refusal fifteen times shows once (held under ARIA until the lab is met)", r == 1, r)
    # B-035
    r = js("const v=L.vessel({id:'t:h',at:[3,0],size:2,kt:8,stance:'hostile',kind:'poacher',label:'Trawler',L:20,B:L.at(-15,10),ident:true}); for(let i=0;i<4;i++) sim.step(1); const p0=T.posAt(v,sim.s.clock); const pos={lat:p0.lat,lon:p0.lon,err:0.1,hdg:90}; const live=T.stalePos(pos,v,600); T.traffic.disabled.set(v.id,{lat:p0.lat,lon:p0.lon,hdg:90,name:'x',label:'x',faction:'x',size:2,stance:'hostile',at:sim.s.clock,crew:3}); for(let i=0;i<4;i++) sim.step(1); const dead=T.stalePos(pos,v,600); return {live:live.lon!==pos.lon, dead:dead.lon===pos.lon&&dead.lat===pos.lat, sog:T.sogKt(v)}")
    check("B-035: a disabled ship has no speed, and her last position is not carried forward", G(r,"live") and G(r,"dead") and G(r,"sog") == 0, r)
    js("T.traffic.disabled.clear(); T.traffic.cand.length=0; return 1")
    # B-036
    r = js("const sh=B.shuttle(); sh.state='bay'; sh.manSet=false; B.setManning(1,0); const d=L.at(2,0); const out=await import('./js/tern.js'); out.launchTern({kind:'goto',dest:{id:'x',name:'Test',lat:d.lat,lon:d.lon}}); const a={pilots:sh.pilots,pax:sh.pax}; sh.manSet=false; B.setManning(2,1,false); out.launchTern({kind:'goto',dest:{id:'x',name:'Test',lat:d.lat,lon:d.lon}}); return {set:a,def:{pilots:sh.pilots,pax:sh.pax}}")
    check("B-036: the pilots and passengers the Captain set are the ones carried", G(r,"set") == {"pilots": 1, "pax": 0}, r)
    # B-037: a MAKO and a MAKO-V launched: the action report counts both (AIS needs the surface: the mast is up)
    js("const s=sim.s; s.depth=0; s.targetDepth=0; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); const A=at(2.5,0); const mk=(id,nm,P)=>({id,kind:'raider',faction:'raiders',factionName:'Raiders',stance:'hostile',label:'Raider',size:1,kt:12,A:P,B:P,L:1,phase:0,boldness:1,ais:true,bias:0,name:nm,mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9}); T.traffic.cand=[mk('t:1','Test Raider',A), mk('t:2','MV Quiet',at(1.5,-1.5))]; T.traffic.candKey=(()=>{const c=T.traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); for(let i=0;i<3;i++) sim.step(1); return 1")
    r = js("const V=await import('./js/tacView.js'); const CL=(await import('./js/defense.js')).CELLS; const q=V.list().find(c=>c.id==='ship:t:1')||V.list()[0]; const mako=CL.find(c=>c.kind==='ctr').id, mv=CL.find(c=>c.kind==='lrc').id; const a=D.send(mako,q), b2=D.send(mv,q); const f=D.firedCount(); const R=await import('./js/reports.js'); const rep=R.buildReport('action',{label:'x'}); return {a, b2, f, text:rep.text.split('ENGAGEMENTS:')[1]||''}")
    check("B-037: one MAKO and one MAKO-V launched are both counted", (G(G(r,"f"),"ctr") or 0) >= 1 and (G(G(r,"f"),"lrc") or 0) >= 1, r)
    check("B-037: the action report says so (not 'zero rounds away')", "MAKO" in G(r,"text") and "MAKO-V" in G(r,"text") and "zero" not in G(r,"text").lower() and "none" not in G(r,"text").split(".")[0], r)
    # B-029
    r = js("const A=M.autopilotCap; sim.s.cruise=false; const slow=A(0,10); sim.s.cruise=true; sim.s.cruiseKt=100; const fast=A(0,10); const near=A(0,0.2); sim.s.cruise=false; return {slow,fast,near}")
    check("B-029: in super cruise a waypoint 10 miles out does not yet hold her to 63 knots", G(r,"fast") > G(r,"slow") and G(r,"fast") >= 100, r)
    r = js("sim.s.cruise=false; sim.s.docked=false; sim.s.depth=300; const a=sim.setCruise(true,60); const k1=sim.maxKt(); const b=sim.setCruise(true,100); const k2=sim.maxKt(); sim.setCruise(false); return {a:a.ok,k1,b:b.ok,k2,why:a.why}")
    check("B-029: super cruise speed can be chosen (60 kt, then 100 kt) when it is allowed", (G(r,"a") and G(r,"k1") == 60 and G(r,"b") and G(r,"k2") == 100) or (not G(r,"a") and G(r,"why") in ("shallow", "surface", "commission", "fusion", "power")), r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
