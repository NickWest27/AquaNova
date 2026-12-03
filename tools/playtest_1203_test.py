#!/usr/bin/env python3
"""Playtest batch 2026-12-03.  python3 tools/playtest_1203_test.py
(old docstring: The Main display page (owner, 2026-12-01): a tap on the bridge's centre display opens it on the page the desk shows; its tabs are
NAV, HLM, TAC, SNR, VW and SYS; on NAV a tap on a place opens its information box and a second tap closes it.   python3 tools/main_display_test.py)"""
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
        # 1: controls under each tab of the Main display
        for t, want in [("NAV", ["CTR", "N UP", "LNAV"]), ("HLM", ["Port"]), ("TAC", []), ("SNR", []), ("VW", ["Lights"]), ("SYS", ["Lights", "Sonar"])]:
            pg.locator("#station .tabs .btn", has_text=t).first.click(); pg.wait_for_timeout(900)
            n = pg.locator("#station .main-view .bbtn").count(); txt = pg.locator("#station .main-view .bbtn").all_inner_texts()
            check(f"the {t} tab has controls at the bottom", n >= (1 if t == "VW" else 2) and all(any(w.lower() in x.lower() for x in txt) for w in want), txt)
        # 7 and 9: speed, ordered depth and super cruise survive a save and a reload
        pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const s=sim.s; Object.assign(s,{docked:false,speed:12,throttle:0.85,targetDepth:140,depth:90,cruise:false}); const P=await import('./js/persist.js'); P.snapshotSim();})()")
        r = pg.evaluate("(async()=>{const P=await import('./js/persist.js'); const sim=(await import('./js/sim.js')).sim; const s=sim.s; s.speed=0; s.throttle=0; s.targetDepth=s.depth; P.restoreSim(); return {sp:s.speed, th:s.throttle, td:s.targetDepth}})()")
        check("a reload keeps the speed, the throttle and the ordered depth", abs(r["sp"] - 12) < 0.2 and abs(r["th"] - 0.85) < 0.01 and r["td"] == 140, r)
        # 8: super cruise engages at once (no wait for the AURAs) and a far AURA plans an intercept along the route
        r = pg.evaluate("""(async()=>{const T=await import('./js/sim.js'); const sim=T.sim, s=sim.s; Object.assign(s,{docked:false,depth:200,targetDepth:200,speed:20,throttle:1,cruise:false,wpt:null});
          const c=s.pois.find(p=>p.name==='Deep Trench Alpha'); Object.assign(s,{lat:c.lat,lon:c.lon,heading:0,targetHeading:0}); s.auras=[{n:1,name:'A1',lat:s.lat+0.2,lon:s.lon,mode:'escort',bat:100,heading:0}];
          const r0=sim.engageCruise ? sim.engageCruise() : (sim.setCruise ? sim.setCruise(true) : null);
          for(let i=0;i<600;i++){sim.step(0.1);} const w=s.auras[0]; return {r0, cruise:s.cruise, spool:s.spool, speed:s.speed, hold:s.holdSaid, lostFrom:w&&w.lostFrom?{cruise:w.lostFrom.cruise}:null, lost:w&&w.lost}})()""")
        check("super cruise engages at once and spools with an AURA far off (no hold); the AURA, out of link, plans for a ship in super cruise", r["cruise"] and not r["hold"] and r["spool"] >= 0.99 and r["speed"] > 40 and bool(r["lostFrom"]) and r["lostFrom"]["cruise"], r)
        # 12: speed, depth, heading stack on each AURA card (the Sensors/AURA station)
        r = pg.evaluate("""(async()=>{const sim=(await import('./js/sim.js')).sim; window.__aq.scene('aura'); await new Promise(r=>setTimeout(r,900)); const t=document.querySelector('.wk-tile'); return t ? {st: !!t.querySelector('.wk-st'), txt:t.querySelector('.wk-st') ? t.querySelector('.wk-st').textContent : ''} : null})()""")
        check("each AURA card has a speed, depth and heading stack on the right", bool(r) and r["st"], r)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
