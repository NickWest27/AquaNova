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
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=await import('./js/traffic.js');const S=await import('./js/sonar.js');const g=(await import('./js/persist.js')).gameState;const D=await import('./js/defense.js');const sf=(await import('./js/seafloor.js')).seafloor;" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    pg.wait_for_function("(async()=>{const sf=(await import('./js/seafloor.js')).seafloor; return sf.ready})()", timeout=30000)
    r = js("""g.updateProperty('world.seed', 4242); T.traffic.cells.clear(); T.traffic.ferries=null; T.traffic.cfg.density.open=3; const kinds=Object.entries(T.traffic.cfg.kinds).filter(([k,v])=>v.depth); const seen={}, bad=[];
      for (let k=0;k<500;k++){ sim.s.lat=39.8+(k%25)*0.4; sim.s.lon=-58.0-Math.floor(k/25)*0.7; T.traffic.candKey=''; T.step();
        for (const v of T.traffic.cand) if (v.depth>0 && !v.falseContact) { seen[v.kind]=(seen[v.kind]||0)+1;
          for (const q of (v.route?[.2,.5,.8]:[0,.5,1])) { const d=sf.depthAt(v.A.lat+(v.B.lat-v.A.lat)*q, v.A.lon+(v.B.lon-v.A.lon)*q); const top=v.route?v.cruise:v.hi; if (d==null||d<top+25||top>v.cap||v.cap>T.traffic.cfg.kinds[v.kind].max_depth) bad.push([v.id,top,d]); }
          if (v.ais) bad.push(['ais',v.id]); } }
      return {defined:kinds.length, seen, bad:bad.slice(0,5), nbad:bad.length}""")
    check("nine submarine kinds are defined (eight faction subs and the colony ferry)", r["defined"] == 9, str(r))
    check("submarines are made in the world, and several kinds appear", len(r["seen"]) >= 4, str(r["seen"]))
    check("every submarine has water under it along its whole leg, and no AIS", r["nbad"] == 0, str(r))
    r = js("""let v=null; for (let k=0;k<500&&!v;k++){ sim.s.lat=39.8+(k%25)*0.4; sim.s.lon=-58.0-Math.floor(k/25)*0.7; T.traffic.candKey=''; T.step(); v=T.traffic.cand.find(x=>x.depth>15); }
      if(!v) return {none:true}; const quiet=v.quiet; const p=T.posAt(v, sim.s.clock);
      const ctr={ref:v,kind:'ship',range:12,pos:{lat:p.lat,lon:p.lon,err:0.1},bearing:0,desig:'S1'};
      return {depth:v.depth, quiet, why:D.whyTrack(ctr,'lrc'), whyC:D.whyTrack(ctr,'ctr'), hail:T.hailContacts().some(c=>c.vessel===v), reach:[D.LRC_REACH_SURFACE_NM,D.LRC_REACH_DEEP_NM]}""")
    check("a submarine is quiet, cannot be hailed, and is in long range reach (deep: 75 nm)", not r.get("none") and r["quiet"] < 1 and not r["hail"] and r["why"] == "" and r["whyC"] == "" and 74 < r["reach"][1] < 76, str(r))
    r = js("""g.updateProperty('world.seed', 4242); T.traffic.ferries=null; T.traffic.cfg.density.open=6; T.traffic.cells.clear(); const seen=[]; const sites=sim.s.pois.filter(p=>p.type==='dock'&&(p.kind==='colony'||p.kind==='mine'));
      for (const st of sites) for (let k=0;k<12;k++){ sim.s.lat=st.lat+(k%4-1.5)*0.3; sim.s.lon=st.lon+(Math.floor(k/4)-1)*0.4; T.traffic.candKey=''; T.step(); for (const v of T.allVessels()) if (v.sub && !seen.includes(v)) seen.push(v); }
      let moves=0, fast=0, ferries=0, ferrySurf=0, ferryOk=0, n=0, maxAbove=0; const docks=sim.s.pois.filter(p=>p.type==='dock');
      for (const v of seen) { let prev=T.subDepth(v,0), ch=0; for (let t=60;t<=7200*3;t+=60){ const d=T.subDepth(v,t); ch=Math.max(ch,Math.abs(d-prev)); prev=d; if (d>v.cap+1) maxAbove++; }
        if (ch>1) moves++; if (ch/60 > v.dive*1.35+0.05) fast++; n++;
        if (v.route) { ferries++; const near=(pt)=>docks.some(p=>Math.hypot((p.lat-pt.lat)*60,(p.lon-pt.lon)*50)<0.5); if (near(v.A)&&near(v.B)) ferryOk++; const per=2*v.L/v.kt*3600, tA=(2-v.phase)*v.L/v.kt*3600+per, tB=(1-v.phase)*v.L/v.kt*3600+per, tM=tA+per/4; if (Math.abs(T.subDepth(v,tA)-v.dA)<1 && Math.abs(T.subDepth(v,tB)-v.dB)<1 && T.subDepth(v,tM)>Math.max(v.dA,v.dB)+20) ferrySurf++; } }
      return {n, moves, fast, ferries, ferryOk, ferrySurf, maxAbove}""")
    check("submarines change depth, within their dive rate and their hull limit", r["n"] > 10 and r["moves"] >= r["n"] * 0.8 and r["fast"] == 0 and r["maxAbove"] == 0, str(r))
    check("colony ferries sail between two docks, at each dock's depth, and dive to cruise depth between", r["ferries"] >= 1 and r["ferryOk"] == r["ferries"] and r["ferrySurf"] >= 1, str(r))
    r = js("""const k=T.traffic.cfg.kinds; return {harbour:k.harbour.max_depth, freight:k.freight.max_depth, dsv:k.dsv.max_depth, crush:11000, slowT:T.maneuver({kt:2,turn:5}), fastT:T.maneuver({kt:18,turn:5}), kinds:Object.keys(k).filter(x=>k[x].depth).map(x=>[x,k[x].max_depth,k[x].dive_mps,k[x].turn,k[x].quiet])}""")
    check("harbour subs stay shallow, cargo subs are not deep, DSVs are deep but far above the Aqua Nova", r["harbour"] <= 150 and r["freight"] <= 500 and r["dsv"] >= 2000 and r["dsv"] < 6000, str(r))
    check("manoeuvrability falls with speed", r["slowT"] > r["fastT"], str(r))
    r = js("""const mk=(ident,sub,depth)=>({ref:{sub,depth,kind:'trawler',id:'x'},kind:'ship',ident,dclass:ident?(sub?'sub':'surface'):'unknown'});
      return {surf:S.depthText(mk(true,false,0)), sub:S.depthText(mk(true,true,342)), unk:S.depthText(mk(false,true,342)), unkSurf:S.depthText(mk(false,false,0)), errs:S.DEPTH_ERR}""")
    check("depth text: surface, sub to 10 m, and the same 'unknown' for an unclassified sub and ship", r["surf"] == "SURFACE" and r["sub"] == "~340 M" and r["unk"] == "UNKNOWN" and r["unk"] == r["unkSurf"], str(r))
    check("depth error: 0 known, 30 sub, 300 unknown", r["errs"] == {"surface": 0, "seabed": 0, "sub": 30, "unknown": 300}, str(r))
    check("no page errors", not errs, str(errs))
    b.close()
server.shutdown()
print("\n%d FAILED: %s" % (len(fails), fails) if fails else "\nAll checks passed.")
sys.exit(1 if fails else 0)
