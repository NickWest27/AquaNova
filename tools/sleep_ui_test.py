#!/usr/bin/env python3
"""B-004 and B-008: Sleep offers "Until arrival" (as time warp does); the briefing after a sleep or a time warp is ARIA on the communicator
(first person, no popup).  python3 tools/sleep_ui_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const N=await import('./js/notify.js');" + code + "})()")
        def setup():
            js("""const s=sim.s, p=s.pois.find(q=>q.name==='Canyon Head'); Object.assign(s,{docked:false,at:null,lat:p.lat-0.3,lon:p.lon,heading:0,speed:8,throttle:8/sim.maxKt(),depth:60,targetDepth:60,hull:100,battery:100,oxygen:100}); sim.setWpt(p); N.clearHeld(); return 1""")
        def sleep_dialog():
            pg.evaluate("window.__aq.scene('quarters')"); pg.wait_for_timeout(800)
            pg.locator('button.hs[aria-label="SLEEP"]').dispatch_event("click"); pg.wait_for_timeout(500)
        setup(); sleep_dialog()
        labels = pg.locator(".modal .sl-row .btn").all_inner_texts()
        check("Sleep offers Until arrival with a course set", any(t.lower().startswith("until arrival") for t in labels), labels)
        pg.locator(".modal .sl-mode .btn", has_text="Time warp").click(); pg.wait_for_timeout(200)
        check("Time warp still offers it", any(t.lower().startswith("until arrival") for t in pg.locator(".modal .sl-row .btn").all_inner_texts()))
        pg.locator(".modal .btn", has_text="Cancel").click(); pg.wait_for_timeout(300)
        js("sim.cancelCourse(); sim.s.fixes=[]; sim.s.wpt=null; sim.s.speed=0; sim.s.throttle=0; return 1"); sleep_dialog()
        check("with no course there is no Until arrival", not any(t.lower().startswith("until arrival") for t in pg.locator(".modal .sl-row .btn").all_inner_texts()))
        pg.locator(".modal .btn", has_text="Cancel").click(); pg.wait_for_timeout(300)
        # time warp until arrival: the briefing comes on the communicator
        setup(); sleep_dialog(); pg.locator(".modal .sl-mode .btn", has_text="Time warp").click(); pg.locator(".modal .sl-row .btn", has_text="Until arrival").click(); pg.wait_for_timeout(1500)
        check("no popup after the warp", pg.locator(".modal").count() == 0 or not pg.locator(".modal").first.is_visible())
        lines = js("return N.takeHeld('executiveOfficer')")
        check("ARIA has a line waiting on the communicator (or it is open now)", len(lines) > 0 or js("return N.transcript('executiveOfficer').length") > 0, lines)
        text = " ".join(lines) or " ".join(t.get("text", str(t)) if isinstance(t, dict) else str(t) for t in js("return N.transcript('executiveOfficer')"))
        check("it is a situation report", "Canyon Head" in text and "Status:" in text, text[:200])
        check("ARIA speaks in the first person: she never names herself", "ARIA" not in text and "she " not in text.lower().replace("the ship", ""), text[:300])
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
