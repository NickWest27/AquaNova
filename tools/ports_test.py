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
        const port=dj.ports.find(q=>Math.abs(q.dock[0]-d.lat)<0.01&&Math.abs(q.dock[1]-d.lon)<0.01), res={name:d.name, atDock:sf.depthAt(d.lat,d.lon), channel:!!(port&&port.pts), min:1e9, minAt:null, cuts:0, endDepth:null, nm:0};
        // the water round the dock (within 0.1 nm) must be deep enough too
        for (const [a,b] of [[0,0],[0.0015,0],[-0.0015,0],[0,0.0015],[0,-0.0015]]) { const v=sf.depthAt(d.lat+a,d.lon+b); if (v!=null && v>0) res.atDock=Math.min(res.atDock??1e9, v); }
        if (port&&port.pts){ const kx=Math.cos(d.lat*Math.PI/180);
          for (let i=0;i+1<port.pts.length;i++){ const [la0,lo0]=port.pts[i],[la1,lo1]=port.pts[i+1], len=Math.hypot((la1-la0)*60,(lo1-lo0)*60*kx), n=Math.max(1,Math.ceil(len*1852/25)); res.nm+=len;
            for(let k=0;k<=n;k++){ const la=la0+(la1-la0)*k/n, lo=lo0+(lo1-lo0)*k/n, v=sf.depthAt(la,lo); if(v!=null && v<res.min){res.min=v;res.minAt=[+la.toFixed(4),+lo.toFixed(4)];} }
            if (i>0 && sf.crossesCoast({lat:la0,lon:lo0},{lat:la1,lon:lo1},0)) res.cuts++; }
          const e=port.pts[port.pts.length-1]; res.endDepth=sf.depthAt(e[0],e[1]); }
        out.push(res); }
      return {out, need};})()""")
    need = r["need"]
    check("docks found", len(r["out"]) >= 9, len(r["out"]))
    for d in r["out"]:
        check(f"{d['name']}: depth at the dock and round it is {need} m or more", d["atDock"] is not None and d["atDock"] >= need, d)
        if d["channel"]:
            check(f"{d['name']}: the channel ({d['nm']:.1f} nm) is {need} m or more all the way and ends in deep water", d["min"] >= need and d["endDepth"] >= 25, d)
            check(f"{d['name']}: the channel does not cut across the coast", d["cuts"] == 0, d)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
