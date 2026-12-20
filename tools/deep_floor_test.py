#!/usr/bin/env python3
"""B-096: no sheer cliff on the floor at 39 33.2N 71 04.4W (CRM no-data deep ocean was read as land). Profile through the point has no step bigger than the real slope, nothing shallow in deep water.  python3 tools/deep_floor_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    browser = smoke.launch(p); page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); page.wait_for_timeout(1500)
    r = page.evaluate("""async () => { const sf=(await import('./js/seafloor.js')).seafloor; sf.loadTiles(sf.tilesNear(39.5533,-71.0733,15)); await new Promise(r=>setTimeout(r,6000));
      const out={point:sf.depthAt(39.5533,-71.0733), grid:sf.gridDepth(39.5533,-71.0733), dem:sf.demCount()};
      for (const [name,f] of [['NS',t=>[39.40+t*0.30,-71.0733]],['EW',t=>[39.5533,-71.20+t*0.25]],['NE',t=>[39.45+t*0.2,-71.20+t*0.25]]]) { let step=0,minD=1e9,shallow=0,prev=null; for (let k=0;k<=600;k++){const [la,lo]=f(k/600),d=sf.depthAt(la,lo); if(d==null) continue; if(prev!=null) step=Math.max(step,Math.abs(d-prev)); minD=Math.min(minD,d); if(d<200&&sf.gridDepth(la,lo)>1000) shallow++; prev=d;} out[name]={step,minD,shallow}; }
      return out; }""")
    check("fine blocks loaded", r['dem'] > 100, r['dem'])
    check("owner's point is deep (about 2400 m, not 0)", 2000 < r['point'] < 2800, r['point'])
    for n in ('NS', 'EW', 'NE'):
        check(f"profile {n}: step per 50 m under 100 m (real slope < 2)", r[n]['step'] < 100, r[n]['step'])
        check(f"profile {n}: nothing shallow in deep water", r[n]['shallow'] == 0 and r[n]['minD'] > 1000, r[n])
    check("no page errors", not errors, errors[:3])
    browser.close()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
