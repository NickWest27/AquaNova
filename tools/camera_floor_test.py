#!/usr/bin/env python3
"""The camera's lit sea floor (snow.js) must look the same with SYNTH on and off: it depends only on light and visibility, the synthetic layer only adds lines on top.
Three scenes: lamps on 4 m above the floor at night; daylight at 20 m at noon, lamps off; deep, lamps off (black).  Shots: tools/shots/cam_<scene>_<on|off>.png
python3 tools/camera_floor_test.py"""
import os, sys, io, importlib.util
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
GROUND = [(0x12,0x16,0x1F),(0x3B,0x1C,0x14),(0x5E,0x2A,0x19),(0x6E,0x47,0x30),(0x9C,0x67,0x47),(0xC9,0x8E,0x68)]   # snow.js GROUND, dark to lit
def ground_px(img):
    """pixels in the VW picture (x 110-1070, y 100-630 of the 1180 x 820 screenshot) that are exactly a sea-floor silt colour (snow.js GROUND, brown, not the darkest); the synthetic lines are blue, the UI is not in the box"""
    box = img[100:630, 110:1070].astype(int); n = 0
    for c in GROUND[1:]: n += int((np.abs(box - np.array(c)).max(axis=2) <= 3).sum())
    return n
SCENES = {   # name: (lat, lon, depth below floor (m, positive = above the floor), hour, lights)
    "lamps_night": (41.0, -70.5, 3, 0.0, True),
    "day_20m": (None, None, None, 12.0, False),
    "deep_dark": (39.45, -72.05, 100, 12.0, False)}
server, site = smoke.start_server()
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const sf=(await import('./js/seafloor.js')).seafloor;const vw=await import('./js/pxVw.js');" + code + "})()")
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); page.tap("#board-btn"); page.wait_for_timeout(600)
    if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
    page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(400)
    HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
    # a shelf spot about 30 m deep (the ship 6 m above the floor, so at about 24 m) for the daylight scene
    spot = js("let best=null; sf.loadTiles(sf.tilesNear(41,-70.5,40)); await new Promise(r=>setTimeout(r,2500)); for(let la=40.6;la<41.4;la+=0.05) for(let lo=-70.9;lo<-70.1;lo+=0.05){const d=sf.depthAt(la,lo); if(d&&Math.abs(d-30)<Math.abs((best?best[2]:1e9)-30)) best=[la,lo,d];} return best")
    SCENES["day_20m"] = (spot[0], spot[1], 6, 12.0, False)
    res = {}
    for name, (la, lo, above, hour, lights) in SCENES.items():
        fl = js(f"sf.loadTiles(sf.tilesNear({la},{lo},20)); await new Promise(r=>setTimeout(r,2500)); return sf.depthAt({la},{lo})")
        depth = fl - above
        js(f"const s=sim.s; Object.assign(s,{{lat:{la},lon:{lo},heading:20,targetHeading:20,depth:{depth},targetDepth:{depth},docked:false,at:null,speed:0,throttle:0,wpt:null,lights:{str(lights).lower()},clock:{hour}*3600}}); sf.fineFor([{{lat:{la},lon:{lo},nm:5}}]); sf.mark('c',{la},{lo},4); sim.pause(); return 1"); page.wait_for_timeout(2500)   # the ship stays where it is put
        page.evaluate("window.__aq.open('main')"); page.wait_for_timeout(700)
        page.mouse.click(*page.evaluate(HB, "tab.vw")); page.wait_for_timeout(1200)
        print('     scene', name, js('return JSON.stringify({d:sim.s.depth,lat:sim.s.lat,lon:sim.s.lon,l:sim.s.lights,clock:sim.s.clock,fl:sf.depthAt(sim.s.lat,sim.s.lon),pitch:sim.s.pitch,hdg:sim.s.heading})'))
        for mode in ("camera", "synth"):
            js(f"vw.vwOpt.mode='{mode}'; const dd=sf.depthAt({la},{lo})-{above}; Object.assign(sim.s,{{depth:dd,targetDepth:dd,speed:0,vs:0,pitch:0}}); return 1"); page.wait_for_timeout(700)
            js(f"const dd=sf.depthAt({la},{lo})-{above}; Object.assign(sim.s,{{depth:dd,targetDepth:dd}}); return 1"); page.wait_for_timeout(120)
            if os.environ.get('DBG'): print('     at shot', name, mode, js('return JSON.stringify({d:sim.s.depth,fl:sf.depthAt(sim.s.lat,sim.s.lon),l:sim.s.lights})'))
            png = page.screenshot(path=os.path.join(ROOT, "tools", "shots", f"cam_{name}_{'on' if mode == 'synth' else 'off'}.png"))
            res[(name, mode)] = ground_px(np.array(Image.open(io.BytesIO(png)).convert("RGB")))
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(400)
    for name in SCENES:
        off, on = res[(name, "camera")], res[(name, "synth")]
        print(f"     {name}: floor pixels SYNTH off {off}, on {on}")
        if name == "deep_dark": check(f"{name}: black without the lamps, on and off", off < 50 and on < 50, (off, on))
        else:
            check(f"{name}: the camera floor is there", off > 300, off)
            check(f"{name}: the same floor with SYNTH on (the lines and tapes cover up to 20 %, nothing is added or dimmed)", 0.8 * off <= on <= 1.02 * off, (off, on))
    check("no page errors", not errs, errs[:3]); b.close()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
