#!/usr/bin/env python3
"""B-038 (owner, Day 4): after closing and reopening the game, the other ships were not where they had been. The exit save now keeps `world` (seed, sunk and disabled ships).
Run from repo root:  python3 tools/world_save_test.py"""
import os, sys, importlib.util, json
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec=importlib.util.spec_from_file_location("smoke",ROOT+"/tools/smoke.py"); smoke=importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
server,site=smoke.start_server(); base=f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b=smoke.launch(p); ctx=b.new_context(viewport={"width":1180,"height":820},has_touch=True); pg=ctx.new_page()
    js=lambda c: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=await import('./js/traffic.js');const P=await import('./js/persist.js');"+c+"})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled",timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
    pg.wait_for_function("(async()=>{const sf=(await import('./js/seafloor.js')).seafloor;return sf.ready})()",timeout=30000)
    js("sim.s.docked=false;sim.s.at=null;sim.s.speed=5;sim.s.throttle=0.3; for(let i=0;i<60;i++) sim.step(1)")
    snap=lambda: js("const a=T.traffic.active.slice(0,400).map(x=>[x.v.id,+x.lat.toFixed(4),+x.lon.toFixed(4)]); const gs=(await import('./js/persist.js')).gameState; return {seed:gs.getProperty('world.seed'), clock:Math.round(sim.s.clock), lat:+sim.s.lat.toFixed(4), lon:+sim.s.lon.toFixed(4), a}")
    before=snap(); js("P.checkpoint()"); B=before
    pg.wait_for_timeout(6000)
    pg.reload(); pg.wait_for_function("!document.getElementById('board-btn').disabled",timeout=20000); print("SEED_BEFORE_BOARD", js("const gs=(await import('./js/persist.js')).gameState; return [gs.getProperty('world.seed'), Math.round(sim.s.clock), sim.s.lat]")); pg.wait_for_timeout(500); pg.tap("#board-btn"); pg.wait_for_timeout(2500)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
    pg.wait_for_timeout(1500)
    A=snap(); bd={x[0]:x for x in B["a"]}; ad={x[0]:x for x in A["a"]}; com=[k for k in bd if k in ad]; mv=[(k,round(((bd[k][1]-ad[k][1])*60),2),round(((bd[k][2]-ad[k][2])*45),2)) for k in com]; worst=max([abs(m[1])+abs(m[2]) for m in mv] or [99]); ok=B["seed"]==A["seed"] and len(com)>=3 and worst<0.5
    print(("ok   " if ok else "FAIL ")+"the world seed and the other ships survive a reload", "" if ok else (B["seed"],A["seed"],len(com),worst))
    b.close(); sys.exit(0 if ok else 1)
    b.close()
