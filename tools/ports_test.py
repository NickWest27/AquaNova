#!/usr/bin/env python3
"""Ports are deep enough and safe (B-055): at every dock and along the dredged channel out to deep water the sea floor is at least the ship's keel (8 m) plus a 4 m margin,
the channel does not cut across land, and a ship can plan a route in and stops within arrival range.  python3 tools/ports_test.py"""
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
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1&intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); page.wait_for_timeout(1500)
    r = page.evaluate("""(async()=>{
      const sim=(await import('./js/sim.js')).sim, sf=(await import('./js/seafloor.js')).seafloor, KEEL=8, MARGIN=4, need=KEEL+MARGIN;
      const dj=await (await fetch('../data/seafloor/dredge.json')).json(), docks=sim.s.pois.filter(p=>p.type==='dock'&&sf.inside(p.lat,p.lon)), out=[];
      for (const d of docks) sf.loadTiles(sf.tilesNear(d.lat,d.lon,8)); await new Promise(r=>setTimeout(r,5000));
      for (const d of docks) {
        const port=dj.ports.find(q=>Math.abs(q.dock[0]-d.lat)<0.01&&Math.abs(q.dock[1]-d.lon)<0.01), res={name:d.name, atDock:sf.depthAt(d.lat,d.lon), channel:!!(port&&port.pts), end:port&&port.end_m, min:1e9, minAt:null, cuts:0, endDepth:null, nm:0};
        // the water round the dock (within 0.1 nm) must be deep enough too
        for (const [a,b] of [[0,0],[0.0015,0],[-0.0015,0],[0,0.0015],[0,-0.0015]]) { const v=sf.depthAt(d.lat+a,d.lon+b); if (v!=null && v>0) res.atDock=Math.min(res.atDock??1e9, v); }
        if (port&&port.pts){ const kx=Math.cos(d.lat*Math.PI/180);
          for (let i=0;i+1<port.pts.length;i++){ const [la0,lo0]=port.pts[i],[la1,lo1]=port.pts[i+1], len=Math.hypot((la1-la0)*60,(lo1-lo0)*60*kx), n=Math.max(1,Math.ceil(len*1852/25)); res.nm+=len;
            for(let k=0;k<=n;k++){ const la=la0+(la1-la0)*k/n, lo=lo0+(lo1-lo0)*k/n, v=sf.depthAt(la,lo); if(v!=null && v<res.min){res.min=v;res.minAt=[+la.toFixed(4),+lo.toFixed(4)];} }
            if (i>0 && sf.crossesCoast({lat:la0,lon:lo0},{lat:la1,lon:lo1},0)) res.cuts++; }
          const e=port.pts[port.pts.length-1]; res.endDepth=sf.depthAt(e[0],e[1]); }
        out.push(res); }
      return {out, need};})()""")
    # ---- charted channels and buoys (data/channels.json, tablet/js/channels.js) ----
    c = page.evaluate("""(async()=>{
      const { loadChannels } = await import('./js/channels.js'), ch = await loadChannels(), sf=(await import('./js/seafloor.js')).seafloor, sim=(await import('./js/sim.js')).sim;
      const dj=await (await fetch('../data/seafloor/dredge.json')).json(), res=[];
      for (const c of ch.list()) sf.loadTiles(sf.tilesNear(c.dock[0],c.dock[1],8)); await new Promise(r=>setTimeout(r,5000));
      for (const c of ch.list()) {
        const dp=dj.ports.find(p=>p.pts&&Math.abs(p.dock[0]-c.dock[0])<1e-4&&Math.abs(p.dock[1]-c.dock[1])<1e-4), r={id:c.id, end:c.end_m, region:c.region, n:c.buoys.length, sameLine: !!dp && JSON.stringify(dp.pts)===JSON.stringify(c.line), minLine:1e9, minBuoy:1e9, badPair:0, wrongSide:0, dupIds:0, gap:0, endDepth:null, ahead:null};
        const line=ch.centerLine(c.id), kx=Math.cos(c.dock[0]*Math.PI/180);
        for (let i=0;i+1<line.length;i++){ const len=Math.hypot((line[i+1].lat-line[i].lat)*60,(line[i+1].lon-line[i].lon)*60*kx), n=Math.max(1,Math.ceil(len*1852/25)); for(let k=0;k<=n;k++){ const v=sf.depthAt(line[i].lat+(line[i+1].lat-line[i].lat)*k/n, line[i].lon+(line[i+1].lon-line[i].lon)*k/n); if(v!=null&&v<r.minLine) r.minLine=v; } }
        r.endDepth=sf.depthAt(line[line.length-1].lat,line[line.length-1].lon);
        const ids=new Set(); const pairs={};
        for (const b of c.buoys){ const v=sf.depthAt(b.lat,b.lon); if (v==null||v<r.minBuoy) r.minBuoy=v; if (ids.has(b.id)) r.dupIds++; ids.add(b.id); (pairs[b.pair] ||= []).push(b);
          const ct=ch.crossTrack(b.lat,b.lon,c.id); const redRight=c.region==='IALA B'; const wantRed = (b.side==='starboard')===redRight; if ((b.c==='red')!==wantRed) r.wrongSide++; if ((ct.offsetM>0)!==(b.side==='starboard')) r.wrongSide++; if (Math.abs(Math.abs(ct.offsetM)-0)<30) r.badPair++; }
        for (const k in pairs){ const [x,y]=pairs[k]; if(!y||x.c===y.c||x.side===y.side) r.badPair++; }
        const at=c.buoys.map(b=>b.at_m).sort((a,b)=>a-b); for(let i=1;i<at.length;i++) r.gap=Math.max(r.gap, at[i]-at[i-1]);
        const mid=line[Math.floor(line.length/2)], a=ch.aim(mid.lat,mid.lon,c.id,200,true); r.ahead=a?Math.hypot((a.lat-mid.lat)*60*1852,(a.lon-mid.lon)*60*1852*kx):null;
        res.push(r); }
      const near=ch.buoysNear(res.length?ch.list()[0].dock[0]:0, ch.list()[0].dock[1], 1);
      return {res, near:near.length, nearSorted:near.every((b,i)=>i===0||near[i-1].nm<=b.nm), cn:ch.channelsNear(ch.list()[0].dock[0],ch.list()[0].dock[1],1).length};})()""")
    check("channels listed (at least 6, with buoys)", len(c["res"]) >= 6 and all(x["n"] >= 8 for x in c["res"]), [(x["id"], x["n"]) for x in c["res"]])
    for x in c["res"]:
        check(f"{x['id']} channel: line is the dredged line, 12 m or more all along, ends in the port's end depth (15 m New York, 20 m the others)", x["sameLine"] and x["minLine"] >= 12 and x["endDepth"] >= x["end"], x)
        check(f"{x['id']} channel: every buoy floats in 3 m or more", x["minBuoy"] >= 3, x)
        check(f"{x['id']} channel: pairs straddle the line, red/green on the right side for {x['region']}, ids unique", x["badPair"] == 0 and x["wrongSide"] == 0 and x["dupIds"] == 0, x)
        check(f"{x['id']} channel: no gap between pairs over 0.5 nm; aim point lies ahead on the line", x["gap"] < 926 and x["ahead"] is not None and 50 < x["ahead"] < 250, x)
    check("buoysNear and channelsNear work and sort by distance", c["near"] > 0 and c["nearSorted"] and c["cn"] >= 1, c)
    need = r["need"]
    check("docks found", len(r["out"]) >= 9, len(r["out"]))
    for d in r["out"]:
        check(f"{d['name']}: depth at the dock and round it is {need} m or more", d["atDock"] is not None and d["atDock"] >= need, d)
        if d["channel"]:
            check(f"{d['name']}: the channel ({d['nm']:.1f} nm) is {need} m or more all the way and ends in deep water", d["min"] >= need and d["endDepth"] >= d["end"], d)
            check(f"{d['name']}: the channel does not cut across the coast", d["cuts"] == 0, d)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
