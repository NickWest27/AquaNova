#!/usr/bin/env python3
"""Step 5 of the logbook campaigns: tablet/js/campaigns.js. Loading another logbook gives it its own state (money and standings from its start block, crew met, flags reset,
its own name: the sign-in is per logbook); only the player's settings follow. Going back finds the first game exactly as it was left.   python3 tools/campaign_load_test.py"""
import copy, importlib.util, json, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
B = json.load(open(os.path.join(R, "data", "logbooks", "FreePlay.json")))
B.update({"id": "LB-LoadB-1", "name": "Load test B", "campaignId": "load-b"}); B["start"]["money"] = 77777; B["start"]["standings"] = {"oera": 44}; B["start"]["offers"] = "off"
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?play=1"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    def ready():
        pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    JS = lambda code: pg.evaluate("(async()=>{const G=(await import('./js/persist.js')).gameState; const E=await import('./js/economy.js'); const Rp=await import('./js/reputation.js'); const C=await import('./js/campaigns.js'); const P=await import('./js/persist.js'); const Pl=await import('./js/player.js');" + code + "})()")
    def go(call):   # a call that ends in a page reload
        with pg.expect_navigation(timeout=40000):
            pg.evaluate("(async()=>{const C=await import('./js/campaigns.js'); " + call + "})()")
        ready()
    pg.goto(url); ready()
    # the first game: Sea Trials, with a name, money and a flag of its own
    JS("Pl.setPlayer('Zed','Quark'); E.startEconomy({funds: 31337}); G.updateProperty('progress.testmark', true); G.updateProperty('settings.timeScale', 5); return 1")
    pg.evaluate("window.__file = null")
    prev = pg.evaluate("""async (lb) => { const C = await import('./js/campaigns.js'); return await C.previewFile(new File([JSON.stringify(lb)], 'b.json')); }""", B)
    check("the preview of the second campaign shows what it is", prev["ok"] and prev["summary"]["name"] == "Load test B" and prev["summary"]["hasStart"], prev)
    check("the preview changed nothing", JS("return C.shelf().length") == 2)   # Sea Trials and Free Play
    imp = pg.evaluate("""async (lb) => { const C = await import('./js/campaigns.js'); return await C.importFile(new File([JSON.stringify(lb)], 'b.json')); }""", B)
    check("an import puts it on the shelf without playing it", imp["id"] == "LB-LoadB-1" and JS("return C.shelf().map(r=>[r.id,r.active])") == [["LB-SeaTrials-740816", True], ["LB-FreePlay-740816", False], ["LB-LoadB-1", False]])
    bad = pg.evaluate("""async () => { const C = await import('./js/campaigns.js'); try { await C.importFile(new File(['{"name":""}'], 'x.json')); return 'accepted'; } catch (e) { return e.message; } }""")
    check("a bad file is refused with a plain sentence", "no name" in bad, bad)
    # play B
    go("await C.play('LB-LoadB-1')")
    check("the second logbook is now the one being played", JS("return C.shelf().filter(r=>r.active).map(r=>r.id)") == ["LB-LoadB-1"])
    r = JS("return {funds:E.funds(), oera:Rp.rep('oera'), pirates:Rp.rep('pirates'), mark:G.getProperty('progress.testmark'), name:(Pl.getPlayer()||{}).surname, ts:G.getProperty('settings.timeScale')}")
    check("its own money and standings from its start block", r["funds"] == 77777 and r["oera"] == 44 and r["pirates"] == -20, r)
    check("the first game's flag is not here (campaign flags are reset)", r["mark"] in (None, False), r)
    check("the name is not copied across logbooks (this one signs in for itself)", r["name"] != "Quark", r)
    check("the player's settings followed (time scale 5)", r["ts"] == 5, r)
    check("crew are met in this campaign", JS("const c=Object.keys(G.getProperty('contacts.crew')).filter(i=>i!=='captain'); return c.every(i=>G.getProperty('progress.met.'+i))") is True)
    row = JS("return C.shelf().find(r=>r.id==='LB-SeaTrials-740816')")
    check("the first game is kept on the shelf with its captain and progress", row["captain"] == "Zed Quark" and row["hasProgress"] and not row["active"], row)
    JS("G.updateProperty('progress.bmark', true); E.startEconomy({funds: 5555}); return 1")
    # back to A
    go("await C.play('LB-SeaTrials-740816')")
    r = JS("return {funds:E.funds(), mark:G.getProperty('progress.testmark'), bmark:G.getProperty('progress.bmark'), name:(Pl.getPlayer()||{}).surname}")
    check("going back: the first game is exactly as it was left (name, money, flag)", r["name"] == "Quark" and r["funds"] == 31337 and r["mark"] is True and r["bmark"] in (None, False), r)
    # and B again, with its own progress
    go("await C.play('LB-LoadB-1')")
    r = JS("return {funds:E.funds(), bmark:G.getProperty('progress.bmark')}")
    check("the second game comes back with its own progress", r["funds"] == 5555 and r["bmark"] is True, r)
    # start over
    go("await C.startOver('LB-LoadB-1')")
    r = JS("return {funds:E.funds(), bmark:G.getProperty('progress.bmark'), oera:Rp.rep('oera')}")
    check("start over goes back to its beginning (start block applied again)", r["funds"] == 77777 and r["bmark"] in (None, False) and r["oera"] == 44, r)
    rm = pg.evaluate("""async () => { const C = await import('./js/campaigns.js'); try { await C.remove('LB-LoadB-1'); return 'removed'; } catch (e) { return e.message; } }""")
    check("the logbook being played cannot be removed", "cannot be removed" in rm, rm)
    nope = pg.evaluate("""async () => { const C = await import('./js/campaigns.js'); try { await C.play('nope'); return 'played'; } catch (e) { return e.message; } }""")
    check("an unknown logbook gives a plain sentence", "not on the shelf" in nope, nope)
    go("await C.play('LB-SeaTrials-740816')")
    check("a logbook that is not being played can be removed", pg.evaluate("""async () => { const C = await import('./js/campaigns.js'); await C.remove('LB-LoadB-1'); return C.shelf().map(r=>r.id); }""") == ["LB-SeaTrials-740816", "LB-FreePlay-740816"])
    check("no page errors", not errs, errs)
    b.close()
    # the sign-in is per logbook: with the form on (intake=1) a loaded logbook asks for its own name, in place-neutral words, and keeps it
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url + "&intake=1"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
    pg.evaluate("""async (lb) => { const C = await import('./js/campaigns.js'); await C.importFile(new File([JSON.stringify(lb)], 'b.json')); }""", B)
    with pg.expect_navigation(timeout=40000):
        pg.evaluate("(async()=>{const C=await import('./js/campaigns.js'); await C.play('LB-LoadB-1')})()")
    pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    t = pg.inner_text("#modal-root").lower() if pg.locator("#modal-root .signin").count() else ""
    check("a loaded logbook with no name shows its own sign-in, with no Launch Bay or quarters in it", "personnel sign-in" in t and "launch bay" not in t and "quarters" not in t, t[:200])
    check("no page errors (sign-in)", not errs, errs); b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
