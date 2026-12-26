#!/usr/bin/env python3
"""Steps 3 and 4 of the logbook campaigns: the story missions are read from the mounted logbook. A logbook with its own `missions` runs those instead of the tutorial; one with
`missions: []` has none; one with no `missions` field reads the older files; the 13 story missions embedded in Sea Trials are exactly the files.   python3 tools/logbook_missions_test.py"""
import copy, glob, importlib.util, json, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
seat = json.load(open(os.path.join(R, "data", "logbooks", "SeaTrials.json")))
idx = json.load(open(os.path.join(R, "data", "missions", "index.json")))["missions"]
files = [json.load(open(os.path.join(R, "data", "missions", f))) for f in idx]
# step 4: the embedded story is the files, word for word
check("Sea Trials carries the 13 story missions (Act 1: Helm Lesson, Listening and Something in the Plant are three of them)", [m["id"] for m in seat.get("missions", [])] == [f["id"] for f in files] and len(files) == 13, [m["id"] for m in seat.get("missions", [])])
check("each embedded mission equals its file exactly (no wording change in the move)", seat.get("missions") == files)
check("Sea Trials has a campaign id", seat.get("campaignId") == "sea-trials")
def fixture(id_, **kw):
    lb = copy.deepcopy(seat); lb.update({"id": id_, "name": "Missions test " + id_}); lb.pop("checkpoint", None); lb.update(kw); return lb
ONE = {"id": "campaignOne", "name": "Campaign One", "description": "Its own story.", "category": "main", "priority": "high", "autoStart": True, "prerequisites": [],
       "objectives": [{"id": "go", "description": "Say hello", "required": True, "triggers": [{"type": "property_at_least", "property": "progress.hello", "value": 1}]}], "onComplete": [], "rewards": {}}
OWN = fixture("LB-MissionsOwn-1", missions=[ONE])
NONE = fixture("LB-MissionsNone-1", missions=[])
LEGACY = fixture("LB-MissionsLegacy-1"); LEGACY.pop("missions", None)
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?play=1"
def open_with(p, lb):
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
    if lb:
        pg.evaluate("""async (lb) => { const P = await import('./js/persist.js'); const sm = P.saveManager; const l = await sm.importLogbook(new File([JSON.stringify(lb)], 'x.json')); sm.mountLogbook(l.id); await sm.flush(); }""", lb)
        pg.reload(); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
    pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    return b, pg, errs
IDS = lambda pg: pg.evaluate("import('../game/systems/missionManager.js').then(m=>[...m.default.missions.keys()].filter(k=>!k.startsWith('gen_')))")
with sync_playwright() as p:
    b, pg, errs = open_with(p, None)
    check("the default Sea Trials plays its 12 embedded missions", IDS(pg) == [f["id"] for f in files], IDS(pg))
    check("the tutorial's first mission is running", pg.evaluate("import('../game/systems/missionManager.js').then(m=>m.default.activeMissions.has('meetTheCrew'))"))
    check("no page errors (Sea Trials)", not errs, errs); b.close()
    b, pg, errs = open_with(p, OWN)
    check("a logbook with its own missions runs those and not the tutorial", IDS(pg) == ["campaignOne"], IDS(pg))
    check("its mission started by itself (autoStart)", pg.evaluate("import('../game/systems/missionManager.js').then(m=>m.default.activeMissions.has('campaignOne'))"))
    pg.evaluate("import('./js/persist.js').then(P=>{P.gameState.updateProperty('progress.hello', 1)})"); pg.wait_for_timeout(800)
    check("it can be finished", pg.evaluate("import('../game/systems/missionManager.js').then(m=>m.default.completedMissions.has('campaignOne'))"))
    same = pg.evaluate("import('./js/persist.js').then(P=>JSON.stringify(P.saveManager.getActiveLogbook().missions))")
    check("running it did not change the saved logbook's mission", json.loads(same) == [ONE], same[:200])
    check("no page errors (own missions)", not errs, errs); b.close()
    b, pg, errs = open_with(p, NONE)
    check("missions: [] means no story missions at all", IDS(pg) == [], IDS(pg)); check("no page errors (none)", not errs, errs); b.close()
    b, pg, errs = open_with(p, LEGACY)
    check("a logbook with no missions field reads the older files", IDS(pg) == [f["id"] for f in files], IDS(pg)); check("no page errors (legacy)", not errs, errs); b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
