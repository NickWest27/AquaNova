#!/usr/bin/env python3
"""Timers live in the saved state, on the ship's clock (owner, 2026-12-17): a delayed message and the hint clock are stored with the entry; revert puts them back where they were, running (or absent if there was none);
logbook A -> B -> A keeps each one's own timers; an ejected wait does not move them.   python3 tools/timers_state_test.py"""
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
    other = copy.deepcopy(json.load(open(os.path.join(ROOT, "data", "logbooks", "FreePlay.json")))); other["id"] = "LB-Other-2"; other["name"] = "Other Two"; other.pop("campaignId", None)
    tmp = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False); json.dump(other, tmp); tmp.close()
    with sync_playwright() as p:
        b = smoke.launch(p); ctx = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        def board():
            pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
            if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        PRE = "const sim=(await import('./js/sim.js')).sim; const P=await import('./js/persist.js'); const M=(await import('../game/systems/missionManager.js')).default; const G=P.gameState; const C=await import('./js/campaigns.js'); "
        js = lambda code: pg.evaluate("(async()=>{" + PRE + code + "})()")
        pg.goto(base); board()
        js("M.delayScale = 1;")
        # STOPPED: an entry with no timer running
        js("P.addLogEntry('No timers', {type:'personal_log'});")
        js("M.sendMessage({id:'T-LATE', from:'UOA', subject:'Late', body:'x', delaySeconds:600}); G.updateProperty('progress.hintSince', {demo: Math.round(sim.s.clock) - 30});")
        c0 = js("return sim.s.clock")
        due = lambda: js("return M.dueIn((G.getProperty('mission.pending')||{})['T-LATE'])")
        d0 = due(); check("a delayed message is armed on the ship's clock (about 600 s left)", 590 <= d0 <= 600, d0)
        js("P.addLogEntry('Timer running', {type:'personal_log'});")   # the entry stores the running timers
        js("sim.s.clock += 400; M.tickPending();")
        check("advance 400 s: 200 s left, not delivered", 190 <= due() <= 200 and not js("return (G.getProperty('mission.inbox')||[]).some(m=>m.id==='T-LATE')"), due())
        # REVERT to the entry that had the timer running
        rev = lambda text: js("const lb=P.saveManager.getActiveLogbook(); const e=lb.entries.find(x=>x.logbook.content==='" + text + "'); P.saveManager.revertToEntry(e.logbook.entryId); P.restoreSim(); P.anchorAway(); M.restoreFromState(); M.rearm(); document.dispatchEvent(new CustomEvent('game-reverted'));")
        rev("Timer running"); d1 = due()
        check("REVERT to the entry made while it ran: the timer is back at about 600 s, running", 590 <= d1 <= 600, d1)
        js("sim.s.clock += 601; M.tickPending();")
        check("it runs on: after 601 s the message arrives", js("return (G.getProperty('mission.inbox')||[]).some(m=>m.id==='T-LATE')"))
        # REVERT to the entry made with no timer: nothing pending, nothing arrives later
        rev("No timers")
        check("REVERT to the entry with no timer: no timer, no message", js("return !(G.getProperty('mission.pending')||{})['T-LATE'] && !(G.getProperty('mission.inbox')||[]).some(m=>m.id==='T-LATE')"))
        js("sim.s.clock += 5000; M.tickPending();")
        check("and none arrives later", js("return !(G.getProperty('mission.inbox')||[]).some(m=>m.id==='T-LATE')"))
        # the hint clock is in the state too
        js("G.updateProperty('progress.hintSince', {demo: Math.round(sim.s.clock) - 30}); P.addLogEntry('Hint running', {type:'personal_log'}); G.updateProperty('progress.hintSince', {demo: 1});")
        rev("Hint running")
        check("the hint clock comes back with the entry", js("return (G.getProperty('progress.hintSince')||{}).demo") > 100)
        # A -> B -> A: each keeps its own timers
        js("M.sendMessage({id:'T-A', from:'UOA', subject:'A', body:'x', delaySeconds:900}); P.addLogEntry('A has a timer', {type:'personal_log'});")
        dA = js("return M.dueIn((G.getProperty('mission.pending')||{})['T-A'])")
        pg.evaluate("window.__aq.open('log')"); pg.wait_for_timeout(600)
        pg.locator("#station .tabs .btn", has_text="Logbooks").tap(); pg.wait_for_timeout(300)
        pg.set_input_files("#station input[type=file]", tmp.name); pg.wait_for_timeout(600)
        pg.locator("#station .lb-strip button", has_text="Add to the list").tap(); pg.wait_for_timeout(800)
        pg.locator("#station .lbook[data-state=loaded] button", has_text="Eject").tap(); pg.wait_for_timeout(200); pg.locator("#station .lb-strip button", has_text="Eject").tap(); pg.wait_for_timeout(300)
        dE = js("return M.dueIn((G.getProperty('mission.pending')||{})['T-A'])"); pg.wait_for_timeout(3000)
        check("EJECTED wait: the timer did not move", abs(js("return M.dueIn((G.getProperty('mission.pending')||{})['T-A'])") - dE) < 0.01, dE)
        pg.locator("#station .lbook", has_text="Other Two").locator("button", has_text="Load").tap(); pg.wait_for_timeout(2500); board(); pg.wait_for_timeout(800)
        check("logbook B has no timer of A's", js("return !(G.getProperty('mission.pending')||{})['T-A'] && P.saveManager.getActiveLogbook().name") == "Other Two")
        js("M.sendMessage({id:'T-B', from:'UOA', subject:'B', body:'x', delaySeconds:300}); P.addLogEntry('B has a timer', {type:'personal_log'});")
        pg.evaluate("window.__aq.open('log')"); pg.wait_for_timeout(600)
        pg.locator("#station .tabs .btn", has_text="Logbooks").tap(); pg.wait_for_timeout(300)
        pg.locator("#station .lbook[data-state=loaded] button", has_text="Eject").tap(); pg.wait_for_timeout(200); pg.locator("#station .lb-strip button", has_text="Eject").tap(); pg.wait_for_timeout(300)
        pg.locator("#station .lbook", has_text="Sea Trials").locator("button", has_text="Load").tap(); pg.wait_for_timeout(2500); board(); pg.wait_for_timeout(800)
        r = js("const pd=G.getProperty('mission.pending')||{}; return {a:pd['T-A']!=null, b:pd['T-B']!=null, left:M.dueIn(pd['T-A']), name:P.saveManager.getActiveLogbook().name}")
        check("back in A: its own timer is back (about its time left), B's is not", r["name"] == "Sea Trials" and r["a"] and not r["b"] and abs(r["left"] - dA) < 5, r)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); os.unlink(tmp.name); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
