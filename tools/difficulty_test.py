#!/usr/bin/env python3
"""Difficulty (owner, 2026-12-03): enemy round quality by setting.   python3 tools/difficulty_test.py"""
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
    run = lambda n: js("for(let i=0;i<" + str(n) + ";i++){sim.s.clock+=1; sim.step(1);} return 1")
    r = js("const A=await import('./js/arms.js'); return {d:A.getDifficulty(), k:Object.keys(A.DIFFICULTY)}")
    check("default is Normal, four levels", r["d"] == "normal" and r["k"] == ["rookie", "beginner", "normal", "expert"], r)
    qs = {}
    for lvl in ["rookie", "beginner", "normal", "expert"]:
        js(f"const A=await import('./js/arms.js'); A.setDifficulty('{lvl}'); const dd=sim.s.def; if(dd){{dd.npc=[];dd.arms={{}};}} T.traffic.ordnance=[]; window.__set([__mk('p1','pirates','hostile',3,0)]); D.def(); return 1")
        run(6)
        r = js("return D.def().npc.filter(x=>x.kind==='round'&&x.target==='ship').map(x=>x.q)")
        qs[lvl] = r[0] if r else None
    check("a round is sent at each level", all(v is not None for v in qs.values()), qs)
    if all(v is not None for v in qs.values()):
        check("quality rises rookie < beginner < normal < expert, normal = pirate 0.6", qs["rookie"] < qs["beginner"] < qs["normal"] < qs["expert"] and abs(qs["normal"] - 0.6) < 1e-9, qs)
    js("const A=await import('./js/arms.js'); A.setDifficulty('expert'); return 1")
    r = js("const g=(await import('./js/persist.js')).gameState; return g.getProperty('settings.difficulty')")
    check("saved under settings.difficulty", r == "expert", r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
