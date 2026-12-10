#!/usr/bin/env python3
"""B-012: one look for a contact on every page (pxMarks.js contactLook / recordLook); the SNR page lists only contacts the sonar hears (S, or M).
python3 tools/same_icon_test.py"""
import importlib.util, os
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/?intake=0"
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(T.traffic.cfg&&!window.__det){window.__det=1;T.traffic.rand=()=>0.5;Object.assign(T.traffic.cfg.sensing,{check_s:0,drop_misses:1});}const S=await import('./js/sonar.js');const M=await import('./js/pxMarks.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1000)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    # the look: the record's icon becomes the mark, the same whichever page asks
    r = js("""const un={type:'unknown',aff:'unknown',faint:true}, sh={type:'surface',aff:'hostile',faint:false}, sb={type:'sub',aff:'friendly',faint:false};
      return {un:M.iconLook(un), sh:M.iconLook(sh), sb:M.iconLook(sb), rec:M.recordLook({rec:{icon:sh},lost:true})}""")
    check("an unidentified contact is a faint ?", r["un"]["kind"] == "unid" and r["un"]["faint"], str(r["un"]))
    check("an identified hostile surface ship is a ship in the hostile colour, not faint", r["sh"]["kind"] == "ship" and not r["sh"]["faint"] and r["sh"]["col"] != r["un"]["col"], str(r["sh"]))
    check("a submarine is a sub", r["sb"]["kind"] == "sub")
    check("a lost contact's mark is faint", r["rec"]["faint"])
    # the SNR list: a loud ship is heard by sonar
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:20,targetDepth:20,heading:0,targetHeading:0,auras:[],hull:100}); sim.setTimeScale&&sim.setTimeScale(1); sim.setSonarMode('passive'); return 1")
    js("const traffic=T.traffic; const s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); window.__at=at; const A=at(2.5,0); traffic.cand=[{id:'t:1',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Container ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Test',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}]; traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); for(let i=0;i<3;i++) sim.step(1); return 1")
    r = js("return {all:S.contactsFor('ship').map(c=>[c.id,!!(c.rec&&c.rec.hasSonar)]), snr:S.sonarContacts('ship').map(c=>c.id), recs:S.contactsFor('ship').every(c=>c.rec&&c.rec.icon)}")
    check("a ship the sonar hears is on the SNR list (S)", "ship:t:1" in r["snr"], str(r))
    check("every contact carries the shared record with its icon", r["recs"], str(r))
    # not sonar: a contact held by AIS alone
    js("const c=S.contactsFor('ship').find(c=>c.id==='ship:t:1'); window.__keep=c; return 1")
    r = js("return S.sonarContacts('ship').every(c=>c.kind==='inst'||c.rec.hasSonar)")
    check("the SNR list has only contacts with sonar", r)
    check("no page errors", not errs, str(errs)); b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
