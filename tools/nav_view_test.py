#!/usr/bin/env python3
"""Bridge NAV view toggles (owner, 2026-11-30): CTR / AHD (ship in the middle, or drawn back so more chart shows ahead; the ship does not
move) and N UP / HDG / TRK (north up, heading up, track up).   python3 tools/nav_view_test.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("nav_view_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const s=sim.s;" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("Object.assign(s,{lat:40.25,lon:-70.9,docked:false,at:null,wpt:null,fixes:[],depth:40,targetDepth:40,heading:90,targetHeading:90,throttle:0,speed:0}); return 1")
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(600)
    tap = lambda t: pg.locator(f'.bbtn:visible:text-is("{t}")').first.dispatch_event("click")
    check("the right desk has CTR and N UP next to PAN and SHW", all(pg.locator(f'.bbtn:visible:text-is("{t}")').count() for t in ["PAN", "SHW", "CTR", "N UP"]))
    lat0 = js("return [s.lat, s.lon]")
    tap("CTR"); pg.wait_for_timeout(300)
    r = pg.evaluate("(()=>{const n=window.__aq.console().nds; return n.map(x=>x.ahead)})()")
    check("CTR becomes AHD: every NAV display looks ahead", pg.locator('.bbtn:visible:text-is("AHD")').count() == 1 and all(r), r)
    check("the ship itself has not moved", js("return [s.lat, s.lon]") == lat0)
    tap("N UP"); pg.wait_for_timeout(200); u1 = pg.evaluate("window.__aq.console().nds[0].getUp()")
    tap("HDG"); pg.wait_for_timeout(200); u2 = pg.evaluate("window.__aq.console().nds[0].getUp()")
    tap("TRK"); pg.wait_for_timeout(200); u3 = pg.evaluate("window.__aq.console().nds[0].getUp()")
    check("N UP -> HDG -> TRK -> N UP", (u1, u2, u3) == ("hdg", "trk", "north"), (u1, u2, u3))
    tap("AHD"); pg.wait_for_timeout(200)
    check("AHD back to CTR", pg.locator('.bbtn:visible:text-is("CTR")').count() == 1)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
