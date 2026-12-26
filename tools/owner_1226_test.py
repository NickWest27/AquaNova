#!/usr/bin/env python3
"""Owner notes 2026-12-26 (B-123, B-124, B-129, B-130): bank B starts on; SYS names damage and anything off its normal position; Doyle reports them with teams and time; Comms opens after an emergency blow.  python3 tools/owner_1226_test.py"""
import importlib.util, os
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/"
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const E=await import('./js/engineering.js');const s=sim.s;" + code + "})()")
    pg.goto(base + "?open=1&intake=0"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    NEW = "s.eng=null; Object.assign(s,{docked:false,at:null,wpt:null,speed:0,throttle:0,depth:50,targetDepth:50,damage:0,hull:100,battery:100,oxygen:100}); const e=E.eng(); "
    r = js(NEW + "return {b:e.parts['scrub.b'], mode:e.scrubMode, off:E.offNormal(), hurt:E.damaged()}")
    check("B-123: a new game has both banks on, mode normal, nothing off or damaged", r["b"] and r["mode"] == "normal" and not r["off"] and not r["hurt"], r)
    r = js("s.eng={parts:{'scrub.b':false}}; const e=E.eng(); return e.parts['scrub.b']")
    check("B-123: an older save gets bank B switched on once", r is True, r)
    # the SYS page's own words, read from the canvas draw calls
    SYS = "const P=await import('./js/pxSys.js'); const words=[]; const g=new Proxy({},{get:(t,k)=>k==='canvas'?{width:320,height:240}:()=>({addColorStop(){}}),set:()=>true}); const scr=new Proxy({g,hd:false,tz:1,text:(t)=>words.push(String(t)),fit:(t)=>String(t)},{get:(t,k)=>k in t?t[k]:()=>0}); P.drawSys(scr); return words.join(' | ');"
    w = js(NEW + "e.health.propulsion=70; " + SYS)
    check("B-129: propulsion at 70% is named on SYS, not all nominal", "PROPULSION 70%" in w and "ALL SYSTEMS NOMINAL" not in w and "DAMAGED 70%" in w, w[:300])
    w = js(NEW + "E.setPart('hvac.fan', false); E.setPart('scrub.b', false); " + SYS)
    check("B-123: SYS names what is off its normal position (cabin fan, scrubber bank B)", "CABIN FAN OFF" in w and "SCRUBBER BANK B OFF" in w and "ALL SYSTEMS NOMINAL" not in w, w[:300])
    w = js(NEW + SYS)
    check("a healthy ship still reads ALL SYSTEMS NOMINAL", "ALL SYSTEMS NOMINAL" in w, w[:200])
    r = js(NEW + "e.health.propulsion=40; e.health.water=60; E.setPart('hvac.fan', false); E.repair('propulsion'); const C=await import('./js/chat.js'); return C.statusReport('engineering', {})")
    check("B-124: Doyle names the damage, what is off, the team and the time", all(x in r for x in ("Propulsion at 40 percent", "Water at 60 percent", "cabin fan off", "one team on Propulsion", "about", "1 free")), r)
    r = js(NEW + "const C=await import('./js/chat.js'); return C.statusReport('engineering', {})")
    check("B-124: all well: no damage, no teams", "No damaged systems." in r and "Repair teams" not in r, r)
    # B-130: blow to the surface, then Comms opens
    r = js(NEW + "const x=E.blow(); for(let i=0;i<200;i++) sim.step(1); return {x, d:s.depth, again:E.blow()}")
    check("B-130: the blow brings her up; a second one says she is already on the surface", r["x"]["ok"] and r["d"] < 1 and r["again"]["why"] == "surface", r)
    t = js("const C=await import('./js/stations/crew.js'); return C.runOrder('Emergency blow','engineering')")
    check("B-130: Doyle says she is on the surface, not that he cannot blow", "already on the surface" in str(t), t)
    pg.evaluate("window.__aq.open('comms')"); pg.wait_for_timeout(1500)
    check("B-130: Comms opens after the blow", pg.evaluate("!!document.querySelector('#station canvas.px-screen') && !document.querySelector('#station').hidden"))
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
