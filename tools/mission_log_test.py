#!/usr/bin/env python3
"""B-005 (story's code items): (1) the wake-up briefing names the vessel the crew found; (2) a generated mission closes with its own log line (phrases.json
key logOutcome, plain fallback); (3) the Comms report picker marks the report the mission asks for.   python3 tools/mission_log_test.py"""
import importlib.util, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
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
    pg.on("pageerror", lambda e: errs.append(str(e)[:200])); pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const G=await import('./js/missionGen.js');const {gameState}=await import('./js/persist.js');const A=await import('./js/away.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:5,targetDepth:5,hull:100}); const g=gameState.getProperty('mission.gen'); if(g){g.offer=null;g.active=null;}")
    r = js("const o=G.makeOffer({type:'contact',reason:'lost_survey',compulsory:false}); for(let i=0;i<8;i++) sim.step(6); return o&&G.acceptOffer(o.def.id)")
    check("the silent survey ship mission starts", r is True, r)
    # (3) the report asked, from the objective on
    r = js("return (gameState.getProperty('mission.objectives')||[]).filter(o=>/_report$/.test(o.id)).map(o=>o.description)")
    check("the report objective names the report: 'action report'", r and "action report" in r[0], r)
    check("no report is asked before the mission reaches that step", js("return G.reportAsked()") is None)
    # (1) away: the crew have the con, reach and identify her
    r = js("A.armAway(8); const v=gameState.getProperty('mission.gen').vessels[0]; window.__vn=v.name; sim.s.lat=v.A.lat+0.02; sim.s.lon=v.A.lon; sim.step(6); sim.step(6); const o=gameState.getProperty('mission.gen').vessels[0]; o.ident=true; for(let i=0;i<3;i++){ sim.s.clock+=10; sim.step(6);} return {log:sim.away.log.map(e=>e.t), name:v.name}")
    check("the away log names the vessel when the crew reach and identify her", len(r["log"]) >= 2 and all(r["name"] in t for t in r["log"][:2]), r)
    r = js("const a=sim.away; const rep={away:{...a,skip:true,stop:null},now:{name:'Sea',battery:90,oxygen:90,hull:100,moving:false},elapsedS:3600}; const lines=A.briefing(rep); sim.away=null; return lines")
    check("the wake-up briefing prints it in the timeline", any(js("return window.__vn") in l for l in r["lines"]), r)
    # decide, then the report step
    js("const d=gameState.getProperty('progress.decisions').pending[0]; const a=await import('./js/aria.js'); a.decide(d.id,'document'); sim.step(6); sim.step(6); sim.step(6);")
    r = js("return G.reportAsked()")
    check("at the report step the mission asks for the action report", r == "action", r)
    r = js("const C=await import('./js/commsView.js'); C.ui.tab='mal'; C.ui.rep=true; const k=C.commands().top; C.ui.rep=false; return k.map(x=>[x.l,x.v])")
    check("the Comms report picker marks ACTION as ASKED, the others plain", ["ACTION", "ASKED"] in r and ["SCIENCE", None] in r and ["POSITION", None] in r, r)
    r = js("const c=await import('./js/stations/crew.js'); return c.orderTables().CONTEXT.communications()")
    check("Nicole's context orders put the asked report first", r and r[0] == "Send an action report", r)
    # (2) the closing log: a phrase pool is used when there is one; a plain line when not
    js("(await G.loadPhrases()).logOutcome={document:['Found {vessel}, a {label}, and logged it for {mission}. Paid {pay}.']}")
    js("document.dispatchEvent(new CustomEvent('report-sent')); sim.step(6);")
    r = js("const g=gameState.getProperty('mission.gen'); const d=g.defs[g.done.slice(-1)[0].id]; return {active:g.active, text:d.logOutcome, vname:window.__vn}")
    check("the mission ends and sets its log outcome from phrases.json (key logOutcome)", r["active"] is None and r["text"] and r["vname"] in r["text"] and "{" not in r["text"], r)
    r = js("(await G.loadPhrases()).logOutcome=undefined; const o=G.makeOffer({type:'contact',reason:'adrift',compulsory:false}); for(let i=0;i<8;i++) sim.step(6); G.acceptOffer(o.def.id); const v=gameState.getProperty('mission.gen').vessels[0]; sim.s.lat=v.A.lat+0.02; sim.s.lon=v.A.lon; sim.step(6); sim.step(6); v.ident=true; for(let i=0;i<3;i++){sim.s.clock+=10; sim.step(6);} const d=gameState.getProperty('progress.decisions').pending[0]; const a=await import('./js/aria.js'); a.decide(d.id,'document'); sim.step(6); sim.step(6); sim.step(6); document.dispatchEvent(new CustomEvent('report-sent')); sim.step(6); const g=gameState.getProperty('mission.gen'); const def=g.defs[g.done.slice(-1)[0].id]; return {text:def.logOutcome, vessel:v.name}")
    check("without a phrase pool the fallback names the vessel, the outcome and the contract", r["text"] and r["vessel"] in r["text"] and "Outcome" in r["text"] and "Contract" in r["text"], r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
