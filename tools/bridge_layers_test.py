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
        # where each element really is (B-047 and B-048: the order of the DOM passed once while the layout was wrong, so the boxes are measured)
        g = pg.evaluate("""()=>{
          const R=(e)=>{const r=e.getBoundingClientRect(); return {l:r.left,t:r.top,r:r.right,b:r.bottom,cx:(r.left+r.right)/2,cy:(r.top+r.bottom)/2,w:r.width,h:r.height}};
          const bmain=document.querySelector('.bmain'), view=bmain.querySelector('.bm-view'), il=bmain.querySelector('.bm-info.il'), ir=bmain.querySelector('.bm-info.ir');
          const wins=[...document.querySelectorAll('.bwin')].map(R).sort((a,b)=>a.cx-b.cx), par=document.querySelector('.bmainbox').parentNode, br=R(par);
          const frame=[...par.children].find(k=>k.tagName==='IMG'&&!/alarm/.test(k.className)&&/bridge/.test(k.src||''));
          const top=document.elementsFromPoint(br.cx, br.t + br.h*0.06)[0];   // a point on the solid frame above the window
          return {sheets:[...document.styleSheets].map(s=>(s.href||'').split('/').pop()), il:R(il), ir:R(ir), view:R(view), prof:R(ir.querySelector('.nav-prof')), wins, br, frameOnTop: top===frame, inL:il.querySelector('.ilr b')?R(il.querySelector('.ilr b')):null}}""")
        check("the bridge stylesheet is loaded", "bridgeView.css" in g["sheets"], g["sheets"])
        check("two side windows, the left one left of the right one", len(g["wins"]) == 2 and g["wins"][0]["cx"] < g["br"]["cx"] < g["wins"][1]["cx"], g["wins"])
        check("each side window is at its own edge of the bridge, not stacked", g["wins"][0]["cx"] < g["br"]["l"] + g["br"]["w"] * 0.12 and g["wins"][1]["cx"] > g["br"]["r"] - g["br"]["w"] * 0.12, (g["wins"], g["br"]))
        check("the info bar (speed, floor, depth, heading) is on the LEFT of the chart's middle, the profile on the right", g["il"]["cx"] < g["view"]["cx"] < g["prof"]["cx"], (g["il"], g["view"], g["prof"]))
        check("the info bar's numbers are in the left third of the window and the profile in the right third", g["inL"]["cx"] < g["view"]["l"] + g["view"]["w"] / 3 and g["prof"]["cx"] > g["view"]["r"] - g["view"]["w"] / 3, (g["inL"], g["view"]))
        # the new layout (owner, 2026-12-14): the ship info box on the left and, on the right, the profile (NAV) or a basic NAV log (every other page), both vertically centred on the window
        MEAS = """()=>{const R=(e)=>{const r=e.getBoundingClientRect(); return {l:r.left,t:r.top,r:r.right,b:r.bottom,cx:(r.left+r.right)/2,cy:(r.top+r.bottom)/2,w:r.width,h:r.height}};
          const bmain=document.querySelector('.bmain'), view=R(bmain.querySelector('.bm-view')), rows=[...bmain.querySelectorAll('.bm-info.il .ilr')].map(R);
          const left={cy:(rows[0].t+rows[rows.length-1].b)/2}, prof=bmain.querySelector('.nav-prof'), log=bmain.querySelector('.nav-log-dom');
          const vis=(e)=>e&&!e.hidden&&!e.closest('[hidden]')&&e.getBoundingClientRect().width>0;
          return {view, left, profShown:vis(prof), logShown:vis(log), right: vis(prof)?R(prof):vis(log)?R(log):null}}"""
        for tab, want in (("nav", "profile"), ("hlm", "log"), ("sys", "log")):
            pg.evaluate("(t)=>{const c=window.__aq.console(); c.select(t); if(!c.dsp) c.toggleDsp();}", tab); pg.wait_for_timeout(700)
            m = pg.evaluate(MEAS)
            check(f"{tab.upper()}: the ship info box is on the left and vertically centred on the window", abs(m["left"]["cy"] - m["view"]["cy"]) < m["view"]["h"] * 0.06, m)
            check(f"{tab.upper()}: the right box is the {want}, on the right and vertically centred", (m["profShown"] and not m["logShown"] if want == "profile" else m["logShown"] and not m["profShown"]) and m["right"] and m["right"]["cx"] > m["view"]["cx"] and abs(m["right"]["cy"] - m["view"]["cy"]) < m["view"]["h"] * 0.06, m)
        pg.screenshot(path=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools", "shots", "bridge_layers.png"))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
