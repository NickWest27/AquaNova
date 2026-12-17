#!/usr/bin/env python3
"""The Log station's Entries tab as it works today (kept as it is; the LOGBOOKS tab is added beside it): it shows the loaded logbook's entries only; + New entry writes one; Revert here restores the game to an entry
and removes the later ones; Restart from the beginning is on M.LOG-0001; Export and Import live on the Logbooks tab (logbook_eject_test).   python3 tools/log_entries_test.py"""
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
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    other = json.load(open(os.path.join(ROOT, "data", "logbooks", "FreePlay.json"))); other = copy.deepcopy(other); other["id"] = "LB-Other-1"; other["name"] = "Other Logbook"
    other["entries"][0]["logbook"]["content"] = "OTHERLOGBOOKTEXT only in the other file"
    tmp = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False); json.dump(other, tmp); tmp.close()
    with sync_playwright() as p:
        b = smoke.launch(p); ctx = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True, accept_downloads=True); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const P=await import('./js/persist.js'); " + code + "})()")
        js("const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); sim.s.depth=77; sim.s.targetDepth=77; P.addLogEntry('First extra entry', {type:'personal_log'}); sim.s.depth=140; sim.s.targetDepth=140; P.addLogEntry('Second extra entry', {type:'personal_log'}); return 1")
        pg.evaluate("window.__aq.open('log')"); pg.wait_for_timeout(1000)
        tabs = pg.evaluate("[...document.querySelectorAll('#station .tabs .btn')].map(b=>b.textContent)")
        check("the tabs are Entries, Standings, Accounts, Logbooks", tabs[:4] == ["Entries", "Standings", "Accounts", "Logbooks"], tabs)
        cards = pg.evaluate("[...document.querySelectorAll('#station .entry')].map(c=>c.innerText)")
        check("VIEW: the loaded logbook's entries are listed, newest first, with M.LOG-0001 last", len(cards) >= 3 and "Second extra entry" in cards[0] and "M.LOG-0001" in cards[-1], [c[:60] for c in cards])
        check("VIEW: the logbook's name is shown", pg.evaluate("document.querySelector('#station .log-st .row .lbl').textContent") == js("return P.saveManager.getActiveLogbook().name"))
        check("the first entry offers Restart from the beginning, the others Revert", "restart from the beginning" in cards[-1].lower() and "revert" in cards[0].lower() and "revert here" not in cards[0].lower() and "revert" in cards[1].lower(), [c[-40:] for c in cards])
        # WRITE
        pg.locator("#station .row .btn", has_text="New entry").tap(); pg.wait_for_timeout(300)
        pg.fill(".modal textarea", "Written from the tab"); pg.tap('.modal button:text-is("Save")'); pg.wait_for_timeout(600)
        check("WRITE: + New entry adds an entry to the logbook and the list", "Written from the tab" in pg.evaluate("document.querySelector('#station .log-list').innerText") and js("return P.saveManager.getActiveLogbook().entries.some(e=>(e.logbook.content||'').includes('Written from the tab'))"))
        # REVERT
        d0 = js("return Math.round(sim.s.depth)")
        pg.locator("#station .entry", has_text="First extra entry").locator("button", has_text="Revert").tap(); pg.wait_for_timeout(300); pg.tap('.modal button:text-is("Revert")'); pg.wait_for_timeout(900)
        txt = js("return P.saveManager.getActiveLogbook().entries.map(e=>e.logbook.content||'').join('|')")
        check("REVERT: the game returns to that entry and the later ones are removed", "First extra entry" in txt and "Second extra entry" not in txt and "Written from the tab" not in txt and js("return Math.round(sim.s.depth)") == 77, (d0, txt[-120:]))
        # Export and Import moved to the Logbooks tab
        row = pg.evaluate("[...document.querySelectorAll('#station .row .btn')].map(b=>b.textContent)")
        check("the Entries tab has no Export or Import button (they are on the Logbooks tab)", not any(t in ("Export", "Import") for t in row), row)
        check("each entry says who wrote it (the Captain's own entries: Captain)", "written by captain" in pg.evaluate("document.querySelector('#station .log-list').innerText").lower())
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); os.unlink(tmp.name); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
