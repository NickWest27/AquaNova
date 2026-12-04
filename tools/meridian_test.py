#!/usr/bin/env python3
"""The DSV Meridian is a moving contact (owner, 2026-12-04).  python3 tools/meridian_test.py"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
import smoke
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=await import('./js/traffic.js');const C=await import('./js/commsModel.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1000)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("await C.loadContacts(); sim.step(1); sim.step(1); return 1")
    r = js("const v=T.allVessels().find(x=>x.id==='dsv:meridian'); return v?{name:v.name, sub:v.sub, depth:v.depth, kt:v.kt, stance:v.stance, A:v.A, B:v.B}:null")
    check("the Meridian exists as a vessel, a friendly deep submarine", r and r["name"] == "DSV Meridian" and r["sub"] and r["depth"] >= 200 and r["stance"] == "friendly", r)
    r = js("const v=T.allVessels().find(x=>x.id==='dsv:meridian'); const a=T.posAt(v,sim.s.clock), b=T.posAt(v,sim.s.clock+3600); return {a,b}")
    d = ((r["a"]["lat"] - r["b"]["lat"]) ** 2 + ((r["a"]["lon"] - r["b"]["lon"]) * 0.76) ** 2) ** 0.5 * 60
    check("she moves along her survey line (a few miles an hour)", 1 < d < 9, d)
    r = js("sim.s.clock+=1800; for(let i=0;i<8;i++) sim.step(1); const c=C.cm.contacts.find(x=>x.id==='dsv-meridian'); const v=T.allVessels().find(x=>x.id==='dsv:meridian'); const p=T.posAt(v,sim.s.clock); return {c:[c.lat,c.lon], p:[p.lat,p.lon]}")
    check("her comms contact follows her", abs(r["c"][0] - r["p"][0]) < 0.01 and abs(r["c"][1] - r["p"][1]) < 0.01, r)
    r = js("const c=C.cm.contacts.find(x=>x.id==='dsv-meridian'); const v=T.allVessels().find(x=>x.id==='dsv:meridian'); const p=T.posAt(v,sim.s.clock); Object.assign(sim.s,{lat:p.lat+0.1,lon:p.lon,depth:300,docked:false,at:null}); C.tune('LPI',12.5); return C.hail()")
    check("hailed on LPI where she is now, she answers", r["ok"], r)
    check("no page errors", not errs, errs[:2])
    b.close()
server.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
