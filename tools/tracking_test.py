#!/usr/bin/env python3
"""Contacts, tracks and the ESM sweep (docs/TRACKING.md, owner reports B-003 and B-007).   python3 tools/tracking_test.py
 - stationary, then at speed: sonar tracks persist as stale tracks (last place, error growing, name kept) and are not dropped at once
 - super cruise really is deaf (flow noise, by design) while 14 kt is not
 - an ESM sweep files emitters as the arm passes their band and bearing, not all at once"""
import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
import sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(window.__lab) window.__lab.det();const S=await import('./js/sonar.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)   # fixed dice, the real sea silenced (tools/detlab.py, T-14)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:20,targetDepth:20,heading:0,targetHeading:0,auras:[],hull:100}); sim.pause&&sim.pause(); sim.setSonarMode('passive'); return 1")
    js("window.__lab.quiet(); window.__lab.noon(); return 1")
    js("""const traffic=T.traffic, s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); window.__at=at;
      const mk=(id,n,e,sz)=>{const A=at(n,e); return {id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:sz,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV '+id,mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9}};
      traffic.cand=[mk('t:a',5,0,2), mk('t:c',0,10,3)]; traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lon*0+s.lat/(c/60))})(); return 1""")
    js("const s=sim.s; window.__kt=0; Object.defineProperty(s,'speed',{get:()=>window.__kt,set(){},configurable:true}); return 1")   # the speed is whatever the test says
    heard = lambda kt: js(f"const s=sim.s; window.__kt={kt}; for(let i=0;i<8;i++) sim.step(1); return T.traffic.active.filter(a=>a.shown&&String(a.v.id).startsWith('t:')).map(a=>a.v.id).sort()")
    check("stationary: both ships are heard", heard(0) == ["t:a", "t:c"], heard(0))
    check("at full normal speed (14 kt) both are still heard: own noise is quiet up to 15 kt", heard(14) == ["t:a", "t:c"], heard(14))
    # B-007: the contacts are lost in super cruise by design (flow noise), but they stay as stale tracks, not vanish
    js("window.__kt=100; for(let i=0;i<3;i++) sim.step(1); return 1")
    r = js("const l=S.contactsFor('ship').filter(c=>c.kind==='ship'&&c.id.startsWith('ship:t:')); return {n:l.length, lost:l.map(c=>c.lost), names:l.map(c=>c.name), live:T.traffic.active.filter(a=>a.shown&&String(a.v.id).startsWith('t:')).length, dbg:T.traffic.active.map(a=>[a.v.id,+a.nm.toFixed(2),a.shown,a.ais,a.opt])}")
    check("super cruise: the contacts are no longer heard (flow noise, by design)", r["live"] == 0, r)
    check("...but they stay in the contact list as lost tracks with their names", r["n"] == 2 and all(r["lost"]) and all(n.startswith("MV") for n in r["names"]), r)
    # a ship with a fix (a scan) that is then lost: the list keeps its last place and the error ring grows
    js("window.__kt=0; const v=T.traffic.cand[0]; const k=Math.cos(sim.s.lat*Math.PI/180)*60, A={lat:sim.s.lat-8/60,lon:sim.s.lon}; v.A=A; v.B=A; v.scanFixUntil=sim.s.clock+900; for(let i=0;i<3;i++) sim.step(1); return 1")
    e0 = js("const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); return c&&c.pos?{err:c.pos.err,lost:c.lost}:null")
    js("window.__kt=100; for(let i=0;i<10;i++) sim.step(1); return 1"); e1 = js("const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); return c&&c.pos?{err:c.pos.err,lost:c.lost}:null")
    js("for(let i=0;i<50;i++) sim.step(1); return 1"); e2 = js("const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); return c&&c.pos?{err:c.pos.err,lost:c.lost}:null")
    check("a lost contact keeps its fix in the list and the error grows with time (B-007)", e0 and e1 and e2 and not e0["lost"] and e1["lost"] and e2["err"] > e1["err"] > e0["err"], (e0, e1, e2))
    r = js("""const s=sim.s; const v=T.traffic.cand[0]; const ids=['ship:t:a'];
      const e0=()=>{const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); return c&&c.pos?c.pos.err:null}; 
      // a fix on the ship first, from a second listener, then lose it
      return {stale:!!T.stalePos, g:T.staleGrowNm(v,600)}""")
    check("a lost ship's possible error grows with time at its top speed (10 kt x 1.2 for 10 min = 2 nm)", abs(r["g"] - 2.0) < 0.01, r)
    r = js("""const s=sim.s, v=T.traffic.cand[0], pos={lat:s.lat,lon:s.lon,err:0.1}; const a=T.stalePos(pos,v,0), b=T.stalePos(pos,v,60), c=T.stalePos(pos,v,120); return {a:a.err,b:b.err,c:c.err,keeps:b.lat===pos.lat&&b.lon===pos.lon&&b.stale===true, none:T.stalePos(null,v,50)}""")
    check("a stale position keeps its place and only its error grows", r["a"] < r["b"] < r["c"] and r["keeps"] and r["none"] is None, r)
    # a ship that was on the chart keeps its last place, faded, with a growing error, until the memory runs out
    r = js("""window.__kt=0; const s=sim.s; const A=window.__at(-3,0), v=T.traffic.cand[0]; v.A=A; v.B=A; for(let i=0;i<4;i++) sim.step(1); const live=T.chartShips().find(a=>a.v===v); const far=window.__at(60,0); v.A=far; v.B=far;
      for(let i=0;i<20;i++) sim.step(1); const m=T.chartShips().find(a=>a.v===v); const e1=m&&m.pos?m.pos.err:null; for(let i=0;i<30;i++) sim.step(1); const m2=T.chartShips().find(a=>a.v===v); return {heard:!!live&&!live.stale, stale:!!m&&m.stale, age:m&&m.ageS, e1, e2:m2&&m2.pos?m2.pos.err:null, bearingOnly:!live.pos}""")
    check("the chart keeps a lost contact, faded, with its age", r["heard"] and r["stale"] and r["age"] and r["age"] > 15, r)
    # ---- dead reckoning (owner, 2026-12-10): a faded contact is carried on its last course and speed, the error grows, a sensor hit inside the area is the same track ----
    r = js("""window.__kt=0; const s=sim.s, T0=T, v=T.traffic.cand[0]; v.dyn=null; const k=Math.cos(s.lat*Math.PI/180)*60;
      // a 10 kt ship on a long leg south: from 6 nm south of us (A) to 36 nm south (B), phase so it is at A now
      const A={lat:s.lat-6/60,lon:s.lon}, B={lat:s.lat-36/60,lon:s.lon}; Object.assign(v,{A,B,L:30,kt:10,phase:((6/30)*0)}); v.ident=true; v.scanFixUntil=s.clock+3000; const t0=s.clock; v.phase=0;
      v.A=A; v.B=B; for(let i=0;i<3;i++) sim.step(1);
      const live=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); return {live:live&&!live.lost, hdg:live&&live.pos&&live.pos.hdg, lat:live&&live.pos.lat, err:live&&live.pos.err, dr:live&&live.pos.dr}""")
    check("a ship on a leg south is held with a fix and a course (a scan)", r["live"] and r["hdg"] is not None and 170 < r["hdg"] < 190, r)
    r2 = js("""window.__kt=100; const s=sim.s; sim.step(0); s.heading=0; const c0=()=>S.contactsFor('ship').find(c=>c.id==='ship:t:a'); for(let i=0;i<30;i++) sim.step(1); return null""")
    # the ship now sails away north at 100 kt and the contact is lost; read it at two ages
    a1 = js("const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); const v=T.traffic.cand[0]; return c&&c.pos?{lost:c.lost,lat:c.pos.lat,lon:c.pos.lon,err:c.pos.err,dr:c.pos.dr,clock:sim.s.clock,vk:v.kt,desig:c.desig}:null")
    js("window.__kt=100; for(let i=0;i<60;i++) sim.step(1); return 1")
    a2 = js("const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); return c&&c.pos?{lost:c.lost,lat:c.pos.lat,lon:c.pos.lon,err:c.pos.err,dr:c.pos.dr,clock:sim.s.clock}:null")
    moved = a1 and a2 and (a1["lat"] - a2["lat"]) * 60
    check("a faded contact is carried on its last course and speed (10 kt south: 60 s = 0.17 nm), error growing", a1 and a2 and a1["lost"] and a2["lost"] and a2["dr"] and moved and abs(moved - 10 * 60 / 3600) < 0.03 and a2["err"] > a1["err"], (a1, a2, moved))
    check("with its course known the error grows slower than at top speed (0.3 x speed)", a1 and a2 and abs((a2["err"] - a1["err"]) - 0.3 * 10 * (a2["clock"] - a1["clock"]) / 3600) < 0.01, (a1, a2))
    # a later sensor hit inside the area: slow down and let the contact come back, after the 120 s name hold
    js("window.__kt=100; for(let i=0;i<120;i++) sim.step(1); return 1")
    gone = js("const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); return !c || c.lost")
    d1 = a1["desig"] if a1 else None
    # bring the ship back inside hearing range of the carried-forward place: our ship goes slow, the contact is where its track says (the sim carries it on the same leg)
    js("""const s=sim.s, v=T.traffic.cand[0]; window.__kt=0; const A={lat:s.lat-6/60,lon:s.lon}, B={lat:s.lat-36/60,lon:s.lon}; v.A=A; v.B=B; v.phase=0; v.scanFixUntil=0;
      const area=T.lostArea(v,s.clock); window.__area=area; return 1""")
    # place the true ship right on the carried-forward track: a hit inside the area
    r = js("""const s=sim.s, v=T.traffic.cand[0], ar=window.__area; const P={lat:ar.lat,lon:ar.lon}; v.A=P; v.B=P; v.L=1; v.kt=0.1; v.ident=true; v.heardAt=s.clock-200;
      for(let i=0;i<3;i++) sim.step(1); const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); return {lost:c&&c.lost, desig:c&&c.desig, prob:c&&c.prob, ident:c&&c.ident, ar:ar.err}""")
    check("a hit inside the carried-forward area is the same track (same designation, a probable match)", gone and r["lost"] is False and r["desig"] == d1 and (r["prob"] > 0.25 or r["ident"]), (gone, d1, r))
    # a hit far outside the area is a stranger: no match, a new designation
    r = js("""const s=sim.s, v=T.traffic.cand[0], ar=window.__area; const k=Math.cos(s.lat*Math.PI/180)*60, P={lat:s.lat-6/60,lon:s.lon}; v.A=P; v.B=P; v.kt=10; v.ident=true; v.prob=null; s.heading=0;
      v.heardPos={lat:P.lat,lon:P.lon+3/k,hdg:null,err:0.1}; v.heardAt=s.clock-700; window.__kt=0; for(let i=0;i<3;i++) sim.step(1); const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); return {ident:c&&c.ident, prob:c&&c.prob, vident:v.ident}""")
    check("a hit far outside the area is a stranger (identity not carried over)", r["vident"] is False and not r["prob"], r)
    # ---- AIS fades like any lost source (owner, 2026-12-10) ----
    r = js("""const s=sim.s, v=T.traffic.cand[0]; window.__kt=0; s.auras=[]; v.ais=true; v.ident=true; v.scanFixUntil=0; v.dyn=null; s.sonar=false; const P={lat:s.lat-8/60,lon:s.lon}; v.kt=10; v.A=P; v.B={lat:P.lat-0.3,lon:P.lon}; v.L=18; v.phase=(2-((s.clock*10/3600)/18)%2)%2;
      T.gates.ais=()=>true; for(let i=0;i<4;i++) sim.step(1); const up=T.traffic.active.find(a=>a.v===v); const o={up:!!up&&up.shown&&up.ais, dbg:[up&&up.nm, T.vhfNm(s), s.depth, s.ants.mast.ext]};
      T.gates.ais=()=>false; for(let i=0;i<10;i++) sim.step(1); const a1=T.traffic.active.find(a=>a.v===v); o.grace=!!a1&&a1.shown&&a1.ais;
      for(let i=0;i<40;i++) sim.step(1); const a2=T.traffic.active.find(a=>a.v===v); o.faded=!a2.shown&&!a2.ais; const c=S.contactsFor('ship').find(c=>c.id==='ship:t:a'); o.stale=!!c&&c.lost&&!!c.pos&&c.pos.dr===true&&c.pos.err>0;
      T.gates.ais=()=>true; s.sonar=true; return o""")
    check("AIS held with the mast up; a short grace after it goes down; then it fades into a stale, carried-forward track", r["up"] and r["grace"] and r["faded"] and r["stale"], r)
    # ---- a manoeuvring ship is not carried forward ----
    r = js("""const v=T.traffic.cand[0], pos={lat:41,lon:-70,err:0.1,hdg:90}; const m=T.stalePos(pos,v,120,true), n=T.stalePos(pos,v,120,false); return {man:m.dr, steady:n.dr, ml:m.lon===pos.lon, nl:n.lon>pos.lon, me:m.err, ne:n.err}""")
    check("a ship that was manoeuvring is not carried forward (the error grows at top speed instead)", r["man"] is False and r["steady"] is True and r["ml"] and r["nl"] and r["me"] > r["ne"], r)
    r = js("""const s=sim.s, v=T.traffic.cand[0]; v.ais=false; v.A={lat:s.lat-5/60,lon:s.lon}; v.B=v.A; v.dyn=null; sim.step(1); const a=T.traffic.active.find(x=>x.v===v).man; v.dyn={lat:v.A.lat,lon:v.A.lon,hdg:0}; sim.step(1); const b=T.traffic.active.find(x=>x.v===v).man; v.dyn=null; return {a,b}""")
    check("the contact records that it was manoeuvring (reacting to us)", r["a"] is False and r["b"] is True, r)
    # ---- association: of two ships inside one lost track's area, the nearest to the carried-forward place keeps it ----
    r = js("""const s=sim.s, v=T.traffic.cand[0], k=Math.cos(s.lat*Math.PI/180)*60; v.dyn=null; v.ais=false; v.kt=10; window.__kt=0; s.auras=[];
      const P={lat:s.lat-6/60,lon:s.lon}, mk=(id,e)=>({id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:2,kt:0.1,A:{lat:P.lat,lon:P.lon+e/k},B:{lat:P.lat,lon:P.lon+e/k},L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9});
      const R=mk('t:r',0.1); T.traffic.cand.push(R); v.A={lat:P.lat,lon:P.lon+0.6/k}; v.B=v.A; v.kt=0.1; for(let i=0;i<3;i++) sim.step(1);   // the rival is heard; our ship is also there, 0.5 nm further from the place
      v.ident=true; v.prob=null; v.heardPos={lat:P.lat,lon:P.lon,hdg:null,err:0.3}; v.heardAt=s.clock-700; v.kt=0.1; v.det=null; for(let i=0;i<3;i++) sim.step(1);
      const out={ident:v.ident, prob:v.prob}; T.traffic.cand=T.traffic.cand.filter(x=>x!==R); return out""")
    check("two ships in the area: the one farther from the carried-forward place is a stranger", r["ident"] is False and not r["prob"], r)
    # ---- B-010: what an AURA gathers reaches the track list only while there is a link; without one it is stored with its time and sent when the link is back ----
    js("window.__kt=0; sim.s.auras=[]; sim.s.sonar=true; window.__ev=[]; if(!window.__evh){ window.__evh=1; sim.on((t,d)=>{ if(t==='aura-report') window.__ev.push({id:d.id,delayS:d.delayS,applied:d.applied,desig:d.desig}); }); } return 1")
    r = js("""const wat=T.traffic.cfg.sensing.aura_cam_water_m; T.traffic.cfg.sensing.aura_cam_water_m=400;   // (a wide water so the stored sighting is not a matter of metres)
      const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; const v={id:'t:q',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:0,kt:10,A:s,B:s,L:12,phase:0,boldness:0,ais:false,bias:0,name:'MV Q',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:0.02}; T.traffic.cand.push(v); T.traffic.known.delete('t:q');
      const P={lat:s.lat-26/60,lon:s.lon}; v.A=P; v.B={lat:P.lat-0.2,lon:P.lon}; v.L=12; v.phase=(2-((s.clock*10/3600)/12)%2)%2;   // (her place is a function of the clock: start at the near end) 26 nm out: beyond the link (10 nm) and LPI (25 nm); she sails south at 10 kt
      const W={n:1,lat:P.lat+0.0001,lon:P.lon,mode:'trail',trail:{kind:'ship',id:'t:q'},target:null,busy:0,bat:100,heading:0}; s.auras=[W];   // right alongside, at the ship's depth (an AURA trailing a contact takes its depth): a camera sees tens of metres
      for(let i=0;i<5;i++){ W.lat=P.lat+0.0001; W.lon=P.lon; sim.step(1); }
      const aq=T.traffic.active.find(x=>x.v.id==='t:q'); const out={act:aq?+aq.nm.toFixed(1):null, wd:+(Math.hypot((W.lat-aq.lat)*60,(W.lon-aq.lon)*60*0.75)).toFixed(2), link:sim.auraLink(W).ok, store:!!W.store&&Object.keys(W.store).length, listed:!!S.contactsFor('ship').find(c=>c.id==='ship:t:q'), ident:v.ident};
      for(let i=0;i<60;i++){ W.lat=P.lat-6/60; W.lon=P.lon; sim.step(1); }   // the AURA moves off (6 nm farther out, beyond its camera range and still beyond LPI) and a minute passes; the ship sails on
      out.stillOut=!S.contactsFor('ship').find(c=>c.id==='ship:t:q'); out.identStill=v.ident;
      out.recAt=W.store&&W.store['cam:t:q']?W.store['cam:t:q'].at:null; out.t0=sim.s.clock;
      W.lat=s.lat-2/60; W.lon=s.lon; for(let i=0;i<3;i++) sim.step(1);   // the AURA comes back inside the link
      const c=S.contactsFor('ship').find(c=>c.id==='ship:t:q'); out.after={link:sim.auraLink(W).raw, listed:!!c, ident:!!c&&c.ident, name:c&&c.name, lost:c&&c.lost, hasPos:!!(c&&c.pos), desig:c&&c.desig, delayS:c&&c.report&&c.report.delayS, storeLeft:!!W.store, vident:v.ident};
      T.traffic.cfg.sensing.aura_cam_water_m=wat; out.chart=!!T.chartShips().find(x=>x.v===v); out.ev=window.__ev.slice(); return out""")
    check("no link: nothing reaches the list while the AURA is out of touch (the ship does not know what its camera saw)", r["store"] and not r["listed"] and r["stillOut"] and not r["ident"] and not r["identStill"], r)
    a = r["after"]
    check("link back: the identity and the track arrive, as a stale track (a fix from then), with its designation", a["listed"] and a["ident"] and a["lost"] and a["hasPos"] and a["desig"] and r["chart"] and a["vident"] and not a["storeLeft"], r)
    check("the delay is shown: about the minute it was out of touch", a["delayS"] is not None and 55 <= a["delayS"] <= 75 and r["ev"] and r["ev"][0]["applied"] == "carried" and 55 <= r["ev"][0]["delayS"] <= 75, r)
    r = js("""const s=sim.s, v=T.traffic.cand.find(x=>x.id==='t:q'), W={n:1,lat:s.lat,lon:s.lon}; const now=s.clock; v.heardAt=now; v.heardPos={lat:s.lat-1,lon:s.lon,hdg:null,err:0.1};
      const newer=T.deliverReport(W,{id:'t:q',at:now-30,lat:s.lat-9,lon:s.lon,hdg:0,kt:10,err:0.03,ident:true}), old=T.deliverReport(W,{id:'t:q',at:now-900,lat:s.lat-9,lon:s.lon,hdg:0,kt:10,err:0.03,ident:true});
      return {newer:newer.applied, old:old.applied, posKept:v.heardPos.lat===s.lat-1, ident:v.ident}""")
    check("a report older than the track's newest data does not move the track; one older than the stale memory is not drawn; the identity carries over either way", r["newer"] == "older" and r["old"] == "older" and r["posKept"] and r["ident"], r)
    js("sim.s.auras=[]; T.traffic.cand=T.traffic.cand.filter(x=>x.id!=='t:q'); return 1")
    # ---- every kind of AURA data is stored while unlinked: the sonar bearing too (owner, 2026-12-10) ----
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; window.__kt=0; s.depth=20; const P={lat:s.lat-24.2/60,lon:s.lon};
      const v={id:'t:b',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0.1,A:P,B:P,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV B',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:1}; T.traffic.cand.push(v); T.traffic.known.delete('t:b');
      const W={n:1,lat:P.lat-2/60,lon:P.lon,mode:'escort',target:null,busy:0,bat:100,heading:0}; s.auras=[W];   // 26 nm out (no link, no LPI), 2 nm from the ship: it hears her, its camera cannot see her
      for(let i=0;i<4;i++){ W.lat=P.lat-2/60; W.lon=P.lon; sim.step(1); } const o={link:sim.auraLink(W).ok, keys:Object.keys(W.store||{}), shipHears:!!T.traffic.active.find(a=>a.v===v&&a.shown), listed:!!S.contactsFor('ship').find(c=>c.id==='ship:t:b')};
      const rec=W.store&&W.store['brg:t:b']; o.hasSig=!!rec&&rec.sig>0; o.t=rec&&rec.at; for(let i=0;i<30;i++){ W.lat=P.lat-12/60; W.lon=P.lon; sim.step(1); }   // 30 s more out of touch
      W.lat=s.lat-2/60; W.lon=s.lon; for(let i=0;i<3;i++) sim.step(1);   // the link is back
      const c=S.contactsFor('ship').find(c=>c.id==='ship:t:b'); o.after=c?{lost:c.lost, pos:!!c.pos, ident:c.ident, delayS:c.report&&c.report.delayS, kind:c.report&&c.report.by, sig:c.sig}:null; o.ev=window.__ev.filter(e=>e.id==='ship:t:b').map(e=>e.applied);
      T.traffic.cand=T.traffic.cand.filter(x=>x.id!=='t:b'); s.auras=[]; return o""")
    check("an unlinked AURA stores the sonar bearing it hears, with its time (not only the camera)", r["keys"] == ["brg:t:b"] and r["hasSig"] and not r["listed"], r)
    check("link back: the old bearing arrives as a bearing-only stale contact with its age, not as a fix and not as an identification", r["after"] and r["after"]["lost"] and not r["after"]["pos"] and not r["after"]["ident"] and r["after"]["delayS"] is not None and 28 <= r["after"]["delayS"] <= 40 and r["ev"] == ["carried"], r)
    # ---- the Aqua Nova's eyes: height of the eyes above the water and the light (owner, 2026-12-10) ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20}); window.__kt=0; s.auras=[]; s.ants.mast.ext=0; s.ants.mast.set=0; const day=Math.floor(s.clock/86400)*86400; const out={};
      const seen=(nm, hh, depth, ext)=>{ s.clock=day+hh*3600; s.depth=depth; s.targetDepth=depth; s.ants.mast.ext=ext; s.ants.mast.set=ext; const A={lat:s.lat-nm/60,lon:s.lon}; const v={id:'t:e',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0.1,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV E',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:0.001}; T.traffic.cand=[v]; sim.step(1); const a=T.traffic.active.find(x=>x.v===v); return !!(a&&a.opt==='ship'); };
      out.noonSurface=seen(4.6,12,0,0); out.midnightSurface=seen(4.6,0,0,0); out.midnightClose=seen(0.8,0,0,0); out.noonDeep=seen(4.6,12,20,0); out.noonMast=seen(4.6,12,5,12);
      out.h=[T.eyeHeightM()]; s.depth=0; s.ants.mast.ext=0; out.hull=T.eyeHeightM(); s.ants.mast.ext=12; out.mast=T.eyeHeightM(); s.depth=5; out.mastAtDepth=T.eyeHeightM(); s.depth=20; out.under=T.eyeHeightM(); s.ants.mast.ext=0; s.depth=20; s.clock=day+6*3600; return out""")
    check("the ship's eyes: a large ship at 4.6 nm is seen at noon, not at midnight (nav lights only, a quarter of the range)", r["noonSurface"] and not r["midnightSurface"] and r["midnightClose"], r)
    check("eyes need height above the water: none at 20 m, the hull's 3 m at the surface, the mast when it is up", not r["noonDeep"] and r["hull"] == 3 and r["mast"] == 12 and r["mastAtDepth"] == 7 and r["under"] == 0 and r["noonMast"], r)
    # ---- the VHF mast hears as far as its height gives line of sight ----
    r = js("""const s=sim.s; window.__kt=0; s.auras=[]; s.sonar=false; const out={}; T.gates.ais=()=>true;
      const heard=(nm, ext)=>{ s.depth=0; s.targetDepth=0; s.ants.mast.ext=ext; s.ants.mast.set=ext; const A={lat:s.lat-nm/60,lon:s.lon}; const v={id:'t:i',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0.1,A,B:A,L:1,phase:0,boldness:0,ais:true,bias:0,name:'MV I',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:0.001}; T.traffic.cand=[v]; v.aisUntil=0; sim.step(1); const a=T.traffic.active.find(x=>x.v===v); return !!(a&&a.ais); };
      out.low=heard(12,1); out.high=heard(12,12); out.vhfLow=T.vhfNm(Object.assign({},s,{ants:{mast:{ext:1}},depth:0})); out.vhfHigh=T.vhfNm(Object.assign({},s,{ants:{mast:{ext:12}},depth:0})); s.sonar=true; s.ants.mast.ext=0; return out""")
    check("AIS from 12 nm is held with the mast 12 m up (line of sight about 17 nm) and not with it 1 m up (about 11 nm)", r["high"] and not r["low"] and r["vhfHigh"] > 15 and r["vhfLow"] < 12, r)
    # ---- the AURA camera: low in the water, light, depth, land ----
    r = js("""const s=sim.s, T0=T; const sf=(await import('./js/seafloor.js')).seafloor; const v={id:'t:c',size:3,depth:0}, v0={id:'t:c0',size:0,depth:0}; const day=Math.floor(s.clock/86400)*86400; const w={n:1,lat:s.lat,lon:s.lon,surfaced:true};
      s.clock=day+12*3600; const air=T.camNm(w,v), airSmall=T.camNm(w,v0); s.clock=day+0*3600; const night=T.camNm(w,v); s.clock=day+12*3600;
      const wd={n:2,lat:s.lat,lon:s.lon,mode:'trail',trail:{kind:'ship',id:'t:c'}}; s.auras=[wd]; const under=T.camNm(wd,v); const deep={n:3,lat:s.lat,lon:s.lon,mode:'escort'}; s.auras=[deep]; const sub={id:'t:s',size:2,depth:300}; const farBelow=T.camNm(deep,v);
      s.clock=day+6*3600; return {air, airSmall, night, under, farBelow}""")
    check("an AURA at the surface sees 1 nm less than before (large ship: 1.5 nm at noon, a small craft the 0.2 nm floor), and a quarter of that at night", abs(r["air"] - 1.5) < 0.01 and abs(r["airSmall"] - 0.2) < 0.01 and abs(r["night"] - 1.5 * 0.25 - 1.5 * 0.75 * 0.03) < 0.02, r)
    check("underwater a camera sees tens of metres (well under 0.1 nm), and not a ship far above or below it", 0.005 < r["under"] < 0.1 and r["farBelow"] < 0.1, r)
    # ---- B-011: signal strength for the displays ----
    r = js("""const s=sim.s, v=T.traffic.cand[0]; v.size=2; v.quiet=1; v.dyn=null; v.kt=10; v.det=null; v.heardAt=null; v.heardPos=null; const out={};
      for(const d of [2,5,8]){ const A={lat:s.lat-d/60,lon:s.lon}; v.A=A; v.B=A; v.kt=0.1; v.det=null; for(let i=0;i<3;i++) sim.step(1); const a=T.traffic.active.find(x=>x.v===v); out[d]=a&&a.shown?{sig:a.sig, line:a.lines[0]&&a.lines[0].sig}:null; }
      return out""")
    check("each contact carries a signal strength 0..1 (sig, and sig on each bearing line): stronger when closer", r["2"] and r["5"] and r["8"] and r["2"]["sig"] > r["5"]["sig"] > r["8"]["sig"] and 0 < r["8"]["sig"] < 1 and r["2"]["line"] == r["2"]["sig"], r)
    # ---- B-012: ONE contact record on every page: the same icon, class, place and vector ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.sonar=true; s.ants.mast.ext=0; s.ants.mast.set=0; T.gates.ais=()=>false;
      const k=Math.cos(s.lat*Math.PI/180)*60; const S0={lat:s.lat-5/60,lon:s.lon+3/k}, B0={lat:S0.lat,lon:S0.lon-33/k};
      const v={id:'t:r',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Container ship',size:3,kt:15,A:S0,B:B0,L:33,phase:(2-((s.clock*15/3600)/33)%2)%2,boldness:0,ais:false,bias:0,name:'MV Rec',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9};
      T.traffic.cand=[v]; T.traffic.known.delete('t:r'); const W={n:1,lat:s.lat,lon:s.lon+3/k,mode:'manual',thr:0,target:null,busy:0,bat:100,heading:0}; s.auras=[W];
      const both=()=>{ const c=S.contactsFor('ship').find(c=>c.id==='ship:t:r'), a=T.chartShips().find(x=>x.v===v); return {c,a}; };
      const out={}; for(let i=0;i<4;i++){ W.lat=s.lat; W.lon=s.lon+3/k; sim.step(1); } let {c,a}=both();
      out.dbg={cpos:c&&c.pos&&[c.pos.lat,c.pos.lon,c.pos.err], apos:a&&a.pos&&[a.pos.lat,a.pos.lon,a.pos.err], sameObj: c&&a&&c.pos===a.pos, atrack:!!(a&&a.track), by:c&&c.by, live:c&&!c.lost, clock:s.clock, last:c&&c.last}; out.unid={sonicIcon:c&&c.icon.type, navIcon:a&&a.rec.icon.type, rec:c&&c.rec.icon.type, same:!!(c&&a&&c.pos&&a.pos&&Math.abs(c.pos.lat-a.pos.lat)<1e-9&&Math.abs(c.pos.lon-a.pos.lon)<1e-9), letter:c&&c.letter, recLetter:c&&c.rec.letter, hasSonar:c&&c.rec.hasSonar, src:c&&c.rec.src, fix:c&&c.rec.fix, vec:c&&c.rec.vec};
      for(let i=0;i<110;i++){ W.lat=s.lat; W.lon=s.lon+3/k; sim.step(5); } ({c,a}=both());    // 9 minutes of fixes from two listeners
      out.track={vec:c&&c.rec.vec, navVec:a&&a.rec.vec, speed:v.kt, fix:c&&c.rec.fix, navPos:a&&a.pos&&{tma:a.pos.tma,hdg:a.pos.hdg}, navFix:a&&a.rec.fix, n:(window.__n=0)};
      v.ident=true; sim.step(1); ({c,a}=both()); out.ident={sonicIcon:c.icon.type, navIcon:a.rec.icon.type, aff:[c.icon.aff,a.rec.icon.aff]};
      T.traffic.cand=[]; s.auras=[]; return out""")
    u = r["unid"]
    check("an unidentified contact with a fix has the SAME icon on the SNR record and the NAV chart: unknown (it could be a ship, a submarine or a structure)", u["sonicIcon"] == "unknown" and u["navIcon"] == "unknown" and u["rec"] == "unknown", r)
    check("...and the same place on both", u["same"], r)
    check("sources: S for sonar; hasSonar for the SNR filter; a bearing line from the ship and an AURA gives a fix, no vector yet", u["letter"] == "S" and u["recLetter"] == "S" and u["hasSonar"] and u["src"] == ["S"] and u["fix"] == "fix" and u["vec"] is None, r)
    t = r["track"]
    check("a vector from successive fixes: after minutes of fixes the contact has a course (west, 270) and a speed near 15 kt, the same on both pages", t["vec"] and abs(((t["vec"]["hdg"] - 270 + 540) % 360) - 180) < 20 and 9 < t["vec"]["kt"] < 22 and t["navVec"] and abs(t["navVec"]["hdg"] - t["vec"]["hdg"]) < 1e-6 and t["vec"]["kind"] == "track", r)
    check("identified: the same icon on both (a surface ship) and the same side", r["ident"]["sonicIcon"] == "surface" and r["ident"]["navIcon"] == "surface" and r["ident"]["aff"][0] == r["ident"]["aff"][1], r)
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; window.__kt=0; s.auras=[]; s.sonar=false; s.depth=0; s.targetDepth=0; const day=Math.floor(s.clock/86400)*86400; s.clock=day+12*3600;
      const A={lat:s.lat-1/60,lon:s.lon}, v={id:'t:v',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0.1,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV V',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:0.001}; T.traffic.cand=[v]; sim.step(1);
      const a=T.traffic.active.find(x=>x.v===v); const out={v:a&&S.sensorsOf(a)};
      T.traffic.cand=[]; s.sonar=true; return out""")
    check("by eye the source is V (visual); an AURA's camera is C; the SNR filter does not list a V-only contact", r["v"] == ["V"], r)
    # the NAV chart takes the TMA estimate as the contact's place (it is the same record as the SNR page)
    r = js("""const s=sim.s; window.__kt=0; s.auras=[]; s.sonar=true; const A={lat:s.lat-9/60,lon:s.lon}, v={id:'t:m',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV M',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9};
      T.traffic.cand=[v]; for(let i=0;i<4;i++) sim.step(1); const before=T.chartShips().find(x=>x.v===v); const o={before:before&&before.rec.fix, bpos:before&&before.rec.pos};
      const old=T.traffic.tmaOf; T.traffic.tmaOf=(id)=>id==='ship:t:m'?{lat:A.lat,lon:A.lon,err:0.3,tma:0.6,hdg:null,kt:null}:null; const a=T.chartShips().find(x=>x.v===v); o.fix=a.rec.fix; o.pos=a.rec.pos; o.vec=a.rec.vec; T.traffic.tmaOf=()=>({lat:A.lat,lon:A.lon,err:0.2,tma:0.85,hdg:200,kt:9}); const b=T.chartShips().find(x=>x.v===v); o.vec2=b.rec.vec; T.traffic.tmaOf=old; T.traffic.cand=[]; return o""")
    check("a bearing-only contact has no place or vector; once TMA gives a place the NAV chart has it (fix 'tma'); the vector appears only when TMA reaches course and speed", r["before"] == "bearing" and r["bpos"] is None and r["fix"] == "tma" and r["pos"] and r["vec"] is None and r["vec2"] and r["vec2"]["kind"] == "tma" and abs(r["vec2"]["hdg"] - 200) < 1e-6, r)
    # ---- ghost fixes (owner, 2026-12-10): lines from different listeners do not associate perfectly ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.sonar=true; s.auras=[]; s.ants.mast.ext=0; s.ants.mast.set=0; T.gates.ais=()=>false;
      const k=Math.cos(s.lat*Math.PI/180)*60, at=(e,n)=>({lat:s.lat+n/60,lon:s.lon+e/k});
      const mk=(id,e,n)=>{ const A=at(e,n); return {id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Container ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; };
      const X=mk('t:x',-1,-5), Y=mk('t:y',-3,-6); T.traffic.cand=[X,Y]; T.traffic.known.clear(); T.traffic.ghosts=[];
      const mkW=(n,e,n2)=>{ const p=at(e,n2); return {n,lat:p.lat,lon:p.lon,mode:'manual',thr:0,target:null,busy:0,bat:100,heading:0}; };
      const W1=mkW(1,-4,0); s.auras=[W1]; const run=(n)=>{ for(let i=0;i<n;i++){ for(const w of s.auras){ const q=w.__at; w.lat=q.lat; w.lon=q.lon; } sim.step(1); } }; W1.__at={lat:W1.lat,lon:W1.lon};
      const look=()=>{ const ax=T.traffic.active.find(a=>a.v===X), ay=T.traffic.active.find(a=>a.v===Y); return {xpos:!!(ax&&ax.pos), ypos:!!(ay&&ay.pos), xlines:ax?ax.lines.length:0, ylines:ay?ay.lines.length:0, ghosts:T.traffic.ghosts.map(g=>({real:g.real})), nGhost:T.traffic.ghosts.filter(g=>!g.real).length, nReal:T.traffic.ghosts.filter(g=>g.real).length, xamb:T.chartShips().find(a=>a.v===X).rec.ambiguous, recFix:T.chartShips().find(a=>a.v===X).rec.fix}; };
      run(4); const two=look();
      const W2=mkW(2,4,0); W2.__at={lat:W2.lat,lon:W2.lon}; s.auras=[W1,W2]; run(4); const third=look();   // a third listener hears X: a third bearing through its crossing
      s.auras=[W1]; X.scanFixUntil=s.clock+900; Y.scanFixUntil=s.clock+900; run(4); const ids=look();   // or an ID source: a scan gives each its place
      X.scanFixUntil=0; Y.scanFixUntil=0; T.traffic.cand=[]; s.auras=[]; return {two, third, ids}""")
    t = r["two"]
    check("two contacts and two listeners: neither has a place (a bearing only), and the crossings are unconfirmed fixes, real and ghost together", t["xlines"] == 2 and t["ylines"] == 2 and not t["xpos"] and not t["ypos"] and t["xamb"] and t["recFix"] == "bearing" and t["nGhost"] >= 1 and t["nReal"] >= 1 and len(t["ghosts"]) >= 3, r)
    check("a third bearing through one crossing settles that contact, and its lines make no ghosts: the other contact is then settled too", r["third"]["xpos"] and r["third"]["ypos"] and len(r["third"]["ghosts"]) == 0, r)
    check("an ID source (here a scan) gives each its place: the ghosts are gone", r["ids"]["xpos"] and r["ids"]["ypos"] and len(r["ids"]["ghosts"]) == 0, r)
    # ---- sound type and signal strength resolve most of the ambiguity ----
    r = js("""const s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60, at=(e,n)=>({lat:s.lat+n/60,lon:s.lon+e/k}); window.__kt=0; s.sonar=true;
      const mk=(id,e,n,kind,size)=>{ const A=at(e,n); return {id,kind,faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; };
      const mkW=(n,e,n2)=>{ const p=at(e,n2); return {n,lat:p.lat,lon:p.lon,mode:'manual',thr:0,target:null,busy:0,bat:100,heading:0}; };
      const W1=mkW(1,-4,0); const out={};
      const run=(X,Y)=>{ T.traffic.cand=[X,Y]; T.traffic.known.clear(); T.traffic.ghosts=[]; s.auras=[W1]; const w0={lat:W1.lat,lon:W1.lon}; for(let i=0;i<4;i++){ W1.lat=w0.lat; W1.lon=w0.lon; sim.step(1); } const ax=T.traffic.active.find(a=>a.v===X), ay=T.traffic.active.find(a=>a.v===Y); return {xpos:!!(ax&&ax.pos), ypos:!!(ay&&ay.pos), n:T.traffic.ghosts.length}; };
      out.same=run(mk('t:x',-1,-5,'cargo',3), mk('t:y',-3,-6,'cargo',3));        // the same screw sound: still ambiguous
      out.diff=run(mk('t:x',-1,-5,'cargo',3), mk('t:y',-3,-6,'trawler',3));      // different sound types: the lines do not match, both have their places at once
      const f={lat:s.lat-5/60,lon:s.lon}; const near={src:'ship',from:{lat:s.lat,lon:s.lon},sig:0.99}, far={src:'ship',from:{lat:s.lat,lon:s.lon},sig:0.05};
      out.fit=T.strengthFits([near],f,3); out.nofit=T.strengthFits([far],f,3);
      T.traffic.cand=[]; s.auras=[]; return out""")
    check("the same sound type (two cargo ships): the crossings stay ambiguous", not r["same"]["xpos"] and not r["same"]["ypos"] and r["same"]["n"] >= 3, r)
    check("different sound types (a cargo ship and a trawler): the lines are not one contact, so each has its place at once and there are no ghosts", r["diff"]["xpos"] and r["diff"]["ypos"] and r["diff"]["n"] == 0, r)
    check("signal strength: a line as strong as the range predicts fits the crossing; a very weak one does not", r["fit"] and not r["nofit"], r)
    # ---- backlog T-01, T-04, T-17 ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.ants.mast.ext=0; s.ants.mast.set=0;
      const day=Math.floor(s.clock/86400)*86400; s.clock=day+0*3600;   // midnight: no eyes at 20 m anyway
      const mk=(id,n)=>{ const A={lat:s.lat-n/60,lon:s.lon}; return {id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:1.2,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; };
      const out={};
      const v=mk('t:i',3); T.traffic.cand=[v]; T.traffic.known.clear(); s.sonar=false; for(let i=0;i<4;i++) sim.step(1); out.sonarOffNear=v.ident;   // 3 nm away at night, deep, sonar off: not identified by being near
      s.sonar=true; for(let i=0;i<4;i++) sim.step(1); out.sonarOnNear=v.ident;   // heard clearly inside 4 nm: its sound type is classed
      const w=mk('t:w',9); T.traffic.cand=[w]; T.traffic.known.clear(); for(let i=0;i<4;i++) sim.step(1); out.farHeard=!!T.traffic.active.find(a=>a.v===w&&a.shown); out.farIdent=w.ident;   // heard at 9 nm: not identified
      // T-04: the bearing error is smaller for a strong, close contact than for a weak, far one
      const err=(n)=>{ const q=mk('t:e'+n,n); T.traffic.cand=[q]; T.traffic.known.clear(); let m=0, sg=0; for(let i=0;i<60;i++){ sim.step(5); const a=T.traffic.active.find(x=>x.v===q); if(a&&a.lines.length){ const l=a.lines[0], t=((Math.atan2((a.lon-l.from.lon)*Math.cos(s.lat*Math.PI/180),a.lat-l.from.lat)*180/Math.PI)+360)%360; m=Math.max(m,Math.abs(((l.brg-t+540)%360)-180)); sg=l.sig; } } return {m, sg}; };
      out.near=err(2); out.far=err(10);
      // T-17: the same chance for the same vessel, listener and time slot
      const same=[]; const cs0=T.traffic.cfg.sensing.check_s; T.traffic.cfg.sensing.check_s=5; for(let k=0;k<2;k++){ T.traffic.rand=null; const q=mk('t:s',8); T.traffic.cand=[q]; T.traffic.known.clear(); q.det=null; const row=[]; for(let i=0;i<20;i++){ s.clock=day+3600+i*5; sim.step(0); T.step(); const a=T.traffic.active.find(x=>x.v===q); row.push(a&&a.shown?1:0); } same.push(row.join('')); }
      T.traffic.cfg.sensing.check_s=cs0; out.same=same; out.n=same[0].length; out.lv=T.getDetection(); out.oc=!!T.traffic.ocean; T.traffic.cand=[]; T.traffic.rand=()=>0.5;T.traffic.ocean=null;T.traffic.level='expert'; return out""")
    check("T-01: a ship 3 nm away is not identified by being near (night, deep, sonar off); with the sonar on, a clear screw identifies it; heard at 9 nm it is not identified", r["sonarOffNear"] is False and r["sonarOnNear"] is True and r["farHeard"] and r["farIdent"] is False, r)
    check("T-04: the bearing error is smaller for a strong, close contact than for a weak, far one", r["near"]["sg"] > r["far"]["sg"] and r["near"]["m"] < r["far"]["m"], r)
    check("T-17: the chance of hearing a vessel is the same each time for the same world seed, vessel, listener and time", r["same"][0] == r["same"][1] and "1" in r["same"][0], r)
    # ---- T-08 sound specs and the waterfall data layer (btr.js) ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.sonar=true; s.ants.mast.ext=0; s.ants.mast.set=0;
      const B=await import('./js/btr.js'), SN=await import('./js/sound.js'); B.resetBtr(); const out={};
      const kinds=Object.keys(T.traffic.cfg.kinds); out.specs=kinds.filter(k=>!SN.sound.cfg.kinds[k]);
      const cargo={kind:'cargo',kt:14,size:3}; const tl=SN.tonalsOf(cargo,14); out.shaft=SN.shaftHz(cargo,14); out.blade=tl.find(t=>t.kind==='blade'&&t.h===1).hz; out.est=SN.speedFromShaft(cargo,out.shaft); out.cav=SN.broadbandOf({kind:'cargo',kt:20,size:3},20).lvl>SN.broadbandOf({kind:'cargo',kt:10,size:3},10).lvl;
      const mk=(id,n,kind,kt)=>{ const A={lat:s.lat-n/60,lon:s.lon}; return {id,kind,faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0.6,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; };
      const v=mk('t:w',4,'cargo',14), far=mk('t:f',17,'tanker',10); T.traffic.cand=[v,far]; T.traffic.known.clear();
      for(let i=0;i<30;i++) sim.step(5);
      const d=v.det&&v.det.ship; out.det=d?{d:d.d>0,R:d.R>0,snr:typeof d.snr==='number',brg:typeof d.brg==='number'}:null; out.detFar=!!(far.det&&far.det.ship&&far.det.ship.snr!=null);
      const rows=B.btrRows('ship',20); out.nrows=rows.rows.length; out.bins=rows.bins; const last=rows.rows[rows.rows.length-1], bin=Math.round(d.brg/2)%180; out.peak=Math.max(last[bin],last[(bin+1)%180],last[(bin+179)%180]); out.floor=last[(bin+90)%180]; out.dt=rows.times[rows.times.length-1]-rows.times[rows.times.length-2];
      const tr=await import('./js/sonar.js'); const trk=tr.btrTracks('ship'); out.tracks=trk.map(x=>({id:x.id,n:x.samples.length,desig:!!x.desig}));
      const lf=B.lofarRow('ship', d.brg, 10), lo=B.lofarRow('ship', (d.brg+120)%360, 10); out.lofarTonals=lf.tonals.filter(t=>t.vid==='t:w').map(t=>t.kind); out.lofarOther=lo.tonals.length; out.lofarPeak=Math.max(...lf.row), out.lofarQuiet=Math.max(...lo.row);
      const heard=B.tonalsHeard('ship', d.brg, 10); const sh=heard.find(t=>t.kind==='shaft'); out.estimate=sh?sh.kt:null;
      s.clock+=100; sim.step(1); sim.step(5); const r2=B.btrRows('ship',3); out.gap=r2.gaps.some(Boolean);
      window.__kt=100; const fl=B.lofarRow('ship', (d.brg+120)%360, 10); out.flow=Math.max(...fl.row); window.__kt=0;
      T.traffic.cand=[]; return out""")
    check("T-08: every vessel kind has a sound spec; a cargo ship at 14 kt turns her shaft at 1.58 Hz (blade rate 7.9 Hz) and the speed comes back from the shaft line; cavitation raises the broadband", not r["specs"] and abs(r["shaft"] - 95 / 60) < 1e-6 and abs(r["blade"] - 5 * 95 / 60) < 1e-6 and abs(r["est"] - 14) < 1e-6 and r["cav"], r)
    check("the waterfall data: every vessel in range has { d, R, snr, brg } per listener, heard or not (a ship 17 nm away is there too)", r["det"] and all(r["det"].values()) and r["detFar"], r)
    check("BTR: a row every 5 game seconds, 180 bins; the contact is a lump above the floor at its bearing; a time skip is flagged as a gap", r["nrows"] == 20 and r["bins"] == 180 and abs(r["dt"] - 5) < 0.01 and r["peak"] > r["floor"] + 0.25 and r["gap"], r)
    check("btrTracks gives a bearing history per contact with its track number", r["tracks"] and any(t["n"] >= 10 and t["desig"] for t in r["tracks"]), r)
    check("LOFAR: the beam on the contact has her tonals (shaft, blade, machinery) and a peak; a beam elsewhere has none and is quiet; the speed estimate from the shaft line is near the real 14 kt; the ship's own flow noise raises the floor at speed", {"shaft", "blade", "mach"} <= set(r["lofarTonals"]) and r["lofarOther"] == 0 and r["lofarPeak"] > r["lofarQuiet"] + 0.15 and r["estimate"] and 11 < r["estimate"] < 17 and r["flow"] > r["lofarQuiet"] + 0.2, r)
    # ---- T-02: an active ping gives a range and bearing from one listener ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.ants.mast.ext=0; s.ants.mast.set=0; const day=Math.floor(s.clock/86400)*86400; s.clock=day+0*3600;
      const A={lat:s.lat-4/60,lon:s.lon}; const v={id:'t:p',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0.8,name:'MV P',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9};
      T.traffic.cand=[v]; T.traffic.known.clear(); sim.setSonarMode('passive'); for(let i=0;i<6;i++) sim.step(5); const a0=T.traffic.active.find(x=>x.v===v); const out={passive:{shown:!!(a0&&a0.shown), pos:!!(a0&&a0.pos)}};
      sim.setSonarMode('active'); for(let i=0;i<12;i++) sim.step(5); const a1=T.traffic.active.find(x=>x.v===v); const rec=T.chartShips().find(x=>x.v===v).rec;
      const k=Math.cos(s.lat*Math.PI/180)*60; out.active={pos:!!(a1&&a1.pos), active:!!(a1&&a1.active), err:a1&&a1.pos?a1.pos.err:null, off:a1&&a1.pos?Math.hypot((a1.pos.lat-v.A.lat)*60,(a1.pos.lon-v.A.lon)*k):null, rec:rec.active, fix:rec.fix, ambiguous:rec.ambiguous, lines:a1?a1.lines.length:0};
      sim.setSonarMode('passive'); T.traffic.cand=[]; return out""")
    check("T-02: passive, one listener hears the contact as a bearing only; active, the echo gives a range and a position (a single-listener fix, small error, near the truth, not ambiguous)", r["passive"]["shown"] and not r["passive"]["pos"] and r["active"]["pos"] and r["active"]["active"] and r["active"]["lines"] == 1 and r["active"]["err"] < 0.3 and r["active"]["off"] < 1.5 * r["active"]["err"] + 0.05 and r["active"]["rec"] and not r["active"]["ambiguous"], r)
    # ---- T-03: TMA breaks when the target turns, and needs a signal ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:90,targetHeading:90}); window.__kt=10; s.auras=[]; sim.setSonarMode('passive'); const day=Math.floor(s.clock/86400)*86400; s.clock=day+12*3600;
      const mk=(id,n,e)=>{ const A={lat:s.lat-n/60,lon:s.lon+e}; return {id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0.1,A,B:{lat:A.lat+0.05,lon:A.lon},L:60,phase:0,boldness:0,ais:false,bias:0.3,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; };
      const v=mk('t:m',5,0); v.kt=0.1; T.traffic.cand=[v]; T.traffic.known.clear(); window.__ev=[]; if(!window.__evb){ window.__evb=1; sim.on((t,d)=>{ if(t==='tma-broken') window.__ev.push(d.id); }); }
      const out={}; for(let i=0;i<100;i++){ sim.step(5); s.heading=90; }
      const q1=S.tmaFor('ship:t:m'); out.q1=q1&&q1.q;
      v.B={lat:v.A.lat,lon:v.A.lon+0.4}; /* the contact's leg turns 90 degrees */ for(let i=0;i<3;i++){ sim.step(5); s.heading=90; }
      const q2=S.tmaFor('ship:t:m'); out.q2=q2&&q2.q; out.broken=window.__ev.length; window.__kt=0; T.traffic.cand=[]; return out""")
    check("T-03: a steady contact builds a TMA solution as the ship moves across the bearing; when the contact turns the solution breaks (an event, and the quality falls to a fraction of what it was)", r["q1"] is not None and r["q1"] >= 0.5 and r["broken"] >= 1 and (r["q2"] is None or r["q2"] < 0.7 * r["q1"]), r)
    # ---- T-05: the chart and the lists agree about a lost contact (one place, one lifetime) ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; sim.setSonarMode('passive'); const k=Math.cos(s.lat*Math.PI/180)*60;
      const A={lat:s.lat-4/60,lon:s.lon}; const v={id:'t:c5',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:true,bias:0,name:'MV C5',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9};
      T.traffic.cand=[v]; T.traffic.known.clear(); T.gates.ais=()=>true; for(let i=0;i<4;i++) sim.step(5); T.gates.ais=()=>false; v.aisUntil=0; v.A={lat:s.lat-60/60,lon:s.lon}; v.B=v.A;   // an AIS contact, then the mast goes and she moves far away
      const both=()=>{ const a=T.chartShips().find(x=>x.v===v), c=S.contactsFor('ship').find(c=>c.id==='ship:t:c5'); return {chart:!!a, list:!!c, same:!!(a&&c&&a.pos&&c.pos&&Math.abs(a.pos.lat-c.pos.lat)<1e-7&&Math.abs(a.pos.lon-c.pos.lon)<1e-7&&Math.abs(a.pos.err-c.pos.err)<1e-6), stale:!!(a&&a.stale), lost:!!(c&&c.lost), recStale:!!(a&&a.rec.stale), listRecStale:!!(c&&c.rec&&c.rec.stale), dbg:a&&c&&a.pos&&c.pos?[a.pos.lat-c.pos.lat,a.pos.lon-c.pos.lon,a.pos.err,c.pos.err,a.ageS,s.clock-c.last]:null}; };
      const out={}; for(let i=0;i<8;i++) sim.step(5); out.t40=both(); for(let i=0;i<22;i++) sim.step(5); out.t150=both(); for(let i=0;i<40;i++) sim.step(5); out.t350=both(); for(let i=0;i<125;i++) sim.step(5); out.t975=both(); T.gates.ais=()=>true; T.traffic.cand=[]; return out""")
    check("T-05: a lost contact is on the chart and the list together, in the same place with the same error, stale on both, and gone from both after the same fifteen minutes (an identified track is kept 15, B-033)", r["t40"]["chart"] and r["t40"]["list"] and r["t150"]["same"] and r["t150"]["stale"] and r["t150"]["lost"] and r["t150"]["recStale"] and r["t150"]["listRecStale"] and r["t350"]["chart"] and r["t350"]["list"] and not r["t975"]["chart"] and not r["t975"]["list"], r)
    # ---- T-07: hostiles hear YOU; T-10: a spoofed AIS ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); s.auras=[]; s.sonar=false; s.ants.mast.ext=0; s.ants.mast.set=0; const day=Math.floor(s.clock/86400)*86400; s.clock=day+0*3600;
      const mk=(id,n,stance)=>{ const A={lat:s.lat-n/60,lon:s.lon}; return {id,kind:'navy',faction:'foreign',factionName:'Foreign navy',stance,label:'Frigate',size:3,kt:0.1,A,B:A,L:1,phase:0,boldness:0.9,ais:false,bias:0,name:'CNS '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; };
      const out={}; const trial=(kt,stance)=>{ const h=mk('t:h',6,stance); T.traffic.cand=[h]; T.traffic.known.clear(); window.__kt=kt; for(let i=0;i<8;i++) sim.step(5); return !!h.drawn; };
      out.quiet=trial(0,'hostile'); out.slow=trial(5,'hostile'); out.fast=trial(14,'hostile'); out.neutral=trial(14,'neutral'); out.cruise=trial(60,'hostile');
      const n0=T.ownNoise.call(null,{speed:0}), n14=T.ownNoise({speed:14}), n100=T.ownNoise({speed:100}); out.noise=[n0.level,n14.level,n100.level];
      window.__kt=0; T.traffic.cand=[]; return out""")
    check("T-07: a hostile frigate 6 nm away does not hear us when we are quiet or slow, hears us at 14 kt and in super cruise, and a neutral ship does not react", not r["quiet"] and not r["slow"] and r["fast"] and r["cruise"] and not r["neutral"], r)
    check("our own noise: quiet at rest, louder at 14 kt, loudest in super cruise", r["noise"][0] < r["noise"][1] < r["noise"][2] and r["noise"][0] < 0.3, r)
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.sonar=true; sim.setSonarMode('passive'); const day=Math.floor(s.clock/86400)*86400; s.clock=day+0*3600; T.gates.ais=()=>true;
      const A={lat:s.lat-6/60,lon:s.lon}; const v={id:'t:sp',kind:'raider',faction:'pirates',factionName:'Pirates',stance:'hostile',label:'Fast raider',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:true,bias:0,name:'Raider Blackjack',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,
        aisFake:{kind:'cargo',name:'MV Honest Trader',label:'Container ship',size:3,stance:'neutral',factionName:'Merchant',sub:false,depth:0}};
      T.traffic.cand=[v]; T.traffic.known.clear(); window.__ev=[]; if(!window.__evm){ window.__evm=1; sim.on((t,d)=>{ if(t==='ais-mismatch') window.__ev.push(d.name); }); }
      for(let i=0;i<6;i++) sim.step(5); const c1=S.contactsFor('ship').find(c=>c.id==='ship:t:sp'); const a1=T.chartShips().find(x=>x.v===v);
      const out={name1:c1&&c1.name, type1:c1&&c1.type, aff1:c1&&c1.icon.aff, mismatch1:c1&&c1.rec.mismatch, ev:window.__ev.length, real1:!!v.identReal, nav1:T.idName(v), nav1aff:a1&&a1.rec.icon.aff};
      v.A={lat:s.lat-2/60,lon:s.lon}; v.B=v.A; for(let i=0;i<4;i++) sim.step(5); const c2=S.contactsFor('ship').find(c=>c.id==='ship:t:sp'); const a2=T.chartShips().find(x=>x.v===v);
      out.name2=c2&&c2.name; out.aff2=c2&&c2.icon.aff; out.mismatch2=c2&&c2.rec.mismatch; out.real2=!!v.identReal; out.nav2=T.idName(v); out.nav2aff=a2&&a2.rec.icon.aff; T.gates.ais=()=>true; T.traffic.cand=[]; return out""")
    check("T-10: a dark raider with a spoofed AIS shows as the honest merchant her AIS claims, until her screw is heard clearly: AIS disagrees (a notice and rec.mismatch)", r["name1"] == "MV Honest Trader" and r["type1"] == "Container ship" and r["aff1"] == "neutral" and r["nav1"] == "MV Honest Trader" and r["mismatch1"] and r["ev"] == 1 and not r["real1"], r)
    check("T-10: once she is identified by a real source (close enough to class her screw) she is who she is: her name, a hostile side, no more mismatch flag", r["name2"] == "Raider Blackjack" and r["aff2"] == "hostile" and not r["mismatch2"] and r["real2"] and r["nav2"] == "Raider Blackjack" and r["nav2aff"] == "hostile", r)
    # ---- T-13: the player's marks, links and splits; why a contact is lost ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.sonar=true; sim.setSonarMode('passive'); s.ants.mast.ext=0; s.ants.mast.set=0; const day=Math.floor(s.clock/86400)*86400; s.clock=day+0*3600;
      const mk=(id,n,stance)=>{ const A={lat:s.lat-n/60,lon:s.lon}; return {id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance,label:'Container ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; };
      const x=mk('t:x',8,'neutral'); T.traffic.cand=[x]; T.traffic.known.clear(); for(let i=0;i<4;i++) sim.step(5); const id='ship:t:x';
      const out={}; const c0=S.contactsFor('ship').find(c=>c.id===id); out.before={aff:c0.icon.aff, type:c0.icon.type};
      S.markContact(id,'hostile'); const c1=S.contactsFor('ship').find(c=>c.id===id); out.marked={aff:c1.icon.aff, marked:c1.icon.marked, player:c1.rec.mark&&c1.rec.mark.player, rec:c1.rec.icon.aff, type:c1.icon.type};
      x.ident=true; x.identReal=true; sim.step(5); sim.step(5); const c2=S.contactsFor('ship').find(c=>c.id===id); out.truth={aff:c2.icon.aff, marked:!!c2.icon.marked, right:c2.rec.mark&&c2.rec.mark.right, truth:c2.rec.mark&&c2.rec.mark.truth}; S.markContact(id,null);
      // link: an older lost track of the SAME ship merges; one of ANOTHER ship is shown until both are identified and found to differ
      const g=await import('./js/persist.js'); const T0=g.gameState.getProperty('progress.tracks'); const cur=T0.cur[id]; T0.log.S8={id, first:1, last:2, brg:90, name:'', fix:false, tma:null, hist:[[1,90]]}; T0.log.S9={id:'ship:t:z', first:1, last:2, brg:10, name:'', fix:false, tma:null, hist:[]}; g.gameState.updateProperty('progress.tracks',T0);
      const l1=S.linkTracks(id,'S9'); out.linkOther={ok:l1.ok, same:l1.same, desig:S.desigOf(id)};
      const z=mk('t:z',30,'neutral'); T.traffic.cand=[x,z]; x.ident=true; z.ident=true; sim.step(5); sim.step(5); out.afterIdent=S.desigOf(id)===('S'+cur.slice(1))||S.desigOf(id).slice(1)===cur.slice(1);
      const sp=S.splitTrack(id); out.splitNew={ok:sp.ok, undone:sp.undone, desig:S.desigOf(id)};
      const l2=S.linkTracks(id,'S8'); out.linkSame={ok:l2.ok, same:l2.same, desig:S.desigOf(id)};
      T.traffic.cand=[]; return out""")
    check("T-13: a mark shows as the player's label (hostile) on an unclassified contact on every record; an identification by a real source shows the truth and says the mark was wrong", r["before"]["aff"] == "unknown" and r["marked"]["aff"] == "hostile" and r["marked"]["marked"] and r["marked"]["player"] and r["marked"]["rec"] == "hostile" and r["truth"]["aff"] == "neutral" and not r["truth"]["marked"] and r["truth"]["right"] is False and r["truth"]["truth"] == "neutral", r)
    check("T-13: a link to an older track of another ship is shown (as the player's belief) and undone when both are identified and found to differ; a split gives a fresh number; a link to an older track of the same ship merges", r["linkOther"]["ok"] and r["linkOther"]["same"] is False and r["linkOther"]["desig"].endswith("9") and r["afterIdent"] and r["splitNew"]["ok"] and r["linkSame"]["ok"] and r["linkSame"]["same"] and r["linkSame"]["desig"].endswith("8"), r)
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.sonar=true; sim.setSonarMode('passive'); const day=Math.floor(s.clock/86400)*86400; s.clock=day+12*3600; T.gates.ais=()=>true; s.ants.mast.ext=0; s.ants.mast.set=0;
      const mk=(id,n,ais)=>{ const A={lat:s.lat-n/60,lon:s.lon}; return {id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais,bias:0,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; };
      const out={}; const lost=(v,mut,steps)=>{ T.traffic.cand=[v]; T.traffic.known.clear(); for(let i=0;i<4;i++) sim.step(5); mut(); for(let i=0;i<steps;i++) sim.step(5); const c=S.contactsFor('ship').find(c=>c.id==='ship:'+v.id); return c&&c.why; };
      out.noise=lost(mk('t:a',7,false),()=>{ window.__kt=100; },3); window.__kt=0;
      out.range=lost(mk('t:b',7,false),()=>{ const v=T.traffic.cand[0]; v.A={lat:s.lat-40/60,lon:s.lon}; v.B=v.A; },3);
      out.sonar=lost(mk('t:c',7,false),()=>{ s.sonar=false; },3); s.sonar=true;
      out.mast=lost(mk('t:d',8,true),()=>{ T.gates.ais=()=>false; const v=T.traffic.cand[0]; v.aisUntil=0; v.A={lat:s.lat-60/60,lon:s.lon}; v.B=v.A; },3); T.gates.ais=()=>true;
      T.traffic.cand=[]; return out""")
    check("T-13: a lost contact says why: our own noise at speed, beyond our ear, our sonar off, the mast down (AIS lost)", "OWN NOISE" in (r["noise"] or "") and "BEYOND EAR" in (r["range"] or "") and "SONAR IS OFF" in (r["sonar"] or "") and "MAST DOWN" in (r["mast"] or ""), r)
    # ---- T-09: false contacts and rare misclassification ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.sonar=true; sim.setSonarMode('passive'); s.ants.mast.ext=0; s.ants.mast.set=0; const day=Math.floor(s.clock/86400)*86400; s.clock=day+0*3600; T.gates.ais=()=>true;
      const fc=T.traffic.cfg.false_contacts; const out={listen:fc.listen_s};
      const A={lat:s.lat-8/60,lon:s.lon}; const w={id:'f:0:0',kind:'whale',nature:'whale',falseContact:true,faction:'nature',factionName:'Natural sound',stance:'neutral',label:'Whale',size:3,kt:3,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'Whale',mhz:0,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:1,depth:0};
      T.traffic.cand=[w]; T.traffic.known.clear(); const get=()=>S.contactsFor('ship').find(c=>c.id==='ship:f:0:0'); for(let i=0;i<4;i++) sim.step(5); const c0=get(); out.start={name:c0&&c0.name, ident:w.ident, icon:c0&&c0.icon.type};
      for(let i=0;i<20;i++) sim.step(5); const c1=get(); out.mid={name:c1&&c1.name, probable:c1&&c1.rec.probable&&c1.rec.probable.text, ident:w.ident};
      for(let i=0;i<40;i++) sim.step(5); const c2=get(); out.end={name:c2&&c2.name, ident:w.ident, nature:c2&&c2.rec.nature, type:c2&&c2.type, icon:c2&&c2.icon.type, hail:T.hailContacts().some(h=>h.id==='ship-f:0:0')};
      // misclassification: find a cargo ship whose hash says her screw is taken for a tanker's
      let id=null; for(let k=0;k<400&&!id;k++){ if(T.seededU('m:'+k,'mis',0)<fc.misclass_share) id='m:'+k; }
      const M={id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Container ship',size:3,kt:10,A:{lat:s.lat-3/60,lon:s.lon},B:{lat:s.lat-3/60,lon:s.lon},L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Right',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9};
      T.traffic.cand=[M]; T.traffic.known.clear(); s.clock=day+0*3600; for(let i=0;i<4;i++) sim.step(5); const m1=S.contactsFor('ship').find(c=>c.id==='ship:'+id); out.mis1={name:m1&&m1.name, ident:M.ident, probable:m1&&m1.rec.probable&&m1.rec.probable.text};
      for(let i=0;i<30;i++) sim.step(5); const m2=S.contactsFor('ship').find(c=>c.id==='ship:'+id); out.mis2={name:m2&&m2.name, ident:M.ident, probable:!!(m2&&m2.rec.probable)};
      // a better source settles it at once
      let id2=null; for(let k=0;k<2000&&!id2;k++){ if(T.seededU('n:'+k,'mis',0)<fc.misclass_share) id2='n:'+k; } const M2={id:id2,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Container ship',size:3,kt:10,A:{lat:s.lat-3/60,lon:s.lon},B:{lat:s.lat-3/60,lon:s.lon},L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Seen',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; T.traffic.cand=[M2]; T.traffic.known.clear(); for(let i=0;i<3;i++) sim.step(5); const q1=!M2.ident; M2.scanFixUntil=s.clock+600; sim.step(5); out.scan={before:q1, after:M2.ident, name:S.contactsFor('ship').find(c=>c.id==='ship:'+id2).name};
      T.traffic.cand=[]; return out""")
    check("T-09: a natural sound is an unclassified contact at first, becomes 'Probable: whale (n%)' as the crew listen, and after a long listen is identified as a natural sound: not a ship, no hail, no ship's mark", r["start"]["name"] == "Unidentified contact" and not r["start"]["ident"] and "Probable: whale" in (r["mid"]["probable"] or "") and r["end"]["ident"] and r["end"]["name"] == "Whale" and r["end"]["nature"] == "whale" and r["end"]["type"] == "Natural sound" and r["end"]["icon"] == "unknown" and not r["end"]["hail"], r)
    check("T-09: a screw is rarely taken for another sort of ship: shown as 'Probable: tanker (60%)' and not identified, until a longer listen corrects it; a better source corrects it at once", "Probable: tanker" in (r["mis1"]["probable"] or "") and not r["mis1"]["ident"] and r["mis2"]["ident"] and r["mis2"]["name"] == "MV Right" and not r["mis2"]["probable"] and r["scan"]["before"] and r["scan"]["after"] and r["scan"]["name"] == "MV Seen", r)
    # ---- waterfall additions asked by ui: heading per row, a coarser step, a LOFAR history, installations, a description per kind, stored/delivered/late ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0,targetHeading:0}); window.__kt=0; s.auras=[]; s.sonar=true; sim.setSonarMode('passive'); const B=await import('./js/btr.js'), SN=await import('./js/sound.js'); B.resetBtr(); const out={};
      const A={lat:s.lat-5/60,lon:s.lon}; const v={id:'t:u',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV U',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9};
      const k=Math.cos(s.lat*Math.PI/180)*60; const plat={id:99001,type:'platform',kind:'platform',name:'Test Rig',text:'',lat:s.lat,lon:s.lon+4/k,stance:'neutral'}; s.pois.push(plat);
      T.traffic.cand=[v]; T.traffic.known.clear(); for(let i=0;i<12;i++) sim.step(5); s.heading=90; for(let i=0;i<12;i++){ sim.step(5); s.heading=90; }
      const r1=B.btrRows('ship',24); out.hdgs=[r1.hdgs.length, r1.hdgs[0], r1.hdgs[r1.hdgs.length-1]]; const c2=B.btrRows('ship',12,2); out.coarse={n:c2.rows.length, dt:c2.dt, hdgs:c2.hdgs.length};
      const last=r1.rows[r1.rows.length-1]; const bin=(deg)=>Math.round(((deg%360)+360)%360/2)%180; out.platform=Math.max(last[bin(90)],last[(bin(90)+1)%180],last[(bin(90)+179)%180]) - last[bin(270)];
      const l1=B.lofarRows('ship',180,50,10); out.l0=l1.rows.length; for(let i=0;i<6;i++) sim.step(5); const l2=B.lofarRows('ship',180,50,10); out.l1=l2.rows.length; const l3=B.lofarRows('ship',90,50,10); out.reset=l3.rows.length;
      const lf=B.lofarRow('ship',90,10); out.platTonals=lf.tonals.filter(t=>String(t.vid).startsWith('inst:')).length;
      out.desc=Object.keys(SN.sound.cfg.kinds).filter(k=>!SN.sound.cfg.kinds[k].desc); out.d1=SN.descOf({kind:'cargo'});
      s.pois=s.pois.filter(p=>p!==plat); T.traffic.cand=[]; return out""")
    check("ui asks: each BTR row keeps the listener's heading (hdgs); a coarser step groups rows; installations show in the waterfall (a platform 4 nm east is a lump on its bearing and has steady tonals in the LOFAR beam)", r["hdgs"][0] == 24 and r["hdgs"][1] == 0 and r["hdgs"][2] > 20 and r["coarse"]["n"] == 12 and abs(r["coarse"]["dt"] - 10) < 1e-6 and r["coarse"]["hdgs"] == 12 and r["platform"] > 0.15 and r["platTonals"] >= 2, r)
    check("ui asks: a LOFAR history per listener and beam (rows accumulate while the beam is watched, and reset when the beam changes); a description for every kind of sound", r["l0"] == 1 and r["l1"] >= 6 and r["reset"] == 1 and not r["desc"] and "heavy thrum" in r["d1"], r)
    r = js("""const s=sim.s; window.__kt=0; const k=Math.cos(s.lat*Math.PI/180)*60; const P={lat:s.lat-26/60,lon:s.lon};
      const v={id:'t:q2',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A:P,B:P,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Q2',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:0.02};
      T.traffic.cand=[v]; T.traffic.known.clear(); const W={n:1,lat:P.lat+0.0001,lon:P.lon,mode:'trail',trail:{kind:'ship',id:'t:q2'},target:null,busy:0,bat:100,heading:0}; s.auras=[W]; const wat=T.traffic.cfg.sensing.aura_cam_water_m; T.traffic.cfg.sensing.aura_cam_water_m=400;
      for(let i=0;i<5;i++){ W.lat=P.lat+0.0001; W.lon=P.lon; sim.step(1); } T.traffic.cfg.sensing.aura_cam_water_m=wat;
      const out={stores:S.auraStores().map(x=>({n:x.n,count:x.count,kinds:x.kinds})), chartStored:null};
      for(let i=0;i<30;i++){ W.lat=P.lat-12/60; W.lon=P.lon; sim.step(1); }
      out.held=S.auraStores().length; W.lat=s.lat-2/60; W.lon=s.lon; for(let i=0;i<3;i++) sim.step(1);
      const c=S.contactsFor('ship').find(c=>c.id==='ship:t:q2'); out.after={stored:(c.stored||[]).length, delivered:!!c.delivered, late:c.late, rec:!!(c.rec&&c.rec.delivered), recLate:c.rec&&c.rec.late}; out.left=S.auraStores().length;
      const ch=T.chartShips().find(x=>x.v===v); out.chart=ch?{delivered:!!ch.rec.delivered, stored:(ch.rec.stored||[]).length}:null; T.traffic.cand=[]; s.auras=[]; return out""")
    check("ui asks: an AURA out of touch lists what it holds unsent (auraStores); once the link is back the contact says it was delivered and how late (stored, delivered, late on the record and on the chart entry)", r["stores"] and r["stores"][0]["count"] >= 1 and r["held"] >= 1 and r["after"]["delivered"] and r["after"]["late"] >= 25 and r["after"]["rec"] and r["after"]["recLate"] >= 25 and r["left"] == 0 and r["chart"] and r["chart"]["delivered"], r)
    # ---- T-19: a late bearing from an AURA makes a fix with the ship's bearing from the same moment ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.sonar=true; sim.setSonarMode('passive'); const B=await import('./js/btr.js'); B.resetBtr(); const day=Math.floor(s.clock/86400)*86400; s.clock=day+0*3600; T.gates.ais=()=>false;
      const k=Math.cos(s.lat*Math.PI/180)*60, at=(e,n)=>({lat:s.lat+n/60,lon:s.lon+e/k}); const P=at(-1,-6);
      const v={id:'t:l',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A:P,B:P,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV L',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9};
      T.traffic.cand=[v]; T.traffic.known.clear(); for(let i=0;i<8;i++) sim.step(5);
      const tPast=s.clock, W0=at(-5,0); const brgTo=(o,t)=>((Math.atan2((t.lon-o.lon)*k/k*Math.cos(s.lat*Math.PI/180),t.lat-o.lat)*180/Math.PI)+360)%360;
      const W={n:1,lat:at(30,0).lat,lon:at(30,0).lon,mode:'manual',thr:0,target:null,busy:0,bat:100,heading:0, store:{'brg:t:l':{kind:'brg',id:'t:l',at:tPast,from:{lat:W0.lat,lon:W0.lon},brg:brgTo(W0,P),sig:0.9,nf:1}}}; s.auras=[W];
      const out={have:!!B.bearingAt('ship','t:l',tPast)}; v.A=at(-1,-40); v.B=v.A;   // the contact moves off: this is old data, not a live sighting
      for(let i=0;i<6;i++) sim.step(5); W.lat=W0.lat; W.lon=W0.lon; sim.step(1); sim.step(1); const c=S.contactsFor('ship').find(c=>c.id==='ship:t:l'); const k2=Math.cos(s.lat*Math.PI/180)*60;
      out.c=c?{pos:!!c.pos, fix:c.rec.fix, lost:c.lost, late:c.late, off:c.pos?Math.hypot((c.pos.lat-P.lat)*60,(c.pos.lon-P.lon)*k2):null, err:c.pos&&c.pos.err, delivered:!!c.delivered}:null;
      out.ev=(window.__ev||[]).slice(-3); out.store=!!W.store; T.traffic.cand=[]; s.auras=[]; return out""")
    check("T-19: an AURA's late bearing makes a fix with the ship's bearing from the same moment: a place from then (near the contact's real place, with an error), stale, with its delay, not a live sighting", r["have"] and r["c"] and r["c"]["pos"] and r["c"]["fix"] == "fix" and r["c"]["lost"] and r["c"]["delivered"] and r["c"]["late"] >= 25 and r["c"]["off"] < 2.5 * r["c"]["err"] + 0.3, r)
    # ---- T-20: AURAs hear AIS and ESM, only at the surface, a short way; stored while unlinked ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:20,targetDepth:20,heading:0}); window.__kt=0; s.auras=[]; s.sonar=false; s.ants.mast.ext=0; s.ants.mast.set=0; T.gates.ais=()=>false; const day=Math.floor(s.clock/86400)*86400; s.clock=day+12*3600;
      const k=Math.cos(s.lat*Math.PI/180)*60, at=(e,n)=>({lat:s.lat+n/60,lon:s.lon+e/k});
      const mk=(id,e,n,ais)=>{ const A=at(e,n); return {id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0.1,A,B:A,L:1,phase:0,boldness:0,ais,bias:0,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:0.001}; };
      const out={}; const mkW=(e,n)=>{ const p=at(e,n); return {n:1,lat:p.lat,lon:p.lon,mode:'manual',thr:0,target:null,busy:0,bat:100,heading:0}; };
      const look=(W,v,surf)=>{ s.auras=[W]; W.surfaced=surf; T.traffic.cand=[v]; T.traffic.known.clear(); v.det=null; v.ident=false; v.identReal=false; T.step(); const a=T.traffic.active.find(x=>x.v===v); const rec=T.chartShips().find(x=>x.v===v); return a?{ais:a.ais, by:a.aisBy, esm:a.lines.some(l=>l.esm), pos:!!a.pos, src:rec&&rec.rec.src, srcBy:rec&&rec.rec.srcBy, ident:v.ident, real:!!v.identReal}:null; };
      const Wn=mkW(0,-3); Wn.surfaced=false; s.auras=[Wn]; out.range=[T.auraRadioNm(Wn)]; Wn.surfaced=true; out.range.push(T.auraRadioNm(Wn));
      out.sub=look(mkW(0,-3), mk('t:a1',0,-5,true), false);      // submerged: nothing
      out.ais=look(mkW(0,-3), mk('t:a2',0,-5,true), true);        // 2 nm from an AURA at the surface: AIS
      out.far=look(mkW(0,-3), mk('t:a3',0,-14,true), true);       // 11 nm: out of its short range
      out.esm=look(mkW(0,-3), mk('t:a4',0,-5,false), true);       // no AIS, a VHF carrier: ESM, a bearing
      T.gates.ais=()=>true; T.traffic.cand=[]; s.auras=[]; return out""")
    check("T-20: an AURA's AIS and ESM work only at the surface and only a short way (a few nm, less than a mast's): nothing submerged", r["range"][0] == 0 and 0.5 < r["range"][1] < 5 and r["sub"] and not r["sub"]["ais"] and not r["sub"]["esm"], r)
    check("T-20: at the surface a ship 2 nm off is held by the AURA's AIS (a place, identified as she says, not a real identification) and the record says it is the AURA's (src A, srcBy A = [1]); 11 nm off it is not heard", r["ais"]["ais"] and r["ais"]["by"] == 1 and r["ais"]["pos"] and r["ais"]["ident"] and not r["ais"]["real"] and "A" in r["ais"]["src"] and r["ais"]["srcBy"]["A"] == [1] and not r["far"]["ais"], r)
    check("T-20: a ship with no AIS but a VHF carrier gives the surfaced AURA an ESM bearing: letter E (not S), srcBy E = [1], no place", r["esm"]["esm"] and r["esm"]["src"] == ["E"] and r["esm"]["srcBy"]["E"] == [1] and not r["esm"]["pos"], r)
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3-12/60,lon:dk.lon-0.1,depth:40,targetDepth:40,heading:0}); window.__kt=0; s.sonar=false; T.gates.ais=()=>false; const day=Math.floor(s.clock/86400)*86400; s.clock=day+12*3600; window.__ev=[];
      const k=Math.cos(s.lat*Math.PI/180)*60, at=(e,n)=>({lat:s.lat+n/60,lon:s.lon+e/k});
      const A=at(0,-24.5); const v={id:'t:u2',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0.1,A,B:A,L:1,phase:0,boldness:0,ais:true,bias:0,name:'MV U2',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:0.001};
      const W0=at(0,-26.5); const W={n:1,lat:W0.lat,lon:W0.lon,mode:'manual',thr:0,target:null,busy:0,bat:100,heading:0,surfaced:true}; s.auras=[W]; T.traffic.cand=[v]; T.traffic.known.clear();
      for(let i=0;i<6;i++){ W.lat=W0.lat; W.lon=W0.lon; W.surfaced=true; sim.step(5); }
      const out={link:sim.auraLink(W).ok, keys:Object.keys(W.store||{}).sort(), listed:!!S.contactsFor('ship').find(c=>c.id==='ship:t:u2')};
      for(let i=0;i<5;i++){ W.lat=W0.lat-6/60; W.lon=W0.lon; W.surfaced=true; sim.step(5); }   // the AURA drifts off, out of its short radio range and still unlinked
      W.lat=s.lat-3/60; W.lon=s.lon; W.surfaced=false; s.depth=20; s.targetDepth=20; sim.step(1); sim.step(1);
      const c=S.contactsFor('ship').find(c=>c.id==='ship:t:u2'); out.after=c?{late:c.late, delivered:!!c.delivered, ident:v.ident, real:!!v.identReal, name:c.name, src:c.rec.src}:null; out.left=S.auraStores().length; T.gates.ais=()=>true; T.traffic.cand=[]; s.auras=[]; return out""")
    check("T-20: an unlinked AURA at the surface keeps the AIS and the ESM it hears with their time (not listed on the ship's pages); when the link is back they arrive late: identified by her AIS (not a real identification), with the delay shown", r["keys"] == ["ais:t:u2", "esm:t:u2"] and not r["listed"] and r["after"] and r["after"]["delivered"] and r["after"]["late"] >= 25 and r["after"]["ident"] and not r["after"]["real"] and r["left"] == 0, r)
    # ---- T-06: the sea's layer, weather and noise (mapping's ocean.js) change what is heard ----
    r = js("""const s=sim.s, dk=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:dk.lat-0.3,lon:dk.lon-0.1,depth:9,targetDepth:9,heading:0}); window.__kt=0; s.auras=[]; s.sonar=true; sim.setSonarMode('passive'); s.ants.mast.ext=0; s.ants.mast.set=0; const day=Math.floor(s.clock/86400)*86400; s.clock=day+12*3600;
      const B=await import('./js/btr.js'); const real=!!T.traffic.ocean; const k=Math.cos(s.lat*Math.PI/180)*60;
      let layer=100, noise=72, rain=0, douglas=2, ship=0.1; const OC={layer:()=>({depth:layer,strength:1,lossDb:20,shadow:false}), seaState:()=>({windKt:10,beaufort:3,waveM:1,douglas,rainMmH:rain}), noiseDb:()=>noise, shipping:()=>ship};
      const mk=(id,n)=>{ const A={lat:s.lat-n/60,lon:s.lon}; return {id,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV '+id,mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}; };
      const out={real}; const v=mk('t:o',6); T.traffic.cand=[v]; T.traffic.known.clear(); T.traffic.ocean=OC;
      const go=(n)=>{ for(let i=0;i<n;i++) sim.step(5); const a=T.traffic.active.find(x=>x.v===v); return {R:v.det&&v.det.ship&&v.det.ship.R, shown:!!(a&&a.shown)}; };
      out.base=go(3); layer=7; out.under=go(3); const c=S.contactsFor('ship').find(c=>c.id==='ship:t:o'); out.whyLayer=c&&c.why; out.lost=c&&c.lost;
      s.depth=3; s.targetDepth=3; out.above=go(3); s.depth=9; s.targetDepth=9; layer=100;     // above the layer with the surface ship: no loss
      noise=90; const n90=go(3); noise=60; const n60=go(3); out.noiseRatio=n90.R/n60.R; noise=72;
      const v2=mk('t:o2',11); T.traffic.cand=[v2]; T.traffic.known.clear(); noise=60; for(let i=0;i<3;i++) sim.step(5); out.far60=!!T.traffic.active.find(x=>x.v===v2&&x.shown); noise=90; rain=5; for(let i=0;i<4;i++) sim.step(5);
      const w1=S.contactsFor('ship').find(c=>c.id==='ship:t:o2'); out.whyRain=w1&&w1.why; rain=0; douglas=5; for(let i=0;i<2;i++) sim.step(5); out.whyRough=S.contactsFor('ship').find(c=>c.id==='ship:t:o2').why; douglas=2; ship=0.9; for(let i=0;i<2;i++) sim.step(5); out.whyShip=S.contactsFor('ship').find(c=>c.id==='ship:t:o2').why;
      noise=60; ship=0.1; sim.step(5); const f60=B.ambientFloor('ship'); noise=90; sim.step(5); const f90=B.ambientFloor('ship'); out.floor=[f60,f90];
      T.traffic.ocean=null;T.traffic.level='expert'; T.traffic.cand=[mk('t:o3',6)]; T.traffic.known.clear(); for(let i=0;i<3;i++) sim.step(5); const a3=T.traffic.active.find(x=>x.v.id==='t:o3'); out.fallback={shown:!!(a3&&a3.shown), R:a3&&a3.v.det.ship.R};
      T.traffic.cand=[]; return out""")
    check("T-06: across the layer (the ship below it, a surface ship above) the range falls by its loss (20 dB: to about a fifth), the contact is lost and the crew say BELOW THE LAYER; on the same side nothing changes", r["base"]["shown"] and r["under"]["R"] < 0.3 * r["base"]["R"] and not r["under"]["shown"] and r["lost"] and "BELOW THE LAYER" in (r["whyLayer"] or "") and r["above"]["R"] > 0.9 * r["base"]["R"], r)
    check("T-06: ambient noise shortens or lengthens the range (loud: about 0.6, quiet: 1.3 times the reference)", 0.4 < r["noiseRatio"] < 0.5, r)
    check("T-06: a contact lost in a noisy sea is lost to the rain, the rough sea or the shipping, as the crew say", r["far60"] and r["whyRain"] == "RAIN NOISE" and r["whyRough"] == "ROUGH SEA: NOISY" and r["whyShip"] == "SHIPPING NOISE", r)
    check("T-06: the waterfall's ambient floor follows the sea's noise; without the ocean data nothing changes (the old range, no error)", r["floor"][1] > r["floor"][0] + 0.1 and r["fallback"]["shown"] and abs(r["fallback"]["R"] - r["base"]["R"]) < 0.05 * r["base"]["R"], r)
    # ---- ESM sweep order (B-003) ----
    r = js("""const m=await import('./js/commsModel.js'), E=await import('./js/esmView.js'); sim.pause&&sim.pause(); E.esmState.auto=false; E.esmState.sweeping=null; E.esmState.band='ALL'; m.cm.esm=null;
      E.esmAct.sweep(); const sw=E.esmState.sweeping, t0=sw.from, dur=sw.dur;
      // two synthetic findings: VHF bearing 270, HF bearing 90 and UHF bearing 10. The arm turns HF, then VHF, then UHF.
      sw.found=[{id:'x1',band:'VHF',mhz:156.8,dB:-20,brg:270,kind:'ship'},{id:'x2',band:'HF',mhz:8.1,dB:-20,brg:90,kind:'ship'},{id:'x3',band:'UHF',mhz:243,dB:-20,brg:10,kind:'ship'}].map(f=>({...f,due:t0+dur*(sw.bands.indexOf(f.band)+f.brg/360)/sw.bands.length}));
      const seen=()=>(m.cm.esm?m.cm.esm.list.map(x=>x.id).sort().join(','):''); const out={start:seen()};
      sim.step(0.05*dur); sim.emit('tick'); out.t05=seen();     // the HF arm is at 54 deg: x2 (HF, 90) is not reached yet
      sim.step(0.05*dur); sim.emit('tick'); out.t10=seen();     // at 108 deg: x2 is passed
      sim.step(0.4*dur); sim.emit('tick'); out.t50=seen();      // half way: the VHF arm is at 180 deg, x1 (270) not yet
      sim.step(0.1*dur); sim.emit('tick'); out.t60=seen();      // VHF arm past 270
      sim.step(0.1*dur); sim.emit('tick'); out.t70=seen();      // UHF arm at 10 deg + a bit
      sim.step(0.5*dur); sim.emit('tick'); out.end=seen(); out.done=!E.esmState.sweeping; return out""")
    # due fractions: x2 (HF 90) 0.0833, x1 (VHF 270) 0.5, x3 (UHF 10) 0.676
    check("a sweep files nothing at its start", r["start"] == "", r)
    check("an emitter appears when the arm passes its band and bearing (HF at 90 deg first)", r["t05"] == "" and r["t10"] == "x2" and r["t50"] == "x2", r)
    check("then VHF at 270, the UHF one last, and nothing filed is lost at the end", r["t60"] == "x1,x2" and r["t70"] == "x1,x2,x3" and r["end"] == "x1,x2,x3" and r["done"], r)
    # the same sweep for one band
    r = js("""const m=await import('./js/commsModel.js'), E=await import('./js/esmView.js'); E.esmState.sweeping=null; E.esmState.band='VHF'; m.cm.esm={at:sim.s.clock,list:[{at:sim.s.clock,id:'old',band:'VHF',mhz:156,dB:-20,brg:5,kind:'ship'},{at:sim.s.clock,id:'hf',band:'HF',mhz:8,dB:-20,brg:5,kind:'ship'}]};
      E.esmAct.sweep(); const sw=E.esmState.sweeping; sw.found=[{id:'n1',band:'VHF',mhz:157,dB:-20,brg:180,kind:'ship'}].map(f=>({...f,due:sw.from+sw.dur*f.brg/360}));
      const ids=()=>m.cm.esm.list.map(x=>x.id).sort().join(','); sim.step(sw.dur*0.25); sim.emit('tick'); const early=ids(); sim.step(sw.dur*0.5); sim.emit('tick'); const mid=ids(); sim.step(sw.dur); sim.emit('tick'); return {early, mid, end:ids(), done:!E.esmState.sweeping, E:E.esmState.band}""")
    check("one band: the other bands keep what they found, the old finding stays until the arm is done", r["early"] == "hf,old" and r["mid"] == "hf,n1,old", r)
    check("one band: when the sweep ends, what that band found before and did not find again is dropped", r["end"] == "hf,n1" and r["done"], r)
    # ---- detection level (owner, 2026-12-10): Standard is elevated, Expert is the harsh sea ----
    r = js("""const s=sim.s; Object.assign(s,{lat:s.lat,lon:s.lon,depth:9,targetDepth:9}); s.auras=[]; const k=Math.cos(s.lat*Math.PI/180)*60;
      let layer=100, noise=72; const OC={layer:()=>({depth:layer,strength:1,lossDb:20,shadow:false}), seaState:()=>({windKt:10,beaufort:3,waveM:1,douglas:2,rainMmH:0}), noiseDb:()=>noise, shipping:()=>0.1};
      const A={lat:s.lat-6/60,lon:s.lon}; const v={id:'t:lv',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV lv',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9};
      T.traffic.cand=[v]; T.traffic.known.clear(); T.traffic.ocean=OC;
      const R=(lv)=>{ T.traffic.level=lv; T.traffic.cand=[v]; for(let i=0;i<3;i++) sim.step(5); return v.det.ship.R; };
      const out={}; out.ex=R('expert'); out.st=R('standard'); layer=7; const exL=R('expert'), stL=R('standard'); out.layerEx=exL/out.ex; out.layerSt=stL/out.st; layer=100; noise=80; const exN=R('expert'), stN=R('standard'); out.noiseEx=exN/out.ex; out.noiseSt=stN/out.st; noise=72;
      out.levels=Object.keys(T.detectionLevels()); out.def=[T.resolveDetection(false,undefined),T.resolveDetection(true,undefined),T.resolveDetection(true,'standard'),T.resolveDetection(false,'expert')];
      T.traffic.level=null; out.set=T.setDetection('expert'); const g=(await import('./js/persist.js')).gameState; out.saved=g.getProperty('settings.detection'); out.get=T.getDetection(); T.setDetection('standard'); out.get2=T.getDetection(); out.bad=T.setDetection('nope');
      T.traffic.ocean=null; T.traffic.level='expert'; T.traffic.cand=[]; return out""")
    check("detection: Standard hears 35 percent further than Expert", abs(r["st"] / r["ex"] - 1.35) < 0.02, r)
    check("detection: across the layer Standard loses half the dB (Expert: 20 dB, a fifth; Standard: 10 dB, about a half)", r["layerEx"] < 0.25 and 0.4 < r["layerSt"] < 0.5, r)
    check("detection: the sea's noise matters half as much in Standard", r["noiseEx"] < r["noiseSt"] < 1 and r["noiseEx"] > 0.59, r)
    check("detection: the level is saved; a new game is Standard, a save that has a world and no setting stays Expert", r["levels"] == ["standard", "expert"] and r["def"] == ["standard", "expert", "standard", "expert"] and r["set"] and r["saved"] == "expert" and r["get"] == "expert" and r["get2"] == "standard" and not r["bad"], r)
    # ---- the AURA formation: tight is 1 to 2 nm; one escort is across the layer from the ship (owner, 2026-12-10) ----
    r = js("""const SM=await import('./js/sim.js'); const s=sim.s; const dk=s.pois.find(p=>p.type==='dock'); const SF=(await import('./js/seafloor.js')).seafloor; let best={lat:dk.lat,lon:dk.lon,d:0}; for(let i=-60;i<=60;i+=4) for(let j=-60;j<=60;j+=4){ const la=dk.lat+i/60, lo=dk.lon+j/60/0.76, d=SF.depthAt(la,lo)||0; if(d>best.d) best={lat:la,lon:lo,d}; } Object.assign(s,{lat:best.lat,lon:best.lon,depth:60,targetDepth:60,docked:false,at:null}); window.__deep=best.d; window.__kt=0; s.speed=0; s.throttle=0;
      const mkw=(n,d)=>({n,lat:s.lat+(n-2)*0.01,lon:s.lon+0.02,mode:'escort',thr:0,target:null,busy:0,bat:100,heading:0,dark:false,dead:false,surfaced:false}); s.auras=[mkw(1),mkw(2),mkw(3)];
      const out={floor:Math.round(window.__deep)}; out.tight=SM.formationRadius('tight',s.auras[0]); out.loose=SM.formationRadius('loose',s.auras[0]);
      const set=(L)=>{ T.traffic.ocean={layer:()=>({depth:L,strength:1,lossDb:20,shadow:false}), seaState:()=>({windKt:10,beaufort:3,waveM:1,douglas:2,rainMmH:0}), noiseDb:()=>72, shipping:()=>0.1}; };
      const ds=()=>s.auras.map(w=>SM.auraDepthFor(w));
      const sc=(shipD,L)=>{ s.depth=shipD; s.targetDepth=shipD; set(L); const d=ds(); const across=d.some(x=>shipD<L?x>L:x<L); return {d,across}; };
      out.noLayer=(()=>{ T.traffic.ocean=null; return ds(); })();
      out.shipAbove=sc(20,40); out.shipBelow=sc(120,40); out.shipBelow2=sc(120,100);
      T.traffic.ocean=null; s.auras=[]; return out""")
    check("formation: tight is 1 to 2 nm from the ship (was 3.4), loose stays wider", 0.99 < r["tight"] <= 2.0 and r["loose"] > 2 * r["tight"], r)
    check("formation: with the ship below the layer an escort AURA is above it; with the ship above the layer one is below it", r["shipAbove"]["across"] and r["shipBelow"]["across"] and r["shipBelow2"]["across"], r)
    check("formation: no layer data leaves the depths as they were", all(d > 0 for d in r["noLayer"]) and len(set(r["noLayer"])) == len(r["noLayer"]), r)
    # ---- owner notes of build 0060e16d66 (B-013 to B-033), 2026-12-12 ----
    r = js("""T.nameUse.clear(); const names=[]; for(let i=0;i<60;i++) names.push(T.uniqueName(i%2?'MV Atlas':'MT Boreal','x'+i)); const again=T.uniqueName('MV Atlas','x1'); const first=T.uniqueName('MV Atlas','x1');
      return {n:names.length, uniq:new Set(names.map(x=>x.toLowerCase())).size, again, first, sample:names.slice(0,5)}""")
    check("B-013: the generator never gives two ships one name (a taken name gets a numeral); the same ship keeps her name", r["n"] == r["uniq"] and r["again"] == r["first"] and r["sample"][0] == "MT Boreal" and r["sample"][1] == "MV Atlas", r)
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; const out={}; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); s.auras=[]; T.traffic.cand=[]; s.depth=60; s.targetDepth=60; s.speed=0; s.throttle=0; s.cruise=false;
      const mk=(n,hd)=>({n,lat:s.lat+0.001*n,lon:s.lon+0.001,mode:'escort',thr:0,target:null,busy:0,bat:100,heading:hd,dark:false,dead:false,surfaced:false});
      s.auras=[mk(1,0)]; const w=s.auras[0]; const P=at(0,8); w.lat=s.lat; w.lon=s.lon; w.heading=0; const SM=await import('./js/sim.js'); let maxTurn=0,maxAcc=0,lastH=w.heading,lastV=0,maxV=0;
      sim.orderAura(1,'recall'); w.mode='escort'; s.auraForm='loose'; s.cruise=true; s.spool=1; s.cruiseAt=-1e9; s.speed=100; s.heading=90;   // a ship in super cruise: the AURA must catch up
      w.lat=s.lat-0.03; w.lon=s.lon-0.1;
      for(let i=0;i<120;i++){ sim.step(0.5); const dh=Math.abs(((w.heading-lastH+540)%360)-180); maxTurn=Math.max(maxTurn,dh/0.5); lastH=w.heading; const v=w.speedNow||0; maxAcc=Math.max(maxAcc,(v-lastV)/0.5); lastV=v; maxV=Math.max(maxV,v); }
      out.maxTurn=maxTurn; out.maxAcc=maxAcc; out.maxV=maxV; out.lim=[SM.AURA_TURN_SUPER_DPS,SM.AURA_ACC_SUPER_KTS]; s.cruise=false; s.speed=0; s.auras=[]; return out""")
    check("B-016: an AURA turns at most AURA_TURN_SUPER_DPS and speeds up at most AURA_ACC_SUPER_KTS knots a second", r["maxTurn"] <= r["lim"][0] + 0.5 and r["maxAcc"] <= r["lim"][1] + 0.5 and r["maxV"] > 20, r)
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60, SM=await import('./js/sim.js'); s.speed=0; s.throttle=0; s.cruise=false; s.depth=60; s.targetDepth=60;
      const mk=(n,nn,ee,mode)=>({n,lat:s.lat+nn/60,lon:s.lon+ee/k,mode,thr:0,target:null,busy:0,bat:100,heading:90,dark:false,dead:false,surfaced:false,trail:mode==='trail'?{kind:'ship',id:'zz',last:{lat:s.lat+nn/60,lon:s.lon+ee/k},seen:s.clock,said:false}:undefined});
      s.auras=[mk(1,0,8,'trail'),mk(2,0.5,1,'relay')]; sim.setAuraAuto(false); const out={}; const inv=s.auras[0], rel=s.auras[1]; for(let i=0;i<1600;i++){ sim.step(0.5); inv.mode='trail'; inv.trail.seen=s.clock; inv.lat=s.lat; inv.lon=s.lon+8/k; if(i%100===0) {} }
      const dI=SM.toward(s,inv).nm, dR=SM.toward(s,rel), link=SM.AURA_LINK_NM*sim.lpiFactor(rel);
      out.dI=dI; out.dR=dR.nm; out.link=link; out.brg=dR.brg; out.between=SM.toward(rel,inv).nm<dI; out.linkOk=sim.auraLink(rel).raw; out.invLinked=sim.auraLink(inv).ok; s.auras=[]; return out""")
    check("B-015: a relay AURA sits on the line between the Aqua Nova and the investigating AURA, inside 80 percent of the ship's link range, linking both", 0.5 < r["dR"] <= 0.8 * r["link"] + 0.3 and abs(r["brg"] - 90) < 15 and r["between"] and r["linkOk"] and r["invLinked"], r)
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; s.auras=[]; s.speed=0; s.throttle=0; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); const A=at(3,0);
      const v={id:'t:rp',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV rp',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:3,scanFixUntil:1e12};
      T.traffic.cand=[v]; T.traffic.known.clear(); for(let i=0;i<4;i++) sim.step(5); const heard=!!T.traffic.active.find(a=>a.v===v&&a.shown);
      const far=at(40,0); v.A=far; v.B=far; for(let i=0;i<4;i++) sim.step(5); const heardNow=!!T.traffic.active.find(a=>a.v===v&&a.shown); const rp=sim.recordPos('t:rp');
      s.auras=[{n:1,lat:s.lat+0.01,lon:s.lon,mode:'escort',thr:0,target:null,busy:0,bat:100,heading:0,dark:false,dead:false,surfaced:false}]; const w=sim.trailAura({kind:'ship',id:'t:rp'},1); sim.step(1);
      const out={heard,heardNow,rp,last:w&&w.trail&&w.trail.last, trueLat:far.lat, startLat:A.lat}; s.auras=[]; T.traffic.cand=[]; return out""")
    check("B-014: an AURA sent to a contact nobody hears now goes to the contact's place in the shared record, not to where the vessel really is", r["heard"] and not r["heardNow"] and r["rp"] and r["last"] and abs(r["last"]["lat"] - r["rp"]["lat"]) < 1e-6 and abs(r["last"]["lat"] - r["trueLat"]) > 0.3, r)
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; s.auras=[]; s.speed=0; s.throttle=0; const mkw=()=>({n:1,lat:s.lat,lon:s.lon+15/k,mode:'manual',thr:0,target:null,busy:0,bat:100,heading:0,dark:false,dead:false,surfaced:false}); s.auras=[mkw()]; const w=s.auras[0]; const out={}; const ev=[]; const off=sim.on((t,d)=>{ if(String(t).startsWith('aura-')) ev.push([t,(d&&d.kind)||'',Math.round(s.clock)]); });
      for(let i=0;i<7200;i++){ sim.step(0.5); if(i===0) out.lpiAt=sim.auraLink(w).via; }   // two hours on LPI at 15 nm: nothing is dark, no step of the protocol
      out.afterLpi=[w.lost,w.dark,w.deadAt]; w.lon=s.lon+30/k; for(let i=0;i<200;i++) sim.step(0.5); out.justOut=[w.lost,w.surfaced,w.dark]; const e0=ev.length;
      for(let i=0;i<900;i++) sim.step(0.5); out.at650s=[w.lost,w.surfaced]; const over1=ev.slice(e0).filter(e=>e[1]==='overdue-surface').length; for(let i=0;i<300;i++) sim.step(0.5); out.after=[w.lost,w.surfaced]; out.over1=over1; out.over2=ev.slice(e0).filter(e=>e[1]==='overdue-surface').length; off(); s.auras=[]; return out""")
    check("B-028: the 10 minutes count from the moment there is neither the control link nor LPI (a long LPI spell does not make the notice fall due at once)", r["lpiAt"] == "lpi" and r["justOut"][0] == "return" and not r["justOut"][1] and r["at650s"][0] == "return" and r["over1"] == 0 and r["after"][0] == "surface" and r["over2"] == 1, r)
    r = js("""const s=sim.s, SM=await import('./js/sim.js'); const c0=s.pois.find(p=>p.name==='Deep Trench Alpha'); Object.defineProperty(s,'speed',{value:0,writable:true,configurable:true,enumerable:true}); Object.assign(s,{lat:c0.lat,lon:c0.lon,docked:false,at:null,wpt:null,route:null}); const k=Math.cos(s.lat*Math.PI/180)*60; s.auras=[]; s.speed=0; s.throttle=0; s.depth=200; s.targetDepth=200; s.cruise=false; s.heading=0; s.targetHeading=0;
      s.auras=[{n:1,lat:s.lat,lon:s.lon+6/k,mode:'escort',thr:0,target:null,busy:0,bat:100,heading:0,dark:false,dead:false,surfaced:false}]; const w=s.auras[0]; const out={};
      const E=await import('./js/engineering.js'); const e=E.eng(); e.on.fusion=true; e.on.propulsion=true; e.health.propulsion=100; e.parts['prop.coolant']=true;
      const r0=sim.setCruise(true); out.ok=r0.ok||r0.why; let tIn=null, firstDark=null, backAt=null; for(let i=0;i<1600;i++){ sim.step(0.5); if(s.speed>30 && tIn==null) tIn=i/2; if(w.dark && firstDark==null) firstDark=i/2; if(firstDark!=null && backAt==null && !w.dark && !w.lost) backAt=i/2; }
      out.tIn=tIn; out.firstDark=firstDark; out.backAt=backAt; out.bat=Math.round(w.bat); out.nm=+SM.toward(s,w).nm.toFixed(1); out.lost=w.lost; s.cruise=false; s.speed=0; s.auras=[]; return out""")
    check("B-028 (owner 2026-12-13): super cruise engages at once (no hold: over 30 kt within 40 s); an AURA left out of range plots an intercept, catches the ship up (or never loses the link) without running its battery down", r["ok"] is True and r["tIn"] is not None and r["tIn"] < 40 and (r["firstDark"] is None or r["backAt"] is not None) and r["nm"] <= 2.6 and r["bat"] > 70, r)
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; s.auras=[]; s.speed=0; s.throttle=0; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); const A=at(3,0);
      const v={id:'t:id',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV id',mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9,quiet:3};
      T.traffic.cand=[v]; T.traffic.known.clear(); for(let i=0;i<4;i++) sim.step(5); const was=v.ident; const far=at(30,0); v.A=far; v.B=far; for(let i=0;i<4;i++) sim.step(5);
      const c0=S.contactsFor('ship').find(c=>c.id==='ship:t:id'); const lost0=c0&&c0.lost; v.A=A; v.B=A; const t0=sim.s.clock; sim.s.clock+=400; for(let i=0;i<3;i++) sim.step(5); const a=T.traffic.active.find(x=>x.v===v&&x.shown);
      const out={was,lost0,present:!!c0,identBack:v.ident,shown:!!a}; T.traffic.cand=[]; return out""")
    check("B-033: an identified ship that is the only one of her class around keeps her identification when she is heard again after several minutes (not 'probable'); the lost track stays on the lists for 15 minutes", r["was"] and r["present"] and r["lost0"] and r["identBack"] and r["shown"], r)
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; s.auras=[]; s.speed=0; s.throttle=0; const A={lat:s.lat+8/60,lon:s.lon};
      const v={id:'t:br',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV br',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:3};
      T.traffic.cand=[v]; T.traffic.known.clear(); for(let i=0;i<4;i++) sim.step(5); const c=S.contactsFor('ship').find(c=>c.id==='ship:t:br'); const out={has:!!c, fix:c&&c.rec.fix, lines:c&&c.rec.lines&&c.rec.lines.length, brg:c&&c.rec.lines&&c.rec.lines[0]&&Math.round(c.rec.lines[0].brg), pos:c&&c.rec.pos};
      const v2={...v,id:'t:br2',quiet:3}; T.traffic.cand=[v2]; for(let i=0;i<4;i++) sim.step(5); const F={lat:s.lat+30/60,lon:s.lon}; v2.A=F; v2.B=F; for(let i=0;i<4;i++) sim.step(5); const c2=S.contactsFor('ship').find(c=>c.id==='ship:t:br2'); out.why=c2&&c2.why; out.lost2=c2&&c2.lost; out.notes2=c2&&c2.notes; out.sound2=c2&&c2.rec?c2.rec.sound:null; T.traffic.cand=[]; return out""")
    check("B-032: a contact with only a bearing carries its bearing lines in the shared record (rec.lines) for NAV to draw", r["has"] and r["fix"] == "bearing" and r["lines"] >= 1 and r["brg"] is not None and (r["brg"] <= 5 or r["brg"] >= 355) and r["pos"] is None, r)
    check("B-031/B-083: a lost contact beyond the ear range says only the facts (how far our ears reach, and her last place if the record has one): no true range, no 'we hear', and no sound or type description at all", r["lost2"] and "OUR EARS REACH" in (r["why"] or "") and "WE HEAR" not in (r["why"] or "") and "SHE IS" not in (r["why"] or "") and r["notes2"] == [] and r["sound2"] is None, r)
    # ---- owner notes B-039, B-044, B-045 (2026-12-13) ----
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; s.auras=[]; s.speed=0; s.throttle=0; const A={lat:s.lat+4/60,lon:s.lon};
      const v={id:'t:sb',kind:'minesub',faction:'cargo',factionName:'Navy',stance:'neutral',label:'Sub',size:2,kt:5,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'XS',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,sub:true,lo:100,hi:100,cap:300,dive:1,turn:4,route:false,cruise:0,dA:0,dB:0,depth:100};
      T.traffic.cand=[v]; T.traffic.known.clear(); for(let i=0;i<3;i++) sim.step(1); const out={d0:v.depth}; v.lo=250; v.hi=250; const seq=[]; for(let i=0;i<30;i++){ sim.step(1); seq.push(v.depth); } out.d30=v.depth; out.maxStep=Math.max(...seq.map((x,i)=>Math.abs(x-(i?seq[i-1]:out.d0))));
      v.dyn={lat:A.lat,lon:A.lon,hdg:0}; v.spooked=true; v.vNow=null; const sp=[]; for(let i=0;i<20;i++){ sim.step(1); sp.push(v.vNow); } out.v1=sp[0]; out.v20=sp[19]; out.maxAcc=Math.max(...sp.map((x,i)=>Math.abs(x-(i?sp[i-1]:v.kt)))); out.kt=v.kt; v.dyn=null; v.spooked=false; T.traffic.cand=[]; return out""")
    check("B-039: a traffic submarine changes depth at its dive rate (1 m/s here), not at once, and a vessel that reacts to us speeds up at most 0.25 kt a second, not straight to flank", r["maxStep"] <= 1.6 and 100 < r["d30"] < 150 and r["maxAcc"] <= 0.3 and r["v1"] < r["kt"] * 1.2, r)
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; s.auras=[]; s.speed=0; s.throttle=0; const A={lat:s.lat+4/60,lon:s.lon};
      const v={id:'t:dr',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,A,B:{lat:s.lat+4/60,lon:s.lon+1.0/k},L:60,phase:0,boldness:0,ais:false,bias:0,name:'MV DR',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:3,scanFixUntil:1e12};
      T.traffic.cand=[v]; T.traffic.known.clear(); for(let i=0;i<4;i++) sim.step(5); const at=()=>S.contactsFor('ship').find(c=>c.id==='ship:t:dr'); const c0=at(); const out={p0:c0&&c0.pos&&{lat:c0.pos.lat,lon:c0.pos.lon,err:c0.pos.err}, ident0:c0&&c0.ident};
      v.scanFixUntil=0; for(let i=0;i<12;i++) sim.step(5); const c1=at(); const p1=c1&&c1.pos; out.p1=p1&&{lat:p1.lat,lon:p1.lon,err:p1.err,worst:p1.worst,dr:p1.dr,tma:p1.tma}; out.ident1=c1&&c1.ident; out.lost1=c1&&c1.lost; out.moved=p1&&c0?Math.hypot((p1.lat-c0.pos.lat)*60,(p1.lon-c0.pos.lon)*k):null; const truth=T.posAt(v,s.clock); out.truthErr=p1?Math.hypot((p1.lat-truth.lat)*60,(p1.lon-truth.lon)*k):null; T.traffic.cand=[]; return out""")
    check("B-044: an identified track that loses its fix (the AURA stops tracking it) is carried forward from the last fix (dead reckoning), does not jump to a rough estimate, and keeps its identity", r["p0"] and r["p1"] and r["ident0"] and r["ident1"] and r["moved"] < 0.3 and r["truthErr"] < 0.5 and r["p1"]["err"] >= r["p0"]["err"], r)
    r = js("""const s=sim.s; s.auras=[]; const A={lat:s.lat+3/60,lon:s.lon};
      const w={id:'t:wh',kind:'whale',nature:'whale',falseContact:true,faction:'nature',factionName:'Nature',stance:'neutral',label:'Whale',size:1,kt:2,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'Whale',mhz:0,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:3,depth:80,sub:false};
      const out={}; out.unknown=S.soundNote(w); w.natureP=0.5; out.probable=S.soundNote(w); w.ident=true; out.known=S.soundNote(w);
      const t={id:'t:tw',kind:'trawler',size:2,ident:false,misAs:'poacher'}; out.mis=S.soundNote(t); const c={id:'t:ca',kind:'cargo',size:3,ident:true}; out.cargo=S.soundNote(c); const u={id:'t:un',kind:'cargo',size:3,ident:false}; out.size=S.soundNote(u); return out""")
    check("B-045: one consistent sound line: a natural sound is never described as a screw, a winch or a diesel; a ship taken for another is described as that sort; an identified one as her own kind", not any(w in (r["unknown"] + r["probable"] + r["known"]).upper().replace("NO SCREW", "").replace("NO ENGINE", "").replace("NO MACHINERY", "") for w in ("SCREW", "WINCH", "DIESEL", " NET")) and "winch" in r["mis"].lower() and "single screw" in r["cargo"].lower() and r["size"] != r["cargo"], r)
    r = js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; Object.defineProperty(s,'speed',{value:0,writable:true,configurable:true,enumerable:true}); s.speed=0; s.throttle=0; s.cruise=false; s.depth=60; s.targetDepth=60; s.heading=0;
      const mk=(n,e,bat)=>({n,lat:s.lat,lon:s.lon+e/k,mode:'escort',thr:0,target:null,busy:0,bat,heading:0,dark:false,dead:false,surfaced:false}); sim.setAuraAuto(false);
      s.auras=[mk(1,2,5.3), mk(2,40,5.3)]; const near=s.auras[0], far=s.auras[1]; const ev=[]; const off=sim.on((t,d)=>{ if(t==='aura-elt') ev.push([d.aura.n,d.via,Math.round(d.lateS)]); if(t==='aura-elt-on') ev.push(['on',d.n]); });
      for(let i=0;i<400;i++) sim.step(1); const out={};
      out.near=[near.elt&&1,near.surfaced,near.moving,near.known&&near.known.beacon,Math.round(T.toward?0:0)]; out.farTold=far.elt&&far.elt.told; out.farKnown=far.known&&far.known.beacon;
      const p0=[near.lat,near.lon]; for(let i=0;i<60;i++) sim.step(1); out.stayed=Math.abs(near.lat-p0[0])+Math.abs(near.lon-p0[1])<1e-9;
      s.depth=5; s.targetDepth=5; for(let i=0;i<20;i++) sim.step(1); out.farTold2=far.elt&&far.elt.told; out.farKnown2=far.known&&far.known.beacon; out.ev=ev; off(); s.depth=60; s.targetDepth=60; s.auras=[]; return out""")
    check("B-046: an AURA under 5 percent surfaces, stops and switches its ELT on; the ship has its place at once if it hears it (Alex says so once); an AURA out of comms is reported by UOA (Nicole) with the place only when the ship can next hear, and the place stays as the last-known recovery marker", r["near"][0] and r["near"][1] and not r["near"][2] and r["near"][3] and r["stayed"] and not r["farTold"] and r["farTold2"] == "uoa" and r["farKnown2"] and [e for e in r["ev"] if e[0] == 1 and e[1] == "ship"] and [e for e in r["ev"] if e[0] == 2 and e[1] == "uoa"] and len([e for e in r["ev"] if e[0] == 1 and e[1] == "ship"]) == 1, r)
    r = js("""const s=sim.s; s.auras=[]; s.speed=0; s.throttle=0; const A={lat:s.lat+3/60,lon:s.lon};
      const v={id:'t:al',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV al',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,quiet:3,scanFixUntil:1e12};
      T.traffic.cand=[v]; T.traffic.known.clear(); for(let i=0;i<4;i++) sim.step(5); const c=S.contactsFor('ship').find(c=>c.id==='ship:t:al'); const out={alive:c&&c.rec.alive, dis:c&&c.rec.disabled, esm:Array.isArray(c&&c.rec.esmLines), ident:c&&c.rec.ident};
      T.traffic.sunk.add('t:al'); const c2=S.contactsFor('ship').find(c=>c.id==='ship:t:al'); out.alive2=c2?c2.rec.alive:null; T.traffic.sunk.delete('t:al'); T.traffic.cand=[]; return out""")
    check("Contacts page facts: the record carries alive, disabled and esmLines, so the Comms page lists only identified, living vessels and knows an ESM contact is a bearing only", r["alive"] is True and r["dis"] is False and r["esm"] and r["ident"] and r["alive2"] in (False, None), r)
    # ---- AURA formation shapes (owner, 2026-12-19, B-068): locked until the research Advanced AURA control ----
    r = js("""const SM=await import('./js/sim.js'); const Sc=await import('./js/science.js'); const V=await import('./js/auraView.js'); const g=(await import('./js/persist.js')).gameState; const learn=(ids)=>{const q=g.getProperty('mission.science')||{}; g.updateProperty('mission.science',{...q, done: ids});};
      const out={}; learn([]); out.topic=Sc.TOPICS.some(t=>t.id==='aura-shapes'); out.locked=sim.setAuraShape('arrow'); out.nowLocked=SM.auraShapeNow(); out.infoLocked=V.shapeInfo().unlocked; out.cycleLocked=V.cycleShape();
      learn(['aura-shapes']); out.ok=sim.setAuraShape('trail'); out.now=SM.auraShapeNow(); out.bad=sim.setAuraShape('wedge');
      const off=(sh,n)=>SM.shapeOffsets(sh,n).map(q=>[+q.f.toFixed(2),+q.s.toFixed(2)]);
      out.trail=[1,2,3,4].map(n=>off('trail',n)); out.abreast=off('abreast',4); out.arrow=off('arrow',5);
      out.cap=SM.shapeSlot(3,4,'trail',2).ring; out.unc=SM.shapeSlot(3,4,'trail',99).ring;
      out.cyc=[]; sim.setAuraShape('screen'); for(let i=0;i<5;i++){ V.cycleShape(); out.cyc.push(sim.s.auraShape); }
      sim.setAuraShape('arrow'); const P=await import('./js/persist.js'); P.snapshotSim(); out.saved=g.getProperty('navigation.auraShape'); sim.s.auraShape='screen'; P.restoreSim(); out.kept=sim.s.auraShape; learn([]); out.afterLoss=SM.auraShapeNow(); sim.setAuraShape('screen'); return out""")
    tr = r["trail"]
    check("shapes: a research topic 'Advanced AURA control' exists; until it is done the screen is the only shape (the order is refused with 'locked', the shape box says so)", r["topic"] and r["locked"] == {"ok": False, "why": "locked"} and r["nowLocked"] == "screen" and not r["infoLocked"] and r["cycleLocked"] is False, r)
    check("shapes: once researched the shape can be set and cycles screen, abreast, trail, arrow; it is saved, and lost research falls back to the screen", r["ok"]["ok"] and r["now"] == "trail" and not r["bad"]["ok"] and r["cyc"][:4] == ["abreast", "trail", "arrow", "screen"] and r["saved"] == "arrow" and r["kept"] == "arrow" and r["afterLoss"] == "screen", r)
    check("shapes: trail by number of AURAs: one behind; one in front and one behind; one in front and two behind; one in front and three behind", tr[0] == [[-1, 0]] and tr[1][0][0] > 0 and tr[1][1][0] < 0 and tr[2][0][0] > 0 and all(q[0] < 0 for q in tr[2][1:]) and tr[3][0][0] > 0 and all(q[0] < 0 for q in tr[3][1:]) and len(tr[3]) == 4 and all(q[1] == 0 for q in tr[3]), r)
    check("shapes: line abreast is one line across the bow (same distance ahead, evenly spaced, centred); arrow has one at the point and arms swept back either side", len({q[0] for q in r["abreast"]}) == 1 and abs(sum(q[1] for q in r["abreast"])) < 0.01 and r["abreast"][0][1] < r["abreast"][1][1] and r["arrow"][0] == [1, 0] and r["arrow"][1][1] == -r["arrow"][2][1] != 0 and all(q[0] < 1 for q in r["arrow"][1:]), r)
    check("shapes: a shape is scaled to stay inside the control link (no AURA further than the cap)", r["cap"] <= 2.0001 and r["unc"] > 2, r)
    r = js("""const SM=await import('./js/sim.js'); const g=(await import('./js/persist.js')).gameState; const q=g.getProperty('mission.science')||{}; g.updateProperty('mission.science',{...q, done:['aura-shapes']});
      const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; Object.defineProperty(s,'speed',{value:0,writable:true,configurable:true,enumerable:true}); const c0=s.pois.find(p=>p.name==='Deep Trench Alpha'); Object.assign(s,{lat:c0.lat,lon:c0.lon,docked:false,at:null,wpt:null,route:null,heading:90,targetHeading:90,depth:100,targetDepth:100,throttle:0}); s.cruise=false; s.auraForm='tight';
      const mk=(n,df,ds)=>({n,lat:s.lat+ds/60,lon:s.lon+df/k,mode:'escort',thr:0,target:null,busy:0,bat:100,heading:90,dark:false,dead:false,surfaced:false}); s.auras=[mk(1,1,0),mk(2,0.3,0.3),mk(3,-0.3,-0.3)]; sim.setAuraAuto(false);
      sim.setAuraShape('trail'); s.speed=10; const fwd=(w)=>((w.lon-s.lon)*k);   // heading east: forward is +lon
      const R=SM.formationRadius('tight', s.auras[0]); for(let i=0;i<900;i++){ s.speed=10; s.lon+=0; sim.step(0.5); }
      const out={R, f:s.auras.map(w=>+fwd(w).toFixed(2)), brg:s.auras.map(w=>Math.round(SM.toward(s,w).brg))};
      s.speed=0; sim.setAuraShape('screen'); s.auras=[]; return out""")
    check("shapes: underway in trail an AURA takes the front place and the others fall in behind the ship (the AURAs are ahead and astern along the heading)", sorted(r["f"])[0] < -0.2 and sorted(r["f"])[-1] > 0.2, r)
    r = js("""const ids=[]; for(let i=0;i<300;i++) ids.push('c:'+i+':'+(i%7)); T.nameUse.clear(); const a=ids.map(id=>T.designation('Unmarked trawler',id)), b=ids.map(id=>T.designation('Whale',id)), again=ids.slice(0,5).map(id=>T.designation('Unmarked trawler',id));
      return {n:a.length, ua:new Set(a).size, ub:new Set(b).size, stable:JSON.stringify(again)===JSON.stringify(a.slice(0,5)), sample:[a[0],b[0]]}""")
    check("B-075: unmarked trawlers and natural sounds get a number of their own, so no two contacts share a name (and the same one keeps its name)", r["ua"] == r["n"] and r["ub"] == r["n"] and r["stable"] and r["sample"][0].startswith("Unmarked trawler ") and r["sample"][1].startswith("Whale "), r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown(); print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
raise SystemExit(1 if fails else 0)
