#!/usr/bin/env python3
"""Owner notes 2026-12-23 (B-103, B-104, B-106): sea snow fills the view at steep pitch and roll; the comm buoy lists all the radio links it carries; "take us home" keeps the depth and surfaces for the channel.  python3 tools/owner_1223_test.py"""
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
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const s=sim.s;" + code + "})()")
    pg.goto(base + "?open=1&intake=0"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)

    # B-103: flakes in every quarter of the picture at 60 degrees up and down, with a 35 degree roll
    for pitch, roll in ((0, 0), (60, 0), (-60, 0), (45, 35), (-45, -35)):
        q = js(f"""const {{createSnow}}=await import('./js/snow.js'); const c=document.createElement('canvas');
          const sn=createSnow(c, ()=>({{lat:35,lon:-40,heading:0,depth:600,speed:0,pitch:{pitch},roll:{roll},lights:true}}), {{aspect:16/9}}); const q=[0,0,0,0];
          const FL=['#263B59','#354F6B','#4A6582','#647E99','#829BB3','#A6BCCF','#D8E6F2','#FFFDF5'].map((h)=>parseInt(h.slice(1),16));
          for(let f=0;f<60;f++){{ sn.draw(0.1); if(f<10) continue; const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; for(let y=0;y<c.height;y++) for(let x=0;x<c.width;x++){{ const i=(y*c.width+x)*4, v=(d[i]<<16)|(d[i+1]<<8)|d[i+2]; if(FL.includes(v)) q[(x>=c.width/2?1:0)+(y>=c.height/2?2:0)]++; }} }}
          return q;""")
        check(f"B-103: sea snow in all four quarters at pitch {pitch}, roll {roll}", min(q) > 0.25 * max(q) and min(q) > 20, q)

    # B-126: a standing pitch or roll does not shift the flakes (same picture, so no seam and one centre of motion)
    r = js("""const {createSnow}=await import('./js/snow.js'); const rnd=Math.random; const shot=(pitch,roll)=>{ let n=7; Math.random=()=>(n=(n*16807)%2147483647)/2147483647; const c=document.createElement('canvas');
      const sn=createSnow(c, ()=>({lat:35,lon:-40,heading:0,depth:600,speed:0,pitch,roll,lights:true}), {aspect:16/9}); for(let f=0;f<30;f++) sn.draw(0.05); return c.toDataURL(); };
      const a=shot(0,0), b=shot(60,0), d=shot(-45,30); Math.random=rnd; return {up:a===b, rolled:a===d}""")
    check("B-126: a steep or rolled attitude draws the same field edge to edge", r["up"] and r["rolled"], r)

    # B-104: the comm buoy carries VHF and UHF (the satellite link), and its own state follows its own depth
    r = js("""const V=await import('./js/commsView.js'), M=await import('./js/commsModel.js'); Object.assign(s,{docked:false,at:null,depth:100,targetDepth:100,speed:0}); M.ant('buoy').ext=0; M.ant('buoy').on=false; M.ant('mast').ext=100; const down=V.antStatus('buoy')[0]; const vhfDown=V.carriedOpen('buoy','VHF');
      M.ant('buoy').ext=200; const up=V.antStatus('buoy')[0]; return {c:V.CARRIES.buoy, down, vhfDown, up}""")
    check("B-104: the comm buoy lists VHF and UHF", r["c"] == ["VHF", "UHF"], r)
    check("B-104: stowed it is inoperative (the mast up does not count), floated it is operative", r["down"] == "INOPERATIVE" and r["vhfDown"] is False and r["up"] == "OPERATIVE", r)

    # B-106: "take us home" keeps the ordered depth; she comes up when the dock's channel begins
    SEA = "Object.assign(s,{docked:false,at:null,wpt:null,fixes:[],route:[],cruise:false,hug:false,speed:5,throttle:0.4,depth:200,targetDepth:200,surfaceAtChannel:false,lat:sim.dockPoi().lat-4,lon:sim.dockPoi().lon+3});"
    r = js(SEA + "const C=await import('./js/stations/crew.js'); const t=C.runOrder(\"Let's go home\",'executiveOfficer'); sim.step(1); sim.step(1); return {d:s.targetDepth, wpt:!!s.wpt}")
    check("B-106: take us home at 200 m keeps 200 m and sets a course", r["d"] == 200 and r["wpt"], r)
    r = js("s.route.splice(0, s.route.findIndex((q)=>q.ch)); const ch=!!(s.route[0]&&s.route[0].ch); sim.step(1); return {ch, d:s.targetDepth}")
    check("B-106: at the start of the channel she is ordered to the surface", r["ch"] and r["d"] == 0, r)
    r = js("s.targetDepth=30; sim.step(1); return s.targetDepth")
    check("B-106: only once (the Captain's later order stands)", r == 30, r)
    r = js(SEA + "const C=await import('./js/stations/crew.js'); const t=C.runOrder(\"Let's take her to sea\",'executiveOfficer'); return {d:s.targetDepth}")
    check("B-106: take her to sea far from any port keeps the depth", r["d"] == 200, r)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
