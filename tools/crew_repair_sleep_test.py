#!/usr/bin/env python3
"""Damage step 5 (docs/DAMAGE_MODEL.md, owner 2026-12-13): the crew repair while the Captain sleeps, up to the sea cap, then stop and report; the
briefing says what was repaired; a repair the Captain orders is acknowledged by the crew; no supplies: the repair is refused; B-088: awake no repair starts by itself (the Captain assigns the team); asleep A.R.I.A assigns the free teams, worst first.   python3 tools/crew_repair_sleep_test.py"""
import importlib.util, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/?intake=0"
fails = []
def isinstance_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
def G(d, k):
    return d.get(k) if isinstance(d, dict) else None
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    def js(code):
        try:
            return pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const E=await import('./js/engineering.js');const A=await import('./js/away.js');const EC=await import('./js/economy.js');const L=window.__lab;" + code + "})()")
        except Exception as e:
            return {"error": str(e).splitlines()[0][:160]}
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)
    js("L.quiet(); L.noon(); const s=sim.s; s.docked=false; s.at=null; s.wpt=null; s.fixes=[]; s.speed=0; s.throttle=0; s.auras=[]; s.rov=null; s.depth=20; s.targetDepth=20; s.damage=0; s.hull=100; s.battery=100; s.oxygen=100; const e=E.eng(); for(const k of Object.keys(e.health)) e.health[k]=100; e.repairs=[]; window.__ev=[]; sim.on((t,d)=>{ if(t==='eng-repair-start') window.__ev.push(d); }); return 1")
    # the Captain orders a repair while awake: the crew start, and say so
    r = js("E.eng().health.propulsion=30; const r=E.repair('propulsion'); return {ok:r.ok, ev:window.__ev}")
    check("the Captain orders a repair: the crew start it (the start is announced)", G(r, "ok") is True and any(x.get("name") == "Propulsion" and x.get("cap") == 70 for x in (G(r, "ev") or [])), r)
    # the Captain sleeps with the crew in charge: the repair runs up to the sea cap, then stops
    js("E.eng().repairs=[]; E.eng().health.propulsion=30; const s=sim.s; s.clock=s.clock; E.repair('propulsion'); return 1")
    r = js("A.armAway(8); sim.step(9000); const e=E.eng(); return {h:e.health.propulsion, repairs:e.repairs.length, fixes:(sim.away&&sim.away.fixes)||[]}")
    check("asleep: the crew mend up to the sea cap (70%) and stop there", abs((G(r, "h") or 0) - 70) < 0.5 and G(r, "repairs") == 0, r)
    check("the briefing has the repair: it names the system and that it stopped at the sea cap", any(f.get("name") == "Propulsion" and f.get("capped") for f in (G(r, "fixes") or [])), r)
    r = js("sim.step(3600); return E.eng().health.propulsion")
    check("the crew do not go past the cap while they wait (more hours, no more repair)", isinstance_num(r) and abs(r - 70) < 0.5, r)
    # no supplies: the crew stop and say so once
    js("sim.away=null; E.eng().health.propulsion=30; E.eng().repairs=[]; EC.resupply && 0; return 1")
    r = js("const st=EC.supplies(); return st")
    js("const p=(await import('./js/persist.js')).gameState; const k='mission.economy'; const v=p.getProperty(k); if(v){ v.supplies=0; p.updateProperty(k, v); } return 1")
    r = js("E.eng().health.ballast=30; const ok=E.repair('ballast'); return {ok:ok.ok, why:ok.why, supplies:EC.supplies()}")
    check("no supplies: the repair is refused at sea", G(r, "ok") is False and G(r, "why") == "supplies", r)
    # no supplies while asleep: the crew stop and say so (the stop is in the briefing)
    r = js("sim.away=null; E.eng().repairs=[]; A.armAway(2); E.eng().health.ballast=30; sim.step(60); const f=(sim.away&&sim.away.fixes)||[]; return f")
    check("no supplies while asleep: the briefing says the crew stopped", any(f.get("stop") == "supplies" for f in (r if isinstance(r, list) else [])), r)
    # B-088 (owner, 2026-12-20): awake, no repair starts by itself (the Captain assigns a team: engineering computer, or Doyle > Repairs > Assign a repair team);
    # while the XO has the con (asleep) A.R.I.A puts each free team on the most urgent damaged system, worst first, and the briefing says so
    js("const p=(await import('./js/persist.js')).gameState; const v=p.getProperty('mission.economy'); if(v){ v.supplies=80; p.updateProperty('mission.economy', v); } sim.away=null; const e=E.eng(); e.repairs=[]; for (const k of Object.keys(e.health)) e.health[k]=100; e.health.ballast=30; e.health.propulsion=40; e.health.o2=80; return 1")
    r = js("const e=E.eng(); sim.step(600); return {repairs:e.repairs.length, b:e.health.ballast}")
    check("awake: damage with no team assigned is not repaired by itself", G(r, "repairs") == 0 and G(r, "b") == 30, r)
    r = js("A.armAway(2); sim.away.real = Date.now() - 20*60*1000; sim.step(60); const e=E.eng(); const ids=e.repairs.map(x=>x.id); const rep=A.catchUp(); return {ids, lines:rep?A.briefing(rep).lines:[]}")
    check("asleep: A.R.I.A puts the two teams on the two worst systems (Ballast 30%, Propulsion 40%), not on O2 (80%)", G(r, "ids") == ["ballast", "propulsion"], r)
    check("the briefing says what she assigned", any("A.R.I.A put a repair team on the Ballast" in l for l in (G(r, "lines") or [])) and any("O2" in l and "still waiting" in l for l in (G(r, "lines") or [])), G(r, "lines"))
    r = js("sim.away=null; const e=E.eng(); e.repairs=[]; sim.hurt(2,'bottom'); sim.step(5); return {repairs:e.repairs.length}")
    check("awake: a hit does not send a team to a repair either", G(r, "repairs") == 0, r)
    r = js("const C=await import('./js/stations/crew.js'); const t=C.orderTables(); const p=t.PARAM['Assign a repair team'](); const names=p.opts.map(o=>o[0]); const inTree=JSON.stringify(Object.values(t.TREE.engineering()).map(f=>f.items.map(i=>i.text))); return {names, inTree, say:t.SAY['Assign a repair team']}")
    check("Doyle's Repairs menu offers Assign a repair team, listing the damaged systems", G(r, "names") and any("Ballast" in n for n in r["names"]) and "Assign a repair team" in G(r, "inTree"), r)
    js("const p=(await import('./js/persist.js')).gameState; const v=p.getProperty('mission.economy'); if(v){ v.supplies=80; p.updateProperty('mission.economy', v); } return 1")
    r = js("const C=await import('./js/stations/crew.js'); const p=C.orderTables().PARAM['Assign a repair team'](); const o=p.opts.find(o=>o[0].startsWith('Ballast')); const txt=o[1](); return {txt, repairs:E.eng().repairs.map(x=>x.id)}")
    check("picking the system puts a team on it", "ballast" in (G(r, "repairs") or []), r)
    check("no page errors", not errs, errs)
    b.close()
srv.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
