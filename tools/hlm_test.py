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
    pg.locator(".selector .bbtn", has_text="HLM").first.dispatch_event("click"); pg.wait_for_timeout(1200)
    t = pg.inner_text(".bdisp .bd-helm2")
    check("the panel has its parts", all(x in t for x in ["DEPTH", "HDG", "SPEED", "BALLAST", "AFT STEERING", "BOW PLANES", "THRUST", "PROFILE", "L PLANE", "U RUDDER", "R PLANE", "L RUDDER"]), t[:300])
    check("the heading is shown at the top of the card", "090" in t, t[:200])
    # the centre display is not a touch screen: a tap opens the Main display page on the HLM tab (owner, 2026-12-01); there, tap the
    # compass card on its right-hand side: 90 degrees to starboard of the heading
    pg.locator('button.hs[aria-label="MAIN DISPLAY"]').dispatch_event("click"); pg.wait_for_timeout(1200)
    check("a tap on the centre display opens the Main display on HLM", pg.locator("#station .tabs .btn.on").inner_text() == "HLM")
    r = pg.evaluate("""(()=>{const sv=document.querySelector('#station svg.hlm2'); const m=sv.getScreenCTM(); const p=new DOMPoint(455+112, 288).matrixTransform(m); return {x:p.x, y:p.y};})()""")
    pg.mouse.click(r["x"], r["y"]); pg.wait_for_timeout(300)
    h = js("return s.targetHeading")
    check("a tap on the card's right side orders a heading 90 degrees to starboard", abs(((h - 180 + 540) % 360) - 180) <= 6, h)
    pg.wait_for_timeout(800)
    t = pg.evaluate("[...document.querySelectorAll('#station svg.hlm2 text')].map(x=>x.textContent).join('|')"); check("the ordered heading shows beside the actual", ">18" in t or ">17" in t, t[:300])
    pg.tap("#station .st-head .btn"); pg.wait_for_timeout(400)
    js("s.targetDepth=600; return 1"); pg.wait_for_timeout(1500)
    tr = pg.evaluate("(()=>{const g=[...document.querySelectorAll('.bdisp svg.hlm2 g')].find(x=>x.getAttribute('transform')&&x.getAttribute('transform').includes('rotate')); return g && g.getAttribute('transform')})()")
    check("the horizon moves with the ship (pitch and roll)", tr and "translate" in tr, tr)
    # the control model and the flutter (owner, 2026-11-30)
    probe = """const H=await import('./js/helmDisplay.js'); const d=H.createHelmDisplay(); document.body.append(d.m); for(let i=0;i<60;i++){ d.update(); await new Promise(r=>setTimeout(r,35)); } const out=[]; for(let i=0;i<40;i++){ d.update(); out.push({...d.state}); await new Promise(r=>setTimeout(r,35)); } d.m.remove();
      const mx=(k)=>Math.max(...out.map(o=>Math.abs(o[k]))), spread=(k)=>Math.max(...out.map(o=>o[k]))-Math.min(...out.map(o=>o[k])); return {planes:mx('planes'), rud:mx('rud'), A:out[0].A, wob:spread('pitch'), rudLast:out[out.length-1].rud};"""
    r = js("Object.assign(s,{depth:300,targetDepth:300,heading:90,targetHeading:90,speed:5,throttle:0.35,cruise:false}); " + probe)
    check("holding course and depth deep and slow, the surfaces stay near the middle; deep water is smooth", r["planes"] < 4 and r["rud"] < 4 and r["A"] < 0.3, r)
    r = js("Object.assign(s,{targetHeading:150}); " + probe)
    check("ordering a turn puts the rudders over (a steady angle while she turns)", r["rudLast"] > 5, r)
    r = js("Object.assign(s,{targetHeading:90,heading:90,depth:2,targetDepth:0,speed:7,throttle:0.5}); " + probe)
    check("on the surface the sea moves her: half a degree to a degree (owner, 2026-11-30)", 0.5 <= r["A"] <= 1.3 and r["wob"] > 0.2, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
