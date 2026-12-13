#!/usr/bin/env python3
"""B-049: everything the player reads is game time, the calendar date and time ("16 AUG 06:00"), never elapsed "Day N".   python3 tools/clock_text_test.py"""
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
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
        js = lambda code: pg.evaluate("(async()=>{const T=await import('./js/sim.js');" + code + "})()")
        r = js("const e=T.timeBase.epoch; return {a:T.clockText(6*3600), b:T.clockText(3*86400+14*3600+20*60), y:T.clockText(6*3600,{year:true}), hm:T.clockHM(3*86400+14*3600+20*60), e:new Date(e).toISOString()}")
        import re
        check("the clock reads as a calendar date and time", re.fullmatch(r"\d\d [A-Z]{3} \d\d:\d\d", r["a"]) and re.fullmatch(r"\d\d [A-Z]{3} \d\d:\d\d", r["b"]), r)
        check("three days and 8 h 20 min later it is three calendar days on", r["b"].endswith("14:20") and int(r["b"][:2]) == int(r["a"][:2]) + 3, r)
        check("the year can be added where there is room", re.fullmatch(r"\d\d [A-Z]{3} \d{4} \d\d:\d\d", r["y"]), r)
        check("the time of day alone is HH:MM", r["hm"] == "14:20", r)
        check("nothing says Day N", "Day" not in r["a"] + r["b"] + r["y"], r)
        # the places that print it: a mission offer's times and the away briefing
        txt = js("const A=await import('./js/away.js'); const rep={away:{skip:true,nm:5,from:{name:'A'},log:[{c:7*3600,t:'Something happened.'}],stop:{kind:'arrived',name:'B',c:8*3600},maxH:8},now:{name:'B',battery:90,oxygen:90,hull:100,moving:false},elapsedS:7200}; return A.briefing(rep).lines.join(' ')")
        check("the away briefing times are game dates and times", re.search(r"\d\d [A-Z]{3} \d\d:\d\d: ", txt) and "Day" not in txt, txt)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
