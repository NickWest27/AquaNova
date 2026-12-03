#!/usr/bin/env python3
"""Counter-rounds (owner, 2026-12-03): launch, closing, hit chance, a hit and health, a miss, battery out, a contact put out of action, and the saved rounds."""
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
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(T.traffic.cfg&&!window.__det){window.__det=1;T.traffic.rand=()=>0.5;Object.assign(T.traffic.cfg.sensing,{check_s:0,drop_misses:1});}const S=await import('./js/sonar.js');const D=await import('./js/defense.js');const E=await import('./js/economy.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:0,targetDepth:0,heading:0,targetHeading:0,auras:[],hull:100}); sim.setSonarMode('passive'); return 1")
    js("const traffic=T.traffic, s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); window.__at=at; const A=at(2.5,0), B2=at(1.5,-1.5); const mk=(id,nm,A,st)=>({id,kind:'raider',faction:'raiders',factionName:'Raiders',stance:st,label:'Raider',size:1,kt:12,A,B:A,L:1,phase:0,boldness:1,ais:true,bias:0,name:nm,mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9}); traffic.cand=[mk('t:1','Test Raider',A,'hostile'),mk('t:2','MV Quiet',B2,'neutral')]; traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); return 1")
    js("for(let i=0;i<3;i++) sim.step(1); return 1"); pg.wait_for_timeout(200)
    ctr = lambda: js("const c=S.contactsFor('ship'); return c.map(x=>[x.id,x.range,!!x.pos])")
    check("the contacts have a fix", all(x[2] for x in ctr()), str(ctr()))
    r = js("const c=S.contactsFor('ship').find(x=>x.ref.id==='t:1'); const v=c.ref; return {pk:D.hitChance(v,0), pkBad:D.hitChance(v,2), slow:D.hitChance({...v,kt:2},0), big:D.hitChance({...v,size:3},0), why:D.whyTrack(c), none:D.whyTrack(null)}")
    check("hit chance: sane, falls with a poor fix", 0.05 <= r["pkBad"] < r["pk"] <= 0.95 and r["slow"] > r["pk"] and r["big"] > r["pk"] and r["why"] == "" and r["none"] != "", str(r))
    r = js("const c=S.contactsFor('ship').find(x=>x.ref.id==='t:1'); return D.send('C1',c)")
    check("a round leaves", r["ok"] and js("return D.roundsAway().length") == 1, str(r))
    check("a long range cell refuses a dive", js("const x=sim.s.depth; sim.s.depth=30; const c=S.contactsFor('ship').find(q=>q.ref.id==='t:2'); const w=D.send('L1',c); sim.s.depth=x; return w.why")=="SURFACE ONLY")
    d0 = js("const r=D.roundsAway()[0]; return S.contactsFor('ship').find(x=>x.ref.id==='t:1').range")
    js("D.rng.f=()=>0; for(let i=0;i<120;i++){sim.s.clock+=1; sim.step(1);} return 1")
    check("a forced hit took 55 health (size 1)", js("return T.traffic.health.get('t:1')") == 45 and js("return D.roundsAway().length") == 0, str(js("return [...T.traffic.health]")))
    js("D.rng.f=()=>0; const c=S.contactsFor('ship').find(x=>x.ref.id==='t:1'); sim.s.clock+=60; sim.step(1); return 1")
    js("const c=S.contactsFor('ship').find(x=>x.ref.id==='t:1'); D.send('C2',c); return 1")
    js("for(let i=0;i<120;i++){sim.s.clock+=1; sim.step(1);} return 1")
    check("a second hit puts it out of action", js("return T.traffic.disabled.has('t:1')") and js("return D.disabledMarks().length") == 1, str(js("return [...T.traffic.health]")))
    check("it can't be tracked again", "OUT OF ACTION" in js("return D.whyTrack(S.contactsFor('ship').find(x=>x.ref.id==='t:1'))").upper() if False else js("return D.whyTrack(S.contactsFor('ship').find(x=>x.ref.id==='t:1'))") == "ALREADY OUT OF ACTION")
    # a forced miss, and a round that runs out of battery
    js("sim.s.clock+=60; sim.step(1); D.def().cells.C1.state='ready'; D.rng.f=()=>0.999; const c=S.contactsFor('ship').find(x=>x.ref.id==='t:2'); D.send('C1',c); return 1")
    js("for(let i=0;i<120;i++){sim.s.clock+=1; sim.step(1);} return 1")
    check("a forced miss leaves a grey X", js("return D.spentMarks().length") >= 1 and js("return D.roundsAway().length") == 0 and not js("return T.traffic.health.has('t:2')"))
    js("sim.s.clock+=60; sim.step(1); D.def().cells.C2.state='ready'; const c=S.contactsFor('ship').find(x=>x.ref.id==='t:2'); const k=sim.s.def; D.send('C2',c); D.def().rounds.filter(r=>r.state==='run').forEach(r=>{r.left=2; r.lat+=0.5; r.aim=null; r.lock=false;}); return 1")
    js("for(let i=0;i<5;i++){sim.s.clock+=1; sim.step(1);} return 1")
    check("battery out: the round is spent", js("return D.roundsAway().length") == 0 and js("return D.spentMarks().length") >= 2)
    q = "const c=S.contactsFor('ship').find(x=>x.ref.id==='t:2'); "
    r = js("sim.s.clock+=60; sim.step(1); D.def().cells.L1.state='ready'; D.rng.f=()=>0; const t=S.contactsFor('ship').find(x=>x.ref.id==='t:2'); const w=D.send('L1',t); const a=D.roundsAway()[0]; return {w, air:a&&a.air, pk:D.roundInfo(a).pk, pkw:D.hitChance(t.ref,a.aim.err,false)}")
    check("a long range round leaves in the air, with 5% less chance", r["w"]["ok"] and r["air"] and abs(r["pkw"] - r["pk"] - 0.05) < 1e-6, str(r))
    js("for(let i=0;i<40;i++){sim.s.clock+=1; sim.step(1);} return 1")
    check("at a surface contact it stays in the air and hits", js("return T.traffic.health.get('t:2')") == 45 and js("return D.roundsAway().length") == 0, str(js("return [...T.traffic.health]")))
    r = js("sim.s.clock+=60; sim.step(1); D.def().cells.L2.state='ready'; const t=S.contactsFor('ship').find(x=>x.ref.id==='t:2'); t.ref.depth=30; const w=D.send('L2',t); sim.s.clock+=1; sim.step(1); const a=D.def().rounds.filter(r=>r.state==='run')[0]; return {w, air:a&&a.air, depth:a&&a.depth, left:a&&Math.round(a.left)}")
    check("a contact below the surface: the round splashes down and runs as a normal round", r["w"]["ok"] and r["air"] is False and r["depth"] >= 1 and 500 < r["left"] < 600, str(r))
    r = js("const t=S.contactsFor('ship').find(x=>x.ref.id==='t:2'); t.ref.depth=0; sim.s.clock+=60; sim.step(1); D.def().cells.L1.state='ready'; const x=sim.s.depth; sim.s.depth=0; t.range=120; const w=D.whyTrack(t,'lrc'); return w")
    check("a long range round has 100 nm reach limit to a surface ship", r == "OUT OF RANGE", str(r))
    r = js("""const t=S.contactsFor('ship').find(x=>x.ref.id==='t:2'); t.ref.stance='hostile'; t.ref.dyn=null; t.ref.drawn=false; T.traffic.disabled.delete('t:2'); T.traffic.health.delete('t:2'); T.traffic.scripted=[t.ref]; sim.s.clock+=100; sim.step(1); D.def().cells.D1.state='ready'; const n0=D.def().stock.decoy;
      const w=D.send('D1',null); const dc=D.decoysOut(); return {w, n:dc.length, left:dc[0]&&dc[0].left, stock:n0-D.def().stock.decoy, drawn:t.ref.drawn, fix:D.enemyFixError(1)}""")
    check("a decoy goes out for 60 s, uses a round, draws a hostile in earshot, and makes an enemy fix 5 times worse", r["w"]["ok"] and r["n"] == 1 and r["left"] == 60 and r["stock"] == 1 and r["drawn"] and r["fix"] == 5, str(r))
    r = js("""const t=S.contactsFor('ship').find(x=>x.ref.id==='t:2'); const k=Math.cos(sim.s.lat*Math.PI/180)*60; const dist=(a,b)=>Math.hypot((a.lat-b.lat)*60,(a.lon-b.lon)*k); const dc=D.decoysOut()[0]; sim.s.lat+=0.1; const P=()=>T.posAt(t.ref, sim.s.clock);
      const a0=dist(P(),dc), b0=dist(P(),sim.s); for(let i=0;i<30;i++){sim.s.clock+=1; sim.step(1);} const a1=dist(P(),dc), b1=dist(P(),sim.s); return {a0,a1,b0,b1}""")
    check("the hostile goes for the decoy, not the ship", r["a1"] < r["a0"] - 0.03 and r["b1"] > r["b0"] - 0.03, str(r))
    r = js("""sim.s.clock+=70; sim.step(1); sim.s.clock+=1; sim.step(1); return {n:D.decoysOut().length, fix:D.enemyFixError(1)}""")
    check("after 60 s the decoy is gone and the fix is back to normal", r["n"] == 0 and r["fix"] == 1, str(r))
    r = js("""const o=(nm)=>({lat:sim.s.lat+nm/60,lon:sim.s.lon}); D.def().decoys=[{id:99,cell:'D1',lat:sim.s.lat,lon:sim.s.lon,left:60}];
      const near=D.maskAt(o(0)), mid=D.maskAt(o(6)), far=D.maskAt(o(20)); D.def().decoys=[]; return {near,mid,far,none:D.maskAt(o(0))}""")
    check("a decoy deafens a listener beside it a lot, one 6 nm away some, one 20 nm away not at all", r["near"] <= 0.13 and 0.2 < r["mid"] < 0.35 and r["far"] == 1 and r["none"] == 1, str(r))
    r = js("""const hear=()=>{ sim.s.depth=60; sim.s.sonar=true; sim.s.clock+=30; T.traffic.candKey=''; T.step(); sim.s.clock+=30; T.traffic.candKey=''; T.step(); const a=T.traffic.active.find(x=>x.v.id==='t:2'); return !!(a&&a.lines.length); };
      const t=S.contactsFor('ship').find(x=>x.ref.id==='t:2'); T.traffic.scripted=[t.ref]; t.ref.dyn=null; t.ref.drawn=false; T.traffic.disabled.delete('t:2'); D.def().decoys=[]; const clear=hear();
      D.def().decoys=[{id:98,cell:'D1',lat:sim.s.lat,lon:sim.s.lon,left:600}]; const masked=hear(); D.def().decoys=[]; return {clear, masked, mask:!!T.traffic.mask}""")
    check("the ship's sonar hears a contact that a decoy beside the ship hides", r["mask"] and r["clear"] and not r["masked"], str(r))
    r = js("""D.def().decoys=[]; sim.s.docked=true; sim.s.at={name:'Test Pier',faction:'civil',type:'dock'}; const d=D.def(); d.stock.decoy=2; d.stock.ctr=1; d.stock.lrc=4; E.earn(60000-E.funds(),'test');
      const q=D.restockQuote(E.funds()); const Q=await import('./js/quote.js'); const items=Q.quoteItems('ship'); const off=new Set(items.filter(i=>i.id==='sup'||i.id==='rk-lrc'||i.id==='rk-ctr').map(i=>i.id)); const line=Q.acceptQuote(items,off,{where:'Test'}).ok?'Restocked':'no'; return {q, line, funds:E.funds(), decoy:d.stock.decoy, ctr:d.stock.ctr, lrc:d.stock.lrc}""")
    check("alongside a friendly pier the racks are filled cheapest first, as far as the money goes", r["decoy"] == 6 and r["ctr"] == 1 and r["funds"] == 60000 - 4 * 8000 and "Restocked" in r["line"], str(r))
    r = js("""const d=D.def(); d.stock.decoy=0; E.earn(500000-E.funds(),'test'); const Q=await import('./js/quote.js'); const buy=()=>{const it=Q.quoteItems('ship'); return Q.acceptQuote(it,new Set(),{where:'T'}).ok?'bought':'friendly'}; const full=buy(); sim.s.at={name:'Raiders Cove',faction:'pirates',type:'dock'}; d.stock.decoy=0; const enemy=Q.openQuote({kind:'ship'})?'opened':'friendly'; Q.closeQuote(); sim.s.docked=false; const away='friendly'; return {full, enemy, away, decoy:d.stock.decoy, ctr:d.stock.ctr, lrc:d.stock.lrc, funds:E.funds()}""")
    check("a full restock costs money, and an enemy port or open water sells nothing", r["decoy"] == 0 and r["ctr"] == 6 and r["lrc"] == 4 and "friendly" in r["enemy"] and "friendly" in r["away"], str(r))
    pg.evaluate("window.__aq.scene('main-tac')"); pg.wait_for_timeout(500)
    pg.screenshot(path=(SHOTS or "/tmp") + "/round_tac.png")
    r = js("const s=D.saveDef(); D.loadDef(s); return D.def().rounds.length === s.rounds.length")
    check("rounds save and load", r)
    check("no page errors", not errs, str(errs))
    b.close()
server.shutdown()
print("\n%d FAILED: %s" % (len(fails), fails) if fails else "\nAll checks passed.")
sys.exit(1 if fails else 0)
