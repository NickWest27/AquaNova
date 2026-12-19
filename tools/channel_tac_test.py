#!/usr/bin/env python3
"""The channel buoys are on the NAV chart and the synthetic view only (owner, 2026-12-14: no buoys on TAC): the TAC, SNR and phone PED code does not use the channels, and on the Main display page the TAC picture is the same
with the ship in a channel as with the ship far away, while the NAV picture gains red and green buoy dots.   python3 tools/channel_tac_test.py"""
import os, sys, re
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
def main():
    users = sorted({os.path.relpath(os.path.join(d, f), ROOT) for top in ("tablet", "ped") for d, _, fs in os.walk(os.path.join(ROOT, top)) for f in fs if f.endswith(".js") and re.search(r"channelNav|/channels\.js|buoysNear", open(os.path.join(d, f), encoding="utf-8", errors="ignore").read())})
    ok = {"tablet/js/channelNav.js", "tablet/js/channels.js", "tablet/js/pxNav.js", "tablet/js/synth.js", "tablet/js/sim.js", "tablet/js/portOrders.js"}   # portOrders.js (B-062: "take us out" follows the channel) is route code too
    check("only the NAV chart, the synthetic view and the route code use the channels (not TAC, SNR or the phone PED)", set(users) <= ok, users)
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        pg.wait_for_function("(async()=>{const S=await import('./js/seafloor.js'); const C=await import('./js/channelNav.js'); return S.seafloor.ready && C.channelsReady();})()", timeout=30000)
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const C=await import('./js/channelNav.js'); " + code + "})()")
        pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(1500)
        HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._ah*s)/2;const h=cv.hitBoxes().find(b=>b.id===id); return h?[ox+(h.x+h.w/2)*s, oy+(h.y+h.h/2)*s]:null}"""
        COUNT = """()=>{const cv=document.querySelector('#station canvas.px-screen'), g=cv.getContext('2d'), d=g.getImageData(0,0,cv.width,cv.height).data; let red=0, green=0; for(let i=0;i<d.length;i+=4){ const r=d[i],gg=d[i+1],bb=d[i+2]; if(r>240&&gg<10&&Math.abs(bb-77)<8) red++; else if(Math.abs(r-61)<6&&Math.abs(gg-220)<6&&Math.abs(bb-132)<6) green++; } return {red, green}}"""
        def at(where):
            if where == "channel": js("const c=C.allChannels().find(c=>c.id==='woodshole'); const m=c.pts[Math.floor(c.pts.length/2)]; Object.assign(sim.s,{lat:m.lat,lon:m.lon,docked:false,at:null,heading:200}); (await import('./js/sonarView.js')).setSnrRangeAll(2); sim.touch(); return 1")
            else: js("Object.assign(sim.s,{lat:40.0,lon:-69.0,docked:false,at:null,heading:200}); (await import('./js/sonarView.js')).setSnrRangeAll(2); sim.touch(); return 1")
            pg.wait_for_timeout(900)
        res = {}
        for tab in ("nav", "tac"):
            for where in ("far", "channel"):
                at(where); pg.mouse.click(*pg.evaluate(HB, "tab." + tab)); pg.wait_for_timeout(1200); res[(tab, where)] = pg.evaluate(COUNT)
        nav_gain = res[("nav", "channel")]["green"] - res[("nav", "far")]["green"], res[("nav", "channel")]["red"] - res[("nav", "far")]["red"]
        tac_gain = res[("tac", "channel")]["green"] - res[("tac", "far")]["green"], res[("tac", "channel")]["red"] - res[("tac", "far")]["red"]
        check("NAV still draws the buoys: red and green dots appear with the ship in the channel", nav_gain[0] > 20 and nav_gain[1] > 20, (nav_gain, res))
        # TAC draws that same green for other things near the coast (land and place marks), so green cannot tell a buoy; red can, and the scan above proves TAC never loads the channel module
        check("TAC draws no buoy dots: no red pixels more with the ship in the channel", tac_gain[1] == 0, (tac_gain, res))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
