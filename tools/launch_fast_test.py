#!/usr/bin/env python3
"""Too fast to launch an AURA (owner, 2026-12-01): the Launch buttons are greyed out, and a tap has Alex say why.   python3 tools/launch_fast_test.py"""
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
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const B=await import('./js/bayops.js'); sim.pause(); " + code + "})()")
        js("const s=sim.s; Object.assign(s,{docked:false, at:null, lat:40.6, lon:-70.4, depth:50, targetDepth:50, speed:12, throttle:12/14, auras:[]}); s.bay={op:null,doorDmg:0,tubes:{}}; sim.touch(); return 1")
        pg.evaluate("(async()=>{(await import('./js/notify.js')).hush.fn = () => false;})()")   # the communicator is aboard (a fresh game has nobody calling in until it is picked up)
        pg.evaluate("window.__aq.open('bay')"); pg.wait_for_timeout(700)
        HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return [ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]}"""
        tap = lambda i: (pg.mouse.click(*pg.evaluate(HB, i)), pg.wait_for_timeout(500))
        tap("port.card.1")   # port 1: AURA 1
        k = pg.evaluate("(async()=>{const V=await import('./js/bayView.js'); return V.commands().top[0]})()")
        check("too fast: the AURA Launch key says TOO FAST", k and k["l"] == "LAUNCH" and k["v"] == "TOO FAST", k)
        tap("key.LAUNCH")
        said = pg.evaluate("(async()=>{const n=await import('./js/notify.js'); return ['sensors','executiveOfficer'].flatMap(id=>n.takeHeld(id)||[]).join(' ')})()")   # held for Alex, or for ARIA passing it on if he has not been met
        check("a tap has Alex say why (too fast, 8 knots)", "too fast" in said and "8 knots" in said, said[-200:])
        check("nothing launched and the speed is unchanged", js("return Object.keys(B.bay().tubes).length") == 0 and js("return sim.s.throttle") > 0.8)
        check("no page errors", not errs, errs[:2]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
