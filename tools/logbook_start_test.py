#!/usr/bin/env python3
"""Step 2 of the logbook campaigns: the `start` block of a logbook (money, supplies, standings, crew met, rooms, stations, flags, place, scene, clock, offers) is applied once
on the first play of that logbook. Sea Trials, which has no start block, is untouched.   python3 tools/logbook_start_test.py"""
import copy, importlib.util, json, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
base = json.load(open(os.path.join(R, "data", "logbooks", "SeaTrials.json")))
def fixture(id_, start):
    lb = copy.deepcopy(base); lb.update({"id": id_, "name": "Start test " + id_, "campaignId": "start-test", "start": start}); lb.pop("checkpoint", None); return lb
LISTS = fixture("LB-StartLists-1", {"money": 12345, "supplies": 80, "standings": {"oera": 33, "pirates": -50}, "crewMet": ["helm", "science"], "rooms": ["science"], "stations": ["helm", "nav"],
    "flags": {"progress.testFlag": True, "tutorial.testLesson": True}, "place": {"candidates": [[38, -62], [37, -65]], "minDepthM": 3000, "depthM": 50, "heading": 90}, "scene": "bridge", "clock": 7 * 3600 + 120, "offers": {"firstMinutes": 3}})
ALL = fixture("LB-StartAll-1", {"crewMet": "all", "rooms": "all", "stations": "all", "offers": "off"})
server, site = sm.start_server(); base_url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?play=1"
def open_with(p, lb):
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(base_url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
    if lb:
        pg.evaluate("""async (lb) => { const P = await import('./js/persist.js'); const sm = P.saveManager; const l = await sm.importLogbook(new File([JSON.stringify(lb)], 'x.json')); sm.mountLogbook(l.id); await sm.flush(); }""", lb)
        pg.reload(); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
    pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    return b, pg, errs
JS = lambda pg, code: pg.evaluate("(async()=>{const M=await import('./js/sim.js'); const sim=M.sim; const s=sim.s; const G=(await import('./js/persist.js')).gameState; const R=await import('./js/rooms.js'); const U=await import('./js/unlocks.js'); const E=await import('./js/economy.js'); const Rp=await import('./js/reputation.js');" + code + "})()")
with sync_playwright() as p:
    # 1. Sea Trials (a small start block: scene, sign-in, gating): the economy is untouched
    b, pg, errs = open_with(p, None)
    check("Sea Trials has only a scene, sign-in and gating start block: money and supplies are the defaults and the stations stay gated", JS(pg, "return E.funds()") == 200000 and JS(pg, "return G.getProperty('progress.gated')") is True, JS(pg, "return [G.getProperty('progress.startApplied'), E.funds(), G.getProperty('progress.gated')]"))
    check("no page errors (Sea Trials)", not errs, errs); b.close()
    # 2. every field from lists
    b, pg, errs = open_with(p, LISTS)
    check("the start block is applied once and recorded", JS(pg, "return G.getProperty('progress.startApplied')") is True)
    r = JS(pg, "return {funds:E.funds(), sup:E.supplies()}"); check("money and supplies", r["funds"] == 12345 and r["sup"] >= 79.9, r)
    r = JS(pg, "return {oera:Rp.rep('oera'), pirates:Rp.rep('pirates'), civil:Rp.rep('civil')}"); check("standings: the two named change, the others keep their defaults", r["oera"] == 33 and r["pirates"] == -50 and r["civil"] == 0, r)
    r = JS(pg, "const k=(id)=>G.getProperty('contacts.crew.'+id+'.known'), m=(id)=>G.getProperty('progress.met.'+id); return {helm:[k('helm'),m('helm')], sci:[k('science'),m('science')], eng:[k('engineering'),m('engineering')]}")
    check("crew met: the listed ones are known and met, the others are not", r["helm"] == [True, True] and r["sci"] == [True, True] and r["eng"][1] in (None, False) and r["eng"][0] in (None, False), r)
    check("rooms: the listed one is open", JS(pg, "return R.isOpen('science')") is True and JS(pg, "return R.isOpen('engineering')") is False)
    check("stations: only the listed ones are commissioned", JS(pg, "return [U.isCommissioned('helm'), U.isCommissioned('nav'), U.isCommissioned('lab')]") == [True, True, False])
    check("flags are set", JS(pg, "return [G.getProperty('progress.testFlag'), G.getProperty('tutorial.testLesson')]") == [True, True])
    r = JS(pg, "const S=(await import('./js/seafloor.js')).seafloor; return {d:S.depthAt(s.lat,s.lon), docked:s.docked, depth:s.depth, hdg:Math.round(s.heading), clock:Math.round(s.clock)}")
    check("place: at sea over deep water, at 50 m, heading 090", r["d"] and r["d"] >= 3000 and not r["docked"] and r["depth"] == 50 and r["hdg"] == 90, r)
    check("the clock starts where the block says", r["clock"] >= 7 * 3600 + 120 and r["clock"] < 7 * 3600 + 300, r)
    r = JS(pg, "const g=G.getProperty('mission.gen')||{}; return {nextAt:g.nextAt, now:s.clock}")
    check("offers: the first one is three minutes out", r["nextAt"] is not None and 0 < r["nextAt"] - r["now"] <= 190, r)
    check("the start scene was consumed", JS(pg, "return G.getProperty('progress.startScene')") in (None, False, ""))
    # reload: not applied twice (the money is not reset, the flag is still there)
    JS(pg, "E.startEconomy({funds: 999}); const P=await import('./js/persist.js'); P.checkpoint(); await P.saveManager.flush(); return 1")
    pg.reload(); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    check("a reload does not apply the start block again", JS(pg, "return E.funds()") == 999, JS(pg, "return E.funds()"))
    check("no page errors (lists)", not errs, errs); b.close()
    # 3. "all"
    b, pg, errs = open_with(p, ALL)
    r = JS(pg, "const c=Object.keys(G.getProperty('contacts.crew')).filter(i=>i!=='captain'); return c.filter(i=>!G.getProperty('contacts.crew.'+i+'.known')||!G.getProperty('progress.met.'+i))")
    check("crewMet 'all': every crew member is known and met", r == [], r)
    r = JS(pg, "return [R.isOpen('science'),R.isOpen('medbay'),R.isOpen('engineering'),U.isCommissioned('lab'),U.isCommissioned('cruise'),G.getProperty('progress.gated')]")
    check("rooms 'all' and stations 'all': nothing is locked", r[:5] == [True] * 5, r)
    r = JS(pg, "const g=G.getProperty('mission.gen')||{}; return {nextAt:g.nextAt}")
    check("offers 'off': no first offer is scheduled", not r["nextAt"], r)
    check("no page errors (all)", not errs, errs); b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
