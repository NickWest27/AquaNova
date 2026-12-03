#!/usr/bin/env python3
"""Sub-surface contacts (owner, 2026-12-03): unarmed submarines for every faction. python3 tools/sub_test.py"""
import os, sys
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
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=await import('./js/traffic.js');const S=await import('./js/sonar.js');const D=await import('./js/defense.js');const sf=(await import('./js/seafloor.js')).seafloor;" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    pg.wait_for_function("(async()=>{const sf=(await import('./js/seafloor.js')).seafloor; return sf.ready})()", timeout=30000)
    r = js("""const kinds=Object.entries(T.traffic.cfg.kinds).filter(([k,v])=>v.depth); const seen={}, bad=[];
      for (let k=0;k<500;k++){ sim.s.lat=39.8+(k%25)*0.4; sim.s.lon=-58.0-Math.floor(k/25)*0.7; T.traffic.candKey=''; T.step();
        for (const v of T.traffic.cand) if (v.depth>0) { seen[v.kind]=(seen[v.kind]||0)+1;
          for (const q of [0,.5,1]) { const d=sf.depthAt(v.A.lat+(v.B.lat-v.A.lat)*q, v.A.lon+(v.B.lon-v.A.lon)*q); if (d==null||d<v.depth+25) bad.push([v.id,v.depth,d]); }
          if (v.ais) bad.push(['ais',v.id]); } }
      return {defined:kinds.length, seen, bad:bad.slice(0,5), nbad:bad.length}""")
    check("eight submarine kinds are defined, one per faction group", r["defined"] == 8, str(r))
    check("submarines are made in the world, and several kinds appear", len(r["seen"]) >= 4, str(r["seen"]))
    check("every submarine has water under it along its whole leg, and no AIS", r["nbad"] == 0, str(r))
    r = js("""let v=null; for (let k=0;k<500&&!v;k++){ sim.s.lat=39.8+(k%25)*0.4; sim.s.lon=-58.0-Math.floor(k/25)*0.7; T.traffic.candKey=''; T.step(); v=T.traffic.cand.find(x=>x.depth>15); }
      if(!v) return {none:true}; const quiet=v.quiet; const p=T.posAt(v, sim.s.clock);
      const ctr={ref:v,kind:'ship',range:12,pos:{lat:p.lat,lon:p.lon,err:0.1},bearing:0,desig:'S1'};
      return {depth:v.depth, quiet, why:D.whyTrack(ctr,'lrc'), whyC:D.whyTrack(ctr,'ctr'), hail:T.hailContacts().some(c=>c.vessel===v), reach:[D.LRC_REACH_SURFACE_NM,D.LRC_REACH_DEEP_NM]}""")
    check("a submarine is quiet, cannot be hailed, and is in long range reach (deep: 75 nm)", not r.get("none") and r["quiet"] < 1 and not r["hail"] and r["why"] == "" and r["whyC"] == "" and 74 < r["reach"][1] < 76, str(r))
    check("no page errors", not errs, str(errs))
    b.close()
server.shutdown()
print("\n%d FAILED: %s" % (len(fails), fails) if fails else "\nAll checks passed.")
sys.exit(1 if fails else 0)
