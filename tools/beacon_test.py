#!/usr/bin/env python3
"""B-046: an AURA with its ELT on (low battery or adrift) is drawn as a recovery beacon (ring and cross, ELT and the age of the position) on NAV, TAC and the AURA page; a tap on NAV shows its info.
python3 tools/beacon_test.py   (screenshot: tools/shots/beacon_nav.png)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;" + code + "})()")
        js("""const s=sim.s; Object.assign(s,{docked:false,at:null,lat:40.2,lon:-72.0,depth:60,targetDepth:60,speed:0,throttle:0,sonar:true,heading:0});
          const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); sim.pause();
          s.auras=[{n:1,lat:s.lat+0.03,lon:s.lon+0.02,mode:'recall',bat:4,heading:0,busy:0,target:null,elt:{at:s.clock-120,told:'ship'},dark:true,known:{lat:s.lat+0.03,lon:s.lon+0.02,at:s.clock-120,beacon:true}}]; sim.touch(); return 1""")
        pg.locator('button.hs[aria-label="MAIN DISPLAY"]').dispatch_event("click") if False else None
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(600)
        pg.locator('button.hs[aria-label="MAIN DISPLAY"]').dispatch_event("click"); pg.wait_for_timeout(900)
        CL = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._ah*s)/2;const h=cv.hitBoxes().find(b=>b.id===id); return h?[ox+(h.x+h.w/2)*s, oy+(h.y+h.h/2)*s]:null}"""
        def draw(tab):
            pg.evaluate("()=>{window.__pxMarks=[]}"); pg.mouse.click(*pg.evaluate(CL, "tab." + tab)); pg.wait_for_timeout(500)
        draw("nav"); pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "beacon_nav.png"))
        # NAV: a tap on the beacon opens its info (a second tap closes it)
        pos = pg.evaluate("""async()=>{const sim=(await import('./js/sim.js')).sim; const cv=document.querySelector('#station canvas.px-screen'); const r=cv.getBoundingClientRect(); return {w:r.width, h:r.height, l:r.left, t:r.top, s:sim.s.clock}}""")
        pg.mouse.click(619, 313); pg.wait_for_timeout(600); pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "beacon_info.png"))
        check("a tap on the beacon opens its info box", "info" in pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id)"))
        pg.mouse.click(619, 313); pg.wait_for_timeout(300)
        check("the page draws with a beacon AURA and no errors", not errs, errs[:3])
        draw("tac"); pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "beacon_tac.png"))
        pg.mouse.click(*pg.evaluate(CL, "beacon.1")); pg.wait_for_timeout(500)
        check("on TAC a tap on the beacon opens its info box too", "beacon.info" in pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id)"))
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "beacon_tac_info.png"))
        check("TAC draws with the beacon and no errors", not errs, errs[:3])
        check("the beacon helpers agree on the age", js("const M=await import('./js/pxMarks.js'); return [M.ageShort(30), M.ageShort(300), M.ageShort(7200)]") == ["30 S", "5 M", "2 H"])
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
