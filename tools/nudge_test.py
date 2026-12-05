#!/usr/bin/env python3
"""ARIA's countermeasure nudge: quiet, once per round, with a tap-to-answer order.   python3 tools/nudge_test.py"""
import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, d=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {d}")); (ok or fails.append(n))
server, site = smoke.start_server()
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
    page.tap("#board-btn"); page.wait_for_timeout(1200)
    if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
    js = """(async()=>{
      const {sim}=await import('./js/sim.js'), A=await import('./js/arms.js'), D=await import('./js/defense.js');
      sim.s.docked=false; const d=D.def(); d.npc=d.npc||[]; d.npc.push({id:'r:9',kind:'round',target:'ship',state:'run',at:sim.s.clock,A:{lat:sim.s.lat,lon:sim.s.lon},dyn:{lat:sim.s.lat+0.02,lon:sim.s.lon}});
      document.__nudge=0; sim.on&&0; window.__n=0; document.addEventListener('pin-pulse',()=>window.__n++);
      sim.touch(); return [A.incomingNow().length, D.readyDecoy()];})()"""
    r = page.evaluate(js); check("a round is incoming and a decoy is ready", r[0] == 1 and r[1], r)
    page.wait_for_timeout(2500)
    nudged = page.evaluate("(async()=>{const A=await import('./js/arms.js'); return A.incomingNow().every(x=>x.nudged)})()")
    check("the check ran once for the round", nudged)
    check("the communicator did not pop open", not page.is_visible("#comm-pop"))
    check("the pin pulsed", page.evaluate("window.__n") > 0)
    page.evaluate("(async()=>{const {sim}=await import('./js/sim.js'); sim.touch();})()")
    check("no page errors", not errs, errs)
    b.close()
server.shutdown(); print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
