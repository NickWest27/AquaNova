#!/usr/bin/env python3
"""Other ships' arms (owner, 2026-12-03): loadouts, who fires at whom, rounds as sonar contacts, intercepts, decoys.   python3 tools/arms_test.py"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
import smoke as sm
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(T.traffic.cfg&&!window.__det){window.__det=1;T.traffic.rand=()=>0.5;T.traffic.ocean=null;T.traffic.level='expert';Object.assign(T.traffic.cfg.sensing,{check_s:0,drop_misses:1});}const S=await import('./js/sonar.js');const D=await import('./js/defense.js');const E=await import('./js/economy.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:0,targetDepth:0,heading:0,targetHeading:0,auras:[],hull:100,damage:0}); sim.setSonarMode('passive'); return 1")
    # a helper in the page: place ships (stationary) near the Aqua Nova: n, e in nm from her
    js("""const T2=T.traffic, s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60; window.__at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k});
      window.__mk=(id,faction,stance,n,e,x={})=>{ const A=window.__at(n,e); return {id,kind:'raider',faction,factionName:faction,stance,label:'Test '+faction,size:1,kt:12,A,B:A,L:1,phase:0,boldness:1,ais:true,bias:0,name:'Test '+id,mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9,...x}; };
      window.__set=(list)=>{ T2.cand=list; T2.scripted=[]; T2.candKey=(()=>{const c=T2.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); const d=D.def(); d.npc=[]; d.arms={}; T2.ordnance=[]; T2.disabled.clear(); T2.health.clear(); sim.s.damage=0; sim.s.docked=false; };
      return 1""")
    # civil ships now counter-fire: the older checks give them an empty round rack (decoys only) unless window.__keepCtr is set
    js("const o=window.__set; window.__set=(l)=>{o(l); if(!window.__keepCtr){const a=(D.def().arms=D.def().arms||{}); for(const v of l) if(v.faction==='civil') a[v.id]={ctr:0,lrc:0,decoy:2,next:0};} return 1}; return 1")
    run = lambda n: js("for(let i=0;i<" + str(n) + ";i++){sim.s.clock+=1; sim.step(1);} return 1")
    # ---- loadouts
    js("window.__set([]); return 1")
    r = js("const mk=window.__mk; const L=(f)=>D && (async()=>0); const A=await import('./js/arms.js'); const o=(f)=>A.loadoutOf({faction:f}); return {navy:o('foreign'), pirates:o('pirates'), poachers:o('poachers'), civil:o('civil'), colony:o('deepcut')}")
    check("navy: rounds, long range rounds, decoys; pirates: low quality rounds, long range, decoys", r["navy"]["ctr"]["q"] == 1 and r["navy"]["lrc"] and r["navy"]["decoy"] and r["pirates"]["ctr"]["q"] < 1 and r["pirates"]["lrc"] and r["pirates"]["decoy"], r)
    check("poachers: low quality rounds and decoys, no long range", r["poachers"]["ctr"]["q"] < 1 and "lrc" not in r["poachers"] and r["poachers"]["decoy"], r)
    check("civil and colony ships: a low quality round (counter-fire only) and low quality decoys", list(r["civil"]) == ["ctr", "decoy"] and r["civil"]["ctr"]["q"] < 1 and r["civil"]["decoy"]["q"] < 1 and list(r["colony"]) == ["ctr", "decoy"], r)
    # ---- a pirate (and a pirate submarine) send rounds at the ship; a civil ship and a poacher far off send none
    js("window.__set([__mk('p1','pirates','hostile',3,0), __mk('p2','pirates','hostile',2,2,{sub:true,depth:150}), __mk('c1','civil','neutral',-3,-3)]); D.def(); D.rng.f=()=>0.5; sim.s.docked=false; return 1"); run(3)
    r = js("return D.def().npc.filter(x=>x.kind==='round').map(x=>[x.from,x.target,x.rcol])")
    check("pirate ships (a submarine too) send rounds at the Aqua Nova: hostile, red", sorted(i[0] for i in r if i[1] == "ship") == ["p1", "p2"] and all(i[2] == "hostile" for i in r if i[1] == "ship"), r)
    check("a civil ship sends none", not any(i[0] == "c1" for i in r), r)
    # ---- rounds are loud contacts the sonar tracks, shown as a T
    run(4)
    r = js("const c=S.contactsFor('ship').filter(x=>x.ref&&x.ref.kind==='round'); return c.map(x=>[x.icon.type,x.icon.aff,x.name, x.pos?1:0])")
    check("a round is a sonar contact drawn as a red T", len(r) >= 1 and r[0][0] == "round" and r[0][1] == "hostile", r)
    # ---- an intercept: a counter-round sent at the incoming round meets it
    r = js("const c=S.contactsFor('ship').filter(x=>x.ref&&x.ref.kind==='round'&&x.pos&&x.ref.target==='ship')[0]; if(!c) return {why:'no contact with a fix'}; D.rng.f=()=>0; const w=D.send('C1',c); return {w, why:D.whyTrack(c,'lrc')}")
    check("a MAKO can be sent at an incoming round; a MAKO-V cannot", r.get("w", {}).get("ok") and r["why"] == "MAKO ONLY", r)
    run(30)
    r = js("return {shot:D.def().npc.filter(x=>x.why==='shot').length, dmg:sim.s.damage}")
    check("it met the round and shot it down", r["shot"] >= 1, r)
    # ---- ship hit by a round
    js("window.__set([__mk('p1','pirates','hostile',3,0)]); D.rng.f=()=>0; return 1"); run(150)
    check("a round that meets the ship costs hull (15%, scaled by nothing for a full hit)", js("return sim.s.damage") == 15, js("return sim.s.damage"))
    # ---- a pirate fires at a civil ship; the civil ship drops a decoy and the round goes for it
    js("window.__set([__mk('p1','pirates','hostile',-8,0), __mk('c1','civil','neutral',-8,3)]); D.rng.f=()=>0.5; sim.s.docked=true; return 1"); run(2)
    r = js("return D.def().npc.filter(x=>x.kind==='round').map(x=>[x.from,x.target,x.rcol])")
    check("pirates attack other factions: a round at a civil ship is orange (unknown)", len(r) == 1 and r[0][0] == "p1" and r[0][1] == "c1" and r[0][2] == "unknown", r)
    run(300)
    r = js("return {dec:D.def().npc.filter(x=>x.kind==='decoy').map(x=>[x.by,x.rcol]), ended:D.def().npc.filter(x=>x.kind==='round').map(x=>x.why), h:[...T.traffic.health], dis:[...T.traffic.disabled.keys()]}")
    check("the civil ship dropped its (low quality) decoy and the round was spent on it", r["dec"] and r["dec"][0][0] == "c1" and "decoy" in r["ended"] and not r["h"], r)
    # ---- a pirate with a forced hit disables a civil ship that has no decoy left
    js("window.__set([__mk('p1','pirates','hostile',-8,0), __mk('c1','civil','neutral',-8,3)]); D.def().arms.c1={ctr:0,lrc:0,decoy:0,next:0}; D.def().arms.p1={ctr:1,lrc:0,decoy:0,next:0}; D.rng.f=()=>0; sim.s.docked=true; return 1"); run(300)
    r = js("return {h:T.traffic.health.get('c1'), dis:T.traffic.disabled.has('c1')}")
    check("a hit damages the other ship (size 1 loses 55)", r["h"] == 45 and not r["dis"], r)
    # ---- navy ships attack pirates, not us; poachers do not attack civil ships
    js("window.__set([__mk('n1','foreign','wary',-8,0), __mk('p1','pirates','hostile',-8,3), __mk('q1','poachers','hostile',-12,0), __mk('c2','civil','neutral',-12,3)]); D.rng.f=()=>0.5; sim.s.docked=true; return 1"); run(3)
    r = js("return D.def().npc.filter(x=>x.kind==='round').map(x=>[x.from,x.target])")
    check("a navy ship sends a round at the pirate; a poacher sends none at a civil ship", ["n1", "p1"] in r and not any(i[0] == "q1" for i in r) and not any(i[1] == "ship" for i in r), r)
    # ---- reload and rack limits
    js("window.__set([__mk('p1','pirates','hostile',3,0)]); D.rng.f=()=>0.999; return 1"); run(5)
    n1 = js("return D.def().npc.filter(x=>x.kind==='round').length"); run(30)
    check("a ship reloads before sending another", n1 == 1 and js("return D.def().npc.filter(x=>x.kind==='round').length") == 1, n1)
    r = js("const d=D.def(); const r=d.arms.p1; r.next=0; r.ctr=0; return r")
    run(3); check("an empty rack sends no more", js("return D.def().npc.filter(x=>x.kind==='round').length") <= 2 and js("return D.def().arms.p1.ctr") == 0, "")
    # ---- a long range round from a pirate at a surface ship in the air range
    js("window.__set([__mk('p1','pirates','hostile',12,0)]); D.rng.f=()=>0.5; return 1"); run(3)
    r = js("return D.def().npc.filter(x=>x.kind==='round').map(x=>[x.rkind,x.air,x.kt])")
    check("beyond the short reach a pirate sends a long range round (600 kt, in the air)", r and r[0][0] == "lrc" and r[0][1] and r[0][2] == 600, r)
    # ---- moored ship: none sent at it
    js("window.__set([__mk('p1','pirates','hostile',3,0)]); sim.s.docked=true; return 1"); run(5)
    check("nothing is sent at a ship moored at a pier", js("return D.def().npc.filter(x=>x.target==='ship').length") == 0, "")
    # ---- a hit on the ship also takes a system down
    js("window.__set([__mk('p1','pirates','hostile',3,0)]); D.rng.f=()=>0; const En=await import('./js/engineering.js'); window.__h0=JSON.stringify(En.eng().health); return 1"); run(150)
    r = js("const En=await import('./js/engineering.js'); const h0=JSON.parse(window.__h0), h=En.eng().health; return Object.keys(h0).filter(k=>h[k]<h0[k]).map(k=>[k,h0[k]-h[k]])")
    check("a hit takes one system down 25 to 50 percent", len(r) == 1 and 25 <= r[0][1] <= 50, r)
    # ---- a navy ship defends: it shoots the round that is coming for the Aqua Nova
    js("window.__set([__mk('p1','pirates','hostile',4,0), __mk('n1','foreign','wary',0,3)]); D.rng.f=()=>0; return 1"); run(2)
    r = js("return D.def().npc.filter(x=>x.kind==='round').map(x=>[x.from,x.target==='ship'?'ship':'round'])")
    check("the pirate sends a round at us and the navy ship sends a counter-round at it", ["p1", "ship"] in r and ["n1", "round"] in r, r)
    run(150)
    r = js("return {shot:D.def().npc.filter(x=>x.why==='shot').map(x=>x.from), dmg:sim.s.damage}")
    check("the navy's counter-round destroyed the pirate's round, the ship is unharmed", "p1" in r["shot"] and r["dmg"] == 0, r)
    # ---- a long range round at a submerged ship splashes down 5 nm short and runs as a normal round
    js("window.__set([__mk('p1','pirates','hostile',14,0)]); sim.s.depth=60; sim.s.targetDepth=60; D.rng.f=()=>0.5; return 1"); run(3)
    r = js("const o=D.def().npc.find(x=>x.rkind==='lrc'); return o?[o.air,o.kt]:null")
    check("a pirate long range round at a submerged ship starts in the air", r == [True, 600], r)
    run(30)
    r = js("const o=D.def().npc.find(x=>x.rkind==='lrc'); return o?[o.air,o.kt,o.state]:null")
    check("it enters the water short of the ship and runs at 100 kt", r and r[0] is False and r[1] == 100, r)
    js("sim.s.depth=0; sim.s.targetDepth=0; return 1")
    # ---- standing
    js("const R=await import('./js/reputation.js'); await R.loadReputation(); window.__R=R; return 1")
    st = lambda g: js("return window.__R.rep('" + g + "')")
    js("window.__set([__mk('x1','pirates','hostile',-4,0), __mk('c1','civil','neutral',1,0)]); D.rng.f=()=>0.5; sim.s.docked=true; return 1"); run(3)
    c0 = st("civil"); p0 = st("pirates")
    r = js("const c=S.contactsFor('ship').filter(x=>x.ref&&x.ref.kind==='round'&&x.ref.target==='c1'&&x.ref.state==='run')[0]; if(!c) return 'no contact'; D.rng.f=()=>0; D.def().stock.ctr=6; for(const k of ['C1','C2']) D.def().cells[k].state='ready'; return D.send('C1',c).ok")
    run(60)
    check("shooting down a round fired at a civil ship raises civil standing and costs the sender's", r is True and js("return D.def().npc.some(x=>x.why==='shot')") and st("civil") > c0 and st("pirates") < p0, [r, c0, st("civil"), p0, st("pirates")])
    js("window.__set([__mk('x1','pirates','hostile',3,0), __mk('c1','civil','neutral',-3,3)]); D.rng.f=()=>0; sim.s.docked=false; return 1"); run(1)
    c1 = st("civil"); p1 = st("pirates")
    js("const T2=T.traffic; D.rng.f=()=>0; const v=T2.cand.find(x=>x.id==='x1'); window.__v=v; return 1")
    js("const c=S.contactsFor('ship').find(x=>x.ref&&x.ref.id==='x1'); T.traffic.health.set('x1',1); D.send('C2',c); return 1"); run(60)
    check("putting a pirate out of action raises civil standing and costs the pirates'", js("return T.traffic.disabled.has('x1')") and st("civil") > c1 and st("pirates") < p1, [st("civil"), c1, st("pirates"), p1])
    c2 = st("civil")
    js("T.traffic.health.set('c1',1); for(let i=0;i<3;i++){sim.s.clock+=1; sim.step(1);} const c=S.contactsFor('ship').find(x=>x.ref&&x.ref.id==='c1'); D.def().cells.C1.state='ready'; D.def().stock.ctr=6; D.rng.f=()=>0; if(c) D.send('C1',c); return 1"); run(150)
    check("putting an innocent civil ship out of action costs civil standing", js("return T.traffic.disabled.has('c1')") and st("civil") < c2, [st("civil"), c2])
    js('window.__keepCtr=true; return 1')
    # ---- a civil ship counter-fires at a round coming for it (a hit forced), and shoots at nothing else
    js("window.__set([__mk('p1','pirates','hostile',-6,0), __mk('c1','civil','neutral',-6,3)]); D.def().arms={}; D.def().npc=[]; D.rng.f=()=>0.5; sim.s.docked=true; return 1"); run(3)
    r = js("return D.def().npc.filter(x=>x.kind==='round').map(x=>[x.from,x.target])")
    check("a civil ship sends a counter-round at the round that is coming for it", ["c1", "p1"] not in r and any(i[0] == "c1" and i[1] != "ship" and i[1] != "p1" for i in r), r)
    check("a civil ship does not shoot at the ship that sent it (only at rounds)", not any(i[0] == "c1" and i[1] == "p1" for i in r), r)
    # ---- timid: a civil ship runs from an armed hostile ship that comes close
    js("window.__set([__mk('p1','pirates','hostile',-3,0), __mk('c1','civil','neutral',-3,4)]); D.def().arms={}; D.def().npc=[]; D.def().arms.p1={ctr:3,lrc:0,decoy:0,next:1e12}; sim.s.docked=true; return 1"); run(2)
    r = js("const c=T.allVessels().find(x=>x.id==='c1'); return {f:!!c.fleeFrom, d:!!c.dyn}")
    check("a civil ship near an armed hostile ship runs: it has a flee point and moves itself", r["f"] and r["d"], r)
    js("window.__set([__mk('c1','civil','neutral',-3,4)]); return 1"); run(2)
    check("with no hostile ship near it goes back to its leg", js("const c=T.allVessels().find(x=>x.id==='c1'); return !c.fleeFrom") , "")
    # ---- a decoy hides its ship: beside it the ship is quiet (sonar mask) and it hears little
    js("const A=await import('./js/arms.js'); window.__A=A; window.__set([__mk('c1','civil','neutral',-3,4)]); D.def().npc=[]; return 1"); run(1)
    r = js("const A=window.__A, v=T.allVessels().find(x=>x.id==='c1'), p=T.posAt(v,sim.s.clock); const before=A.npcMask(v,p); D.def().npc.push({id:'dx',kind:'decoy',by:'c1',state:'run',ordnance:true,dyn:{lat:p.lat,lon:p.lon,hdg:0},A:p,B:p,left:60,at:0}); const beside=A.npcMask(v,p), far=A.npcMask(v,{lat:p.lat+0.1,lon:p.lon}); return {before,beside,far}")
    check("a ship beside its own decoy is masked (0.12), far from it not", r["before"] == 1 and r["beside"] <= 0.13 and r["far"] == 1, r)
    # ---- standing: a hostile ship disables a civil ship while we watch; we shoot down a civil ship's round
    js("D.def().npc=[]; D.def().arms={}; window.__set([__mk('p1','pirates','hostile',-6,0), __mk('c1','civil','neutral',-6,3)]); D.def().arms.c1={ctr:0,lrc:0,decoy:0,next:0}; D.rng.f=()=>0; sim.s.docked=true; return 1")
    c3 = st("civil"); run(300)
    check("a civil ship put out of action by a hostile ship while we watch costs us civil standing", js("return T.traffic.disabled.has('c1')") and st("civil") < c3, [st("civil"), c3])
    js("D.def().npc=[]; D.def().arms={}; window.__set([__mk('x1','pirates','hostile',-3,0), __mk('c1','civil','neutral',-3,3)]); D.rng.f=()=>0.5; sim.s.docked=true; return 1"); run(3)
    c4 = st("civil")
    r = js("const o=D.def().npc.find(x=>x.kind==='round'&&x.from==='c1'); if(!o) return null; D.hooks.kill({id:o.id}); return o.why")
    check("shooting down a civil ship's counter-round costs civil standing", r == "shot" and st("civil") < c4, [r, c4, st("civil")])
    js('window.__keepCtr=false; return 1')
    # ---- save
    js("window.__set([__mk('p1','pirates','hostile',3,0)]); D.rng.f=()=>0.5; return 1"); run(5)
    r = js("const o=D.saveDef(); return {n:o.npc.length, a:Object.keys(o.arms).length}")
    check("other ships' rounds and racks are saved", r["n"] >= 1 and r["a"] >= 1, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
