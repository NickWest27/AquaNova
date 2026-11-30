#!/usr/bin/env python3
"""AURA orders: manual control with link range, search pattern, relay, depth, formation, gating, save/load.  python3 tools/aura_orders_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
SHOTS = os.path.join(ROOT, "tools", "shots")
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    for gated in (False, True):
        base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/{'?locked=1' if gated else ''}"
        with sync_playwright() as p:
            browser = smoke.launch(p)
            page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
            page.on("pageerror", lambda e: errors.append(str(e)[:200]))
            page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
            js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=await import('./js/sim.js');" + code + "})()")
            page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
            page.tap("#board-btn"); page.wait_for_timeout(800)
            page.evaluate("import('./js/sim.js').then(m=>m.setTimeScale(30))"); page.wait_for_timeout(200)   # these tests were written for the old 30x pace
            if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
            js("const s=sim.s; const c=s.pois.find(p=>p.name==='Canyon Head'); Object.assign(s,{lat:c.lat,lon:c.lon,auras:[],rov:null,docked:false,wpt:null,speed:0,throttle:0,depth:20,targetDepth:20,heading:90,targetHeading:90}); sim.deployAura(); sim.deployAura(); for(let i=0;i<300;i++) sim.step(0.1); return 1")
            if gated: js("const g=(await import('./js/persist.js')).gameState; g.updateProperty('progress.stationsUnlocked',['sensors','aura']); return 1")
            js("window.__aq.open('sensors'); return 1"); page.wait_for_timeout(600)
            page.locator("#station .tabs .btn", has_text="AURAs").tap(); page.wait_for_timeout(700)
            txt = page.inner_text("#station")
            check("AURAs tab shows the status of each AURA", "SCOUT" in txt.upper() and "LANTERN" in txt.upper() and "BAT" in txt and "link" in txt.lower() and page.locator(".wk-map canvas").count() > 0, txt[:200])
            if gated:
                page.locator("#station .wk-tile", has_text="Scout").tap(); page.wait_for_timeout(300)
                check("gated: orders locked until researched", page.locator("#station .wk-cmds .btn", has_text="Manual control").is_disabled())
                js("const g=(await import('./js/persist.js')).gameState; const s=g.getProperty('mission.science')||{}; g.updateProperty('mission.science',{...s,done:[...(s.done||[]),'aura-orders']}); return 1"); page.wait_for_timeout(1200)
                check("gated: orders unlock with the research", not page.locator("#station .wk-cmds .btn", has_text="Manual control").is_disabled())
                page.locator("#station .wk-big").tap(position={"x": 20, "y": 20}); page.wait_for_timeout(300)
            page.locator("#station .wk-tile", has_text="Lantern").tap(); page.wait_for_timeout(400)
            check("selecting an AURA shows its controls", "LANTERN" in page.inner_text("#station .wk-cmds").upper() and page.locator("#station .wk-cmds .btn", has_text="Search…").is_visible())
            page.locator("#station .wk-big").tap(position={"x": 20, "y": 20}); page.wait_for_timeout(300)
            page.locator("#station .wk-tile", has_text="Scout").tap(); page.wait_for_timeout(300)
            page.locator("#station .wk-cmds .btn", has_text="Manual control").tap(); page.wait_for_timeout(500)
            check("manual helm shown", page.locator("#station .wk-cmds .btn", has_text="Faster").is_visible())
            page.locator("#station .wk-cmds .btn", has_text="Faster").tap(); page.locator("#station .wk-cmds .btn", has_text="Faster").tap()
            r = js("const w=sim.s.auras[0]; return {mode:w.mode, thr:w.thr}")
            check("manual mode and throttle", r["mode"] == "manual" and r["thr"] == 0.5, r)
            r = js("const w=sim.s.auras[0]; const h0=w.heading, p0={lat:w.lat,lon:w.lon}; sim.auraHelm(w.n,{turn:1}); for(let i=0;i<20;i++) sim.step(0.1); sim.auraHelm(w.n,{turn:0}); const d=T.toward(p0,w).nm; return {turned:(((w.heading-h0)%360)+360)%360, moved:d}")
            check("manual turns and moves", r["turned"] > 30 and r["moved"] > 0.01, r)
            r = js("const w=sim.s.auras[0]; w.heading=0; sim.auraHelm(w.n,{thr:1,turn:0}); for(let i=0;i<4000;i++) sim.step(0.1); const l=sim.auraLink(w); return {nm:l.nm, limited:w.limited, blocked:w.blockedNow, thr:w.thr}")
            check("manual stops at the link limit or the shallows", r["nm"] <= 10.1 and (r["limited"] or r["blocked"]), r)
            # relay: follows the ship, sits just under the surface, carries comms and GPS when the ship is deep
            r = js("const s=sim.s; s.auras.forEach(w=>{w.bat=100;w.dead=false}); sim.orderAura(1,'escort'); sim.orderAura(2,'escort'); s.depth=300; s.targetDepth=300; const before=sim.hasGps(); const res=sim.setupRelay(); s.heading=0; s.targetHeading=0; s.speed=0; for(let i=0;i<3000;i++) sim.step(0.1); const w=s.auras.find(q=>q.mode==='relay'); const cm=await import('./js/commsModel.js'); return {before, ok:res.ok, near:w?T.toward(s,w).nm:null, d:w?T.auraDepthFor(w):null, up:sim.relayUp(), gps:sim.hasGps(), ant:cm.antDepth('buoy')}")
            check("relay follows the ship and gives comms and GPS at depth", (not r["before"]) and r["ok"] and r["near"] is not None and r["near"] < 0.3 and r["d"] <= 4 and r["up"] and r["gps"] and r["ant"] == 0, r)
            r = js("const s=sim.s; const res=sim.setupRelay(); const sd=sim.standDownRelay(); return {again:res.why, sd:sd.ok, up:sim.relayUp()}")
            check("a second relay is refused; stand down works", r["again"] == "already" and r["sd"] and not r["up"], r)
            js("sim.s.depth=20; sim.s.targetDepth=20; return 1")
            # search pattern
            r = js("const s=sim.s, a=s.auras[0]; s.auras.forEach(w=>{w.bat=100;w.dead=false}); sim.orderAura(a.n,'search'); const c={lat:a.lat,lon:a.lon}; let far=0; for(let i=0;i<30000&&a.mode==='search'&&a.bat>20;i++){ sim.step(0.1); far=Math.max(far,T.toward(c,a).nm);} return {mode:a.mode, far, k:a.pat&&a.pat.k}")
            check("search pattern spreads out then rejoins", r["far"] > 0.5 and r["mode"] in ("escort", "search", "recall"), r)
            # depth: staggered, one layer each
            r = js("const s=sim.s; s.depth=100; sim.orderAura(1,'escort'); sim.orderAura(2,'escort'); const out={}; for(const k of ['auto','shallow','deep']){ sim.setAuraDepth(k); out[k]=s.auras.map(w=>T.auraDepthFor(w)); } sim.setAuraDepth('auto'); s.depth=20; return out")
            ok = all(len(set(v)) == len(v) for v in r.values()) and max(r["shallow"]) <= 112 and all(r["shallow"][i] <= r["auto"][i] <= r["deep"][i] + 0.5 for i in range(len(r["auto"])))
            check("depth settings stagger the AURAs (shallow above, deep below the ship)", ok, r)
            # formation: ring overlap sets the spacing
            r = js("const s=sim.s, w=s.auras[0]; const t=T.formationRadius('tight',w), l=T.formationRadius('loose',w); const R=sim.fineNm(s); return {t,l,R,rw:T.auraRingNm(w), d50:T.ringDistance(4,3,0.5), d5:T.ringDistance(4,3,0.05)}")
            check("tight overlaps the ship's scan ring by 50%, loose by 5%", 3.0 < r["d50"] < 5.0 and r["d5"] > r["d50"] and r["d5"] < 7 and r["t"] < r["l"], r)
            r = js("const s=sim.s; s.auras.forEach(w=>{w.bat=100;w.dead=false}); s.speed=0; s.throttle=0; sim.setAuraForm('tight'); s.auras.forEach(w=>sim.orderAura(w.n,'escort')); for(let i=0;i<5000;i++) sim.step(0.1); const d=s.auras.map(w=>T.toward(s,w)); const want=s.auras.map(w=>T.formationRadius('tight',w)); const brgs=d.map(x=>x.brg).sort((a,b)=>a-b); const gaps=brgs.map((b,i)=>((brgs[(i+1)%brgs.length]-b+360)%360)); sim.setAuraForm('loose'); return {dist:d.map(x=>+x.nm.toFixed(2)), want, gaps}")
            ok = all(abs(a - b) < 0.35 * b + 0.2 for a, b in zip(r["dist"], r["want"])) and (max(r["gaps"]) - min(r["gaps"]) < 60 or len(r["gaps"]) < 3)
            check("AURAs hold the ring distance and spread evenly round the ship", ok, r)
            # battery: 6 hours (no research), low charge recalls, flat battery leaves it adrift
            r = js("const s=sim.s; const w=s.auras[0]; w.bat=100; sim.orderAura(w.n,'escort'); const c0=s.clock; for(let i=0;i<200;i++) sim.step(0.1); const used=100-w.bat; const hours=(100/ (used/((s.clock-c0)/3600)));  return {used, hours, clock:s.clock-c0}")
            check("battery lasts about 6 hours", 4.5 < r["hours"] < 8, r)
            r = js("const s=sim.s; const w=s.auras[0]; w.bat=15.1; sim.orderAura(w.n,'escort'); for(let i=0;i<300;i++) sim.step(0.1); return {mode:w.mode, bat:w.bat}")
            check("low battery recalls the AURA", r["mode"] == "recall", r)
            r = js("const s=sim.s; const w=s.auras.find(q=>q.n===2); w.bat=0.01; sim.orderAura(w.n,'escort'); for(let i=0;i<60;i++) sim.step(0.1); const dead=w.dead; const n=s.auras.length; w.lat=s.lat; w.lon=s.lon; for(let i=0;i<5;i++) sim.step(0.1); return {dead, n, after:s.auras.length}")
            check("flat battery leaves it adrift until the ship comes alongside", r["dead"] and r["after"] == r["n"] and js("return !!sim.s.auras.find(q=>q.n===2).arrived"), r)
            # the communicator order
            js("const s=sim.s; s.auras=[]; sim.deployAura(); sim.deployAura(); s.depth=20; return 1")
            # save/load keeps orders
            js("sim.orderAura(1,'relay'); sim.setAuraDepth('deep'); sim.setAuraForm('tight'); sim.s.auras[0].bat=42; const P=await import('./js/persist.js'); P.snapshotSim(); return 1")
            r = js("const P=await import('./js/persist.js'); const nav=P.gameState.getProperty('navigation'); return {form:nav.auraForm, dep:nav.auraDepth, w:(nav.auras||[]).map(w=>[w.n,w.mode,w.bat])}")
            check("orders, depth, formation and battery are saved", r["form"] == "tight" and r["dep"] == "deep" and r["w"][0][1] == "relay" and abs(r["w"][0][2] - 42) < 1, r)
            js("sim.setAuraForm('loose'); sim.setAuraDepth('auto'); sim.orderAura(1,'manual'); return 1"); page.wait_for_timeout(600)
            page.screenshot(path=f"{SHOTS}/aura-orders{'-gated' if gated else ''}.png")
            check("no page errors", not errors, errors[:3])
            browser.close()
    print("\n%d failure(s)" % len(fails)); sys.exit(1 if fails else 0)
main()
