#!/usr/bin/env python3
"""B-105: with the mapping sonar off, the NAV chart draws no live ring and no new fine contours, and the ship charts nothing, on new water.  python3 tools/mapping_off_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = smoke.start_server()
with sync_playwright() as p:
    b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const s=sim.s; const sf=(await import('./js/seafloor.js')).seafloor;" + code + "})()")
    pg.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("Object.assign(s,{lat:39.75,lon:-70.9,docked:false,at:null,wpt:null,fixes:[],auras:[],depth:20,targetDepth:20,throttle:0,speed:0,sonar:true,mapping:false}); sim.pause(); sf.clearChart(); return 1")
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(600); pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(600)
    js("const sv=await import('./js/sonarView.js'); sv.setSnrRangeAll(8); sf.loadTiles(sf.tilesNear(39.75,-70.9,6)); return 1"); pg.wait_for_timeout(2500)
    # count pixels of the fine contour blues and the dashed ring (pxNav.js) in the chart picture
    def fine_px():
        return pg.evaluate("""()=>{const cv=document.querySelector('#station canvas.px-screen'),d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data,want=[[0x26,0x73,0xAD],[0x17,0x45,0x75],[0xC9,0x8E,0x68]];let n=0;
          for(let i=0;i<d.length;i+=4)for(const c of want)if(Math.abs(d[i]-c[0])<4&&Math.abs(d[i+1]-c[1])<4&&Math.abs(d[i+2]-c[2])<4){n++;break;}return n;}""")
    off = fine_px(); pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "mapoff_off.png"))
    js("sim.start(); return 1"); pg.wait_for_timeout(1500); js("sim.pause(); return 1")
    check("mapping off: the ship charts nothing on new water", js("return sf.chartedCount()") == 0, js("return sf.chartedCount()"))
    js("s.mapping=true; sim.start(); return 1"); pg.wait_for_timeout(3000); js("sim.pause(); return 1"); on = fine_px(); pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "mapoff_on.png"))
    check("mapping off: no fine contours in the ring (on draws far more)", on > off * 3 + 100, (off, on))
    check("mapping off: no fine contours at all on new water", off < 100, off)
    check("no page errors", not errs, errs[:3]); b.close()
server.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
