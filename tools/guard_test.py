#!/usr/bin/env python3
"""Guard watch, monitor list, DF and ELT (owner, 2026-12-04).  python3 tools/guard_test.py"""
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
    pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    J = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=await import('./js/traffic.js');const G=await import('./js/guard.js');const C=await import('./js/commsModel.js');" + code + "})()")
    J("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:0,targetDepth:0,heading:0}); return 1")
    # dial reaches both guard channels
    r = J("C.tune('VHF',121.5); const a=C.cm.mhz; C.tune('VHF',156.8); const b=C.cm.mhz; C.tune('UHF',243); return [a,b,C.cm.mhz]")
    check("VHF dial covers 121.5 and 156.8, UHF 243.0", r == [121.5, 156.8, 243], r)
    # a civil ship in distress 10 nm away, mast up
    J("const s=sim.s,k=Math.cos(s.lat*Math.PI/180)*60; T.traffic.disabled.set('x:1',{lat:s.lat+10/60,lon:s.lon,hdg:0,name:'FV Test',crew:4,fkey:'cargo',sub:false,depth:0,at:s.clock,stance:'friendly'}); C.ant('mast').ext=12; C.ant('mast').set=12; return 1")
    J("for(let i=0;i<20;i++) sim.step(1); return 1")
    r = J("const e=T.traffic.disabled.get('x:1'); return {heard:!!e.heard, stage:e.rs&&e.rs.stage, log:C.cm.heard.map(h=>[h.mhz,h.brg,h.emergency])}")
    check("mast up, guard on: the Mayday on 156.8 is heard with a bearing", r["heard"] and r["stage"] >= 1 and r["log"] and r["log"][0][0] == 156.8 and abs(r["log"][0][1]) <= 6 or r["log"][0][1] >= 354, r)
    # mast down, guard off: not heard, relayed after 15 minutes
    J("const s=sim.s; T.traffic.disabled.set('x:2',{lat:s.lat,lon:s.lon+10/60/Math.cos(s.lat*Math.PI/180),hdg:0,name:'FV Quiet',crew:3,fkey:'cargo',sub:false,depth:0,at:s.clock,stance:'friendly'}); C.ant('mast').ext=0; C.ant('mast').set=0; sim.s.depth=60; sim.s.targetDepth=60; return 1")
    J("for(let i=0;i<60;i++) sim.step(1); return 1")
    r = J("const e=T.traffic.disabled.get('x:2'); return {heard:!!e.heard, stage:e.rs&&e.rs.stage}")
    check("mast down: nobody hears the call", not r["heard"] and r["stage"] == 0, r)
    J("sim.s.clock+=900; sim.step(1); return 1")
    r = J("const e=T.traffic.disabled.get('x:2'); return {stage:e.rs.stage}")
    check("after 15 minutes UOA Operations relays it", r["stage"] >= 1, r)
    J("const s=sim.s; s.depth=0; s.targetDepth=0; C.ant('mast').ext=12; return 1")
    # ELT: two bearings from far apart give a fix
    J("const s=sim.s; sim.s.speed=0; T.traffic.disabled.clear(); const id='elt-t'; T.traffic.disabled.set(id,{lat:s.lat+20/60,lon:s.lon+15/60/Math.cos(s.lat*Math.PI/180),hdg:0,name:'Cessna N1ZZ',crew:3,fkey:'cargo',sub:false,depth:0,at:s.clock,stance:'friendly',kind:'aircraft',elt:true}); C.ant('mast').ext=12; return 1")
    J("for(let i=0;i<20;i++) sim.step(1); return 1")
    r = J("const e=T.traffic.disabled.get('elt-t'); return {heard:!!e.heard, df:G.dfOf('elt-t').length, fix:G.fixOf('elt-t')}")
    check("an ELT beacon is heard and gives one bearing, no fix yet", r["heard"] and r["df"] >= 1 and not r["fix"], r)
    J("const s=sim.s; s.lat-=0.04; s.lon+=0.12; sim.s.clock+=600; for(let i=0;i<20;i++) sim.step(1); return 1")
    r = J("const f=G.fixOf('elt-t'), e=T.traffic.disabled.get('elt-t'); return {f, miss: f? Math.hypot((f.lat-e.lat)*60,(f.lon-e.lon)*60*Math.cos(e.lat*Math.PI/180)):null}")
    check("a second bearing from another place crosses in a fix near the beacon", r["f"] and r["miss"] < 6, r)
    r = J("const x=C.hail ? (C.tune('VHF',121.5), C.hail()) : null; return x")
    check("hailing a beacon gets only the tone", r and r["ok"] is False and "beacon" in r["msg"], r)
    # every station's channel is overheard (always on)
    J("const s=sim.s; const c=sim.s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:41.28,lon:-70.1,depth:0}); C.ant('mast').ext=12; await C.loadContacts(); C.cm.heard=[]; sim.s.clock+=1000; for(let i=0;i<10;i++) sim.step(1); return 1")
    r = J("return C.cm.heard.filter(h=>!h.emergency).map(h=>[h.mhz,h.name])")
    check("a station's channel in range is overheard (the watch is always on)", any(x[0] == 156.45 for x in r), r)
    # no magic: the bearing is only as good as the signal; a crew that is hailed reads out its position
    r = J("return [G.dfError(5,70), G.dfError(35,70), G.dfError(68,70), G.dfQuality(G.dfError(5,70)), G.dfQuality(G.dfError(68,70))]")
    check("a strong signal gives a good bearing, a weak one a poor one", r[0] < 4 and r[0] < r[1] < r[2] and r[2] > 20 and r[3] == "GOOD" and r[4] == "WEAK", r)
    r = J("T.traffic.disabled.clear(); const s=sim.s; T.traffic.disabled.set('x:9',{lat:s.lat+5/60,lon:s.lon,hdg:0,name:'FV Pos',crew:4,fkey:'cargo',sub:false,depth:0,at:s.clock-60,stance:'friendly'}); const x=C.cm.hailHook('VHF',156.8); return x")
    check("a hailed crew in distress gives its position in the reply", r and r.get("ok") and " N, " in r["entry"]["text"] and " W." in r["entry"]["text"], r)
    # ELT spawner
    r = J("T.traffic.disabled.clear(); const id=G.spawnElt(); const e=T.traffic.disabled.get(id); return id?{id, n:e.crew, elt:e.elt, kind:e.kind}:null")
    check("a ditched aircraft with an ELT can be made", r and r["elt"] and r["n"] >= 2, r)
    # the console panel
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(300)
    check("no page errors", not errs, errs[:3])
    b.close()
print("FAILED" if fails else "ALL OK"); sys.exit(1 if fails else 0)
