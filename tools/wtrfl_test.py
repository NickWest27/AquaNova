#!/usr/bin/env python3
"""The WTRFL page of the Sensors station (owner, 2026-12-10): forward and aft hemisphere waterfall, 5/30/60 minute spans, a picked bearing with its audio profile and sound text.
python3 tools/wtrfl_test.py   (screenshots: tools/shots/wtrfl_*.png)"""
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
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const W=await import('./js/pxWtrfl.js');const S=await import('./js/sonar.js');" + code + "})()")
        js("""const s=sim.s; Object.assign(s,{docked:false,at:null,lat:40.2,lon:-72.0,depth:60,targetDepth:60,speed:3,throttle:0.1,sonar:true,heading:0});
          const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); sim.setSonarMode('passive');
          const T=await import('./js/traffic.js'); const traffic=T.traffic; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k});
          traffic.cand=[{id:'t:1',kind:'trawler',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Trawler',size:2,kt:6,A:at(3,1),B:at(3,-1),L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Test',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}];
          traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); return 1""")
        check("the record keeps an hour of rows", js("return S.BTR.rows") == 720)
        pg.evaluate("window.__aq.open('sensors')"); pg.wait_for_timeout(1200)
        IDS = lambda: pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        CLICK = """(a)=>{const [id,fx,fy]=a, cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._ah*s)/2;const h=cv.hitBoxes().find(b=>b.id===id); if(!h) return null; return [ox+(h.x+h.w*fx)*s, oy+(h.y+h.h*fy)*s]}"""
        tap = lambda id, fx=0.5, fy=0.5: pg.mouse.click(*pg.evaluate(CLICK, [id, fx, fy])) or pg.wait_for_timeout(500)
        check("the Sensors station has a WTRFL tab beside SONAR", [i for i in IDS() if i.startswith("tab.")][:2] == ["tab.snr", "tab.wtr"], IDS())
        tap("tab.wtr")
        ids = IDS()
        check("the page has the waterfall, the FWD and AFT toggle and the span keys", all(i in ids for i in ("wtr.plot", "wtr.fwd", "wtr.aft", "key.5MIN", "key.30MIN", "key.60MIN")), ids)
        bx = {h["id"]: h for h in pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes()") if h["id"]}
        check("the toggle buttons are at least 15 px high", bx["wtr.fwd"]["h"] >= 15 and bx["wtr.aft"]["h"] >= 15, bx["wtr.fwd"])
        js("sim.pause(); for(let i=0;i<900;i++) sim.step(1); sim.touch(); return 1"); pg.wait_for_timeout(700)
        n = js("return S.btrRows('ship').rows.length")
        check("the waterfall has rows after 15 minutes", n > 100, n)
        check("it starts on the forward hemisphere with the 5 minute span", js("return [W.ui.side, W.ui.span]") == ["fwd", 300])
        tap("key.30MIN"); check("30 MIN sets the span", js("return W.ui.span") == 1800)
        tap("key.60MIN"); check("60 MIN sets the span", js("return W.ui.span") == 3600)
        tap("key.5MIN"); check("5 MIN sets the span", js("return W.ui.span") == 300)
        # the track: a tap on its tag picks it, and the sound text comes up
        brg = js("const t=S.btrTracks('ship')[0]; const last=t.samples[t.samples.length-1]; return last[1]")
        rel = ((brg - 0 + 540) % 360) - 180
        tap("wtr.plot", (rel + 90) / 180, 0.2)
        r = js("return {brg: W.ui.brg, cid: W.ui.cid}")
        check("a tap near the track picks its bearing and snaps to the track", r["cid"] is not None and abs(r["brg"] - brg) < 3, str(r))
        lines = js("return W.soundText('ship', W.ui.brg)")
        check("the sound information names the screw and how it turns", lines and "TURNING" in lines[0] and "SCREW" in lines[0], str(lines))
        check("the trawler's winch is heard (in the spec's words)", lines and any("WINCH" in l for l in lines), str(lines))
        check("a last line gives the blades and the shaft rate", len(lines) > 1 and "BLADES" in lines[-1], str(lines))
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "wtrfl_fwd.png"))
        check("a bearing with nothing on it has no sound information", js("return W.soundText('ship', 200).length") == 0)
        tap("key.CLEAR"); check("CLEAR drops the picked bearing", js("return W.ui.brg") is None)
        tap("wtr.aft"); check("AFT selects the aft hemisphere", js("return W.ui.side") == "aft")
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "wtrfl_aft.png"))
        tap("wtr.fwd"); check("FWD brings the forward hemisphere back", js("return W.ui.side") == "fwd")
        lv = js("const T=await import('./js/traffic.js'); return T.ownNoise().level")
        check("the page shows the ship's own noise (traffic.ownNoise)", 0.1 < lv < 2.1, lv)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
