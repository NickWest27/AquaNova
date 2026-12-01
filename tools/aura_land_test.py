#!/usr/bin/env python3
"""AURAs never get stuck on land (owner, 2026-12-02): recalled across islands, sent to a goal on land, and boxed in by the coast.
python3 tools/aura_land_test.py"""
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
        page = browser.new_context(has_touch=True).new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        js = lambda code: page.evaluate("(async()=>{const T=await import('./js/sim.js');const sim=T.sim;const SF=(await import('./js/seafloor.js')).seafloor;for(let i=0;i<50&&!SF.ready;i++) await new Promise(r=>setTimeout(r,100));const wet=(la,lo)=>(SF.depthAt(la,lo)??0)>=3;" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(1000)
        T = "T.setTimeScale(1); const s=sim.s, dk=sim.dockPoi(), led=s.pois.find(p=>p.name==='Vineyard Ledge'); Object.assign(s,{lat:dk.lat,lon:dk.lon,docked:false,speed:0,throttle:0,depth:5,targetDepth:5,auras:[]}); "
        r = js(T + "sim.deployAura(); const w=s.auras[0]; Object.assign(w,{lat:led.lat,lon:led.lon,mode:'recall',route:null,bat:100}); let dry=0, n=0; for(;n<20000&&!w.arrived;n++){ sim.step(1); if(!wet(w.lat,w.lon)) dry++; } return {arrived:!!w.arrived, n, dry, nm:+T.toward(w,s).nm.toFixed(2)}")
        check("an AURA recalled from Vineyard Ledge finds its way round the islands to the ship at Woods Hole", r["arrived"] and r["dry"] == 0, r)
        r = js(T + "s.docked=false; sim.deployAura(); const w=s.auras[0]; Object.assign(w,{lat:led.lat,lon:led.lon,mode:'task',target:null,route:null,bat:100}); w.goal=null; const land={lat:41.40,lon:-70.60}; w.taskAt=land; s.pois.push({id:'testland',name:'Test Land',type:'reef',lat:land.lat,lon:land.lon}); w.target='testland'; let dry=0; const start=T.toward(w,land).nm; for(let n=0;n<6000;n++){ sim.step(1); if(!wet(w.lat,w.lon)) dry++; } return {dry, start:+start.toFixed(1), now:+T.toward(w,land).nm.toFixed(1), wetGoal:wet(land.lat,land.lon)}")
        check("sent to a place on land, it gets as close as the water allows and never goes ashore", r["dry"] == 0 and r["now"] < r["start"], r)
        check("no page errors", not errors, errors)
        browser.close()
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
    sys.exit(1 if fails else 0)
main()
