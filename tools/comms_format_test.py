#!/usr/bin/env python3
"""B-025: every message on the COMMS page has one format with an IN or OUT badge; a finished mission offers DEBRIEF.
python3 tools/comms_format_test.py   (screenshot: tools/shots/comms_format.png)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        ev = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const V=await import('./js/commsView.js');const D=await import('./js/debrief.js');const {gameState}=await import('./js/persist.js');" + code + "})()")
        ev("const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); return 1")
        pg.evaluate("(async()=>{const mm=(await import('../game/systems/missionManager.js')).default; mm.sendMessage({id:'zz1',from:'UOA Operations',subject:'Incoming test message',text:'A short test message.'});})()"); pg.wait_for_timeout(300)
        ev("const T=await import('./js/transfer.js'); T.logSent('Outgoing test report', 'Position report.'); sim.touch(); return 1")
        pg.evaluate("window.__aq.open('comms')"); pg.wait_for_timeout(900)
        IDS = lambda: pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        CLICK = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._aw*0)/1;const h=cv.hitBoxes().find(b=>b.id===id); return h?[ox+(h.x+h.w/2)*s, r.top+(r.height-cv._ah*s)/2+(h.y+h.h/2)*s]:null}"""
        pg.mouse.click(*pg.evaluate(CLICK, "tab.mal")); pg.wait_for_timeout(600)
        msgs = ev("return V.messages().map(m=>({id:m.id, out:!!m.out, subject:m.subject}))")
        check("the list holds an incoming and an outgoing message", any(not m["out"] for m in msgs) and any(m["out"] for m in msgs), msgs)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "comms_format.png"))
        # DEBRIEF
        check("no DEBRIEF key while none is due", "key.DEBRIEF" not in IDS())
        ev("gameState.updateProperty('mission.debriefDue', [{id:'m-test', name:'Test Mission'}]); sim.touch(); return 1"); pg.wait_for_timeout(700)
        check("a completed mission puts a DEBRIEF key on the page", "key.DEBRIEF" in IDS(), IDS())
        r = ev("return D.sendDebrief(null, {link:false})"); check("no link: the debrief is not sent", r == {"ok": False, "why": "link"} or (r["ok"] is False and r["why"] == "link"), r)
        r = ev("return D.sendDebrief(null, {link:true})"); check("with a link it is sent", r["ok"] and r["id"] == "m-test", r)
        check("it goes into the outgoing messages", ev("return V.messages().some(m=>m.out && /Debrief/.test(m.subject))"))
        check("and it is no longer due", ev("return D.debriefsDue().length") == 0)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
