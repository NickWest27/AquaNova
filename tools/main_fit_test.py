#!/usr/bin/env python3
"""One fit rule for every main-display page (owner, 2026-12-14): on the bridge each page's screen takes its box's shape (320 x 240 art tall, as wide as the box; no stretching: the same CSS size per art pixel
across and down), the NAV chart fills it all, every other page lays out in the opening between the info bar and the vertical profile (its inset strips stay empty); on the full Main display page each tab is the
320 x 240 grid picture at a whole-number scale.  Screenshots of every page in both places go to docs/mockups/fit_*.png.   python3 tools/main_fit_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "mockups")
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
TABS = ["nav", "hlm", "tac", "snr", "vw", "sys"]
def main():
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pg.evaluate("(async()=>{const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); const sim=(await import('./js/sim.js')).sim; const s=sim.s; const reef=s.pois.find(p=>p.type==='reef'); Object.assign(s,{docked:false, at:null, lat:reef.lat+0.03, lon:reef.lon}); sim.touch()})()")
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(1200)
        INFO = """()=>[...document.querySelectorAll('.bd-px:not([hidden])')].map(m=>{const c=m.querySelector('canvas.px-screen'); if(!c||!c.offsetParent) return null; const r=c.getBoundingClientRect(), aw=c._aw, ah=c._ah, S=c.width/aw;
          const bg=(x0,x1)=>{const d=c.getContext('2d').getImageData(Math.round(x0*S),0,Math.max(1,Math.round((x1-x0)*S)),c.height).data; let n=0; for(let i=0;i<d.length;i+=4) if(!(d[i]<20&&d[i+1]<24&&d[i+2]<36)) n++; return n};
          const ins=Math.round(aw*240/1430);
          const b=m.getBoundingClientRect(); return {aw, ah, cssW:r.width, cssH:r.height, compact:m.classList.contains('compact'), left: bg(0,ins), right: bg(aw-ins,aw), ins, cl:r.left-b.left, cr:b.right-r.right, ct:r.top-b.top, cb:b.bottom-r.bottom, bw:b.width, bh:b.height}}).filter(Boolean)"""
        for t in TABS:
            pg.evaluate("(t)=>{const c=window.__aq.console(); c.select(t); if(!c.dsp) c.toggleDsp();}", t); pg.wait_for_timeout(900)
            for i in pg.evaluate(INFO):
                where = "desk display" if i["compact"] else "main screen"
                kx, ky = i["cssW"] / i["aw"], i["cssH"] / i["ah"]
                FIT = {"nav": 177, "tac": 177, "snr": 177, "vw": 177, "sys": 232}
                if i["compact"]:   # the small centre display has its own coarse grid and compact pages (pxDisplay.js): about 2.2 CSS px an art pixel
                    check(f"{t.upper()} on the {where}: coarse grid, art {i['aw']} x {i['ah']}, {kx:.1f} CSS px an art pixel, square", kx >= 1.9 and i["ah"] <= 60 and abs(kx - ky) / ky < 0.04, i)
                elif t in FIT:   # the page's own picture, trimmed, scaled to fit the box whole, centred, square pixels, clear of the info bar and the profile (the bars lie in the side margins)
                    fills = min(abs(i["cl"]), abs(i["ct"])) < 2 or abs(i["ct"]) < 2 or abs(i["cl"]) < 2
                    check(f"{t.upper()} on the {where}: its picture {i['aw']} x {i['ah']}, whole in the box, centred, square, fills one side", i["aw"] == 320 and i["ah"] == FIT[t] and abs(kx - ky) / ky < 0.02 and min(i["cl"], i["cr"], i["ct"], i["cb"]) >= -1 and abs(i["cl"] - i["cr"]) < 3 and abs(i["ct"] - i["cb"]) < 3 and (abs(i["ct"]) < 3 or abs(i["cl"]) < 3), i)
                    check(f"{t.upper()} on the {where}: nothing under the info bar or the vertical profile (side margins at least 16.8% of the box)", i["cl"] >= 0.168 * i["bw"] - 2 and i["cr"] >= 0.168 * i["bw"] - 2, i)
                else:
                    check(f"{t.upper()} on the {where}: art {i['aw']} x {i['ah']} is 240 tall and keeps square pixels (no stretch)", i["ah"] == 240 and i["aw"] >= 320 and abs(kx - ky) / ky < 0.02, i)
                if not i["compact"] and t == "hlm":
                    check(f"{t.upper()} on the main screen: nothing under the info bar or the vertical profile", i["left"] == 0 and i["right"] == 0, i)
            pg.screenshot(path=os.path.join(OUT, f"fit_bridge_{t}.png"))
        pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(1200)
        HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id); return h?[ox+(h.x+h.w/2)*s, oy+(h.y+h.h/2)*s]:null}"""
        for t in TABS:
            pg.mouse.click(*pg.evaluate(HB, "tab." + t)); pg.wait_for_timeout(900)
            i = pg.evaluate("()=>{const c=document.querySelector('#station canvas.px-screen'), r=c.getBoundingClientRect(); return {aw:c._aw, ah:c._ah, w:r.width, h:r.height}}")
            check(f"{t.upper()} on the Main display page: 320 x 240 at a whole-number scale", i["aw"] == 320 and i["ah"] == 240 and abs(i["w"] / 320 - round(i["w"] / 320)) < 0.01 and abs(i["w"] / i["h"] - 4 / 3) < 0.01, i)
            pg.screenshot(path=os.path.join(OUT, f"fit_station_{t}.png"))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
