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
    check("each record has a bearing, a signal level and no range", r and abs(r["brg"] - 270) <= 2.6 and r["dB"] > 0 and "rng" not in r, r)
    check("the cycle time is 30 s a band", js("return M.esmCycleS()") == 90)
    # bearing accuracy by band: HF rough, UHF tight, and each pass reads a little differently
    err = js("const E={HF:[],VHF:[],UHF:[]}, tr={'T-HF':90,'T-VHF':180,'T-UHF':270}, last={}; for(let i=0;i<4500;i++){ sim.s.clock+=1; sim.step(0.001); for(const r of M.cm.esm.list){ if(!(r.id in tr)||last[r.id]===r.seen) continue; last[r.id]=r.seen; E[r.band].push(((r.brg-tr[r.id]+540)%360)-180); } } return E")
    mx = {k: max(abs(x) for x in v) if v else None for k, v in err.items()}
    check("each band was sampled over many passes", all(len(v) >= 30 for v in err.values()), {k: len(v) for k, v in err.items()})
    check("no reading is off by more than its band allows (HF 6, VHF 3, UHF 2, plus 0.5 for rounding)", mx["HF"] <= 6.5 and mx["VHF"] <= 3.5 and mx["UHF"] <= 2.5, mx)
    check("HF is rough: it is sometimes off by more than a UHF reading ever can be", mx["HF"] > 3.5, mx)
    check("UHF is tight: it never leaves its 2 degrees", mx["UHF"] <= 2.5 and mx["UHF"] < mx["HF"], mx)
    check("the error changes from pass to pass (not a fixed offset)", len(set(round(x) for x in err["HF"])) >= 5, sorted(set(round(x) for x in err["HF"])))
    check("the detail box says how good the bearing is", js("return M.ESM_ERR_DEG.HF===6 && M.ESM_ERR_DEG.VHF===3 && M.ESM_ERR_DEG.UHF===2"))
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
    # the track file: a ship held by ESM alone gets a bearing only when the beam passes it, not continuously
    js("M.esmSetOn(false); M.cm.esm.list=[]; M.cm.contacts=[]; return 1")
    js("const T=await import('./js/traffic.js'); T.traffic.rand=()=>0.5; const s=sim.s; Object.assign(s,{lat:s.lat,lon:s.lon,sonar:false,sonarActive:false,speed:0,throttle:0,targetSpeed:0}); const k=Math.cos(s.lat*Math.PI/180)*60;"
       "const A={lat:s.lat+22/60,lon:s.lon+9/(60*Math.cos(s.lat*Math.PI/180))}; T.traffic.cand=[{id:'t:esm',kind:'raider',faction:'raiders',factionName:'Raiders',stance:'neutral',label:'Raider',size:1,kt:14,A,B:{lat:A.lat,lon:A.lon+0.3},L:1,phase:0,boldness:1,ais:false,bias:0,name:'Quiet Raider',mhz:156.8,reply:0,ident:false,alerted:false,dyn:null,hitAt:-1e9}];"
       "T.traffic.candKey=(()=>{const c=T.traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); for(let i=0;i<3;i++) sim.step(1); return 1")
    js("M.esmSetOn(true); return 1")
    trk = lambda: js("const S=await import('./js/sonar.js'); const c=S.contactsFor('ship').find(x=>x.id==='ship:t:esm'); const T=await import('./js/traffic.js'); const a=T.traffic.active.find(x=>x.v.id==='t:esm'); return {has:!!c, brg:c&&c.bearing, esmBrg:a&&a.v.esmBrg, esmAt:a&&a.v.esmAt, live:a&&a.brg, letter:S.sensorLetter('ship:t:esm'), now:sim.s.clock}")
    r = None
    for i in range(130):
        step(1); r = trk()
        if r["esmAt"] is not None and r["has"]: break
    check("the beam passes the ship and a track appears, letter E", r["has"] and r["esmAt"] is not None and r["letter"] == "E", r)
    sens = js("const S=await import('./js/sonar.js'); const T=await import('./js/traffic.js'); const a=T.traffic.active.find(x=>x.v.id==='t:esm'); return a?S.sensorsOf(a):null")
    check("nothing but ESM holds her (not sonar, not AIS): the sensors are exactly E", sens == ["E"], sens)
    b1, at1 = r["brg"], r["esmAt"]
    check("its bearing is the one the beam took at the pass", abs(r["brg"] - r["esmBrg"]) < 0.01, r)
    # let her move on and the beam be elsewhere: the track must not follow her
    seen = []
    for i in range(20):
        step(1); q = trk(); seen.append(q)
        if q["esmAt"] != at1: break
    still = [q for q in seen if q["esmAt"] == at1]
    check("between passes the track bearing does not change", len(still) >= 5 and all(abs(q["brg"] - b1) < 0.01 for q in still), still[:3])
    drift = abs(((still[-1]["live"] - b1 + 540) % 360) - 180) if still and still[-1]["live"] is not None else 0
    check("her true bearing did move meanwhile, so a live track would have differed", drift > 0.001, drift)
    for i in range(120):
        step(1); q = trk()
        if q["esmAt"] != at1: break
    check("the next pass of the beam gives the track a new bearing", q["esmAt"] != at1 and abs(q["brg"] - q["esmBrg"]) < 0.01, q)
    js("M.esmSetOn(false); return 1"); step(150)
    q = trk()
    check("with the sweep off the track fades two minutes after the last pass", not q["has"], q)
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
