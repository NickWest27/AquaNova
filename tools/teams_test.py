#!/usr/bin/env python3
"""B-109 (owner): one repair team a tap. A second tap adds the second team (twice as fast); one tap takes a team off; no team joins a job by itself (a leak keeps its free team);
asleep A.R.I.A uses both teams.  python3 tools/teams_test.py"""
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
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const E=await import('./js/engineering.js');const A=await import('./js/away.js');const s=sim.s;" + code + "})()")
    pg.goto(base + "?open=1&intake=0"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    CLEAN = "s.eng=null; Object.assign(s,{docked:false,at:null,wpt:null,speed:0,throttle:0,depth:50,targetDepth:50,damage:0,hull:100,battery:100,oxygen:100}); const e=E.eng(); "
    r = js(CLEAN + "e.health.water=20; e.health.o2=60; const a=E.repair('water'); sim.step(1); const p1=E.teamPlan().repair; const b=E.repair('water'); const c=E.repair('water'); return {a, b, c, p1, on:E.teamsOn('water')}")
    check("one assignment puts exactly one team on the job", r["a"]["ok"] and r["p1"] == [1], r)
    check("assigning it again adds the second team; a third is refused", r["b"]["ok"] and r["b"]["n"] == 2 and not r["c"]["ok"] and r["on"] == 2, r)
    r = js("E.standDown('water'); const on=E.teamsOn('water'); E.standDown('water'); return {on, after:E.teamsOn('water'), h:E.eng().health.water}")
    check("each stand-down takes one team off", r["on"] == 1 and r["after"] == 0, r)
    r = js(CLEAN + "e.health.water=20; e.health.o2=20; E.repair('water'); E.repair('o2'); e.health.o2=100; sim.step(5); return {on:E.teamsOn('water'), p:E.teamPlan().repair}")
    check("when another job ends its team does not join by itself", r["on"] == 1 and r["p"] == [1], r)
    r = js(CLEAN + "e.health.bulkheads=60; e.leak.fwd=true; e.repairs=[{id:'bulkheads'}]; return E.teamPlan().repair")
    check("a leak still gets the free team", r == [2], r)
    r = js(CLEAN + "e.health.water=20; A.armAway(2); sim.step(30); const out={ids:E.eng().repairs.map(x=>x.id)}; sim.away=null; return out")
    check("asleep with one damaged system A.R.I.A puts both teams on it", r["ids"] == ["water", "water"], r)
    r = js(CLEAN + "e.health.water=20; const C=await import('./js/stations/crew.js'); const t=C.orderTables(); const a=t.PARAM['Assign a repair team']().opts.find(o=>o[0].startsWith('Water'))[1](); const lab=t.PARAM['Assign a repair team']().opts.find(o=>o[0].startsWith('Water'))[0]; const b=t.PARAM['Assign a repair team']().opts.find(o=>o[0].startsWith('Water'))[1](); const off=t.PARAM['Stand down a repair team']().opts[0][1](); return {a,b,off,lab,on:E.teamsOn('water')}")
    check("Doyle: assign, assign again (second team), stand one down", "A team" in r["a"] and "second team" in r["b"] and "+1" in r["lab"] and "stays on" in r["off"] and r["on"] == 1, r)
    # the engineering computer: REPAIR, then + TEAM and - TEAM; the board row and its - TEAM
    js(CLEAN + "e.health.water=20; return 1")
    pg.evaluate("window.__aq.open('eng')"); pg.wait_for_timeout(1200)
    CLICK = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),k=r.width/320;const h=cv.hitBoxes().find(b=>b.id===id);return h?[r.left+(h.x+h.w/2)*k,r.top+(h.y+h.h/2)*k]:null}"""
    def tap(i):
        pt = pg.evaluate(CLICK, i)
        if not pt: return False
        pg.touchscreen.tap(*pt); pg.wait_for_timeout(500); return True
    ids = lambda: [h["id"] for h in pg.evaluate("document.querySelector('#station canvas.px-screen').hitBoxes()")]
    tap("card.repairs")
    t1 = tap("issue.water"); n1 = js("return E.teamsOn('water')"); t2 = tap("issue.water"); n2 = js("return E.teamsOn('water')"); pg.screenshot(path=os.path.join(R, "tools", "shots", "teams_board.png"))
    check("board: a tap on the row puts one team, a second tap the second", t1 and t2 and n1 == 1 and n2 == 2, (n1, n2, ids()))
    t3 = tap("minus.water"); n3 = js("return E.teamsOn('water')")
    check("board: - TEAM takes one off", t3 and n3 == 1, (n3, ids()))
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
