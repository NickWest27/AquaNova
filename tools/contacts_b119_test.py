#!/usr/bin/env python3
"""The TAC list holds every live sonar contact, enemies then unknowns first (B-120, B-134), and Comms gives a distance only where the ship has a track (B-119).   python3 tools/contacts_b119_test.py"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
import smoke as sm
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
SHOTS = os.environ.get("TAC_SHOTS")
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
# the Main display's canvas: where a hit box is, in CSS pixels
HB = """(id)=>{const cv=document.querySelector('.main-px canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
IDS = "() => document.querySelector('.main-px canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(T.traffic.cfg&&!window.__det){window.__det=1;T.traffic.rand=()=>0.5;T.traffic.ocean=null;T.traffic.level='expert';Object.assign(T.traffic.cfg.sensing,{check_s:0,drop_misses:1});}const S=await import('./js/sonar.js');const D=await import('./js/defense.js');const V=await import('./js/tacView.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:0,targetDepth:0,heading:0,targetHeading:0,auras:[],hull:100}); sim.setSonarMode('passive'); return 1")
    js("""const s=sim.s, k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); T.traffic.cand=[];
      for(let i=0;i<9;i++){ const a=i*40*Math.PI/180, A=at(3*Math.cos(a),3*Math.sin(a)); T.traffic.cand.push({id:'t:'+i,kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:0,A,B:A,L:1,phase:0,boldness:0,ais:true,bias:0,name:'MV '+i,mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9,quiet:3}); }
      T.traffic.candKey=(()=>{const c=T.traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); return 1""")
    js("for(let i=0;i<4;i++) sim.step(1); return 1")
    js("const v=T.traffic.cand[6]; const k=Math.cos(sim.s.lat*Math.PI/180)*60; v.A={lat:sim.s.lat+1,lon:sim.s.lon}; v.B=v.A; v.ais=false; for(let i=0;i<4;i++) sim.step(5); return 1")
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(500)
    pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(900)
    pg.mouse.click(*pg.evaluate(HB, "tab.tac")); pg.wait_for_timeout(700)
    want = js("return S.sonarContacts('ship').map(c=>c.id)")
    lost = js("return S.sonarContacts('ship').filter(c=>c.lost).map(c=>c.id)")
    seen = set()
    for _ in range(8):
        ids = pg.evaluate(IDS); seen |= {i[len("tac.list."):] for i in ids if i.startswith("tac.list.ship")}
        if "tac.list.down" not in ids: break
        pg.mouse.click(*pg.evaluate(HB, "tac.list.down")); pg.wait_for_timeout(400)
    live = js("return V.list().map(c=>c.id)")
    check("B-134: every live sonar contact is in the TAC list by paging, and no lost one", len(lost) >= 1 and set(live) <= seen and not (set(lost) & seen), f"missing {sorted(set(live)-seen)}, lost shown {sorted(set(lost)&seen)}")
    r = js("""const o=V.roster().map(c=>[c.icon.aff,c.range]); const g=a=>a==='hostile'?0:a==='unknown'?1:2; let ok=true; for(let i=1;i<o.length;i++){ const [a,x]=o[i-1],[b,y]=o[i]; if(g(a)>g(b)) ok=false; if(g(a)===g(b) && (x??1e9)>(y??1e9)) ok=false; } return {ok,o}""")
    check("B-134: hostile first, then unknown, then others, each nearest first, no range last", r["ok"], r)
    r = js("""const live=V.list(); if(live.length<4) return null; const save=live.map(c=>[c.ref,c.ref.stance,c.ref.ident]); const a=live[live.length-1].ref, b=live[live.length-2].ref; a.stance='hostile'; b.ident=false; const o=V.roster(); const out={first:o[0].ref===a, second:o[1].ref===b, aff:o.map(c=>c.icon.aff)}; save.forEach(([v,s,i])=>{v.stance=s; v.ident=i;}); return out""")
    check("B-134: an enemy goes to the top and an unknown next, whatever their range", r and r["first"] and r["second"], r)
    if SHOTS: pg.screenshot(path=SHOTS + "/tac_list.png")
    check("B-134: lost contacts are not targets", js("return V.list().every(c=>!c.lost)"))
    r = js("""const C=await import('./js/commsModel.js'); await C.loadContacts(); const sub=C.allContacts().find(c=>c.id==='dsv-meridian');
      const ghost={id:'ship-t:gone',kind:'ship',name:'Gone',vessel:{id:'t:gone'},lat:sim.s.lat+0.4,lon:sim.s.lon}; const held={id:'ship-t:0',kind:'ship',name:'MV 0',vessel:T.traffic.cand[0],lat:0,lon:0};
      const out={sub:C.rangeFacts(sub), ghost:C.rangeFacts(ghost), held:C.rangeFacts(held)}; C.cm.facts=()=>({pos:{lat:sim.s.lat+0.1,lon:sim.s.lon,err:0.05},ident:true,alive:true}); out.tracked=C.rangeFacts(sub); C.cm.facts=null; return out""")
    check("B-119: Comms gives no distance for a ship or submarine with no track (DSV Meridian included), and one for a tracked contact", r["sub"] is None and r["ghost"] is None and r["held"] and abs(r["held"]["nm"] - 3) < 0.6 and r["tracked"] and abs(r["tracked"]["nm"] - 6) < 0.3, r)
    check("no page errors", not errs, str(errs))
    b.close()
server.shutdown()
print("\n%d FAILED: %s" % (len(fails), fails) if fails else "\nAll checks passed.")
sys.exit(1 if fails else 0)
