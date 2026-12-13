#!/usr/bin/env python3
"""B-041 (owner picked option B): the chart runs edge to edge in the bridge's main window with Info Left and the vertical profile over its corners. Layers bottom to top: the chart, the info and profile
boxes, the two mini consoles (comms, sensors), the bridge frame.   python3 tools/bridge_layers_test.py"""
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
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(1500)
        r = pg.evaluate("""()=>{
          const main=document.querySelector('.bmainbox'), par=main.parentNode, kids=[...par.children], idx=(el)=>kids.findIndex(k=>k===el||k.contains(el));
          const bmain=main.querySelector('.bmain'), view=bmain.querySelector('.bm-view'), il=bmain.querySelector('.bm-info.il'), ir=bmain.querySelector('.bm-info.ir');
          const order=[...bmain.children].map(c=>c.className.split(' ').slice(0,2).join('.'));
          const stn=[...par.querySelectorAll('.bstn')].filter(e=>e.querySelector('h5')&&/COMMS|SENSORS/.test(e.textContent)).map(idx);
          const frame=kids.findIndex(k=>k.tagName==='IMG'&&k.className.indexOf('alarm')<0&&/bridge/.test(k.src||''));
          const rb=bmain.getBoundingClientRect(), rv=view.getBoundingClientRect(), pos=(e)=>getComputedStyle(e).position;
          return {order, main:idx(main), stn, frame, vw:Math.round(rv.width), bw:Math.round(rb.width), ilpos:pos(il), irpos:pos(ir), prof: !!ir.querySelector('.nav-prof canvas')}}""")
        check("in the main window the chart comes first and the info bars after it (over it)", r["order"][0].startswith("bm-view") and r["order"][1].startswith("bm-info") and r["order"][2].startswith("bm-info"), r)
        check("the chart fills the window edge to edge", abs(r["vw"] - r["bw"]) <= 2, r)
        check("Info Left and the profile sit over the chart (absolute)", r["ilpos"] == "absolute" and r["irpos"] == "absolute" and r["prof"], r)
        check("the mini consoles are above the main window's boxes", len(r["stn"]) == 2 and all(i > r["main"] for i in r["stn"]), r)
        check("the frame is above everything", r["frame"] > max(r["stn"] + [r["main"]]), r)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
