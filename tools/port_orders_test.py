#!/usr/bin/env python3
"""B-062: "Let's take her to sea" from a dock or near a port follows the buoyed channel out; "Let's go home" from open water goes to the sea end of the channel and in by it.  python3 tools/port_orders_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
server, site = smoke.start_server()
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1&intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); page.tap("#board-btn"); page.wait_for_timeout(1500)
    if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
    JS = """async (arg) => { const sim=(await import('./js/sim.js')).sim, sf=(await import('./js/seafloor.js')).seafloor, cn=await import('./js/channelNav.js'), crew=await import('./js/stations/crew.js'), s=sim.s;
      await cn.loadChannelNav(); const {kind, port, start, order} = arg, ch=cn.allChannels().find(c=>c.id===port), dock=s.pois.find(q=>q.type==='dock'&&Math.hypot((q.lat-ch.dock.lat)*60,(q.lon-ch.dock.lon)*60)<0.3);
      sf.loadTiles(sf.tilesNear(ch.dock.lat,ch.dock.lon,8)); await new Promise(r=>setTimeout(r,4500));
      const hits=[], arrivals=[]; const off=sim.on((t,x)=>{ if(t==='bump' && x.kind!=='ao-near') hits.push([x.kind, +s.lat.toFixed(4), +s.lon.toFixed(4)]); if(t==='arrived') arrivals.push({handback:x.handback, held:x.held, kt:+x.kt.toFixed(1)}); });
      let st = start==='dock' ? {lat:dock.lat, lon:dock.lon} : start;
      if (start==='open') { st=null; for (let k=0;k<24&&!st;k++) for (let d=3; d<=8&&!st; d+=0.5){ const b=((arg.brg0??180)+k*15)%360, r=b*Math.PI/180, la=ch.dock.lat+d*Math.cos(r)/60, lo=ch.dock.lon+d*Math.sin(r)/(60*Math.cos(ch.dock.lat*Math.PI/180)); if ((sf.depthAt(la,lo)||0)>=(arg.minD||20) && cn.crossTrackNm(ch,{lat:la,lon:lo})>=2.5 && [[.01,0],[-.01,0],[0,.01],[0,-.01]].every(([a,c])=>(sf.depthAt(la+a,lo+c)||0)>(arg.minD||20)-6)) st={lat:la,lon:lo}; } }
      Object.assign(s,{lat:st.lat,lon:st.lon,docked:false,at:null,wpt:null,fixes:[],route:[],plotted:false,speed:0,throttle:0,depth:0,targetDepth:0,heading:0,targetHeading:0,auras:[],battery:100,cruise:false,damage:0});
      const text = order ? crew.runOrder(order) : (sim.setWpt(dock), sim.setDepth(0), sim.setThrottle(0.5), 'route set'); const route=(s.route||[]).map(q=>({lat:q.lat,lon:q.lon,ch:!!q.ch}));
      const chs=await (await import('./js/channels.js')).loadChannels(), total=chs.channelOf(port)._cum.at(-1); let n=0, maxX=0, minD=1e9, inChan=0, passed=false, vmax=0, vsum=0, vn=0; const last=ch.pts[ch.pts.length-1];
      for(; n<90000 && s.wpt; n++){ sim.step(1); if(n>300 && s.speed>0.5){ vsum+=s.speed; vn++; vmax=Math.max(vmax,s.speed); } const r=cn.crossTrackNm(ch,s), nearDock=Math.hypot((s.lat-ch.dock.lat)*60,(s.lon-ch.dock.lon)*60*Math.cos(s.lat*Math.PI/180)); 
        if (!passed && Math.hypot((s.lat-last.lat)*60,(s.lon-last.lon)*60*Math.cos(s.lat*Math.PI/180))<0.1) passed=true;   // the sea buoy: the channel part of the trip is before it going out, after it coming in
        const inside = (kind==='sea' ? !passed : passed) && n>3 && r<1; if(inside){ inChan++; if(r>maxX) maxX=r; } const fl=sf.depthAt(s.lat,s.lon); if(fl!=null&&fl<minD) minD=fl; }
      off(); const nm=Math.hypot((s.lat-ch.dock.lat)*60,(s.lon-ch.dock.lon)*60*Math.cos(s.lat*Math.PI/180)), endAt=Math.hypot((s.lat-last.lat)*60,(s.lon-last.lon)*60*Math.cos(s.lat*Math.PI/180));
      return {kt: vn?vsum/vn:0, vmax, arrivals, thr:s.throttle, speedAfter:s.speed, st, tail:(s.route||[]).slice(-3).map(q=>[+q.lat.toFixed(4),+q.lon.toFixed(4)]), ending:[+s.lat.toFixed(4),+s.lon.toFixed(4)], seaEnd:[+last.lat.toFixed(4),+last.lon.toFixed(4)], text, routeLen:route.length, chPts:route.filter(q=>q.ch).length, arrived:!s.wpt, n, maxX, minD, nm, endAt, hits, at:s.at&&s.at.name, wptName:s.wpt&&s.wpt.name}; }"""
    # 1. at the dock (undocked): take her to sea follows the channel
    for port in ("woodshole", "boston", "newport", "newyork", "bermuda", "horta", "pontadelgada"):
        r = page.evaluate(JS, {"kind": "sea", "port": port, "start": "dock", "order": "Let's take her to sea"})
        check(f"{port}: take her to sea plots the channel ({r['chPts']} centre-line points) and steers through it", r["chPts"] >= 3 and r["maxX"] <= 0.25, r)
        check(f"{port}: LNAV hands back just past the sea buoy (the arrival says so), no bumps, never in under 8 m", r["arrived"] and 0.1 < r["endAt"] < 0.8 and not r["hits"] and r["minD"] >= 8 and any(a["handback"] for a in r["arrivals"]), r)
        check(f"{port}: she goes out at about 5 knots and keeps them at the hand-back", 4 <= r["kt"] <= 6 and r["vmax"] <= 6.2 and r["arrivals"] and r["arrivals"][-1]["held"] and 4 <= r["speedAfter"] <= 6, r)
    # plain Undock only leaves the dock: no route, no waypoint
    u = page.evaluate("""async()=>{ const sim=(await import('./js/sim.js')).sim, crew=await import('./js/stations/crew.js'), s=sim.s, d=sim.dockPoi(); Object.assign(s,{lat:d.lat,lon:d.lon,docked:true,at:d,wpt:null,fixes:[],route:[],speed:0,throttle:0,depth:0,targetDepth:0});
      const t=crew.runOrder('Undock'); await new Promise(r=>setTimeout(r,9000)); return {t, docked:s.docked, wpt:!!s.wpt, route:(s.route||[]).length, thr:s.throttle}; }""")
    check("plain Undock only leaves the dock (no route, no LNAV)", u["docked"] is False and not u["wpt"] and u["route"] == 0, u)
    # the owner's other wording
    a = page.evaluate("""async()=>{ const crew=await import('./js/stations/crew.js'); return ['Take us to sea','Take us out'].map(k=>!!crew.orderTables().ORDERS[k]) }""")
    check("'Take us to sea' and 'Take us out' are orders", a == [True, True], a)
    # 2. from open water: go home goes to the sea end and in by the channel (Woods Hole is the home dock)
    r = page.evaluate(JS, {"kind": "home", "port": "woodshole", "start": "open", "order": "Let's go home"})
    check("go home from open water: the route is the channel (centre-line points from its sea end in to the dock)", r["chPts"] >= 15 and r["routeLen"] >= r["chPts"], r)
    check("go home: she follows the channel in (within 0.25 nm of the line), arrives by the dock, no bumps, never in under 8 m", r["arrived"] and r["maxX"] <= 0.25 and r["nm"] < 0.5 and not r["hits"] and r["minD"] >= 8, r)
    # New York: the channel ends in the open Atlantic east of Sandy Hook, not in the bay to the west; coming home from the ocean she comes in by it
    ny = page.evaluate("""async()=>{ const cn=await import('./js/channelNav.js'), sf=(await import('./js/seafloor.js')).seafloor; await cn.loadChannelNav(); const c=cn.allChannels().find(x=>x.id==='newyork'); sf.loadTiles(sf.tilesNear(c.dock.lat,c.dock.lon,8)); await new Promise(r=>setTimeout(r,4500));
      const e=c.seaEnd, R=sf.reach(e.lat,e.lon,1.2); return {end:[+e.lat.toFixed(4),+e.lon.toFixed(4)], dock:[c.dock.lat,c.dock.lon], eastOfDock:e.lon>c.dock.lon, brg:(Math.atan2((e.lon-c.dock.lon)*Math.cos(e.lat*Math.PI/180), e.lat-c.dock.lat)*180/Math.PI+360)%360, depth:sf.depthAt(e.lat,e.lon), coastWithin1nm:Array.from(R).filter(x=>x<1).length, widthPts:c.pts.length}; }""")
    check("New York's channel runs out east into the open Atlantic (bearing 70 to 170, 15 m or more, no coast within 1 nm of its end)", ny["eastOfDock"] and 70 <= ny["brg"] <= 170 and ny["depth"] >= 15 and ny["coastWithin1nm"] == 0, ny)
    r = page.evaluate(JS, {"kind": "home", "port": "newyork", "start": "open", "minD": 14, "brg0": 45, "order": None})
    check("New York from the ocean: the route is the channel, she follows it in and arrives at the dock (no bumps, never under 8 m)", r["st"] is not None and r["chPts"] >= 10 and r["arrived"] and r["nm"] < 0.5 and not r["hits"] and r["minD"] >= 8 and r["maxX"] <= 0.25, r)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
