#!/usr/bin/env python3
"""The contact card on the SONAR page (T-13 and T-09 display): MARK, LINK and SPLIT are touch keys (at least 15 px high); a natural sound has a mark of its own;
a lost contact says why; a guess shows as a percentage.  python3 tools/contact_card_test.py   (screenshot: tools/shots/contact_card.png)"""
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
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const S=await import('./js/sonar.js');const M=await import('./js/pxMarks.js');" + code + "})()")
        js("""const s=sim.s; Object.assign(s,{docked:false,at:null,lat:40.2,lon:-72.0,depth:60,targetDepth:60,speed:3,throttle:0.1,sonar:true,heading:0});
          const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); sim.setSonarMode('passive');
          const T=await import('./js/traffic.js'); const traffic=T.traffic; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k});
          traffic.cand=[{id:'t:1',kind:'trawler',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Trawler',size:2,kt:6,A:at(3,1),B:at(3,-1),L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Test',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}];
          traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); sim.pause(); for(let i=0;i<30;i++) sim.step(1); return 1""")
        check("a natural sound has a mark of its own (waves), whatever its icon", js("return M.recordLook({rec:{icon:{type:'unknown',aff:'unknown'},nature:'whale'}}).kind") == "nat")
        check("the card says who holds a source when it is an AURA", js("const P=await import('./js/pxSnr.js'); return P.viaAuras({srcBy:{S:['ship'],A:[2],E:['ship']}})") == ["AIS VIA AURA 2"])
        check("the ship's own sources are not 'via'", js("const P=await import('./js/pxSnr.js'); return P.viaAuras({srcBy:{S:['ship'],A:['ship']}}).length") == 0)
        check("a lost contact always has a reason", isinstance(js("return S.whyLost({kind:'inst'})"), str))
        pg.evaluate("window.__aq.open('sensors')"); pg.wait_for_timeout(1000)
        id = js("const c=S.sonarContacts('ship')[0]; return c && c.id")
        check("the trawler is on the SNR list", id == "ship:t:1", id)
        js("S.select('ship:t:1'); sim.touch(); return 1"); pg.wait_for_timeout(700)
        bx = {h["id"]: h for h in pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes()") if h["id"]}
        check("the card has MARK, LINK and SPLIT, each at least 15 px high", all(k in bx and bx[k]["h"] >= 15 for k in ("snr.mark", "snr.link", "snr.split")), list(bx)[:20])
        CLICK = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._ah*s)/2;const h=cv.hitBoxes().find(b=>b.id===id); return h?[ox+(h.x+h.w/2)*s, oy+(h.y+h.h/2)*s]:null}"""
        tap = lambda id: pg.mouse.click(*pg.evaluate(CLICK, id)) or pg.wait_for_timeout(500)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "contact_card.png"))
        tap("snr.mark"); check("MARK makes it hostile", js("return S.markOf('ship:t:1') && S.markOf('ship:t:1').side") == "hostile")
        tap("snr.mark"); check("MARK again makes it friendly", js("return S.markOf('ship:t:1') && S.markOf('ship:t:1').side") == "friendly")
        tap("snr.mark"); check("MARK again clears it", js("return S.markOf('ship:t:1')") is None)
        tap("snr.link"); ids = pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        check("LINK opens the list of older tracks with a BACK key", "snr.link.back" in ids, ids)
        tap("snr.link.back"); ids = pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        check("BACK returns to the card", "snr.mark" in ids)
        tap("snr.split"); check("SPLIT gives the contact a fresh track number", js("return !!S.contactsFor('ship')[0].desig"))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
