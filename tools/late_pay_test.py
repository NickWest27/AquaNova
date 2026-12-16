#!/usr/bin/env python3
"""Late arrival pays less (owner, 2026-12-10): a non-distress contact mission pays 25% when the ship reaches the contact in the last quarter of the
window (acceptance to deadline); earlier it pays in full; no arrival by the deadline stays too_late.   python3 tools/late_pay_test.py"""
import importlib.util, os, re, sys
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
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const G=await import('./js/missionGen.js');const {gameState}=await import('./js/persist.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    START = "const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:5,targetDepth:5,hull:100}); const g0=gameState.getProperty('mission.gen'); if(g0){g0.offer=null;g0.active=null;}"
    def run(frac, reason="lost_survey", outcome="document"):
        """accept a contact mission, move the clock to `frac` of the window, close on the contact, decide, report; return facts"""
        return js(START + f"""const o=G.makeOffer({{type:'contact',reason:'{reason}',compulsory:false}}); for(let i=0;i<8;i++) sim.step(6); G.acceptOffer(o.def.id);
          const g=gameState.getProperty('mission.gen'), a=g.offerAccepted, id=g.active; const win=a.deadlineAt-a.acceptedAt; sim.s.clock=a.acceptedAt+{frac}*win;
          const goText=(gameState.getProperty('mission.objectives')||[]).find(x=>x.id.endsWith('_go')).description;
          const v=g.vessels[0]; sim.s.lat=v.A.lat+0.02; sim.s.lon=v.A.lon; sim.step(6); sim.step(6); v.ident=true; for(let i=0;i<3;i++){{ sim.s.clock+=10; sim.step(6);}}
          const d=gameState.getProperty('progress.decisions').pending[0]; const A=await import('./js/aria.js'); A.decide(d.id,'{outcome}'); sim.step(6); sim.step(6); sim.step(6);
          document.dispatchEvent(new CustomEvent('report-sent')); sim.step(6);
          const g2=gameState.getProperty('mission.gen'), def=g2.defs[id], done=g2.done.slice(-1)[0]; const full=Math.round((def.gen.pay*1)/1000)*1000;
          return {{paid:def.gen.paid, full, late:!!def.gen.late, outcome:done.outcome, goText, pay:def.gen.pay}}""")
    r = run(0.5)
    check("arriving at half the window pays in full", r["paid"] == r["full"] and not r["late"], r)
    check("the objective names the full-fee time and the latest time, with no 'game time'", (("by Day" in r["goText"]) or re.search(r"by \d{1,2} [A-Z]{3} \d\d:\d\d", r["goText"])) and "at the latest" in r["goText"] and "game time" not in r["goText"].lower(), r["goText"])
    r = run(0.8)
    check("arriving in the last quarter pays 25%", r["late"] and r["paid"] == round(r["pay"] * 0.25 / 1000) * 1000 and r["paid"] < r["full"], r)
    r = run(0.7)
    check("the last quarter starts at 75%: 70% still pays in full", not r["late"] and r["paid"] == r["full"], r)
    r = js(START + """const o=G.makeOffer({type:'contact',reason:'adrift',compulsory:false}); for(let i=0;i<8;i++) sim.step(6); G.acceptOffer(o.def.id); const g=gameState.getProperty('mission.gen'), id=g.active; sim.s.clock=g.offerAccepted.deadlineAt+60; sim.step(6); sim.step(6); const g2=gameState.getProperty('mission.gen'); const done=g2.done.slice(-1)[0]; return {outcome:done&&done.outcome, active:g2.active}""")
    check("no arrival by the deadline stays too_late", r["outcome"] == "too_late" and r["active"] is None, r)
    r = js("""const P=await G.loadPhrases(); return {late:Object.keys(P.debrief).filter(k=>k.endsWith('_late')), obj:!!(P.late&&P.late.objective&&P.late.arrival), pool:P.pools['time.deadline'].some(l=>/quarter/.test(l)), any:JSON.stringify(P).toLowerCase().includes('game time')}""")
    check("the phrases are there: late debriefs, the objective and arrival lines, the deadline line; no 'game time'", {"assist_late", "document_late", "warn_off_late"} <= set(r["late"]) and r["obj"] and r["pool"] and not r["any"], r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
