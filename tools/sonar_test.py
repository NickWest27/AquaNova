#!/usr/bin/env python3
"""Bridge SNR page: passive contacts, bearing lines, fixes, list and info box, Full sweep, Scan, Source, range.  python3 tools/sonar_test.py"""
import importlib.util, os
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/"
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(T.traffic.cfg&&!window.__det){window.__det=1;T.traffic.rand=()=>0.5;Object.assign(T.traffic.cfg.sensing,{check_s:0,drop_misses:1});}const S=await import('./js/sonar.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:20,targetDepth:20,heading:0,targetHeading:0,auras:[],hull:100}); sim.setTimeScale&&sim.setTimeScale(1)")
    check("a new game starts with the sonar off (owner, 2026-11-29)", js("return sim.s.sonar") is False)
    js("sim.setSonarMode('passive'); return 1")   # bring it up, as the Captain does once under way
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(500)
    pg.evaluate("document.querySelector('button.hs[aria-label=\"MAIN DISPLAY\"]').style.pointerEvents='none'")   # a tap on the centre display opens the Main display (owner, 2026-12-01); the scope's own taps are tested here, as on its SNR tab
    tap = lambda t: pg.locator(f'.bbtn:visible:text-is("{t}")').first.dispatch_event("click")
    tap("SNR"); pg.wait_for_timeout(300)
    check("SNR shows the passive sonar page", pg.locator(".bd-snr:visible").count() >= 1 and "PASSIVE SONAR" in pg.inner_text(".bd-snr:visible .snr-head"))
    check("right desk: ID scan, Send AURA, Deselect and two blanks (the beam is aimed by tapping the scope)", pg.locator(".msc:visible .bbtn").count() == 5 and pg.locator(".msc:visible .bbtn.blank").count() == 2)
    # a quiet sea: nothing yet. Then a big ship 2.5 nm north.
    js("traffic = T.traffic; const s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); window.__at=at; const A=at(2.5,0); traffic.cand=[{id:'t:1',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Container ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Test',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}]; traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})()".replace("traffic = T.traffic;","const traffic=T.traffic;"))
    js("for(let i=0;i<3;i++) sim.step(1)"); pg.wait_for_timeout(200)
    r = js("const c=S.contactsFor('ship').filter(c=>c.id==='ship:t:1'); return c.map(x=>({id:x.id,range:x.range,brg:Math.round(x.bearing),name:x.name}))")
    check("a loud ship is heard as a bearing", len(r) == 1 and abs(r[0]["brg"] - 0) <= 3 or abs(r[0]["brg"] - 360) <= 3, str(r))
    check("with no second listener there is no range", r and r[0]["range"] is None, str(r))
    check("the list shows it as Unknown contact with its age", "Unknown contact" in pg.inner_text(".bd-snr:visible .snr-list:not(.snr-log)"))
    # an AURA 2.5 nm east crosses the bearing: a fix
    js("const s=sim.s; const p=window.__at(0,2.5); s.auras=[{n:1,lat:p.lat,lon:p.lon,mode:'manual',thr:0,target:null,busy:0,bat:100,heading:0}]; for(let i=0;i<3;i++) sim.step(1)"); pg.wait_for_timeout(200)   # holding still: an AURA rushing back in super cruise cannot hear (flow noise)
    r = js("const c=S.contactsFor('ship').filter(c=>c.id==='ship:t:1'); return c.map(x=>({range:x.range,pos:!!x.pos}))")
    check("an AURA on another bearing gives a fix and a range", r and r[0]["pos"] and r[0]["range"] is not None and 2 < r[0]["range"] < 3.2, str(r))
    # tap the symbol: the info box opens
    pos = js("return null"); box = pg.locator(".bd-snr:visible canvas").first.bounding_box()
    hit = pg.evaluate("""(async()=>{ const S=await import('./js/sonar.js'); return null })()""")
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    # the contact is north: tap along its bearing line, 60% out to the ring
    R_ = min(box["width"], box["height"]) / 2 * 0.9
    pg.mouse.click(cx, cy - R_ * 0.35); pg.wait_for_timeout(200)
    sel = js("return S.snr().sel")
    check("a tap on the bearing line selects the contact", sel == "ship:t:1", str(sel))
    check("the info box shows details", pg.locator(".bd-snr:visible .snr-info").is_visible() and "BRG" in pg.inner_text(".bd-snr:visible .snr-info") and "RNG" in pg.inner_text(".bd-snr:visible .snr-info") and pg.locator(".snr-info .in-x").count() == 0)
    pg.locator(".bd-snr:visible .snr-info").first.click(); pg.wait_for_timeout(200)
    check("a tap on the info box closes it", js("return S.snr().sel") is None)
    pg.mouse.click(cx, cy - R_ * 0.35); pg.wait_for_timeout(200); pg.mouse.click(cx, cy - R_ * 0.35); pg.wait_for_timeout(200)
    check("a second tap on the contact closes it too", js("return S.snr().sel") is None)
    js("S.select('ship:t:1')"); pg.wait_for_timeout(300)
    check("ID scan and Deselect appear with a contact picked", pg.locator('.bbtn:visible:text-is("ID scan")').count() == 1 and pg.locator('.bbtn:visible:text-is("Deselect")').count() == 1)
    # scan: the contact is 2.5 nm away, in range; it gets named
    pg.screenshot(path=R + "/tools/shots/sonar_info.png")
    tap("ID scan"); pg.wait_for_timeout(200)
    js("for(let i=0;i<12;i++) sim.step(1)"); pg.wait_for_timeout(200)
    check("a scan in range names the contact", js("return T.traffic.cand[0].ident") is True and "MV Test" in pg.inner_text(".bd-snr:visible .snr-info"))
    tap("Deselect"); pg.wait_for_timeout(200)
    check("Deselect closes the info box", js("return S.snr().sel") is None and pg.locator(".bd-snr:visible .snr-list:not(.snr-log)").is_visible())
    # investigate: an AURA goes to the picked contact, identifies it and stays with it until released
    js("const s=sim.s, A=window.__at(2.5,0), v=T.traffic.cand[0]; v.A=A; v.B=A; v.ident=false; T.traffic.known.delete(v.id); v.scanFixUntil=0; s.auras=[{n:1,lat:s.lat,lon:s.lon,mode:'escort',target:null,busy:0,bat:100,heading:0}]; for(let i=0;i<3;i++) sim.step(1); S.select('ship:t:1'); sim.step(1)"); pg.wait_for_timeout(300)
    check("Send AURA is offered with an AURA out", pg.locator('.bbtn:visible:text-is("Send AURA")').count() == 1 and pg.locator('.bbtn:visible:text-is("Send AURA")').first.is_enabled())
    tap("Send AURA"); pg.wait_for_timeout(200)
    check("the AURA takes the task", js("return sim.s.auras[0].mode") == "trail")
    js("for(let i=0;i<60;i++) sim.step(10)"); pg.wait_for_timeout(200)
    r = js("const w=sim.s.auras[0], v=T.traffic.cand[0]; return {mode:w.mode, nm:Math.hypot((w.lat-v.A.lat)*60,(w.lon-v.A.lon)*60*Math.cos(w.lat*Math.PI/180)), ident:v.ident}")
    check("it closes to about a mile, identifies the contact and stays", r["mode"] == "trail" and 0.8 < r["nm"] < 1.3 and r["ident"] is True, str(r))
    check("the info box says who is investigating", "investigating" in pg.inner_text(".bd-snr:visible .snr-info").lower())
    tap("Recall AURA"); pg.wait_for_timeout(200)
    check("tapping again releases it to formation", js("return sim.s.auras[0].mode") == "escort")
    tap("Send AURA"); pg.wait_for_timeout(200); js("sim.orderAura(1,'manual')")
    check("another task ends the investigation", js("return sim.s.auras[0].mode") == "manual" and js("return sim.trailing('ship','t:1').length") == 0)
    js("sim.orderAura(1,'escort'); sim.trailAura({kind:'ship',id:'t:1'},1); T.traffic.cand[0].dyn=null; T.traffic.cand=[]; for(let i=0;i<14;i++) sim.step(10)")
    check("a contact lost for two minutes is given up", js("return sim.s.auras[0].mode") == "escort")
    js("T.traffic.cand.push({id:'t:1',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Container ship',size:3,kt:10,A:window.__at(2.5,0),B:window.__at(2.5,0),L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Test',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}); S.snr().sel=null; sim.s.auras=[]")
    # active sonar (owner, 2026-11-27) doubles the hearing once its ripple has passed: a small ship at 10 nm (out of the passive ear) is found
    js("const A=window.__at(10,0); const v=T.traffic.cand[0]; v.A=A; v.B=A; v.size=0; v.ident=false; T.traffic.known.delete(v.id); v.scanFixUntil=0; sim.s.auras=[]; for(let i=0;i<3;i++) sim.step(1)")
    n0 = js("return S.contactsFor('ship').filter(c=>c.id==='ship:t:1').filter(c=>!c.lost).length")
    tap("Passive"); pg.wait_for_timeout(200); tap("Active"); pg.wait_for_timeout(200); js("sim.step(1)")   # Mode opens Off / Passive / Active
    nEarly = js("return S.contactsFor('ship').filter(c=>c.id==='ship:t:1').filter(c=>!c.lost).length")   # the ripple has not reached it yet
    js("for(let i=0;i<9;i++) sim.step(1)")
    n1 = js("return S.contactsFor('ship').filter(c=>c.id==='ship:t:1').filter(c=>!c.lost).length")
    check("out of range passive; active finds it once the ripple has spread that far", n0 == 0 and nEarly == 0 and n1 == 1, f"{n0} {nEarly} {n1}")
    check("the SNR page says ACTIVE SONAR", "ACTIVE SONAR" in pg.inner_text(".bd-snr:visible .snr-head"), pg.inner_text(".bd-snr:visible .snr-head"))
    r = js("let n=0; const f=(t)=>{ if(t==='sonar-ping') n++; }; sim.on(f); for(let i=0;i<41;i++) sim.step(1); return {n, power: sim.s.power}")
    check("active pings every 20 s", r["n"] == 2, r)
    pg.locator('.bbtn:visible[data-k="MAPPING"]').first.dispatch_event("click"); pg.wait_for_timeout(200); tap("Active map sweep"); pg.wait_for_timeout(200); js("for(let i=0;i<20;i++) sim.step(1)")   # Map opens the mapping row
    az = js("return S.snr().sweep.az"); check("the sweep turns ten degrees a second", 190 <= az <= 215, str(az))
    js("S.snr().sweep.az=359.5")
    js("for(let i=0;i<12;i++) sim.step(1)")
    check("a finished sweep clears itself", js("return S.snr().sweep") is None)
    js("sim.setSonarMode('passive'); for(let i=0;i<4;i++) sim.step(1)")   # back to passive: the far contact drops out
    check("the faint contact stays on the list a while, marked as faded", js("const c=S.contactsFor('ship').filter(c=>c.id==='ship:t:1'); return c.length===1&&c[0].lost"))
    js("T.traffic.cand[0].size=3")
    # every listener feeds every display: with the ship's sonar off, a ship only the AURA hears still shows, as a bearing from the AURA
    js("const s=sim.s, w=window.__at(0,2.5), A=window.__at(2.5,2.5), v=T.traffic.cand[0]; v.A=A; v.B=A; v.ident=false; T.traffic.known.delete(v.id); s.sonar=false; s.auras=[{n:1,lat:w.lat,lon:w.lon,mode:'escort',target:null,busy:0,bat:100,heading:0}]; for(let i=0;i<3;i++) sim.step(1)")
    r = js("const c=S.contactsFor('ship').filter(c=>c.id==='ship:t:1'); return c.map(x=>({remote:x.remote,lost:x.lost,by:x.byName,pos:!!x.pos}))")
    check("the ship's display shows what an AURA hears", len(r) == 1 and r[0]["remote"] and not r[0]["lost"] and not r[0]["pos"], str(r))
    pg.wait_for_timeout(300); check("and lists it", "Unknown contact" in pg.inner_text(".bd-snr:visible .snr-list:not(.snr-log)"))
    js("sim.s.sonar=true; sim.s.auras=[]; sim.step(1)")
    # source: an AURA
    js("const s=sim.s; const p=window.__at(0,2.5); s.auras=[{n:1,lat:p.lat,lon:p.lon,mode:'escort',target:null,busy:0,bat:100,heading:90}]; sim.step(1)")
    if pg.locator('.bbtn:visible:text-is("Back")').count(): tap("Back"); pg.wait_for_timeout(200)   # close the Map row
    pg.locator('.bbtn:visible[data-k="SOURCE"]').first.dispatch_event("click"); pg.wait_for_timeout(200)
    check("Source lists the ship and the AURA", pg.locator(".snr-srcs:visible .bbtn").count() == 2, pg.inner_text(".snr-srcs"))
    pg.locator(".snr-srcs:visible .bbtn").nth(1).dispatch_event("click"); pg.wait_for_timeout(200)
    check("the map takes the AURA as its source", js("return S.source().id") == 1 and "AURA" in pg.inner_text(".bd-snr:visible .snr-head").upper() or "ALPHA" in pg.inner_text(".bd-snr:visible .snr-head").upper() or js("return S.source().id") == 1)
    # range: the yellow keys on the desk (one master range for NAV and SNR)
    key = lambda k: (pg.locator(f'.hs[aria-label="RANGE {k}"]').dispatch_event("click"), pg.wait_for_timeout(300))
    sr = lambda: pg.evaluate("(async()=>(await import('./js/sonarView.js')).snrRange())()")
    nr = lambda: pg.evaluate("window.__aq.console().nds[0].range")
    r0 = sr(); key("+"); r1 = sr(); key("−")
    check("the yellow + and − keys change the SNR range", r1 < r0 and sr() == r0, f"{r0} {r1}")
    check("the SNR range is the NAV range (one master range)", nr() == sr(), f"{nr()} {sr()}")
    tap("NAV"); pg.wait_for_timeout(300); key("+"); a = nr()
    check("zooming on NAV zooms SNR and the main screen's chart", sr() == a and pg.evaluate("window.__aq.console().nds.every(n=>n.range===%s)" % a))
    key("−"); tap("SNR"); pg.wait_for_timeout(300)
    # the Sensors station opens on the SNR page
    pg.evaluate("window.__aq.open('sensors')"); pg.wait_for_timeout(500)
    check("the Sensors station's main page is the SONAR page", pg.locator(".tabs .btn.on", has_text="SONAR").count() >= 1 and pg.locator(".tabs .btn", has_text="AURAs").count() >= 1)
    # Scan site (moved from the old "Sites and scans" page): shown when the ship is at a site it has not scanned
    r = js("const s=sim.s, p=s.pois.find(q=>q.type!=='dock'); s.at=p; s.lat=p.lat; s.lon=p.lon; return p.name")
    pg.wait_for_timeout(1500)
    pg.locator('#station .bc:visible button[data-k="MAPPING"]').first.tap(); pg.wait_for_timeout(300)
    site = pg.locator('#station .bc:visible button:text-is("Passive scan")')
    vis = site.count() > 0 and site.first.is_visible()
    if vis: site.first.tap(); pg.wait_for_timeout(400)
    done = js("const F=await import('./js/findings.js'); return F.scanned(sim.s.at)")
    check("at a site the SONAR page offers Passive scan, and it files the scan", vis and done, f"{r} vis={vis} done={done}")
    check("the old Sites and scans tab is gone", pg.locator("#station .tabs .btn", has_text="Sites").count() == 0)
    # the chart's memory: a contact that drops out stays on the chart, faded, for a minute, then goes (no blinking at the edge of range)
    r = js("""const s=sim.s; const A=window.__at(3,0); const v={id:'t:h',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:2,kt:0,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'Hold',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9};
      T.traffic.cand.push(v); for(let i=0;i<3;i++) sim.step(1); const on=()=>T.chartShips().find(a=>a.v===v); const heard=!!on()&&!on().stale;
      const far=window.__at(40,0); v.A=far; v.B=far; for(let i=0;i<20;i++) sim.step(1); const mid=on(); const midStale=!!(mid&&mid.stale);
      for(let i=0;i<60;i++) sim.step(1); const gone=!on(); T.traffic.cand=T.traffic.cand.filter(x=>x!==v); return {heard, midStale, gone}""")
    check("chart memory: a contact that drops out stays on the chart, faded, then goes after a minute", r["heard"] and r["midStale"] and r["gone"], r)
    # the full sweep is a mapping sweep (owner, 2026-11-27): a big power draw, the chart filled in to 12 nm, done in about 36 s; it does not help hearing
    r = js("""const s=sim.s; s.at=null; S.setSource('ship'); S.stopSweep(); sim.setSonarMode('passive'); sim.step(1); const p0=s.power, f0=sim.fineNm();
      S.startSweep(); sim.step(1); const p1=s.power, f1=sim.fineNm(); const t0=s.clock; for(let i=0;i<120&&S.snr().sweep;i++) sim.step(1);
      const took=s.clock-t0; for(let i=0;i<10;i++) sim.step(1); return {p0,p1,f0,f1,took,f2:sim.fineNm()}""")
    check("full sweep: a big power draw while it runs", r["p1"] - r["p0"] >= 25, r)
    check("full map sweep: the live mapping ring stays 4 nm (the sweep charts out to 8 nm wedge by wedge: sonar_modes_test)", r["f0"] == 4 and r["f1"] == 4 and r["f2"] == 4, r)
    check("full sweep takes about 36 s", 34 <= r["took"] <= 40, r)
    # active costs: a poacher inside 24 nm runs, a hostile inside 36 nm comes for us
    r = js("""const s=sim.s, at=window.__at; const mk=(id,kind,n)=>({id,kind,faction:'x',factionName:'X',stance:'hostile',label:kind==='poacher'?'Poacher':'Raider',size:2,kt:12,A:at(n,0),B:at(n,0),L:1,phase:0,boldness:kind==='poacher'?1:0,ais:false,bias:0,name:id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9});
      const P=mk('t:p','poacher',-15), H=mk('t:r','raider',-20); sim.step(1); T.traffic.cand.push(P,H);   // south, at sea (north is Cape Cod)
      const d=(v)=>{ const p=T.posAt(v,s.clock); const dy=(p.lat-s.lat)*60, dx=(p.lon-s.lon)*60*Math.cos(s.lat*Math.PI/180); return Math.hypot(dx,dy); };
      const p0=d(P), h0=d(H); sim.setSonarMode('active'); for(let i=0;i<120;i++) sim.step(1); const out={spooked:!!P.spooked, drawn:!!H.drawn, p0, p1:d(P), h0, h1:d(H)};
      sim.setSonarMode('passive'); T.traffic.cand=T.traffic.cand.filter(x=>x!==P&&x!==H); return out""")
    check("active ping: a poacher hears it and runs (bold or not)", r["spooked"] and r["p1"] > r["p0"], r)
    check("active ping: a hostile hears it and comes for us", r["drawn"] and r["h1"] < r["h0"], r)
    pg.screenshot(path=R + "/tools/shots/sonar_station.png")
    # DSP puts it on the main screen
    pg.locator('.hs[aria-label="DSP"]').dispatch_event("click"); pg.wait_for_timeout(300)   # the round trackpad on the desk
    check("DSP shows the sonar page on the main screen", pg.locator(".bm-view .bd-snr:visible").count() == 1)
    pg.screenshot(path=R + "/tools/shots/sonar.png")
    check("no page errors", not errs, str(errs))
    b.close()
print("\nFAILED: " + ", ".join(fails) if fails else "\nAll checks passed."); raise SystemExit(1 if fails else 0)
