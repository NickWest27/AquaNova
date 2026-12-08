#!/usr/bin/env python3
"""Inbox rows, the 8-frame zoom into a full message and back out.  python3 tools/mail_test.py"""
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
        page.evaluate("""(async()=>{const m=(await import('../game/systems/missionManager.js')).default; m.sendMessage({id:'t1',from:'UOA Operations',subject:'Sea Trials Order',missionId:'seaTrials',text:'Line one.\\n\\nLine two.'}); window.__aq.open('comms');})()""")
        page.wait_for_timeout(700)
        HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
        IDS = lambda: page.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        tap = lambda i: (page.mouse.click(*page.evaluate(HB, i)), page.wait_for_timeout(400))
        ev = lambda code: page.evaluate("(async()=>{const V=await import('./js/commsView.js');" + code + "})()")
        tap("tab.mal")
        check("inbox row for the message", "mail.t1" in IDS(), str(IDS()))
        L = ev("const L=V.letter('t1'); return {from:L.from, subj:L.subj, text:L.lines.join(' ')}")
        check("inbox row carries the message", "LINE TWO" in str(L), str(L))
        tap("mail.t1")
        check("tap opens the letter on the picture", ev("return V.ui.reading") == "t1" and "letter" in IDS(), str(IDS()))
        txt = ev("const L=V.letter('t1'); return JSON.stringify(L)")
        for want in ["U.O.A. - United Oceans Alliance", "Captain of the Aqua Nova", "Sea Trials Order", "Line two."]:
            check("message shows " + want, want.upper() in txt.upper(), txt[:300])
        check("no HTML window opens (no popups)", page.query_selector(".mail-win") is None)
        page.screenshot(path=os.path.join(ROOT, "tools", "shots", "mail_open.png"))
        tap("letter")
        check("a tap on the letter puts it away (owner, 2026-11-29)", ev("return V.ui.reading") is None)
        tap("mail.t1")
        check("no BACK or ACCEPT key on a letter (a tap closes it)", not any(i in IDS() for i in ("key.BACK", "key.ACCEPT", "key.DECLINE")), str(IDS()))
        tap("letter")
        check("message is marked read", page.evaluate("(async()=>{const g=(await import('./js/persist.js')).gameState; return g.getProperty('mission.inbox').find(m=>m.id==='t1').read})()"))
        check("message has a game date", page.evaluate("(async()=>{const g=(await import('./js/persist.js')).gameState; return g.getProperty('mission.inbox').find(m=>m.id==='t1').gameClock!=null})()"))
        check("no page errors", not errors, errors[:3])
        browser.close()
    server.shutdown()
    print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
main()
