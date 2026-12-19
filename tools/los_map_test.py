#!/usr/bin/env python3
"""Line-of-sight mapping (B-069, owner 2026-12-19): land blocks mapping of the contours behind it; synthetic vision keeps a continuous floor.  python3 tools/los_map_test.py"""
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
    js = lambda code: page.evaluate("(async()=>{const sf=(await import('./js/seafloor.js')).seafloor;" + code + "})()")
    # 1. a ship in Vineyard Sound maps 8 nm: cells behind a coast are not charted (but were in range), cells in the clear are
    r = js("""sf.clearChart(); const lat=41.47, lon=-70.66, nm=8; sf.mark('t', lat, lon, nm); const R=sf.reach(lat,lon,nm), kx=Math.cos(lat*Math.PI/180); let shadow=0, clear=0, behind=[], front=[];
      for (let b=0;b<360;b+=5){ const rr=R[b]; if (!isFinite(rr)) continue; for (const [d,list] of [[rr+1.2,behind],[Math.max(0.5,rr-0.6),front]]) { if (d>nm-0.8 || d<0.4) continue; const la=lat+d*Math.cos(b*Math.PI/180)/60, lo=lon+d*Math.sin(b*Math.PI/180)/(60*kx); const dep=sf.depthAt(la,lo); if (dep==null) continue; list.push({b, d, la, lo, charted:sf.isCharted(la,lo), seen:sf.isSeen(la,lo), water:dep>0}); } }
      const bw=behind.filter(x=>x.water), fw=front.filter(x=>x.water);
      return {rays:Array.from(R).filter(isFinite).length, behind:bw.length, behindCharted:bw.filter(x=>x.charted).length, behindSeen:bw.filter(x=>x.seen).length, front:fw.length, frontCharted:fw.filter(x=>x.charted).length, count:sf.chartedCount()};""")
    check("the coast stops some rays (there is land to hide behind)", r["rays"] >= 40, r)
    check("water cells behind a coast are not charted (nearly all; the cell's centre rule can differ by one)", r["behind"] >= 10 and r["behindCharted"] <= max(2, 0.15 * r["behind"]), r)
    check("cells in the clear in front of the coast are charted", r["front"] >= 10 and r["frontCharted"] >= 0.7 * r["front"], r)
    check("synthetic vision's seen cells include the shadows (within range, true terrain; no pits)", r["behindSeen"] == r["behind"], r)
    # 2. no coast: open sea charts the whole ring as before
    r = js("""sf.clearChart(); sf.mark('t', 40.0, -70.5, 4); const R=sf.reach(40.0,-70.5,4); const n=sf.chartedCount(); sf.clearChart(); return {n, finite:Array.from(R).filter(x=>x<4).length}""")
    check("open sea: no ray is blocked and the ring charts about 4 nm round (100 to 200 cells)", r["finite"] == 0 and 100 <= r["n"] <= 200, r)
    # 3. a ship at a pier is not blinded by her own harbour wall (crossings within 0.3 nm are ignored)
    r = js("""sf.clearChart(); const d=41.5223, o=-70.6709; sf.mark('t', d, o, 4); const R=sf.reach(d,o,4); const near=Array.from(R).filter(x=>x<0.3).length; const n=sf.chartedCount(); return {near, n, min:Math.min(...R)}""")
    check("at the Woods Hole pier no coast within 0.3 nm blocks her, and she charts something", r["near"] == 0 and r["n"] >= 5, r)
    # 4. saving: only the line-of-sight chart is saved; the range-only cells are this session's (isSeen after a reload falls back to the saved chart)
    r = js("""sf.clearChart(); sf.mark('t', 41.47, -70.66, 8); const s=sf.chartToString(), n=sf.chartedCount(); sf.setChart(s); return {n, n2:sf.chartedCount(), len:s.length, seenAfter:sf.isSeen(41.47,-70.66)}""")
    check("the saved chart round-trips and is the line-of-sight chart", r["n"] == r["n2"] and r["len"] > 0, r)
    # 5. cost: a mark at 8 nm in a coastal place is cheap
    r = js("""sf.clearChart(); const t=performance.now(); for (let i=0;i<10;i++) sf.mark('c'+i, 41.47+i*0.02, -70.66, 8); return (performance.now()-t)/10""")
    check("a mark at 8 nm at the coast takes under 40 ms", r < 40, r)
    # 6. the live ring for the NAV chart: visPoints stops at the coast
    r = js("""const pts=sf.visPoints(41.47,-70.66,8); let short=0; for (const p of pts){ const d=Math.hypot((p.lat-41.47)*60,(p.lon+70.66)*60*Math.cos(41.47*Math.PI/180)); if (d<7.9) short++; } return {n:pts.length, short}""")
    check("the live ring outline is cut short by the coast in places and full in others", r["n"] == 180 and 10 <= r["short"] < 180, r)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
