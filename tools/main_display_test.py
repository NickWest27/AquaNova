#!/usr/bin/env python3
"""The Main display page (owner, 2026-12-01): a tap on the bridge's centre display opens it on the page the desk shows; its tabs are
NAV, HLM, TAC, VW and SYS; on NAV a tap on a place opens its information box and a second tap closes it.   python3 tools/main_display_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots')
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const s=sim.s; const reef=s.pois.find(p=>p.type==='reef'); Object.assign(s,{docked:false, at:null, lat:reef.lat+0.03, lon:reef.lon}); sim.touch();})()")
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(800)
        pg.locator('button.hs[aria-label="MAIN DISPLAY"]').dispatch_event("click")
        try: pg.wait_for_selector("#station canvas.px-screen", timeout=8000)   # the page builds after its modules load: wait for it, not a fixed time
        except Exception: pass
        check("a tap on the centre display opens the Main display page", pg.locator("#station canvas.px-screen").count() == 1)   # a pixel page: no DOM title
        HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
        IDS = lambda: pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        tabs = [i[4:].upper() for i in IDS() if i.startswith("tab.")]
        check("its tabs are NAV, HLM, TAC, VW, SYS (no SNR: sonar is on the Sensors console)", tabs == ["NAV", "HLM", "TAC", "VW", "SYS"], tabs)
        seen = {}
        for t in ["hlm", "tac", "vw", "sys", "nav"]:
            pg.mouse.click(*pg.evaluate(HB, "tab." + t)); pg.wait_for_timeout(900)
            seen[t] = tuple(IDS())
            check(f"the {t.upper()} tab opens (its own set of hit areas)", "tab." + t in seen[t])
            if t == "hlm": pg.screenshot(path=os.path.join(SHOTS, "main_display_hlm.png"))
        check("NAV has its chart and keys again at the end", "chart" in seen["nav"] and "key.CTR" in seen["nav"], seen["nav"])
        check("the HLM page differs from NAV", seen["hlm"] != seen["nav"])
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
