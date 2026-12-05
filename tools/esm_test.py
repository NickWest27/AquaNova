#!/usr/bin/env python3
"""ESM (Sensors > ESM, owner 2026-12-05): a beam that turns round one band at a time (HF, VHF, UHF), logging an emitter as it passes its bearing.   python3 tools/esm_test.py"""
import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, d=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {d}")); (ok or fails.append(n))
server, site = smoke.start_server()
os.makedirs(os.path.join(ROOT, "tools", "shots"), exist_ok=True)
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const M=await import('./js/commsModel.js');" + code + "})()")
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
    page.tap("#board-btn"); page.wait_for_timeout(1200)
    if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
    # a surfaced ship, masts up, and three emitters: HF due east (090), VHF due south (180), UHF due west (270), all close
    js("const s=sim.s; Object.assign(s,{docked:false,at:null,depth:0,speed:0,heading:0}); s.ants.mast.ext=12; s.ants.mast.set=12; s.ants.buoy.on=true; s.ants.buoy.ext=1100;"
       "await M.loadContacts(); const k=Math.cos(s.lat*Math.PI/180)*60; const mk=(id,band,mhz,n,e)=>({id,kind:'base',name:id,band,mhz,lat:s.lat+n/60,lon:s.lon+e/(60*Math.cos(s.lat*Math.PI/180)),range:50});"
       "M.cm.contacts=[mk('T-HF','HF',8.1,0,5),mk('T-VHF','VHF',156.8,-5,0),mk('T-UHF','UHF',243.0,0,-5)]; return 1")
    check("all three bands are heard with the antennas up", js("return M.esmActive().join(',')") == "HF,VHF,UHF")
    check("ESM starts off and holds nothing", js("return !M.cm.esm.on && M.cm.esm.list.length===0"))
    js("M.esmSetOn(true); return 1")
    step = lambda n: js(f"for(let i=0;i<{n};i++){{ sim.s.clock+=1; sim.step(0.001); }} return 1")
    step(10)   # 10 s: HF beam at 120 degrees, so it has passed 090 and nothing else
    ids = lambda: js("return M.cm.esm.list.map(x=>x.id).filter(i=>i.startsWith('T-')).sort()")   # real ships near the start point are heard too; only ours are counted
    r = ids()
    check("10 s in, HF has passed due east and logged it; the others are not found yet", r == ["T-HF"], r)
    check("the beam is on HF, turning from north at 12 deg/s", js("const b=M.esmBeam(); return b.band==='HF' && Math.abs(b.az-120)<1.5") , js("return JSON.stringify(M.esmBeam())"))
    step(30)   # 40 s: VHF has run 10 s (120 deg): not at 180 yet
    check("40 s in the beam has moved on to VHF and not yet reached 180", js("const b=M.esmBeam(); return b.band==='VHF' && Math.abs(b.az-120)<1.5") and len(ids())==1, js("return JSON.stringify(M.esmBeam())"))
    step(10)   # 50 s: VHF at 240: passed 180
    check("VHF finds its emitter as the beam passes south", ids() == ["T-HF", "T-VHF"])
    step(40)   # 90 s: UHF has passed 270
    check("after one full cycle (90 s) all three are logged", ids() == ["T-HF", "T-UHF", "T-VHF"], ids())
    r = js("return M.cm.esm.list.find(x=>x.id==='T-UHF')")
    check("each record has a bearing, a signal level and no range", r and abs(r["brg"] - 270) <= 1 and r["dB"] > 0 and "rng" not in r, r)
    check("the cycle time is 30 s a band", js("return M.esmCycleS()") == 90)
    js("M.esmToggleBand('VHF'); return 1"); step(1)
    check("switching a band off shortens the cycle to 60 s and the beam visits HF then UHF", js("return M.esmCycleS()") == 60 and js("return M.esmActive().join(',')") == "HF,UHF")
    js("sim.s.ants.mast.ext=0; sim.s.ants.mast.set=0; sim.s.depth=60; return 1"); step(2)
    check("with the mast under water HF is not heard (UHF needs the buoy at the surface as well)", "HF" not in js("return M.esmActive()"), js("return M.esmActive().join(',')"))
    js("sim.s.ants.mast.ext=12; sim.s.ants.mast.set=12; sim.s.depth=0; M.esmToggleBand('VHF'); return 1"); step(1)
    # a ship found by the beam becomes an E track: use the real traffic list if a vessel is attached
    js("M.esmSetOn(false); return 1"); n = js("return M.cm.esm.list.length"); step(400)
    check("with the sweep off nothing changes and the list is kept", js("return M.cm.esm.list.length") == n and n > 0)
    js("M.esmSetOn(true); return 1"); step(200)   # it keeps finding them
    check("the list is kept fresh while the beam keeps finding them", len(ids()) == 3, ids())
    js("M.cm.contacts=[]; return 1"); step(200)
    check("emitters not found again within two turns drop off the list", len(ids()) == 0, ids())
    # the page
    js("M.esmSetOn(false); M.cm.esm.list=[]; M.cm.contacts=[]; return 1")
    page.evaluate("window.__aq.open('sensors')"); page.wait_for_timeout(700)
    page.locator("#station .tabs .btn", has_text="ESM").tap(); page.wait_for_timeout(500)
    t = page.inner_text("#station")
    check("the page shows SWEEP OFF at first", "SWEEP OFF" in t, t[:300])
    check("there are three band toggles and a sweep key", all(page.locator(f'#station .bbtn[data-band="{x}"]').count() == 1 for x in ["HF", "VHF", "UHF"]) and page.locator('#station .bbtn[data-k="ESM SWEEP"]').count() == 1)
    check("the page carries no instructions", "Listens on every" not in t and "Move the ship" not in t)
    page.locator('#station .bbtn[data-k="ESM SWEEP"]').tap(); page.wait_for_timeout(600)
    check("tapping Sweep turns the beam on and the status shows the band and bearing", js("return M.cm.esm.on") and any(x in page.inner_text("#station") for x in ["HF ", "VHF ", "UHF "]), page.inner_text("#station")[:200])
    page.locator('#station .bbtn[data-band="HF"]').tap(); page.wait_for_timeout(300)
    check("a band toggle switches that band out of the sweep", not js("return M.cm.esm.bands.HF"))
    page.locator('#station .bbtn[data-band="HF"]').tap(); page.wait_for_timeout(300)
    js("const s=sim.s, mk=(id,band,mhz,n,e)=>({id,kind:'base',name:id,band,mhz,lat:s.lat+n/60,lon:s.lon+e/(60*Math.cos(s.lat*Math.PI/180)),range:50}); M.cm.contacts=[mk('T-VHF','VHF',156.8,-3,1),mk('T-HF','HF',8.1,2,3)]; return 1")
    page.wait_for_timeout(800); step(95); page.wait_for_timeout(600)
    page.screenshot(path=os.path.join(ROOT, "tools", "shots", "esm_page.png"))
    check("the list shows what the beam found", len(ids()) == 2 and page.locator("#station .snr-row:visible").count() >= 2, ids())
    page.locator("#station .snr-row:visible").first.tap(); page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(ROOT, "tools", "shots", "esm_detail.png"))
    page.locator("#station .bbtn:visible", has_text="Tune radio").tap(); page.wait_for_timeout(300)
    check("Tune radio sets the Comms dial", js("return M.cm.mhz>0"))
    page.locator("#station .bbtn:visible", has_text="Deselect").tap(); page.wait_for_timeout(300)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown(); print("\nAll checks passed." if not fails else f"\n{len(fails)} FAILED: {fails}")
