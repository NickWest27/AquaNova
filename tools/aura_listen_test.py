#!/usr/bin/env python3
"""A lost AURA chasing in super cruise slows now and then to listen (owner, 2026-12-06).   python3 tools/aura_listen_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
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
        pre = """const T=await import('./js/sim.js'); const sim=T.sim, s=sim.s; Object.assign(s,{docked:false,depth:200,targetDepth:200,speed:100,throttle:1,targetSpeed:100,cruise:true,wpt:null,route:null,fixes:[],sonar:true}); const c=s.pois.find(p=>p.name==='Deep Trench Alpha'); Object.assign(s,{lat:c.lat,lon:c.lon,heading:0,targetHeading:0}); const lat0=s.lat, lon0=s.lon;
          const pin=()=>Object.assign(s,{cruise:true,speed:100,lat:lat0,lon:lon0,hull:100}); const setQ=(q)=>{ sim.researched=(id)=>q&&id==='ship-quiet-cruise'; };
          const mk=(nm)=>{ const A={lat:lat0-nm/60,lon:lon0}; return {n:1,name:'A1',lat:A.lat,lon:A.lon,mode:'escort',bat:100,heading:0,dark:true,lost:'return',lostAt:s.clock-100,known:{lat:A.lat,lon:A.lon,at:s.clock-100},listenAt:s.clock+10,
            lostFrom:{lat:lat0,lon:lon0,heading:0,kt:100,at:s.clock-100,cruise:true,route:null}, loss:{at:s.clock-100,mode:'escort',steps:['return'],pings:0,said:0,from:{lat:A.lat,lon:A.lon,at:s.clock-100}}}; };
          const run=(w,secs)=>{ const o={slow:0,pings:0,minSuper:true,noise:0}; sim.on((t,d)=>{ if(t==='aura-ping') o.pings++; }); for(let i=0;i<secs/5;i++){ pin(); s.clock+=5; sim.step(0.001); if(w.listening){ o.slow++; if(w.super) o.minSuper=false; } } o.w=w; return o; };"""
        ev = lambda code: pg.evaluate("(async()=>{" + pre + code + "})()")
        # A: noisy ship 10 nm ahead: it slows, hears her, no ping, and its picture of her is refreshed
        r = ev(""" setQ(false); s.auras=[mk(10)]; const w=s.auras[0]; const o=run(w,60); return {slow:o.slow, pings:o.pings, super:o.minSuper, listens:w.loss.listens, heard:w.loss.heard||0, fromAt:Math.round(w.lostFrom.at-s.clock), listening:!!w.listening}""")
        check("at the listen time it slows to base speed (not in super cruise while listening)", r["slow"] >= 5 and r["super"], r)
        check("a noisy ship in super cruise within 18 nm is heard", r["listens"] == 1 and r["heard"] == 1, r)
        check("hearing her is silent: no active ping", r["pings"] == 0, r)
        check("super cruise resumes after the listen", r["listening"] is False, r)
        check("its picture of her is refreshed", r["fromAt"] > -40, r)
        # B: a quiet ship is not heard; the beam ping is the fallback
        r = ev(""" setQ(true); s.auras=[mk(10)]; const w=s.auras[0]; const o=run(w,60); return {pings:o.pings, listens:w.loss.listens, heard:w.loss.heard||0}""")
        check("a quiet ship is not heard", r["listens"] == 1 and r["heard"] == 0, r)
        check("then it falls back on the ping", r["pings"] >= 1, r)
        # C: too far to hear
        r = ev(""" setQ(false); s.auras=[mk(30)]; const w=s.auras[0]; const o=run(w,60); return {pings:o.pings, listens:w.loss.listens, heard:w.loss.heard||0}""")
        check("a ship 30 nm away is out of hearing", r["listens"] == 1 and r["heard"] == 0 and r["pings"] >= 1, r)
        # D: it listens again every 150 s
        r = ev(""" setQ(false); s.auras=[mk(10)]; const w=s.auras[0]; const o=run(w,240); return {listens:w.loss.listens}""")
        check("it listens again after 150 s (twice in 240 s)", r["listens"] == 2, r)
        check("no page errors", not errs, errs)
        b.close()
    server.shutdown()
    print("All checks passed." if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
