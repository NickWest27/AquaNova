#!/usr/bin/env python3
"""The buoyed channels (owner, 2026-12-14): LNAV out of Woods Hole follows the channel centre line (cross-track under 0.07 nm, the width is 0.086 nm) and the ship never leaves the dredged water (15 m floor, at least 12 m);
a route that ends at a dock comes in along the centre line; the buoys are red and green either side of it.   python3 tools/channel_route_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
def main():
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        pg.wait_for_function("(async()=>{const S=await import('./js/seafloor.js'); const C=await import('./js/channelNav.js'); return S.seafloor.ready && C.channelsReady();})()", timeout=30000)
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const C=await import('./js/channelNav.js'); const S=(await import('./js/seafloor.js')).seafloor; " + code + "})()")
        n = js("return C.allChannels().length")
        check("channels are charted for the docks", n >= 5, n)
        ch = js("const c=C.allChannels().find(c=>/Woods Hole/.test(c.port)); return {id:c.id, buoys:c.buoys.length, red:c.buoys.filter(b=>b.side==='red').length, green:c.buoys.filter(b=>b.side==='green').length, n:c.pts.length, sea:c.seaEnd}")
        check("Woods Hole has a centre line and red and green buoys in equal numbers (Mapping's data)", ch["buoys"] >= 6 and ch["red"] == ch["green"], ch)
        side = js("const c=C.allChannels().find(c=>/Woods Hole/.test(c.port)); const r=c.buoys.find(b=>b.side==='red'), g=c.buoys.find(b=>b.side==='green'); const near=(p)=>C.crossTrackNm(c,p); return {r:near(r), g:near(g), w:c.widthNm}")
        check("the buoys are half a channel width either side of the centre line", abs(side["r"] - side["w"] / 2) < 0.01 and abs(side["g"] - side["w"] / 2) < 0.01, side)
        for pid in js("return C.allChannels().map(c=>c.id)"):   # every port that has a channel
            # out of the dock to a place at sea: the route starts with the centre line and the ship stays on it
            r = js(f"""const c=C.allChannels().find(c=>c.id==='{pid}'); const s=sim.s;
              Object.assign(s,{{lat:c.dock.lat, lon:c.dock.lon, docked:false, at:null, heading:200, targetHeading:200, speed:0, throttle:0, depth:0, targetDepth:0, sonar:false}});
              const dest={{id:'t1', type:'waypoint', name:'OUT', lat:c.seaEnd.lat+0.02, lon:c.seaEnd.lon+0.02}}; s.fixes=[dest]; const pr=sim.plotRoute(); if(!pr.ok) return {{plot:pr}};
              s.speedFree=true; s.throttle=0.5; const first=s.route.slice(0,3).map(q=>!!q.ch); let maxX=0, minD=1e9, steps=0, offSteps=0;
              for(let i=0;i<10000 && s.wpt;i++){{ sim.step(0.5); steps++; const x=C.crossTrackNm(c,s); const inCh=C.channelAt(s,0.3); if(inCh && inCh.channel===c && C.crossTrackNm(c,s)<0.3 && (s.route[0]&&s.route[0].ch)) {{ maxX=Math.max(maxX,x); const d=S.depthAt(s.lat,s.lon); if(d!=null) minD=Math.min(minD,d); }} }}
              return {{first, maxX, minD, steps, left: s.route.length, wpt: !!s.wpt}}""")
            check(f"{pid}: the route out starts on the centre line", r.get("first") == [True, True, True], r)
            check(f"{pid}: the ship follows the centre line (cross-track under 0.05 nm)", r.get("maxX", 9) < 0.05 and r.get("steps", 0) > 200, r)
            check(f"{pid}: the ship never leaves the dredged water (at least 12 m of water all along the channel)", r.get("minD", 0) >= 12, r)
            # a route that ends at the dock comes in along the centre line
            r2 = js(f"""const c=C.allChannels().find(c=>c.id==='{pid}'); const s=sim.s; const dock={{id:'d1', type:'port', name:'DOCK', lat:c.dock.lat, lon:c.dock.lon}};
              let pt=null; for(const R of [0.012,0.02,0.03,0.045]) for(let a=0;a<360&&!pt;a+=15){{ const la=c.seaEnd.lat+R*Math.cos(a*Math.PI/180), lo=c.seaEnd.lon+R*Math.sin(a*Math.PI/180)/Math.cos(c.seaEnd.lat*Math.PI/180), d=S.depthAt(la,lo); if(d!=null && d>=15 && !C.channelAt({{lat:la,lon:lo}},0.25)) pt={{lat:la,lon:lo}}; }} if(!pt) return {{ok:false, why:'no water point'}}; Object.assign(s,{{lat:pt.lat, lon:pt.lon, docked:false, at:null}}); const lr=sim.legsFor([dock], s); if(!lr.ok) return {{ok:false, why:lr.why, from:{{lat:s.lat,lon:s.lon}}, depthFrom:S.depthAt(s.lat,s.lon), sea:c.seaEnd, depthSea:S.depthAt(c.seaEnd.lat,c.seaEnd.lon)}}; const rt=lr.route; return {{ok:lr.ok, n:rt.length, inCh: rt.filter(q=>q.ch).length, last:{{lat:rt[rt.length-1].lat, lon:rt[rt.length-1].lon, fix: rt[rt.length-1].fix}}, dock:c.dock}}""")
            check(f"{pid}: a route that ends at the dock ends along the centre line, into the dock", r2["ok"] and r2["inCh"] >= 5 and abs(r2["last"]["lat"] - r2["dock"]["lat"]) < 1e-4 and r2["last"]["fix"] == "d1", r2)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
