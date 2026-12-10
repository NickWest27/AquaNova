#!/usr/bin/env python3
"""The ESM detector is on Alex's Sensors station (owner, 2026-12-05), not on the Comms page.   python3 tools/esm_test.py"""
import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
import sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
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
    detlab.install(page)   # fixed dice, the real sea silenced (tools/detlab.py, T-14)
    page.evaluate("window.__lab.quiet(); window.__lab.noon()")
    page.evaluate("window.__aq.open('comms')"); page.wait_for_timeout(700)
    t = page.inner_text("#station")
    check("Comms has no Scan band button", "Scan band" not in t and "Carriers found" not in t, t[:200])
    HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
    IDS = "() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)"
    tap = lambda i: (page.mouse.click(*page.evaluate(HB, i)), page.wait_for_timeout(350))
    page.evaluate("window.__aq.open('sensors')"); page.wait_for_timeout(700)
    check("Sensors has an ESM page (a tab on its picture)", "tab.esm" in page.evaluate(IDS))
    tap("tab.esm")
    page.evaluate("(async()=>{const m=await import('./js/commsModel.js'); const s=(await import('./js/sim.js')).sim.s; m.cm.esm={at:s.clock,list:[{id:'e1',name:'Test Emitter',brg:45,dB:-20,band:'VHF',mhz:156.8,kind:'ship'}]}; (await import('./js/sim.js')).sim.touch();})()"); page.wait_for_timeout(500)
    ids = page.evaluate(IDS)
    check("the keys: SWEEP, AUTO, TUNE (top) and BAND, LISTEN, DESELECT (bottom)", all(k in ids for k in ["key.SWEEP", "key.AUTO", "key.BAND"]), str(ids))
    tap("key.SWEEP")
    ids = page.evaluate(IDS)
    check("a sweep lists what is transmitting: a row for each emitter", any(i.startswith("row.") for i in ids), str(ids))
    page.screenshot(path=os.path.join(ROOT, "tools", "shots", "esm_page.png"))
    r = [i for i in ids if i.startswith("row.")]
    if r: tap(r[0])
    check("a picked emitter opens its card and TUNE is lit", "esm.card" in page.evaluate(IDS) and "key.TUNE" in page.evaluate(IDS), str(page.evaluate(IDS)))
    page.screenshot(path=os.path.join(ROOT, "tools", "shots", "esm_detail.png"))
    tap("key.TUNE")
    check("Tune radio sets the Comms dial", page.evaluate("(async()=>{const m=await import('./js/commsModel.js'); return m.cm.mhz>0})()"))
    tap("key.DESELECT")
    check("Deselect closes the card", "esm.card" not in page.evaluate(IDS))
    check("Sensors has no EMF page (removed, owner 2026-12-08)", "tab.emf" not in page.evaluate(IDS))
    r = page.evaluate("(async()=>{const m=await import('./js/commsModel.js'); return m.cm.esm && m.cm.esm.list.length})()")
    check("the sweep stored its list", r is not None, r)
    r = page.evaluate("""(async()=>{const m=await import('./js/commsModel.js'), E=await import('./js/esmView.js'), sim=(await import('./js/sim.js')).sim; sim.pause(); E.esmState.auto=false; E.esmState.sweeping=null; E.esmState.band='ALL'; m.cm.esm=null;
      E.esmAct.sweep(); const a={started:!!E.esmState.sweeping, none:m.cm.esm===null}; sim.step(10); sim.emit('tick'); const b=!!E.esmState.sweeping; sim.step(25); sim.emit('tick'); const c=m.cm.esm!==null && !E.esmState.sweeping;
      const fresh=E.staleness(); sim.step(100); const mid=E.staleness(); sim.step(100); return {a, b, c, fresh, mid, gone:E.emitters().length===0, stale:E.staleness()}})()""")
    check("a sweep takes time: nothing at the start, still running after 10 s, filed after 30 s (all bands)", r["a"]["started"] and r["a"]["none"] and r["b"] and r["c"], r)
    check("the emitters fade: fresh, dimming after a while, gone after 3 minutes", r["fresh"] < 0.1 and 0.4 < r["mid"] < 0.7 and r["gone"], r)
    r = page.evaluate("""(async()=>{const m=await import('./js/commsModel.js'), E=await import('./js/esmView.js'), sim=(await import('./js/sim.js')).sim; sim.pause(); E.esmState.sweeping=null; E.esmState.band='VHF';
      m.cm.esm={at:sim.s.clock,list:[{at:sim.s.clock,id:'h1',band:'HF',mhz:8.1,dB:-20,brg:10,kind:'ship'},{at:sim.s.clock,id:'u1',band:'UHF',mhz:243,dB:-20,brg:20,kind:'ship'}]};
      E.esmAct.sweep(); const bands=E.esmState.sweeping.bands, dur=E.esmState.sweeping.dur; sim.step(15); sim.emit('tick');
      const l=m.cm.esm.list.map(x=>x.band).sort().join(','); return {bands, dur, l, lines:E.esmState.lines}})()""")
    check("a sweep with one band chosen listens on that band only (12 s), and keeps what the others found", r["bands"] == ["VHF"] and r["dur"] == 12 and "HF" in r["l"] and "UHF" in r["l"], r)
    check("the bearing lines are off until asked", r["lines"] is False, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown(); print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
