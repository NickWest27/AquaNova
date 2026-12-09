#!/usr/bin/env python3
"""Launch bay cycle sounds (owner, 2026-11-27): hatches quick, the flood or pump takes most of the cycle.
Launch: hatchOpen, hatchClose, flood ... hatchOpen, (craft away) hatchClose. Recovery: hatchOpen, hatchClose, pump ... hatchOpen, hatchClose.
Uses the window.__sfxLog hook in audio.js.   python3 tools/bay_sound_test.py"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import smoke
from playwright.sync_api import sync_playwright
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else "")); ok or fails.append(n)
server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(base + "?intake=0"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
    pg.tap("#board-btn"); pg.wait_for_timeout(900)
    pg.evaluate("window.__aq.scene('launchbay')"); pg.wait_for_timeout(300)   # the bay's sounds are heard only in the bay
    r = pg.evaluate("""(async()=>{const sim=(await import('./js/sim.js')).sim, B=await import('./js/bayops.js'); const s=sim.s;
      Object.assign(s,{docked:false,speed:0,throttle:0,depth:50,targetDepth:50}); for(let i=0;i<3;i++){sim.step(1); sim.emit('tick');}
      const BAY=['hatchOpen','hatchClose','airlockFlood','airlockDrain','loop:bayFlood','loop:bayPump'], run=()=>{ const out=[]; for(let i=0;i<80;i++){ window.__sfxLog=[]; sim.step(1); sim.emit('tick'); const op=B.bay().op; for(const x of window.__sfxLog) if(BAY.includes(x)) out.push([x, op?Math.round(op.t):99]); } return out; };
      const L=B.launchRemora(); const a=run(); window.__sfxLog=[]; await new Promise(r=>setTimeout(r,3000)); const after=window.__sfxLog.slice();
      const R=B.recoverRemora(); const c=run(); return {L:L.ok, a, after, R:R.ok, c};})()""")
    seq = lambda xs: [x for x, _ in xs]
    sub = lambda a, keep: [w for w, _ in a if w in keep]; at = lambda a, w: next((t for x, t in a if x == w), None)   # the cues follow the bay computer's steps (bayops.opPlan, owner 2026-12-02)
    check("launch: inner hatch closes, the airlock floods, the outer hatch opens", r["L"] and sub(r["a"], ["hatchClose", "airlockFlood", "loop:bayFlood", "hatchOpen"]) == ["hatchClose", "airlockFlood", "loop:bayFlood", "hatchOpen"], r["a"])
    check("launch: the flood is the long part of the cycle", r["a"] and at(r["a"], "hatchOpen") - at(r["a"], "airlockFlood") >= 20, r["a"])
    check("launch: Remora's tether holds the outer doors open: no door-closing sound once she is away (owner, 2026-12-09)", "hatchClose" not in r["after"], r["after"])
    check("recovery: outer hatch closes, the airlock is pumped dry, the inner hatch opens", r["R"] and sub(r["c"], ["hatchClose", "airlockDrain", "loop:bayPump", "hatchOpen"]) == ["hatchClose", "airlockDrain", "loop:bayPump", "hatchOpen"] and at(r["c"], "hatchOpen") - at(r["c"], "airlockDrain") >= 20, r["c"])
    # heard only in their rooms (owner, 2026-11-27)
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(300)
    h = pg.evaluate("""(async()=>{const sim=(await import('./js/sim.js')).sim, B=await import('./js/bayops.js'); const res={};
      const hear=(fn)=>{ window.__sfxLog=[]; fn(); return window.__sfxLog.slice(); };
      res.bridgeContact=hear(()=>{ sim.s.clock+=10; sim.emit('sonar-contact',{id:'t'}); });
      res.bridgeHull=hear(()=>sim.emit('bump',{damage:5}));
      res.bridgeBay=hear(()=>{ B.launchRemora(); for(let i=0;i<70;i++){ sim.step(1); sim.emit('tick'); } });
      window.__aq.scene('launchbay'); res.bayContact=hear(()=>{ sim.s.clock+=10; sim.emit('sonar-contact',{id:'u'}); });
      res.bayHull=hear(()=>{ sim.s.clock+=40; sim.emit('bump',{damage:5}); });
      return res;})()""")
    check("a new sonar contact is heard on the bridge", "sonarContact" in h["bridgeContact"], h)
    check("... and not in the launch bay", "sonarContact" not in h["bayContact"], h)
    check("a hit on the hull is heard everywhere", "impact" in h["bridgeHull"] and "impact" in h["bayHull"], h)
    check("the launch bay's hatches and flooding are not heard on the bridge", not any(x in h["bridgeBay"] for x in ["hatchOpen", "hatchClose", "airlockFlood", "torpedoLaunch"]), h["bridgeBay"])
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print(f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
