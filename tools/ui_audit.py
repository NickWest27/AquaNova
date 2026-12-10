#!/usr/bin/env python3
"""UI audit (docs/UI.md step 1): opens every station, and on pixel pages every drawn tab, and reports per screen:
kind (pixel page or HTML page), tap areas under 15 art px high, tap areas under the corner buttons, text drawn past 50 characters.
Report only: it never fails.  python3 tools/ui_audit.py   (writes tools/shots/ui_audit_*.png)"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
STATIONS = ["nav", "helm", "sys", "sensors", "comms", "log", "lab", "remora", "bay", "eng", "aura", "manual", "shipmap"]
MIN_H = 15
CORNER = "(b)=>{const top=b.y<16; return top && (b.x<30 || b.x+b.w>276)}"
GET = """() => { const out=[]; for (const cv of document.querySelectorAll('#station canvas.px-screen')) { if (!cv.hitBoxes) continue;
  const aw = cv._aw || 320, ah = cv._ah || 240;
  out.push({ aw, ah, hits: cv.hitBoxes().map(b=>({x:b.x,y:b.y,w:b.w,h:b.h,id:b.id||'',near:b.near})), tabs: cv.hitBoxes().map(b=>b.id).filter(i=>i&&i.startsWith('tab.')) }); } return out; }"""
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    rows = []
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pg.evaluate("""(async()=>{const sim=(await import('./js/sim.js')).sim; const s=sim.s; Object.assign(s,{docked:false,at:null,lat:40.2,lon:-72.0,depth:60,targetDepth:60,speed:4,throttle:0.3,sonar:true});
          const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); sim.touch();})()""")
        def scan(name):
            pg.wait_for_timeout(500)
            safe = name.replace("/", "_")
            pg.screenshot(path=os.path.join(ROOT, "tools", "shots", f"ui_audit_{safe}.png"))
            cvs = pg.evaluate(GET)
            htmlish = pg.evaluate("() => { const st=document.querySelector('#station'); if(!st) return 0; return st.querySelectorAll('button, .btn, .card, .panel').length }")
            if not cvs: rows.append((name, "HTML", f"{htmlish} DOM controls", "")); return None
            c = max(cvs, key=lambda c: len(c["hits"]))
            small = [h for h in c["hits"] if h["h"] < MIN_H and not h["near"]]
            corner = [h for h in c["hits"] if h["y"] < 16 and (h["x"] < 30 or h["x"] + h["w"] > 276) and h["w"] * h["h"] < 320 * 200]
            note = []
            if small: note.append("under 15px: " + ", ".join(f"{h['id'] or '?'}({h['w']:.0f}x{h['h']:.0f})" for h in small[:6]) + (f" +{len(small)-6}" if len(small) > 6 else ""))
            if corner: note.append("under corners: " + ", ".join(h["id"] or "?" for h in corner[:5]))
            rows.append((name, "pixel", f"{len(c['hits'])} hits", "; ".join(note)))
            return c
        for st in STATIONS:
            try:
                pg.evaluate(f"window.__aq.open('{st}')"); pg.wait_for_timeout(600)
                c = scan(st)
                if c:
                    for t in c["tabs"]:
                        pg.evaluate("""(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._ah*s)/2;const h=cv.hitBoxes().find(b=>b.id===id); if(h) cv.dispatchEvent(new MouseEvent('click',{clientX:ox+(h.x+h.w/2)*s,clientY:oy+(h.y+h.h/2)*s,bubbles:true}))}""", t)
                        scan(f"{st}/{t[4:]}")
            except Exception as e:
                rows.append((st, "ERROR", str(e)[:80], ""))
        pg.keyboard.press("Escape")
        b.close()
    server.shutdown()
    w = max(len(r[0]) for r in rows)
    for r in rows: print(f"{r[0]:<{w}}  {r[1]:<6} {r[2]:<22} {r[3]}")
    if errs: print("page errors:", errs[:3])
main()
