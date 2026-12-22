#!/usr/bin/env python3
"""WTRFL and the sonar display share one set of contacts and one selection (owner, B-100 and B-101) of the Sensors station (owner, 2026-12-10): forward and aft hemisphere waterfall, 5/30/60 minute spans, a picked bearing with its audio profile and sound text.
python3 tools/wtrfl_select_test.py"""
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
        pg.evaluate("window.__aq.open('sensors')"); pg.wait_for_timeout(1200)
        CLICK = """(a)=>{const [id,fx,fy]=a, cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._ah*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return [ox+(h.x+h.w*fx)*s, oy+(h.y+h.h*fy)*s]}"""
        tap = lambda id, fx=0.5, fy=0.5: pg.mouse.click(*pg.evaluate(CLICK, [id, fx, fy])) or pg.wait_for_timeout(500)
        P = "const V=await import('./js/tacView.js'); const T=await import('./js/traffic.js');"
        js("sim.pause(); for(let i=0;i<120;i++) sim.step(1); sim.touch(); return 1")
        r = js("const t=S.btrTracks('ship').map(x=>x.id), c=S.sonarContacts('ship').map(x=>x.id); return {t,c}")
        check("B-100: the ship heard on the waterfall is a contact on the sonar display", "ship:t:1" in r["t"] and "ship:t:1" in r["c"], r)
        # a loud vessel behind land: found nowhere. Look for a place near the dock where the coast is between.
        r = js(P + """const F=(await import('./js/seafloor.js')).seafloor; const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); const keep={lat:s.lat,lon:s.lon}; let spot=null;
          for(let dy=-12;dy<=12&&!spot;dy++) for(let dx=-12;dx<=12&&!spot;dx++){ const a={lat:dk.lat+dy/60,lon:dk.lon+dx/44}; if((F.depthAt(a.lat,a.lon)||0)<8) continue; for(let b=0;b<360;b+=30){ const p={lat:a.lat+3*Math.cos(b*Math.PI/180)/60, lon:a.lon+3*Math.sin(b*Math.PI/180)/(60*Math.cos(a.lat*Math.PI/180))}; if((F.depthAt(p.lat,p.lon)||0)>8 && F.crossesCoast(a,p,0.3) && F.crossesCoast(p,a,0.3)){ spot={a,p,b}; break; } } }
          if(!spot) return null; Object.assign(s,{lat:spot.a.lat,lon:spot.a.lon,depth:5,targetDepth:5,speed:0,throttle:0,heading:0}); const R=await import('./js/btr.js'); R.resetBtr();
          const v={id:'t:land',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:8,A:spot.p,B:spot.p,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Land',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:5};
          T.traffic.cand=[v]; T.traffic.candKey=(()=>{const c=T.traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); for(let i=0;i<120;i++) sim.step(1);
          const rows=S.btrRows('ship',10).rows, bn=Math.round(spot.b/2)%180; const peak=Math.max(...rows.map(r=>r[bn])), floor=R.ambientFloor('ship'); const listed=S.sonarContacts('ship').some(c=>c.id==='ship:t:land'); const d=v.det&&v.det.ship;
          Object.assign(s,{lat:keep.lat,lon:keep.lon,depth:60,targetDepth:60}); return {peak,floor,listed,snr:d&&d.snr,land:d&&d.land,tracks:S.btrTracks('ship').map(x=>x.id)}""")
        check("B-100: a loud vessel behind land is on neither page (no line, no tag, no contact)", r is not None and r["land"] and not r["listed"] and r["peak"] < r["floor"] + 0.08 and "ship:t:land" not in r["tracks"], r)
        js(P + """const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); const mk=(id,n,e)=>({id,kind:'trawler',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Trawler',size:2,kt:6,A:at(n,e),B:at(n,e),L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:3});
          const R=await import('./js/btr.js'); R.resetBtr(); T.traffic.cand=[mk('t:1',3,1), mk('t:2',-1,-3)]; T.traffic.candKey=(()=>{const c=T.traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); for(let i=0;i<120;i++) sim.step(1); S.snr().sel=null; s.selContact=null; return 1""")
        # B-101: picked on the sonar list, shown on the waterfall
        js("S.select('ship:t:2'); return 1"); tap("tab.wtr")
        r = js("const t=S.btrTracks('ship').find(x=>x.id==='ship:t:2'); return {cid:W.ui.cid, side:W.ui.side, brg:W.ui.brg, want:t.samples[t.samples.length-1][1], sel:sim.s.selContact}")
        check("B-101: a contact picked on the sonar is picked on the waterfall (its side of the ship, its bearing), and is the scope target", r["cid"] == "ship:t:2" and r["side"] == "aft" and abs(r["brg"] - r["want"]) < 1 and r["sel"] == "ship:t:2", r)
        check("B-101: TAC follows it too", js(P + "return [V.view.sel, V.view.byTac]") == ["ship:t:2", False])
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "wtrfl_selected.png"))
        # and picked on the waterfall, shown on the sonar: a finger 8 art pixels off the line still takes it
        tap("wtr.fwd"); brg = js("const t=S.btrTracks('ship').find(x=>x.id==='ship:t:1'); return t.samples[t.samples.length-1][1]")
        rel = ((brg + 180) % 360) - 180
        tap("wtr.plot", (rel + 90) / 180 + 8 / 204, 0.5)
        r = js("return {sel:S.snr().sel, picked:S.selected()&&S.selected().id, tgt:sim.s.selContact, cid:W.ui.cid}")
        check("B-101: a tap near a line on the waterfall selects that contact on the sonar", r["sel"] == r["picked"] == r["tgt"] == r["cid"] == "ship:t:1", r)
        tap("tab.snr"); ids = pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id)")
        check("the SONAR page opens with its card for that contact", "snr.card" in ids, ids)
        js("S.select('ship:t:1'); return 1"); tap("tab.wtr")
        check("clearing the selection on the sonar clears the waterfall", js("return [S.snr().sel, W.ui.cid, sim.s.selContact]") == [None, None, None])
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
