#!/usr/bin/env python3
"""Bridge HLM ship-control panel (owner, 2026-11-30): artificial horizon and pitch ladder in a compass card (tap to order a heading),
aft steering 1-4, bow planes, ballast, thrust, profile.   python3 tools/hlm_test.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("hlm_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const s=sim.s;" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("Object.assign(s,{lat:39.9,lon:-71.2,docked:false,at:null,wpt:null,fixes:[],depth:120,targetDepth:120,heading:90,targetHeading:90,throttle:0.5,speed:7}); return 1")
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(500)
    # the HLM page is a pixel page now (the Main display's HLM tab): tap the compass card on its right-hand side = 90 degrees to starboard
    pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(700)
    HB = """([id,fx,fy])=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w*fx)*s,oy+(h.y+h.h*fy)*s]:null}"""
    pg.mouse.click(*pg.evaluate(HB, ["tab.hlm", 0.5, 0.5])); pg.wait_for_timeout(900)
    ids = pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
    check("the HLM tab has the compass card and the helm keys", "card" in ids and "key.PORT" in ids, ids)
    pg.mouse.click(*pg.evaluate(HB, ["card", 0.92, 0.5])); pg.wait_for_timeout(300)
    h = js("return s.targetHeading")
    check("a tap on the card's right side orders a heading about 90 degrees to starboard", abs(((h - 180 + 540) % 360) - 180) <= 25, h)
    # the control model and the flutter (owner, 2026-11-30)
    probe = """const H=await import('./js/helmDisplay.js'); const d=H.createHelmDisplay(); document.body.append(d.m); for(let i=0;i<60;i++){ d.update(); await new Promise(r=>setTimeout(r,35)); } const out=[]; for(let i=0;i<40;i++){ d.update(); out.push({...d.state}); await new Promise(r=>setTimeout(r,35)); } d.m.remove();
      const mx=(k)=>Math.max(...out.map(o=>Math.abs(o[k]))), spread=(k)=>Math.max(...out.map(o=>o[k]))-Math.min(...out.map(o=>o[k])); return {planes:mx('planes'), rud:mx('rud'), A:out[0].A, wob:spread('pitch'), rudLast:out[out.length-1].rud};"""
    js("Object.assign(s,{depth:300,targetDepth:300,heading:90,targetHeading:90,speed:5,throttle:0.35,cruise:false}); return 1"); pg.wait_for_timeout(4000)   # let the surfaces settle after the heading tap
    r = js(probe)
    check("holding course and depth deep and slow, the surfaces stay near the middle; deep water is smooth", r["planes"] < 4 and r["rud"] < 4 and r["A"] < 0.3, r)
    r = js("Object.assign(s,{targetHeading:150}); " + probe)
    check("ordering a turn puts the rudders over (a steady angle while she turns)", r["rudLast"] > 3, r)   # was 5: the sample sat at 4.7 to 5.5, so it flipped with CPU load; 3 still tells a held angle from a centred rudder
    r = js("Object.assign(s,{targetHeading:90,heading:90,depth:2,targetDepth:0,speed:7,throttle:0.5}); " + probe)
    check("on the surface the sea moves her: half a degree to a degree (owner, 2026-11-30)", 0.5 <= r["A"] <= 1.3 and r["wob"] > 0.2, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
