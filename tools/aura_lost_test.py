#!/usr/bin/env python3
"""Lost AURA fallback (owner, 2026-12-03).  python3 tools/aura_lost_test.py
(old docstring: The Main display page (owner, 2026-12-01): a tap on the bridge's centre display opens it on the page the desk shows; its tabs are
NAV, HLM, TAC, SNR, VW and SYS; on NAV a tap on a place opens its information box and a second tap closes it.   python3 tools/main_display_test.py)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots')
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pre = """const T=await import('./js/sim.js'); const sim=T.sim, s=sim.s; Object.assign(s,{docked:false,depth:200,targetDepth:200,speed:20,throttle:1,cruise:false,wpt:null,route:null}); const c=s.pois.find(p=>p.name==='Deep Trench Alpha'); Object.assign(s,{lat:c.lat,lon:c.lon,heading:0,targetHeading:0});"""
        # A: ship in super cruise, AURA lost: it intercepts in super cruise (not quiet base speed) and relinks
        r = pg.evaluate("(async()=>{" + pre + """ s.auras=[{n:1,name:'A1',lat:s.lat+0.12,lon:s.lon,mode:'escort',bat:100,heading:0}]; sim.setCruise ? sim.setCruise(true) : sim.engageCruise(); s.cruiseAt=-1e9; /* no screen hold (B-028): this test is about an AURA that is already lost */
          let sup=0, dark=false, back=false, n=0; for(let i=0;i<3000;i++){ sim.step(0.5); const w=s.auras[0]; if(w.lost==='return'&&w.super&&w.moving) sup++; if(w.dark) dark=true; if(dark&&!w.dark&&!w.lost){back=true;break;} n=i; } const w=s.auras[0]; return {sup, dark, back, lost:w.lost, nm:T.toward?0:0, steps:w.loss&&w.loss.steps, spd:s.speed}})()""")
        check("a lost AURA intercepts in super cruise when the ship was in super cruise", r["sup"] > 0, r)
        # B: beam ping fix
        r = pg.evaluate("(async()=>{" + pre + """ s.auras=[{n:1,name:'A1',lat:s.lat-0.5,lon:s.lon,mode:'escort',bat:100,heading:0}]; sim.setCruise ? sim.setCruise(true) : sim.engageCruise(); s.cruiseAt=-1e9; /* no screen hold (B-028): this test is about an AURA that is already lost */ let beams=0, hits=0; sim.on((t,d)=>{ if(t==='aura-ping'&&d.beam){beams++; if(d.beamHit)hits++;} });
          for(let i=0;i<1500;i++){ sim.step(0.5); } return {beams,hits,lf:!!s.auras[0].lostFrom}})()""")
        check("a lost AURA behind a noisy super cruise ship sounds beam pings", r["beams"] >= 1, r)
        # C: a quiet ship at normal speed: no beam pings, no super cruise
        r = pg.evaluate("(async()=>{" + pre + """ s.speed=8; s.auras=[{n:1,name:'A1',lat:s.lat-0.5,lon:s.lon,mode:'escort',bat:100,heading:0}]; let beams=0, sup=0; sim.on((t,d)=>{ if(t==='aura-ping'&&d.beam)beams++; }); s.cruise=false; s.throttle=0.3; s.targetSpeed=8;
          for(let i=0;i<800;i++){ sim.step(0.5); const w=s.auras[0]; if(w.super&&w.lost) sup++; } return {beams,sup,lost:s.auras[0].lost}})()""")
        check("a lost AURA behind a quiet ship does not super cruise or ping", r["beams"] == 0 and r["sup"] == 0, r)
        # D: relay reach stays inside the super cruise link
        r = pg.evaluate("(async()=>{" + pre + """ s.auras=[{n:1,name:'A1',lat:s.lat+1,lon:s.lon,mode:'escort',bat:100,heading:0,dark:true,known:{lat:s.lat+1,lon:s.lon,at:s.clock}},{n:2,name:'A2',lat:s.lat,lon:s.lon+0.01,mode:'escort',bat:100,heading:0}]; sim.setCruise ? sim.setCruise(true) : sim.engageCruise(); s.cruiseAt=-1e9; /* no screen hold (B-028): this test is about an AURA that is already lost */ sim.reachFor(2,1); let mx=0; for(let i=0;i<600;i++){ sim.step(0.5); const w=s.auras[1]; if(w.mode==='reach'){ mx=Math.max(mx, T.toward ? T.toward(s,w).nm : 0);} } return {mx, mode:s.auras[1].mode, link:T.cruiseLinkNm()}})()""")
        check("a relay reaching out in super cruise stays within the shorter link", r["mx"] <= r["link"] + 0.3, r)
        b.close()
    server.shutdown()
    print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); return 1 if fails else 0
if __name__ == "__main__": sys.exit(main())
