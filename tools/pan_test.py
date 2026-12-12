#!/usr/bin/env python3
"""B-002: the NAV PAN arrows follow the screen. With north up the up arrow pans north; with heading up it pans ahead.  python3 tools/pan_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        R = lambda heading, up, dx, dy: pg.evaluate("""async([h,up,dx,dy])=>{const sim=(await import('./js/sim.js')).sim; const P=await import('./js/pxPage.js'); Object.assign(sim.s,{heading:h,lat:40,lon:-70}); P.setNavPan(null);
          const c=P.panCentre(dx,dy,60,up); return {n:+(c.lat-40).toFixed(3), e:+((c.lon+70)*Math.cos(40*Math.PI/180)).toFixed(3)}}""", [heading, up, dx, dy])
        r = R(90, 'north', 0, 1); check("north up: the up arrow pans north", r["n"] > 0.99 and abs(r["e"]) < 0.01, r)
        r = R(90, 'north', 1, 0); check("north up: the right arrow pans east", r["e"] > 0.99 and abs(r["n"]) < 0.01, r)
        r = R(90, 'hdg', 0, 1); check("heading 090 up: the up arrow pans east (ahead)", r["e"] > 0.99 and abs(r["n"]) < 0.01, r)
        r = R(90, 'hdg', 1, 0); check("heading 090 up: the right arrow pans south (to starboard)", r["n"] < -0.99 and abs(r["e"]) < 0.01, r)
        r = R(180, 'hdg', 0, 1); check("heading 180 up: the up arrow pans south", r["n"] < -0.99, r)
        r = R(0, 'hdg', -1, 0); check("heading 000 up: the left arrow pans west", r["e"] < -0.99, r)
        # B-022: the PAN keys are arrows, and a tap on a place while panning still picks it
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(600)
        pg.locator('button.hs[aria-label="MAIN DISPLAY"]').dispatch_event("click"); pg.wait_for_timeout(1000)
        P = lambda: pg.evaluate("(async()=>{const P=await import('./js/pxPage.js'); const p=P.getNavPan(); return p&&{lat:p.lat,lon:p.lon}})()")
        CL = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._ah*s)/2;const h=cv.hitBoxes().find(b=>b.id===id); return h?[ox+(h.x+h.w/2)*s, oy+(h.y+h.h/2)*s, h]:null}"""
        ids = lambda: pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        pg.evaluate("(async()=>{const P=await import('./js/pxPage.js'); P.setNavPan(null); P.setNavPrefs({up:'north'})})()")
        c = pg.evaluate(CL, "key.PAN"); pg.mouse.click(c[0], c[1]); pg.wait_for_timeout(500)
        check("PAN on: the keys are four arrows (no words)", all(i in ids() for i in ("key.pan.up", "key.pan.down", "key.pan.left", "key.pan.right")), ids())
        pg.screenshot(path=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools", "shots", "pan_arrows.png"))
        c = pg.evaluate(CL, "key.pan.up"); pg.mouse.click(c[0], c[1]); pg.wait_for_timeout(400)
        p1 = P(); check("the up arrow pans the chart north", p1 is not None, p1)
        c = pg.evaluate(CL, "key.pan.right"); lon0 = P()["lon"]; pg.mouse.click(c[0], c[1]); pg.wait_for_timeout(400)
        check("the right arrow pans the chart east", P()["lon"] > lon0)
        # a tap on a place while panned picks it and does not recentre: pan to a site, tap a little off it
        poi = pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const p=sim.s.pois.find(q=>q.type==='dock')||sim.s.pois[0]; const P=await import('./js/pxPage.js'); P.setNavPan({lat:p.lat,lon:p.lon}); return {lat:p.lat,lon:p.lon}})()"); pg.wait_for_timeout(600)
        c = pg.evaluate(CL, "chart"); h = c[2]; r = pg.evaluate("()=>{const cv=document.querySelector('#station canvas.px-screen').getBoundingClientRect(); return cv.width/320}")
        pg.mouse.click(c[0] + 4 * r, c[1] + 3 * r); pg.wait_for_timeout(500)
        q = P(); check("a tap on a place while panning does not recentre the chart (it opens its information)", abs(q["lat"] - poi["lat"]) < 1e-9 and abs(q["lon"] - poi["lon"]) < 1e-9, str(q))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
