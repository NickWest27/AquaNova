#!/usr/bin/env python3
"""The Main display page (owner, 2026-12-01): a tap on the bridge's centre display opens it on the page the desk shows; its tabs are
NAV, HLM, TAC, SNR, VW and SYS; on NAV a tap on a place opens its information box and a second tap closes it.   python3 tools/main_display_test.py"""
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
        pg.locator('button.hs[aria-label="MAIN DISPLAY"]').dispatch_event("click"); pg.wait_for_timeout(1200)
        check("a tap on the centre display opens the Main display page", pg.inner_text("#station .st-title").lower() == "main display", pg.inner_text("#station .st-title") if pg.locator("#station .st-title").count() else "")
        tabs = pg.locator("#station .tabs .btn").all_inner_texts()
        check("its tabs are NAV, HLM, TAC, SNR, VW, SYS", tabs == ["NAV", "HLM", "TAC", "SNR", "VW", "SYS"], tabs)
        # tap the reef on the chart
        xy = pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const reef=sim.s.pois.find(p=>p.type==='reef'); const c=document.querySelector('#station .main-map canvas'); const r=c.getBoundingClientRect(); const R=Math.min(r.width,r.height)/2-24; const nm=Math.hypot((reef.lat-sim.s.lat)*60,(reef.lon-sim.s.lon)*60*Math.cos(sim.s.lat*Math.PI/180)); const k=R/8; return [r.left+r.width/2+(reef.lon-sim.s.lon)*60*Math.cos(sim.s.lat*Math.PI/180)*k, r.top+r.height/2-(reef.lat-sim.s.lat)*60*k];})()")
        pg.mouse.click(*xy); pg.wait_for_timeout(400)
        check("a tap on a place opens its information box", pg.is_visible("#station .main-info") and "BRG" in pg.inner_text("#station .main-info"), pg.inner_text("#station .main-info") if pg.locator("#station .main-info").count() else "")
        pg.screenshot(path=os.path.join(SHOTS, "main_display_nav.png"))
        pg.mouse.click(*xy); pg.wait_for_timeout(400)
        check("a second tap closes it", not pg.is_visible("#station .main-info"))
        for t in ["HLM", "TAC", "SNR", "VW", "SYS", "NAV"]:
            pg.locator("#station .tabs .btn", has_text=t).first.click(); pg.wait_for_timeout(900)
            check(f"the {t} tab opens", pg.locator("#station .tabs .btn.on").inner_text() == t)
            if t == "HLM": pg.screenshot(path=os.path.join(SHOTS, "main_display_hlm.png"))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
