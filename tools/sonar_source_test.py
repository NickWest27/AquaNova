#!/usr/bin/env python3
"""SONAR page Source by tapping marks (owner, 2026-12-09): tap an AURA to make it the Source, tap the Aqua Nova's mark or the Source AURA again to go back to the ship.  python3 tools/sonar_source_test.py"""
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
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const S=await import('./js/sonar.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,speed:0,throttle:0,depth:20,targetDepth:20,heading:0,targetHeading:0,hull:100}); sim.setSonarMode('passive'); const k=Math.cos(s.lat*Math.PI/180)*60; s.auras=[{n:1,lat:s.lat,lon:s.lon+1/k,mode:'manual',thr:0,target:null,busy:0,bat:100,heading:0,depth:20}]; S.setSource('ship'); for(let i=0;i<3;i++) sim.step(1)")
    pg.evaluate("window.__aq.open('sensors')"); pg.wait_for_timeout(800)
    geo = lambda: pg.evaluate("""()=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id==='scope');return {cx:ox+(h.x+h.w/2)*s, cy:oy+((h.y+(h.h>>1))+1)*s, R:((h.h>>1)-12)*s}}""")
    range_nm = pg.evaluate("(async()=>{const m=await import('./js/sonarView.js'); return m.snrRange()})()")
    src = lambda: js("return S.snr().src")
    g = geo(); k = g["R"] / range_nm
    pg.mouse.click(g["cx"] + k * 1.0, g["cy"]); pg.wait_for_timeout(300)
    check("tapping an AURA makes it the Source", str(src()) == "1", str(src()))
    g = geo(); pg.mouse.click(g["cx"] - k * 1.0, g["cy"]); pg.wait_for_timeout(300)   # the ship now shows 1 nm west of the AURA
    check("tapping the Aqua Nova's mark makes her the Source", src() == "ship", str(src()))
    g = geo(); pg.mouse.click(g["cx"] + k * 1.0, g["cy"]); pg.wait_for_timeout(300)
    g = geo(); pg.mouse.click(g["cx"], g["cy"]); pg.wait_for_timeout(300)
    check("tapping the Source AURA again goes back to the ship", src() == "ship", str(src()))
    check("no page errors", not errs, str(errs))
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
