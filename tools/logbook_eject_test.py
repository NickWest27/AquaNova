#!/usr/bin/env python3
"""LOGBOOKS tab of the Log station (owner, 2026-12-17): Eject keeps the ship (last known good state) and unmounts the logbook; while nothing is loaded the Captain cannot leave the tab;
loading the SAME logbook carries on as if nothing happened; loading ANOTHER one starts at its latest entry; Sea Trials and Free Play have no Remove, an imported one does.   python3 tools/logbook_eject_test.py"""
import json, os, sys, copy, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
def main():
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0&resume=1"
    other = copy.deepcopy(json.load(open(os.path.join(ROOT, "data", "logbooks", "FreePlay.json")))); other["id"] = "LB-Other-1"; other["name"] = "Other Logbook"; other.pop("campaignId", None)
    other["entries"][0]["logbook"]["content"] = "OTHERLOGBOOKTEXT"
    other["entries"][0]["gameSnapshot"]["progress"]["gameClock"] = 123456
    tmp = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False); json.dump(other, tmp); tmp.close()
    with sync_playwright() as p:
        b = smoke.launch(p); ctx = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        def board():
            pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
            if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const P=await import('./js/persist.js'); " + code + "})()")
        pg.goto(base); board()
        js("const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); P.addLogEntry('Saved entry', {type:'personal_log'}); sim.s.depth=61; sim.s.targetDepth=61;")
        pg.evaluate("window.__aq.open('log')"); pg.wait_for_timeout(1000)
        pg.locator("#station .tabs .btn", has_text="Logbooks").tap(); pg.wait_for_timeout(300)
        cards = pg.evaluate("[...document.querySelectorAll('#station .lbook')].map(c=>c.innerText)")
        check("FRESH INSTALL: Sea Trials (loaded) and Free Play (never loaded, no Remove) are both listed", len(cards) >= 2 and "LOADED" in cards[0] and "Sea Trials" in cards[0] and any("Free Play" in c and "NEVER LOADED" in c.upper() and "EJECTED" in c.upper() for c in cards), [c[:50] for c in cards])
        rm = lambda name: pg.locator("#station .lbook", has_text=name).locator("button", has_text="Remove").count()
        check("REMOVE: Sea Trials and Free Play have no Remove button", rm("Sea Trials") == 0 and rm("Free Play") == 0)
        # import another logbook through the tab
        pg.set_input_files("#station input[type=file]", tmp.name); pg.wait_for_timeout(700)
        pg.locator("#station .lb-strip button", has_text="Add to the list").tap(); pg.wait_for_timeout(900)
        check("IMPORT: the file is on the list and not loaded", pg.locator("#station .lbook", has_text="Other Logbook").count() == 1 and js("return P.saveManager.getActiveLogbook().name") == "Sea Trials")
        check("REMOVE: an imported logbook has Remove, the loaded one does not", rm("Other Logbook") == 1 and pg.locator("#station .lbook[data-state=loaded]").locator("button", has_text="Remove").count() == 0)
        # EJECT: a toast-style strip asks, Cancel changes nothing
        pg.locator("#station .lbook[data-state=loaded]").locator("button", has_text="Eject").tap(); pg.wait_for_timeout(300)
        strip = pg.evaluate("(document.querySelector('#station .lb-strip')||{}).innerText||''")
        check("EJECT asks with a short strip", "make a logbook entry to save your progress. all unsaved progress will be lost." in strip.lower(), strip)
        pg.locator("#station .lb-strip button", has_text="Cancel").tap(); pg.wait_for_timeout(200)
        check("CANCEL: still loaded", js("return P.isEjected()") is False)
        pg.evaluate("window.__marker = 'same page'")
        pg.locator("#station .lbook[data-state=loaded]").locator("button", has_text="Eject").tap(); pg.wait_for_timeout(200)
        pg.locator("#station .lb-strip button", has_text="Eject").tap(); pg.wait_for_timeout(500)
        cp = js("const lb=P.saveManager.getActiveLogbook(); return {ej:P.isEjected(), kept:P.ejectedState().snapshot.navigation.depth, id:P.ejectedState().id==lb.id, at:lb.checkpoint?lb.checkpoint.timestamp:null}")
        check("EJECT: the ship is kept as it is (last known good state)", cp["ej"] and abs(cp["kept"] - 61) <= 6 and cp["id"], cp)
        pos = js("return {lat:sim.s.lat, lon:sim.s.lon, clock:sim.s.clock, g:P.gameState.getProperty('progress.gameClock')}")
        pg.wait_for_timeout(2500)
        pos2 = js("return {lat:sim.s.lat, lon:sim.s.lon, clock:sim.s.clock}")
        check("PAUSE: while ejected the clock and the ship's position stand still", pos["clock"] == pos2["clock"] and pos["lat"] == pos2["lat"] and pos["lon"] == pos2["lon"], [pos, pos2])
        js("P.checkpoint(); window.dispatchEvent(new Event('pagehide'));")
        check("EJECT: nothing is written into the logbook after it (exit saves are off)", js("const lb=P.saveManager.getActiveLogbook(); return (lb.checkpoint?lb.checkpoint.timestamp:null)") == cp["at"], cp)
        check("EJECT: every card says EJECTED, Load buttons show", pg.locator("#station .lbook[data-state=loaded]").count() == 0 and pg.locator("#station .lbook[data-state=ejected] button", has_text="Load").count() >= 3)
        # LOCK
        pg.locator("#station .tabs .btn", has_text="Entries").tap(force=True); pg.wait_for_timeout(200)
        check("LOCK: the Entries tab stays shut and one line says why", "load a logbook" in pg.evaluate("document.querySelector('#station .lb-note').innerText").lower() and pg.evaluate("document.querySelector('#station .tabs .on').innerText").lower() == "logbooks")
        pg.evaluate("window.__aq.open('helm')"); pg.wait_for_timeout(300)
        pg.locator("#station .st-back").tap(); pg.wait_for_timeout(300)
        check("LOCK: the Back button and other stations do nothing while ejected", pg.evaluate("!document.querySelector('#station').hidden && !!document.querySelector('#station .log-st')"))
        # RELOAD while ejected: back on the Logbooks tab with the same ship
        pg.reload(); board(); pg.wait_for_timeout(800)
        st = pg.evaluate("({open: !document.querySelector('#station').hidden, tab: (document.querySelector('#station .tabs .on')||{}).innerText})")
        check("RELOAD while ejected: opens on the Logbooks tab", st["open"] and st["tab"].lower() == "logbooks", st)
        check("RELOAD while ejected: the ship is as it was, no entries lost", abs(js("return Math.round(sim.s.depth)") - cp["kept"]) <= 8 and js("return P.saveManager.getActiveLogbook().entries.length") == 2)
        pg.evaluate("window.__marker = 'same page'")
        # LOAD the SAME logbook: carries on
        clk0 = js("return sim.s.clock")
        pg.locator("#station .lbook", has_text="Sea Trials").locator("button", has_text="Load").tap(); pg.wait_for_timeout(600)
        r = js("return {ej:P.isEjected(), depth:Math.round(sim.s.depth), n:P.saveManager.getActiveLogbook().entries.length, name:P.saveManager.getActiveLogbook().name, clock:sim.s.clock}")
        check("SAME: loading the ejected logbook carries on (state kept, no reload, no restore)", not r["ej"] and abs(r["depth"] - cp["kept"]) <= 10 and r["n"] == 2 and pg.evaluate("window.__marker") == "same page", r)
        check("PAUSE: after Load of the same logbook time runs again, with no jump", 0 <= r["clock"] - clk0 < 60, [r, clk0])
        check("SAME: the tabs are open again", pg.evaluate("document.querySelector('#station .tabs .off')") is None)
        # EJECT again, load ANOTHER: its latest entry
        pg.locator("#station .tabs .btn", has_text="Logbooks").tap(); pg.wait_for_timeout(200)
        pg.locator("#station .lbook[data-state=loaded]").locator("button", has_text="Eject").tap(); pg.wait_for_timeout(200); pg.locator("#station .lb-strip button", has_text="Eject").tap(); pg.wait_for_timeout(300)
        pg.locator("#station .lbook", has_text="Other Logbook").locator("button", has_text="Load").tap()
        pg.wait_for_timeout(2500); board(); pg.wait_for_timeout(800)
        r = js("return {ej:P.isEjected(), name:P.saveManager.getActiveLogbook().name, clock:P.gameState.getProperty('progress.gameClock')}")
        check("OTHER: the other logbook is loaded at its latest entry and nothing is ejected", not r["ej"] and r["name"] == "Other Logbook" and r["clock"] == 123456, r)
        old = js("const b=P.saveManager.bookshelf.find(x=>x.name==='Sea Trials'); return {at:b.checkpoint?b.checkpoint.timestamp:null, n:b.entries.length}")
        check("OTHER: the ejected logbook's unsaved ship was not written into it", old["at"] == cp["at"] and old["n"] == 2, old)
        # REMOVE the imported one (it is loaded now: eject first), with its held confirmation
        pg.evaluate("window.__aq.open('log')"); pg.wait_for_timeout(500)
        pg.locator("#station .tabs .btn", has_text="Logbooks").tap(); pg.wait_for_timeout(200)
        check("REMOVE: a loaded logbook offers no Remove", pg.locator("#station .lbook", has_text="Other Logbook").locator("button", has_text="Remove").count() == 0)
        pg.locator("#station .lbook", has_text="Other Logbook").locator("button", has_text="Eject").tap(); pg.wait_for_timeout(200); pg.locator("#station .lb-strip button", has_text="Eject").tap(); pg.wait_for_timeout(300)
        pg.locator("#station .lbook", has_text="Other Logbook").locator("button", has_text="Remove").tap(); pg.wait_for_timeout(200)
        pg.locator("#station .lb-strip button", has_text="Remove").tap(); pg.wait_for_timeout(600)
        check("REMOVE: an ejected imported logbook can be removed, the ship waits for another", js("return P.saveManager.bookshelf.some(b=>b.id==='LB-Other-1')") is False and js("return P.isEjected()") is True)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); os.unlink(tmp.name); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
