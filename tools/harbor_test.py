#!/usr/bin/env python3
"""Harbour rule: near any dock 3 m of water is passable, the coast line is not checked, arrival is wider; a ship reaches and docks at every port.  python3 tools/harbor_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
server, site = smoke.start_server()
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const sf=(await import('./js/seafloor.js')).seafloor;" + code + "})()")
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1&intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
    page.tap("#board-btn"); page.wait_for_timeout(1500)
    if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
    docks = js("return sim.s.pois.filter(p=>p.type==='dock').map(p=>({id:p.id,name:p.name,lat:p.lat,lon:p.lon}))")
    check("docks listed", len(docks) >= 8, len(docks))
    docks = [d for d in docks if js(f"return sf.inside({d['lat']},{d['lon']})")]
    for d in docks:
        r = js(f"""const d=sim.s.pois.find(p=>p.id==={d['id']!r});
          if (sf.tilesNear) sf.loadTiles(sf.tilesNear(d.lat,d.lon,5));
          const inH = sim.harborAt({{lat:d.lat,lon:d.lon}}) === d, out = sim.harborAt({{lat:d.lat+2.5/60,lon:d.lon}}) === null && sim.harborAt({{lat:d.lat+0.05,lon:d.lon}}) === null;
          // a start point 3 to 6 nm out in water the ship can pass
          let start=null; for (let k=0;k<24 && !start;k++) for (let nm=3; nm<=9 && !start; nm+=0.5) {{ const b=(90+k*15)%360, r=b*Math.PI/180, la=d.lat+nm*Math.cos(r)/60, lo=d.lon+nm*Math.sin(r)/(60*Math.cos(d.lat*Math.PI/180)); if (sim.shipPassable(la,lo) && (sf.depthAt(la,lo)||0)>15 && [[.01,0],[-.01,0],[0,.01],[0,-.01]].every(([a,c])=>(sf.depthAt(la+a,lo+c)||0)>12) && sim.harborAt({{lat:la,lon:lo}})===null) start={{lat:la,lon:lo}}; }}
          if (!start) return {{inH, out, start:null}};
          const leg = sim.legsFor([d], start); const last = leg.ok ? leg.route[leg.route.length-1] : null;
          const nm = last ? Math.hypot((last.lat-d.lat)*60,(last.lon-d.lon)*60*Math.cos(d.lat*Math.PI/180)) : null;
          return {{inH, out, start, ok: leg.ok, nm, legs: leg.ok ? leg.route.length : 0}};""")
        nm = r.get("nm")
        check(f"{d['name']}: inside its harbour, 2.5 nm out is not", r["inH"] and r["out"], r)
        check(f"{d['name']}: open-water start found", r.get("start") is not None, r)
        if r.get("start"): check(f"{d['name']}: a route is planned and ends within 0.5 nm of the dock", r.get("ok") and nm is not None and nm < 0.5, r)
        if r.get("start") and any(w in d["name"] for w in ("Woods Hole", "Boston", "New York", "Newport", "Bermuda", "Horta", "Ponta Delgada", "Funchal")):
            # sail it: the ship starts 3 to 9 nm out at 6 kt, stays on the surface, plots to the dock and steps the sim until she arrives
            sail = js(f"""const d=sim.s.pois.find(p=>p.id==={d['id']!r}), s=sim.s, st={r['start']!r}; let hits=[]; const off=sim.on((t,x)=>{{ if(t==='bump' && x.kind!=='ao-near') hits.push(x.kind); }});
              Object.assign(s,{{lat:st.lat,lon:st.lon,docked:false,at:null,wpt:null,rov:null,auras:[],cruise:false,speed:6,throttle:0.5,depth:0,targetDepth:0,heading:0,targetHeading:0,battery:100,fixes:[],route:[]}});
              sf.loadTiles(sf.tilesNear(d.lat,d.lon,10)); await new Promise(r=>setTimeout(r,2500));
              sim.setWpt(d); let arrived=false, n=0; for(; n<60000 && !arrived; n++){{ sim.step(1); if(!s.wpt && n>5) arrived=true; }}
              off(); const nm=Math.hypot((s.lat-d.lat)*60,(s.lon-d.lon)*60*Math.cos(d.lat*Math.PI/180));
              return {{arrived, nm, at: s.at&&s.at.name, hits, n}};""")
            check(f"{d['name']}: she sails in, stops by the dock and is 'at' it, no bumps", sail["arrived"] and sail["nm"] < 0.5 and sail["at"] == d["name"] and not sail["hits"], sail)
    # B-055: undocking is safe from every port: the hull stays the same, at rest and under way, whatever the water depth at the berth
    for d in docks:
        u = js(f"""const d=sim.s.pois.find(p=>p.id==={d['id']!r}), s=sim.s; sf.loadTiles(sf.tilesNear(d.lat,d.lon,5)); await new Promise(r=>setTimeout(r,2500));
          Object.assign(s,{{lat:d.lat,lon:d.lon,docked:true,at:d,wpt:null,auras:[],cruise:false,speed:0,throttle:0,depth:0,targetDepth:0,damage:0}}); let hits=[]; const off=sim.on((t,x)=>{{ if(t==='bump' && x.kind!=='ao-near') hits.push(x.kind); }});
          sim.step(1); s.docked=false; for(let i=0;i<200;i++) sim.step(1); const rest=s.damage;
          s.speed=3; s.throttle=0.3; for(let i=0;i<200;i++) sim.step(1); off();
          return {{rest, dmg:s.damage, hits, floor:sim.floorAt(d.lat,d.lon)}};""")
        check(f"{d['name']}: undocking leaves the hull as it was (floor {u['floor']})", u["rest"] == 0 and u["dmg"] == 0 and "bottom" not in u["hits"], u)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
