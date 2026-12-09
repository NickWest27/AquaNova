#!/usr/bin/env python3
"""NAV land fill meets the coast line pixel for pixel (owner, 2026-12-09): the fill is made from the same segments the line is drawn from.  python3 tools/land_fill_test.py"""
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
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.wait_for_timeout(1000)
    r = pg.evaluate("""(async()=>{
      const F=await import('./js/pxNavFill.js'), {seafloor}=await import('./js/seafloor.js'); const was=seafloor.depthAt; seafloor.depthAt=(lat,lon)=>(lon*100>15&&lon*100<35&&lat*100>17&&lat*100<27?0:50);
      const box={x:5,y:7,w:40,h:30}, toLL=(x,y)=>({lat:y/100,lon:x/100});
      const ring=Int32Array.from([15,17,35,17, 35,17,35,27, 35,27,15,27, 15,27,15,17]);   // a closed island, drawn as segments (screen art pixels)
      const out={}; for (const S of [1,3]) {
        const M=F.landMask(box,toLL,()=>ring,S), W=M.W, st=M.st, at=(x,y)=>st[Math.floor((y-box.y+0.5)*S)*W+Math.floor((x-box.x+0.5)*S)];
        out['in'+S]=at(25,22)!==2; out['wall'+S]=at(15,22)!==2 && at(25,17)!==2; out['out'+S]=at(10,22)===2 && at(25,12)===2 && at(40,32)===2; out['edge'+S]=at(14,22)===2 && at(36,22)===2; }
      const open=Int32Array.from([15,17,35,17, 35,17,35,27]); const M2=F.landMask(box,toLL,()=>open,1);
      out.openNoLand=M2.st.every((v)=>v!==0); const none=F.landMask(box,toLL,()=>new Int32Array(0),1); out.none=none===null;
      seafloor.depthAt=was; return out})()""")
    check("inside the coast ring is land, at pixel size and at the HD size", r["in1"] and r["in3"], r)
    check("the wall pixels are land (the fill reaches the line)", r["wall1"] and r["wall3"], r)
    check("open water outside is sea, right up to the line", r["out1"] and r["out3"] and r["edge1"] and r["edge3"], r)
    check("a coast line that does not close fills nothing", r["openNoLand"], r)
    check("no coast in view: no mask (the grid decides)", r["none"], r)
    check("no page errors", not errs, str(errs))
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
