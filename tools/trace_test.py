#!/usr/bin/env python3
"""B-009 and B-011: an AURA on a run shows a heading line; bearing lines fade with the contact's strength; the NAV page draws no bearing line or number.
python3 tools/trace_test.py   (screenshots: tools/shots/trace_*.png)"""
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
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const X=await import('./js/pxTrace.js');" + code + "})()")
        # helpers: brightness follows strength, then dies away
        check("a strong contact's line is brighter than a weak one's", js("return X.tone(X.fadeAlpha(0.9,0))!==X.tone(X.fadeAlpha(0.2,0))"))
        check("a lost contact's line dies away", js("const a0=X.fadeAlpha(0.8,0),a1=X.fadeAlpha(0.8,20),a2=X.fadeAlpha(0.8,70); return a0>a1 && a1>a2 && X.tone(a2)===null"))
        check("a strong contact's line lasts longer", js("return X.lingerS(0.9) > X.lingerS(0.2) + 30"))
        check("strength is read from the contact when it has one", js("return X.strengthOf({strength:0.7})===0.7 && X.strengthOf({heardBy:['a','b']}) > X.strengthOf({heardBy:['a']})"))
        # an AURA on a chase run (the sim is paused so it cannot reach its goal during the check)
        js("sim.pause(); return 1")
        js("""const s=sim.s; Object.assign(s,{docked:false,at:null,lat:40.2,lon:-72.0,depth:60,targetDepth:60,speed:2,throttle:0.1,sonar:true});
          const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll();
          s.auras=[{n:1,lat:s.lat+0.01,lon:s.lon+0.01,mode:'trail',trail:{kind:'ship',id:'zz',last:{lat:s.lat+0.01,lon:s.lon+0.5},seen:s.clock,said:false},target:null,busy:0,bat:90,heading:90,kt:20,moving:true,route:[]}]; sim.touch(); return 1""")
        r = js("const w=sim.s.auras[0]; return X.auraAim(w)")
        check("an AURA on a chase has a heading line east, 1.7 nm (5 minutes at 20 kt)", r and abs(r["brg"] - 90) < 1 and 1.6 < r["nm"] < 1.7, r)
        js("sim.s.auras[0].trail.last={lat:sim.s.auras[0].lat,lon:sim.s.auras[0].lon+0.01}; return 1")
        r = js("return X.auraAim(sim.s.auras[0])")
        check("the line stops at the goal when it is near", r and r["nm"] < 0.6, r)
        check("an AURA holding in formation has no line", js("const w=sim.s.auras[0]; w.mode='escort'; return X.auraAim(w)") is None)
        js("const w=sim.s.auras[0]; w.mode='trail'; w.trail.last={lat:w.lat,lon:w.lon+0.5}; return 1")
        # the three pages draw it without errors
        for name, st in (("sensors", "sensors"), ("aura", "aura"), ("nav", "nav")):
            pg.evaluate(f"window.__aq.open('{st}')"); pg.wait_for_timeout(900)
            pg.screenshot(path=os.path.join(ROOT, "tools", "shots", f"trace_{name}.png"))
        check("the pages draw with no errors", not errs, errs[:3])
        src = open(os.path.join(ROOT, "tablet", "js", "pxNav.js")).read()
        check("the NAV chart no longer prints a bearing number", "label(pad3(ln.brg)" not in src)
        check("only the AURA and Remora pages ask for bearing lines", "bearings: true" in open(os.path.join(ROOT, "tablet", "js", "pxAura.js")).read() and "bearings" not in open(os.path.join(ROOT, "tablet", "js", "pxMain.js")).read())
        b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
