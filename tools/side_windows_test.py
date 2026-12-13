#!/usr/bin/env python3
"""B-040: the bridge's two side windows are camera views (the left and right halves of the forward view): water and marine snow, lit by the view lights in the dark.
python3 tools/side_windows_test.py   (screenshot: tools/shots/side_windows.png)"""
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
        js("const s=sim.s; Object.assign(s,{docked:false,at:null,lat:40.2,lon:-72.0,depth:30,targetDepth:30,speed:6,throttle:0.3,heading:0,lights:true}); return 1")
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(1500)
        check("the bridge has a left and a right window", pg.locator(".bwin").count() == 2)
        STATS = """()=>[...document.querySelectorAll('.bwin-cv')].map(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let mx=0, sum=0, n=0; for(let i=0;i<d.length;i+=4){const v=d[i]+d[i+1]+d[i+2]; if(v>mx) mx=v; sum+=v; n++} return {mx, mean: sum/n}})"""
        day = pg.evaluate(STATS)
        check("both windows show the sea (not blank)", all(w["mean"] > 30 for w in day), day)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "side_windows.png"))
        js("const s=sim.s; Object.assign(s,{lat:38.5,lon:-69.0,depth:400,targetDepth:400,lights:false}); return 1"); pg.wait_for_timeout(1500)
        check("the test ship is deep", js("return sim.s.depth") > 300, js("return sim.s.depth"))
        dark = pg.evaluate(STATS)
        check("deep with the lights off the windows are dark", all(w["mx"] < 120 and w["mean"] < 70 for w in dark), dark)
        js("sim.s.lights=true; return 1"); pg.wait_for_timeout(1800)
        lit = pg.evaluate(STATS)
        check("with the view lights on the snow shows in the dark", all(l["mx"] > d["mx"] for l, d in zip(lit, dark)), (lit, dark))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
