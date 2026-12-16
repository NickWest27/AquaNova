#!/usr/bin/env python3
"""Step 1 of the logbook campaigns (docs/LOGBOOK_CAMPAIGNS.md): an imported logbook is checked strictly and the load screen can preview it without changing anything.
Each failure gives one plain sentence.   python3 tools/logbook_import_test.py"""
import copy, importlib.util, json, os, re, subprocess, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
base = json.load(open(os.path.join(R, "data", "logbooks", "SeaTrials.json")))
def good(**kw):
    lb = copy.deepcopy(base); lb.update(kw); return lb
MISSION = lambda i, **kw: dict({"id": i, "name": i, "objectives": [{"id": "a", "description": "x", "triggers": []}], "onComplete": []}, **kw)
CASES = []
def case(name, lb, code, bytes=0): CASES.append({"name": name, "lb": lb, "code": code, "bytes": bytes})
case("the game's own Sea Trials passes", good(), None)
case("a campaign with its own missions and start block passes", good(missions=[MISSION("m1", onComplete=[{"type": "start_mission", "missionId": "m2"}]), MISSION("m2")], start={"money": 5000, "crewMet": "all"}, campaignId="x"), None)
case("not an object", [1, 2], "notlogbook")
case("no name", good(name=""), "noname")
case("too new (requires)", good(requires=9), "toonew")
case("too new (schemaVersion)", good(schemaVersion=9), "toonew")
e = good(); e["entries"] = []
case("no entries", e, "noopening")
e = good(); e["entries"][0]["logbook"]["entryId"] = "M.LOG-0002"
case("first entry is not M.LOG-0001", e, "noopening")
e = good(); e["entries"] = e["entries"] + [{"logbook": {"entryId": "M.LOG-0002", "timestamp": "not a date"}}]
case("an entry with no date", e, "nodate")
case("a mission with no steps", good(missions=[MISSION("m1", objectives=[])]), "nosteps")
case("two missions with one name", good(missions=[MISSION("m1"), MISSION("m1")]), "dupmission")
case("a mission that starts one that does not exist", good(missions=[MISSION("m1", onComplete=[{"type": "start_mission", "missionId": "ghost"}])]), "badref")
case("an action the game does not know", good(missions=[MISSION("m1", onComplete=[{"type": "format_disk"}])]), "badaction")
case("a property write outside the allowed parts", good(missions=[MISSION("m1", onComplete=[{"type": "set_property", "property": "settings.difficulty", "value": 9}])]), "badproperty")
case("a property write inside progress is allowed", good(missions=[MISSION("m1", onComplete=[{"type": "set_property", "property": "progress.flag", "value": True}])]), None)
case("an action in a step is checked too", good(missions=[MISSION("m1", objectives=[{"id": "a", "onComplete": [{"type": "set_property", "property": "navigation.depth", "value": 1}]}])]), "badproperty")
case("a start block that is not an object", good(start="rich"), "badstart")
case("too big", good(), "toobig", bytes=9 * 1024 * 1024)
js = "import('file://%s/game/logbookCheck.js').then(m=>{const c=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(JSON.stringify(c.map(x=>{const r=m.checkLogbook(x.lb,{bytes:x.bytes});return {name:x.name,ok:r.ok,code:r.code||null,error:r.error||null,warn:(r.warnings||[]).length}})))})" % R
out = subprocess.run(["node", "-e", js], input=json.dumps(CASES), capture_output=True, text=True)
try: res = json.loads(out.stdout)
except Exception: res = []; check("the checker ran in Node", False, out.stderr[:300])
for c, r in zip(CASES, res):
    if c["code"] is None: check(c["name"], r["ok"], r)
    else: check(c["name"] + " is refused with a plain sentence", (not r["ok"]) and r["code"] == c["code"] and r["error"] and "undefined" not in r["error"] and "Error" not in r["error"], r)
mm = open(os.path.join(R, "game", "systems", "missionManager.js")).read()
region = mm[mm.index("executeActions(actions) {"): mm.index("sendMessage(msg) {")]
cases = sorted(set(re.findall(r"case '([a-z_]+)'", region)))
allowed = subprocess.run(["node", "-e", "import('file://%s/game/logbookCheck.js').then(m=>console.log(JSON.stringify(m.ACTION_TYPES.slice().sort())))" % R], capture_output=True, text=True).stdout
check("the allowed action list matches the cases of executeActions", json.loads(allowed) == cases, f"{allowed} vs {cases}")
# the browser part: the preview changes nothing, the import adds one logbook and refuses the bad ones
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
    def run(lb, fn):
        return pg.evaluate("""async ([lb, fn]) => { const P = await import('./js/persist.js'); const sm = P.saveManager; const f = new File([JSON.stringify(lb)], 'x.json'); const before = JSON.stringify(sm.bookshelf.map(b => b.id));
          if (fn === 'preview') { const r = await sm.previewLogbook(f); return { r, same: before === JSON.stringify(sm.bookshelf.map(b => b.id)), n: sm.bookshelf.length }; }
          try { const r = await sm.importLogbook(f); return { ok: true, id: r.id, n: sm.bookshelf.length }; } catch (e) { return { ok: false, msg: e.message, n: sm.bookshelf.length }; } }""", [lb, fn])
    n0 = pg.evaluate("import('./js/persist.js').then(P=>P.saveManager.bookshelf.length)")
    r = run(good(id="LB-Test-1", name="Test campaign", description="A test.", campaignId="test-camp", missions=[MISSION("m1")]), "preview")
    check("the preview of a good file shows its name, description, opening text and mission count", r["r"]["ok"] and r["r"]["summary"]["name"] == "Test campaign" and r["r"]["summary"]["missions"] == 1 and len(r["r"]["summary"]["openingEntry"]) > 20, r)
    check("the preview changes nothing", r["same"] and r["n"] == n0, r)
    r = run({"name": ""}, "preview")
    check("the preview of a bad file gives its sentence", r["r"]["ok"] is False and "no name" in r["r"]["error"], r)
    r = run(good(id="LB-Test-1", name="Test campaign", campaignId="test-camp"), "import")
    check("an import adds one logbook to the bookshelf", r["ok"] and r["n"] == n0 + 1, r)
    r = run(good(id="LB-Test-1", name="Test campaign", campaignId="test-camp"), "preview")
    check("the preview then sees the same id and the same campaign already on the shelf", r["r"]["sameId"] is True and len(r["r"]["sameCampaign"]) == 1, r)
    r = run(good(id="LB-Test-1", name="Test campaign", campaignId="test-camp"), "import")
    check("a second import of the same id is kept as a separate copy", r["ok"] and r["id"] != "LB-Test-1" and r["n"] == n0 + 2, r)
    r = run(good(name="Bad", missions=[MISSION("m1", onComplete=[{"type": "format_disk"}])]), "import")
    check("a bad import is refused with the plain sentence and adds nothing", r["ok"] is False and "does not know" in r["msg"] and r["n"] == n0 + 2, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
