#!/usr/bin/env python3
"""Free Play (LB-FreePlay-740816, owner 2026-12-16 and -17): the whole ship open, all crew already met (no introductions anywhere), deep water, no story missions, random
missions from the first minute. M.LOG-0001 is short and does not list what is open.   python3 tools/freeplay_test.py"""
import importlib.util, json, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
fp = json.load(open(os.path.join(R, "data", "logbooks", "FreePlay.json")))
check("the logbook is Free Play, id LB-FreePlay-740816", fp["id"] == "LB-FreePlay-740816" and fp["name"] == "Free Play")
first = fp["entries"][0]["logbook"]["content"]
check("M.LOG-0001 is short, in ARIA's voice, and does not list what is open", len(first) < 400 and first.startswith("ARIA, mission log.") and not any(w in first.lower() for w in ["rooms", "stations", "unlocked", "open"]), first)
check("it has no story missions", fp["missions"] == [])
MARKS = {"executiveOfficer": "I am A.R.I.A.", "helm": "Marcus Chen, helm", "science": "Dr. Samira Patel,", "sensors": "Alex Torres, sensors", "engineering": "Ryan Doyle, chief engineer", "security": "Lieutenant Andre Washington", "communications": "Nicole Brooks, communications"}
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?play=1"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
    pg.evaluate("""async (lb) => { const P = await import('./js/persist.js'); const sm = P.saveManager; const l = sm.bookshelf.find((b) => b.id === 'LB-FreePlay-740816'); sm.mountLogbook(l.id);   /* Free Play is on the shelf from the first start */ await sm.flush(); }""", fp)
    pg.reload(); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    js = lambda code: pg.evaluate("(async()=>{const M=await import('./js/sim.js'); const sim=M.sim; const s=sim.s; const G=(await import('./js/persist.js')).gameState; const R=await import('./js/rooms.js'); const U=await import('./js/unlocks.js'); const N=await import('./js/notify.js'); const E=await import('./js/economy.js');" + code + "})()")
    check("the active logbook is Free Play", js("return (await import('./js/persist.js')).saveManager.getActiveLogbook().name") == "Free Play")
    check("every room is open and every station commissioned", js("return [...['science','medbay','engineering','bridge','quarters','launchbay'].map(x=>R.isOpen(x)), ...['helm','nav','sys','sensors','comms','lab','remora','aura','bay','eng','cruise'].map(x=>U.isCommissioned(x))].every(Boolean)"))
    r = js("const c=Object.keys(G.getProperty('contacts.crew')).filter(i=>i!=='captain'); return c.filter(i=>!G.getProperty('contacts.crew.'+i+'.known')||!G.getProperty('progress.met.'+i))")
    check("every crew member is known and met", r == [], r)
    check("every first-visit introduction is switched off", js("return ['progress.labIntro','progress.sonarIntro','progress.grantTalk'].every(k=>G.getProperty(k)===true)"))
    r = js("const S=(await import('./js/seafloor.js')).seafloor; return {d:S.depthAt(s.lat,s.lon), docked:s.docked}")
    check("deep water, at sea", r["d"] and r["d"] >= 3000 and not r["docked"], r)
    check("no story mission is running", js("const m=await import('../game/systems/missionManager.js'); return [...m.default.missions.keys()].filter(k=>!k.startsWith('gen_')).length + m.default.activeMissions.size") == 0)
    r = js("return E.funds()"); check("money is the default", r == 200000, r)
    # walk the crew: nobody introduces themselves
    for cid in MARKS: pg.evaluate("window.__aq.scene('talk-" + cid + "')"); pg.wait_for_timeout(700)
    said = js("return Object.fromEntries(Object.keys(%s).map(id=>[id, N.transcript(id).map(x=>x.text).join(' ')]))" % json.dumps(MARKS))
    bad = [cid for cid, mk in MARKS.items() if mk in said[cid]]
    check("opening the communicator with each of the seven gives no introduction", bad == [], bad)
    # walk the rooms: the lab tour is the one first-visit speech
    for room in ["bridge", "walkway", "walkway2", "launchbay", "engineering", "medbay", "science"]: pg.evaluate("window.__aq.scene('" + room + "')"); pg.wait_for_timeout(500)
    pg.wait_for_timeout(11000)
    sci = js("return N.transcript('science').map(x=>x.text).join(' ') + ' ' + N.heldChoices('science').join(' ')")
    held = js("return (await import('./js/notify.js')).unreadFor('science')")
    check("the lab gives no tour at the first visit", "Welcome to my lab" not in sci and held == 0, [sci[:200], held])
    # the first undock: Alex's sonar explanation is off
    js("s.sonar=false; s.docked=false; sim.emit('undocked',{where:'Woods Hole'}); return 1"); pg.wait_for_timeout(32000)
    sen = js("return N.transcript('sensors').map(x=>x.text).join(' ')")
    check("the first undock gives no sonar explanation", "Three ways to run it" not in sen, sen[:200])
    js("for (let i=0;i<40;i++) sim.step(30); return 1"); pg.wait_for_timeout(500)
    r = js("const g=G.getProperty('mission.gen')||{}; return {offer:!!g.offer, held:!!g.held}")
    check("a random mission offer comes within the first game hour", r["offer"] or r["held"], r)
    # B-072: the first minutes of Free Play: no crew dialogue at all (no grant talk, lab tour, sonar talk); only Nicole for an incoming offer
    ids = ["executiveOfficer", "helm", "science", "sensors", "engineering", "security"]
    js("for (let i=0;i<20;i++) sim.step(30); return 1"); pg.wait_for_timeout(6000)
    r = js("const ids=%s; const out={}; for (const id of ids) out[id]=[N.unreadFor(id), N.transcript(id).length]; return out" % json.dumps(ids))
    check("the first game minutes of Free Play have no crew dialogue (nothing unread, nothing said)", all(v == [0, 0] for v in r.values()), r)
    check("the survey grant (set by the first-survey flag) is not paid or announced: the flag is not set", js("return [G.getProperty('progress.firstSurveyComplete') || false, ((G.getProperty('mission.science')||{}).bonus||{}).firstSurvey || false]") == [False, False])
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
