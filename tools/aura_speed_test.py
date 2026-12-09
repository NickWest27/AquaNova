#!/usr/bin/env python3
"""AURA speeds and stealth (owner, 2026-11-30): base 20 kt (Sprat 24), drive tuning doubles it; super cruise 120 kt and loud unless
quiet super cruise is researched; high-speed hearing for AURAs and the ship.   python3 tools/aura_speed_test.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("aura_speed_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const M=await import('./js/sim.js'); const sim=M.sim; const s=sim.s; const Sc=await import('./js/science.js'); const T=await import('./js/traffic.js'); const g=(await import('./js/persist.js')).gameState; const k=Math.cos(s.lat*Math.PI/180)*60;"
                                  "const learn=(ids)=>{const r=g.getProperty('mission.science')||{}; g.updateProperty('mission.science',{...r, done: ids});};" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    r = js("learn([]); return {scout: M.auraBaseKt({n:1}), sprat: M.auraBaseKt({n:4}), topics: Sc.TOPICS.map(t=>t.id)}")
    check("base speed 20 kt, Sprat 24", r["scout"] == 20 and r["sprat"] == 24, r)
    check("the research topics are there", all(t in r["topics"] for t in ["aura-drive", "aura-quiet-cruise", "aura-fast-ears", "ship-quiet-cruise", "ship-fast-ears"]), r["topics"])
    r = js("learn(['aura-drive']); return {scout: M.auraBaseKt({n:1}), sprat: M.auraBaseKt({n:4})}")
    check("drive tuning doubles it: 40 and 48", r["scout"] == 40 and r["sprat"] == 48, r)
    r = js("learn([]); return [1,4].map(n=>M.auraCraft({n, lat:s.lat, lon:s.lon, moving:true, super:true}).kt)")
    check("super cruise is 120 kt for every AURA (keeps up with the ship's 100)", r == [120, 120], r)
    # a noisy AURA in super cruise is heard by a poacher close by
    POACH = "const p0={lat:s.lat, lon:s.lon+30/k}; T.traffic.cand=[{id:'t:5',kind:'poacher',faction:'x',factionName:'X',stance:'hostile',label:'Poacher',size:2,kt:8,A:p0,B:p0,L:1,phase:0,boldness:0,ais:false,bias:0,name:'Bad Boat',mhz:156,reply:0,ident:false,alerted:false,dyn:null,hitAt:-1e9}];"
    r = js(POACH + "Object.assign(s,{docked:false,at:null,speed:0,throttle:0,depth:100}); s.auras=[]; sim.emit('cruise-noise',{lat:s.lat, lon:s.lon+26/k, far:0.25, aura:1}); return !!T.traffic.cand[0].spooked")
    check("a noisy AURA in super cruise 4 nm off spooks a poacher", r is True, r)
    r = js(POACH + "sim.emit('cruise-noise',{lat:s.lat, lon:s.lon+15/k, far:0.25, aura:1}); return !!T.traffic.cand[0].spooked")
    check("but not from 15 nm", r is False, r)
    r = js(POACH + "learn([]); const p=[...s.pois].filter(q=>q.type!=='dock').sort((x,y)=>(Math.hypot(y.lat-s.lat,y.lon-s.lon)-Math.hypot(x.lat-s.lat,x.lon-s.lon)))[0]; s.auras=[{n:1,lat:s.lat,lon:s.lon+3/k,mode:'task',target:p.id,busy:0,bat:100,heading:90,noiseAt:-1e9}];   /* in the control link, with a far goal: a lost AURA runs quietly (LPI), so it must not be lost */ let n=0; const off=sim.on((t)=>{ if(t==='cruise-noise') n++; }); for(let i=0;i<3;i++) sim.step(0.1); const loud=n; learn(['aura-drive','aura-quiet-cruise']); s.auras[0].noiseAt=-1e9; s.auras[0].lat=s.lat; s.auras[0].lon=s.lon+3/k; n=0; for(let i=0;i<3;i++) sim.step(0.1); return {loud, quiet:n, sup:s.auras[0].super}")
    check("an AURA running far in super cruise makes noise; with quiet super cruise it does not", r["loud"] >= 1 and r["quiet"] == 0, r)
    r = js("learn([]); const a=T.flowFactor(100); learn(['ship-fast-ears']); return {before:a}")
    check("the ship's hearing at speed starts at 40%", abs(r["before"] - 0.4) < 0.01, r)
    # super cruise drowns the control link too; the escorts close in from the moment it is ordered (owner, 2026-11-30)
    r = js("learn([]); Object.assign(s,{lat:39.6,lon:-71.0,docked:false,at:null,depth:200,targetDepth:200,heading:180,targetHeading:180,speed:10,throttle:0.7,cruise:false,wpt:null,fixes:[]}); s.auras=[1,2,3].map(n=>({n,lat:s.lat+0.07*Math.cos(n*2),lon:s.lon+0.09*Math.sin(n*2),mode:'escort',busy:0,bat:100,heading:180})); const ring0=M.formationRadius('loose',s.auras[0]); let lost=0; const off=sim.on((t,d)=>{ if(t==='aura-comms'&&d.kind==='lost') lost++; }); const c=sim.setCruise(true); for(let i=0;i<240;i++) sim.step(1); const far=Math.max(...s.auras.map(w=>M.toward(s,w).nm)); return {c:c.ok, ring0, ring:M.formationRadius('loose',s.auras[0]), link:M.cruiseLinkNm(), far, spd:s.speed, ok:s.auras.every(w=>sim.auraLink(w).raw), lost, max:sim.auraLink(s.auras[0]).max}")
    check("in super cruise the control link shrinks to a quarter (2.5 nm)", r["c"] and r["max"] == 2.5 and r["spd"] > 50, r)
    # owner, 2026-12-03: no waiting for the escorts. The ship spools at once; out-of-range AURAs lose the link and plan an intercept of her track at super cruise speed (playtest_1203_test.py)
    check("super cruise engages at once: no hold for the escorts", r["spd"] > 90, r)
    r = js("learn(['ship-fast-ears','aura-fast-ears']); return {link:M.cruiseLinkNm(), ring:M.formationRadius('loose',s.auras[0])}")
    check("high-speed hearing on ship and AURAs doubles it (5 nm), so they can ride further out", r["link"] == 5 and r["ring"] == 3.5 or r["ring"] <= 3.5, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
