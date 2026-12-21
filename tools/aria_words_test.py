#!/usr/bin/env python3
"""Owner notes B-074, B-077, B-084, B-085, B-087, B-090, B-095 (2026-12-20): ARIA's words and timing, and the two Sea Trials messages.   python3 tools/aria_words_test.py"""
import importlib.util, json, os, re, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
def read(p): return open(os.path.join(R, p)).read()
# B-077: no stock "That is done" anywhere ARIA could say it
hits = [p for p in ["tablet/js/app.js", "tablet/js/aria.js", "data/gen/phrases.json", "data/missions/seaTrials.json", "data/missions/seaTrialsAO.json", "data/missions/shipTour.json", "data/missions/navLesson.json", "data/missions/remoraCheckout.json", "data/missions/labBench.json", "data/missions/firstSurvey.json", "data/missions/mysticReef.json"] if re.search(r"That(?: is|'s) done", read(p))]
check("B-077: no 'That is done' in ARIA's lines or the mission data", not hits, hits)
pool = json.load(open(os.path.join(R, "data", "gen", "phrases.json")))["crew"]["aria"]
check("B-077: ARIA's task-complete lines are a varied pool with the next task, and none says done", len(pool["done"]) >= 3 and len(pool["doneLast"]) >= 3 and not any("done" in l.lower() for l in pool["done"] + pool["doneLast"]), pool)
# B-074: Washington in ARIA's bridge introduction
tour = read("data/missions/shipTour.json")
check("B-074: ARIA describes Washington as head of security who runs the launch bay", "Lieutenant Washington is head of security and runs the launch bay" in tour)
# B-090: the first message says go to the AO; the trial tasks come with the message in the AO
mm = json.load(open(os.path.join(R, "data", "missions", "helmLesson.json")))   # the orders mail now goes out at the end of the Helm Lesson
first = [a for a in mm["onComplete"] if a["type"] == "send_message"][0]["message"]
check("B-090: Okafor's first message does not hand ARIA a checklist", "checklist" not in first["text"] and first["missionId"] == "seaTrials")
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    J = lambda code: pg.evaluate("(async()=>{const M=(await import('../game/systems/missionManager.js')).default; const G=(await import('./js/persist.js')).gameState; const N=await import('./js/notify.js'); const A=await import('./js/aria.js'); const sim=(await import('./js/sim.js')).sim;" + code + "})()")
    ids = lambda mid: J("return (G.getProperty('mission.objectives')||[]).filter(o=>o.missionId==='%s').map(o=>o.id.split('_').pop())" % mid)
    J("M.startMission('seaTrials'); return 1"); pg.wait_for_timeout(400)
    check("B-090: accepting the first message gives only the passage tasks", ids("seaTrials") == ["undock", "plot", "underway", "depth", "rest", "crew", "arrive"] and ids("seaTrialsAO") == [], [ids("seaTrials"), ids("seaTrialsAO")])
    # B-087: every nudge waits twice as long
    h0 = J("const m=M.missions.get('seaTrials'); return m.hints.map(h=>[h.condition.objectiveId,h.condition.seconds])")
    J("G.updateProperty('progress.hintsShown', []); sim.s.clock = 100000; A.checkHints(); return 1")
    J("sim.s.clock += 100; A.checkHints(); return 1")
    early = J("return (G.getProperty('progress.hintsShown')||[]).filter(k=>k.startsWith('seaTrials:'))")
    J("sim.s.clock += 40; A.checkHints(); return 1")
    later = J("return (G.getProperty('progress.hintsShown')||[]).filter(k=>k.startsWith('seaTrials:'))")
    check("B-087: a hint that waited 60 s now waits 120 s (nothing at 100 s, said by 140 s)", early == [] and len(later) >= 1, [h0, early, later])
    J("for (const o of ['undock','plot','underway','arrive']) M.completeObjective('seaTrials', o); return 1"); pg.wait_for_timeout(800)
    mail = J("const m=(G.getProperty('mission.inbox')||[]).concat((G.getProperty('mission.incoming')||[]).map(x=>x.msg)).find(x=>x.id==='oera-welcome-ao'); return m ? [m.missionId, m.text.includes('300 meters'), m.text.includes('super cruise')] : null")
    check("B-090: on arrival the second message carries the trials (all the trial tasks come when it is accepted)", mail == ["seaTrialsAO", True, True], mail)
    check("B-090: and until then the trial tasks are not listed", ids("seaTrialsAO") == [])
    J("M.startMission('seaTrialsAO'); return 1"); pg.wait_for_timeout(400)
    check("B-090: accepting it lists every trial task", ids("seaTrialsAO") == ["eng", "deep", "speed", "cruise", "surface", "report"], ids("seaTrialsAO"))
    # B-085: the engineering computer step completes on leaving the page
    status = lambda: J("return ((G.getProperty('mission.objectives')||[]).find(o=>o.id==='seaTrialsAO_eng')||{}).status")
    pg.evaluate("window.__aq.open('eng')"); pg.wait_for_timeout(1500)
    check("B-085: with the engineering computer open the step is not done", status() == "active", status())
    pg.evaluate("document.querySelector('#station .st-head .btn').click()"); pg.wait_for_timeout(700)
    check("B-085: leaving the page completes it", status() == "completed", status())
    # B-084: held messages come one dialogue at a time, the good-morning brief first
    J("N.clearHeld(); N.say('aria', 'Task one is complete, Captain.', 'mission', {key:'t1'}); N.say('aria', 'Task two is complete, Captain.', 'mission', {key:'t2'}); N.say('aria', 'Good morning, Captain. We held position and the crew had the con.', 'mission', {key:'briefing'}); return 1")
    r = J("const a=N.takeHeldOne('executiveOfficer'), b=N.takeHeldOne('executiveOfficer'), c=N.takeHeldOne('executiveOfficer'), d=N.takeHeldOne('executiveOfficer'); return [a&&a.text, a&&a.more, b&&b.text, c&&c.text, d]")
    check("B-084: the good-morning brief is its own dialogue and comes first, then each task completion on its own", r[0].startswith("Good morning") and r[1] == 2 and "Task one" in r[2] and "Task two" in r[3] and r[4] is None, r)
    J("G.updateProperty('progress.met.executiveOfficer', true); return 1")   # past the first meeting
    J("N.clearHeld(); N.say('aria', 'Task one is complete, Captain.', 'mission', {key:'t1'}); N.say('aria', 'Good morning, Captain. All quiet.', 'mission', {key:'briefing'}); return 1")
    pg.evaluate("window.__aq.scene('talk-executiveOfficer')"); pg.wait_for_timeout(2500)
    t = pg.inner_text("#comm-pop") if pg.is_visible("#comm-pop") else ""
    check("B-084: the dialogue shows the briefing alone, with a way to the next message", "Good morning" in t and "Task one" not in t and "Next message" in t, t[:300])
    pg.evaluate("[...document.querySelectorAll('#comm-pop .comm-line')].find(b=>/Next message/.test(b.textContent)).click()"); pg.wait_for_timeout(500)
    t = pg.inner_text("#comm-pop")
    check("B-084: the next dialogue is the task completion alone", "Task one" in t and "Good morning" not in t.split("Task one")[-1], t[:300])
    pg.evaluate("document.querySelector('#comm-pop') && document.querySelector('#comm-pop').click()"); pg.wait_for_timeout(500); pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(800)   # on the bridge, nothing open: the banner shows
    # a first meeting comes before what the person held back, and offers it as the next message (nothing is lost)
    J("N.clearHeld(); G.updateProperty('progress.met.communications', false); G.unlockCrewMember('communications'); N.say('comms', 'Captain, we have an incoming message.', 'mission', {key:'mail'}); return 1")
    pg.evaluate("document.querySelector('#comm-pop') && document.querySelector('#comm-pop').click()"); pg.wait_for_timeout(400)
    pg.evaluate("window.__aq.scene('talk-communications')"); pg.wait_for_timeout(2500)
    t = pg.inner_text("#comm-pop") if pg.is_visible("#comm-pop") else ""
    check("a first meeting comes first and offers what she held as the next message", "Nicole Brooks, communications" in t and "Next message (1 more)" in t, t[:300])
    pg.evaluate("[...document.querySelectorAll('#comm-pop .comm-line')].find(b=>/Next message/.test(b.textContent)).click()"); pg.wait_for_timeout(500)
    check("and the held message follows", "incoming message" in pg.inner_text("#comm-pop").lower())
    pg.evaluate("document.querySelector('#comm-pop') && document.querySelector('#comm-pop').click()"); pg.wait_for_timeout(500); pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(800)   # back on the bridge, nothing open
    # B-095: the super cruise trial is celebrated, in its own dialogue from Marcus
    J("N.clearHeld(); window.__notices = []; document.addEventListener('notice', (e) => window.__notices.push(e.detail.text)); M.completeObjective('seaTrialsAO', 'speed'); M.completeObjective('seaTrialsAO', 'cruise'); return 1"); pg.wait_for_timeout(1200)
    said = J("return {helm: N.transcript('helm').map(x=>x.text).join(' | '), helmHeld: N.unreadFor('helm'), aria: N.transcript('executiveOfficer').map(x=>x.text).join(' | '), ariaHeld: N.unreadFor('executiveOfficer')}")
    marcus = said["helm"]
    if said["helmHeld"]: marcus += " " + J("return (N.takeHeldOne('helm')||{}).text || ''")
    check("B-095: Marcus celebrates the first hundred knots on a full-size submarine", "One hundred knots" in marcus and "full-size" in marcus and "Nobody has done this before us" in marcus, marcus[:300])
    check("B-095: it is its own dialogue, not ARIA's instruction", "Come out of super cruise" not in marcus)
    check("B-095: a banner marks the achievement", any("SUPER CRUISE" in x for x in J("return window.__notices")), J("return window.__notices"))
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
