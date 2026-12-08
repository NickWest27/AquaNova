#!/usr/bin/env python3
"""The bridge desk's TAC pads match the TAC page: LAUNCH (hold), DCY, DESTRUCT and RNG - / +; no Deselect.  python3 tools/tac_desk_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        browser = smoke.launch(p)
        page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        page.evaluate("""(async()=>{const s=(await import('./js/sim.js')).sim.s; const c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:40,targetDepth:40,auras:[]}); return 1})()""")
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(600)
        page.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='TAC' && b.offsetParent)?.click()"); page.wait_for_timeout(500)
        labels = page.evaluate("[...document.querySelectorAll('.bbtn')].filter(b=>b.offsetParent && !b.classList.contains('blank')).map(b=>b.textContent.trim())")
        check("desk TAC pads: LAUNCH, DCY, DESTRUCT and the range keys", all(x in labels for x in ["LAUNCH", "DCY", "DESTRUCT", "RNG -", "RNG +"]), str(labels))
        check("no Deselect on the TAC desk", "Deselect" not in labels and "DESELECT" not in labels, str(labels))
        check("no old Destruct round or DCY 1 / DCY 2 pads", "Destruct round" not in labels and "DCY 1" not in labels and "DCY 2" not in labels, str(labels))
        check("LAUNCH is dark with nothing picked", page.evaluate("[...document.querySelectorAll('.bbtn')].find(b=>b.textContent.trim()==='LAUNCH').disabled") is True)
        check("no page errors", not errors, errors[:3])
        browser.close()
    server.shutdown()
    print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
main()
