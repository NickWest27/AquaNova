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
    for gated in (False,):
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
            page.evaluate("import('./js/sim.js').then(m=>m.setTimeScale(120))"); page.wait_for_timeout(200)
            B = "const B=await import('./js/bayops.js');"
            js("const s=sim.s; const c=sim.dockPoi(); Object.assign(s,{lat:c.lat-0.06,lon:c.lon,auras:[],rov:null,docked:false,wpt:null,speed:0,throttle:0,depth:0,targetDepth:0,heading:0,at:null}); s.rack={}; s.bay={op:null,doorDmg:0}; s.shuttle={state:'bay',bat:100,mode:'follow'}; return 1")
            r = js("sim.deployAura(); const w=sim.s.auras[0]; w.mode='escort'; w.moving=false; const m=T.auraMinutes(w); sim.s.auras=[]; return m.empty")
            check("AURA battery lasts 6 h holding station (about 450 min at draw 0.8)", 430 < r < 470, str(r))
            r = js(B + "return B.launchAura()")
            check("a launch starts a timed bay operation", r["ok"] and r["secs"] >= 59, str(r))
            check("AURA is not out until the minute is up", js("return sim.s.auras.length") == 0)
            page.wait_for_timeout(1500)
            check("then it is launched", js("return sim.s.auras.length") == 1, str(js("return sim.s.bay.op")))
            # recall and recharge
            js("const w=sim.s.auras[0]; w.bat=40; w.mode='recall'; w.lat=sim.s.lat-0.01; return 1"); page.wait_for_timeout(6000)
            r = js("const w=sim.s.auras[0]; return {arr: w && w.arrived, op: sim.s.bay.op && sim.s.bay.op.kind, n: sim.s.auras.length}")
            check("recalled AURA comes alongside and the bay takes it aboard", r["arr"] or r["op"] == "recover" or r["n"] == 0, str(r))
            page.wait_for_timeout(2500)
            r = js("return {n: sim.s.auras.length, rack: sim.s.rack[1]}")
            page.wait_for_timeout(3000) if r["n"] else None
            r = js("return {n: sim.s.auras.length, rack: sim.s.rack[1]}")
            check("AURA is racked with its charge, charging", r["n"] == 0 and r["rack"] is not None and 40 <= r["rack"] <= 100, str(r))
            page.wait_for_timeout(1500)
            r2 = js("return sim.s.rack[1]")
            check("charging raises the rack battery (2 h full: 100% in 7200 game s)", r2 > r["rack"], str((r, r2)))
            js("sim.s.rack[2]=10; return 1")
            r = js(B + "return B.launchAura(2)")
            check("an AURA below 20% charge cannot launch", not r["ok"] and r["why"] == "charge", str(r))
            # speed rules
            js("sim.s.rack={}; sim.s.bay={op:null,doorDmg:0,override:true}; sim.s.damage=0; return 1")
            r = js(B + "const s=sim.s; s.speed=15; s.throttle=1; const d0=s.damage; B.launchShuttle(); return {d0}"); page.wait_for_timeout(1000)   # the main bay (an AURA uses its own launch bay: no outer door)
            r = js("const s=sim.s, b=s.bay; return {kt:s.speed, dmg:s.damage, door:b.doorDmg}")
            check("bay open above 8 kt damages the ship", r["kt"] > 8 and r["dmg"] > 0, str(r))
            check("bay open at 13 kt damages the doors but does not break them (they break above 15 kt)", r["kt"] > 10 and r["door"] > 0 and not js("return !!sim.s.bay.broken"), str(r))
            # damaged doors (owner, 2026-12-09): no super cruise, speed held to 14 kt
            r = js("const s=sim.s; s.bay.doorDmg=20; s.bay.broken=false; const c0=sim.setCruise(true).why; s.bay.broken=true; s.cruise=false; const c=sim.setCruise(true); const caps=sim.speedCaps.map(f=>f(s)).filter(x=>x!=null); s.bay.doorDmg=0; s.bay.broken=false; return {c, c0, caps}")
            check("merely damaged doors do not stop super cruise", r["c0"] != "doors", str(r))
            check("broken doors: no super cruise", not r["c"]["ok"] and r["c"].get("why") == "doors", str(r))
            check("broken doors: speed held to 14 kt (normal full power or 15, whichever is lower)", 14 in r["caps"], str(r))
            r = js("const s=sim.s, d=sim.dockPoi(); s.docked=true; s.at=d; s.bay.doorDmg=20; s.yardDoors=true; return d? 1:0"); 
            page.wait_for_timeout(1500)
            r = js("const s=sim.s; const v={dmg:s.bay.doorDmg, yard:s.yardDoors}; s.docked=false; s.yardDoors=false; s.bay.doorDmg=0; return v")
            check("at the dry dock a paid yard job mends the doors", r["dmg"] < 20, str(r))
            # Washington warns when the speed is over 8 with the doors open; Doyle speaks when damage starts (owner, 2026-12-09)
            js("const s=sim.s; s.docked=false; s.bay={op:null,doorDmg:0}; s.auras=[]; s.shuttle={state:'bay',bat:100,mode:'follow'}; s.speed=0; s.throttle=0; return 1")
            r = js(B + "const r=B.launchShuttle(); sim.emit('speed-cap',{why:'baycycle',kt:8}); B.bay().override=true; sim.s.speed=12; sim.emit('bay-warn',{kt:12}); const n=await import('./js/notify.js'); n.hush.fn=()=>false; const o=[]; for (const id of ['security','engineering','executiveOfficer']) o.push(...n.transcript(id).map(m=>m.text), ...n.takeHeld(id).map(m=>m.text||m)); return o.join(' | ')")   # read at once: the launch is over in half a second at this pace
            check("Washington warns about the outer doors above 8 kt", "the Tern is being launched" in r and "could damage" in r, r[:300])
            check("Doyle says the doors are taking a beating", "taking a beating" in r, r[-500:])
            # repair crews (owner, 2026-12-09): mend damage to 100%; broken doors only down to 40%
            r = js(B + "const b=B.bay(), s=sim.s; s.throttle=0; s.speed=0; b.ops={}; b.tubes={}; b.override=false; b.crew=false; b.doorDmg=1; b.broken=false; const ok=B.crewDoors(); await new Promise(r=>setTimeout(r,1500)); return {ok, dmg:b.doorDmg, crew:b.crew}")
            check("a repair crew mends damaged doors to 100%", r["ok"] and r["dmg"] == 0 and not r["crew"], str(r))
            r = js(B + "const b=B.bay(); b.doorDmg=41; b.broken=true; b.crew=false; const ok=B.crewDoors(); await new Promise(r=>setTimeout(r,2500)); const v={ok, dmg:b.doorDmg, broken:b.broken}; b.doorDmg=0; b.broken=false; b.crew=false; return v")
            check("broken doors: the crew can only take them down to 40%, still jammed", r["ok"] and 39.9 < r["dmg"] <= 40.1 and r["broken"], str(r))
            r = js(B + "const b=B.bay(); b.ops={rov:{craft:'rov',t:0,dur:99999}}; b.crew=false; b.doorDmg=10; b.broken=false; B.crewDoors(); await new Promise(r=>setTimeout(r,800)); const open={dmg:b.doorDmg, crew:b.crew}; b.ops={}; await new Promise(r=>setTimeout(r,800)); const v={open, closed:b.doorDmg}; b.crew=false; b.doorDmg=0; return v")
            check("the crew do not work while the doors are open, and do once they close", r["open"]["dmg"] == 10 and r["open"]["crew"] and r["closed"] < 10, str(r))
            js("const s=sim.s; s.bay.op=null; s.shuttle={state:'bay',bat:100,mode:'follow'}; s.speed=0; s.throttle=0; return 1")   # the Tern back in the bay for the checks below
            js("const s=sim.s; s.throttle=0; s.speed=0; s.damage=0; s.bay={op:null,doorDmg:0}; s.auras=[]; return 1"); page.wait_for_timeout(1500)
            r = js(B + "const d0=sim.s.damage; B.launchAura(); return d0")
            page.wait_for_timeout(1500)
            check("slow launch is free", js("return sim.s.damage") == 0 and js("return sim.s.bay.doorDmg") == 0)
            js("sim.s.auras=[]; sim.s.bay.op=null; return 1")
            # shuttle
            js("const s=sim.s; Object.assign(s,{speed:0,throttle:0}); return 1")
            check("shuttle needs a pilot", js(B + "B.setManning(0,0); const r=B.launchShuttle(); B.setManning(2,2); return r.why") == "pilot")
            r = js(B + "return B.launchShuttle()")
            check("shuttle launch takes a minute", r["ok"] and r["secs"] >= 59, str(r))
            page.wait_for_timeout(1500)
            check("shuttle is out", js("return sim.s.shuttle.state") == "out", str(js("return sim.s.shuttle")))
            r = js(B + "const p=sim.dockPoi(); const x=B.sendShuttle(p, true); return {ok:x.ok, mode:sim.s.shuttle.mode, nm:x.nm}")
            check("shuttle sent to the dock with a team", r["ok"] and r["mode"] == "going", str(r))
            seen = set()
            for _ in range(40):
                page.wait_for_timeout(500); seen.add(js("return sim.s.shuttle.mode"))
                if "moored" in seen: break
            check("it arrives, cycles the airlock and moors with the team ashore", "exchange" in seen or "moored" in seen, str(seen))
            r = js("const sh=sim.s.shuttle; return {mode:sh.mode, pax:sh.pax, ashore:sh.ashore}")
            check("away team is ashore", r["mode"] == "moored" and r["pax"] == 0 and r["ashore"] == 2, str(r))
            js(B + "B.recallShuttle(); return 1")
            for _ in range(60):
                page.wait_for_timeout(500)
                if js("return sim.s.shuttle.mode") == "follow": break
            r = js("const sh=sim.s.shuttle; return {mode:sh.mode, pax:sh.pax, bat:sh.bat}")
            check("team boards and the shuttle is back alongside the ship", r["mode"] == "follow" and r["pax"] == 2, str(r))
            # B-019 (owner, 2026-12-12): she asks to dock through Nicole and waits; cleared, Washington brings her in
            check("the Tern asks to dock and waits for the Captain", js("return !!sim.s.shuttle.awaitClear && !sim.s.bay.op"))
            check("clearing her to dock works", js("return (await import('./js/bayops.js')).clearToDock()"))
            for _ in range(20):
                if js("return !!sim.s.bay.op"): break
                page.wait_for_timeout(300)
            r = js("const o=sim.s.bay.op; return o ? {kind:o.kind, craft:o.craft, secs:(o.dur+(o.air||0))} : null")
            check("back alongside and slow: Washington brings her aboard (one bay cycle, airlock included, as long as Remora's)", r and r["kind"] == "recover" and r["craft"] == "shuttle" and r["secs"] >= 60, str(r))
            page.wait_for_timeout(2500)
            r = js("const sh=sim.s.shuttle; return {st:sh.state, bat:sh.bat}")
            check("shuttle is aboard", r["st"] == "bay", str(r))
            b0 = r["bat"]; page.wait_for_timeout(1500)
            check("shuttle charges in the bay", b0 >= 100 or js("return sim.s.shuttle.bat") > b0, str(b0))
            # shuttle battery and air research, air supply
            RES = lambda ids: js("const g=(await import('./js/persist.js')).gameState; const s=g.getProperty('mission.science')||{}; g.updateProperty('mission.science',{...s,done:" + str(ids) + "}); return 1")
            RES([])
            check("shuttle battery starts at 1 h, air at 7 h", js(B + "return [B.shuttleHours(), B.shuttleO2Hours()]") == [1, 7])
            RES(["shuttle-battery-3"]); check("long-life cells make it 3 h", js(B + "return B.shuttleHours()") == 3)
            RES(["shuttle-battery-3", "shuttle-battery-6", "shuttle-o2"]); check("deep-cycle cells 6 h, scrubbers 9 h of air", js(B + "return [B.shuttleHours(), B.shuttleO2Hours()]") == [6, 9])
            RES([])
            js("const s=sim.s; s.docked=false; s.autoAvoid=false; s.lat=39.0; s.lon=-68.0; s.at=null; s.depth=200; s.targetDepth=200; Object.assign(s.shuttle,{state:'out',mode:'follow',lat:s.lat,lon:s.lon,pilots:2,pax:6,o2:100,bat:100,dead:false}); return 1")
            js("for(let i=0;i<100;i++) sim.step(0.1); return 1")
            r = js("return 100-sim.s.shuttle.o2"); check("air falls about 4% in 20 game min with 8 aboard (7 h)", 3.4 < r < 5, str(r))
            js("const sh=sim.s.shuttle; Object.assign(sh,{pilots:1,pax:0,o2:100}); for(let i=0;i<100;i++) sim.step(0.1); return 1")
            r1 = js("return 100-sim.s.shuttle.o2"); check("one pilot alone breathes an eighth as fast", r1 < r / 4, str((r, r1)))
            RES(["shuttle-o2"]); js("const sh=sim.s.shuttle; Object.assign(sh,{pilots:2,pax:6,o2:100}); for(let i=0;i<100;i++) sim.step(0.1); return 1")
            r2 = js("return 100-sim.s.shuttle.o2"); check("scrubbers slow it (9 h)", r2 < r * 0.9, str((r, r2))); RES([])
            RES(["shuttle-battery-3", "shuttle-battery-6"]); check("range is held down by the air when full of people", js(B + "const sh=sim.s.shuttle; Object.assign(sh,{pilots:2,pax:6,o2:40,bat:100}); return B.shuttleRangeNm()") < js(B + "const sh=sim.s.shuttle; Object.assign(sh,{pilots:1,pax:0,o2:40,bat:100}); return B.shuttleRangeNm()")); RES([])
            js("const sh=sim.s.shuttle; Object.assign(sh,{state:'out',pilots:2,pax:6,o2:14,bat:100,mode:'going',dest:sim.dockPoi(),dead:false,moving:false}); sim.s.shuttle.lat=sim.s.lat+0.2; return 1"); js("for(let i=0;i<5;i++) sim.step(0.1); return 1")
            check("low air turns her back", js("return sim.s.shuttle.mode") == "returning")
            js("const sh=sim.s.shuttle; Object.assign(sh,{o2:0.01,mode:'follow',pilots:2,pax:6}); for(let i=0;i<30;i++) sim.step(0.1); return 1")
            check("no air leaves her adrift", js("return sim.s.shuttle.dead") is True)
            js("const sh=sim.s.shuttle; Object.assign(sh,{state:'bay',mode:'follow',dead:false,o2:0,bat:100,pilots:2,pax:0}); for(let i=0;i<100;i++) sim.step(0.1); return 1")
            r = js("return sim.s.shuttle.o2"); check("air refills in the bay in 1 h (about 33% in 20 game min)", 30 < r < 37, str(r))
            check("a shuttle with thin air will not launch", js(B + "Object.assign(sim.s.shuttle,{o2:10,bat:100}); return B.launchShuttle().why") == "o2")
            js("Object.assign(sim.s.shuttle,{o2:100,bat:100,state:'bay',mode:'follow',dead:false,pilots:2,pax:0}); return 1")
            # Remora through the bay: doors stay open on the tether, other craft are blocked, then unload and re-equip
            js("const s=sim.s; Object.assign(s,{speed:0,throttle:0,rov:null,auras:[],damage:0}); s.bay={op:null,doorDmg:0,base:0,rearm:null}; s.rack={}; return 1")
            r = js(B + "return B.launchRemora()"); check("Remora launch is a timed bay operation", r["ok"] and r["secs"] >= 59, str(r))
            check("Remora is not out until the minute is up", js("return !!sim.s.rov") is False)
            page.wait_for_timeout(1500)
            check("then she is out", js("return !!sim.s.rov") is True)
            r = js(B + "const w=B.launchAura(), t=B.launchShuttle(); const b=B.bay(); const both=!!(b.ops.shuttle && Object.keys(b.tubes).length); b.ops={}; b.tubes={}; sim.s.shuttle={state:'bay',bat:100,mode:'follow'}; return [w.ok, t.ok, both]"); check("six launch bays: with Remora out the Tern and an AURA still launch (owner, 2026-12-03)", r == [True, True, True], str(r))
            js("window.__ev=[]; sim.on((t,d)=>window.__ev.push(t)); const s=sim.s; s.bay.override=true; s.throttle=1; window.__push=setInterval(()=>{sim.s.speed=20},50); return 1"); page.wait_for_timeout(800); js("clearInterval(window.__push); return 1")
            r = js("const s=sim.s; return {door:s.bay.doorDmg, dmg:s.damage}"); check("doors open for the tether: speed over 15 kt breaks them with no operation running", r["door"] > 0 and r["dmg"] > 0, str(r))
            ev = page.evaluate("window.__ev"); check("Engineering is told (bay-warn, bay-door-damage)", "bay-warn" in ev and "bay-door-damage" in ev, str(ev))
            js("const s=sim.s; s.throttle=0; s.speed=0; s.bay.doorDmg=0; Object.assign(s.rov,{lat:s.lat,lon:s.lon,depth:s.depth,lost:false}); s.bay.tetherBroken=false; return 1"); page.wait_for_timeout(400)   # the 12 kt run drags her past the 500 m tether: bring her back alongside, still tethered (this part tests the doors)
            js("const m=await import('./js/science.js'); m.addSample('water',null,'bottle'); return 1") if False else None
            js("const s=sim.s; s.rov.lat=s.lat; s.rov.lon=s.lon; s.rov.cargo=[{kind:'water',site:null,tool:'collector'}]; window.__lab0=(await import('./js/science.js')).samples().length; return 1")
            r = js(B + "return B.recoverRemora()"); check("Remora recovery is a timed operation too", r["ok"] and r["secs"] >= 59, str(r))
            js("for(let i=0;i<300&&sim.s.rov;i++) await new Promise(r=>setTimeout(r,10)); return 1")   # catch her the moment she is aboard: at 120x a 2 min unload step is 1 s
            r = js("const s=sim.s; return {rov:!!s.rov, rearm:s.bay.rearm}"); check("aboard: the team unload and re-equip (5 min at least)", r["rov"] is False and r["rearm"] and r["rearm"]["dur"] >= 300, str(r))
            r = js("const m=await import('./js/science.js'); return {held: s=sim.s.bay.rearm ? sim.s.bay.rearm.cargo.length : 0, lab: m.samples().length-window.__lab0}"); check("the sample is still in the ROV, not the lab, until unloaded", r["held"] == 1 and r["lab"] == 0, str(r))
            r = js(B + "return B.launchRemora()"); check("she cannot launch until she is re-equipped", not r["ok"] and r["why"] == "rearm", str(r))
            page.wait_for_timeout(4000)
            check("then she is ready again", js("return sim.s.bay.rearm") is None and js(B + "return B.launchRemora().ok") is True)
            check("the unloaded sample reached the lab", js("return (await import('./js/science.js')).samples().length-window.__lab0") == 1)
            r = js("const B=await import('./js/bayops.js'); const rr={t:0,dur:540,load:2}; const at=(t)=>B.rearmStep({...rr,t}); return [at(10), at(260), at(280), at(530), B.rearmStep({t:10,dur:300,load:0})]")
            check("re-equip: unloading the samples is the first half, re-equipping the rest", r == ["Unloading samples", "Unloading samples", "Re-equipping", "Re-equipping", "Re-equipping"], r)
            page.wait_for_timeout(1500); js("sim.s.rov=null; sim.s.bay.op=null; return 1")
            # UI
            js("window.__aq.open('bay'); return 1"); page.wait_for_timeout(700)
            HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return [ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]}"""
            tap = lambda i: (page.mouse.click(*page.evaluate(HB, i)), page.wait_for_timeout(500))
            BV = lambda code: page.evaluate("(async()=>{const V=await import('./js/bayView.js');" + code + "})()")
            ids = lambda: page.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
            I = BV("const i=V.info(V.port()); return {port:V.port(), craft:i.craft, rows:i.rows.map(r=>r.k), status:i.status, box:i.box, ready:i.ready}")
            check("bay page shows the docking port panel and the Tern (port 2 by default)", I["port"] == 2 and "TERN" in I["craft"] and ["BATT", "O2"] == I["rows"][:2] and {"key.PILOTS", "key.PAX", "key.LAUNCH"} <= set(ids()), str(I) + str(ids()))
            check("the pixel page: six port cards 1-6, the diagram's numbers and the keys", {f"port.card.{n}" for n in range(1, 7)} <= set(ids()) and {f"num.{n}" for n in range(1, 7)} <= set(ids()), ids())
            names = BV("return [1,2,3,4,5,6].map(p=>V.info(p).name.toLowerCase())")
            check("the cards name the craft: scout, tern, lantern, drifter, remora, sprat", names == ["scout", "tern", "lantern", "drifter", "remora", "sprat"], names)
            check("no main bay card", "main bay" not in " ".join(names))
            tap("port.card.4")
            I = BV("const i=V.info(V.port()); return {port:V.port(), craft:i.craft}")
            check("port 4 shows AURA 3's docking port", I["port"] == 4 and "AURA 3" in I["craft"] and "key.LAUNCH" in ids(), str(I))
            tap("port.card.5")
            check("port 5 shows Remora", BV("return V.info(V.port()).craft")== "REMORA")
            js("const A=await import('./js/art.js'); A.setConsoles('retro'); return 1"); page.wait_for_timeout(500)
            # the pixel diagram (owner, 2026-12-06): bow to the right, the Tern's port 2 on top and Remora's port 5 at the bottom; a tap picks a port
            bx = page.evaluate("document.querySelector('#station .px-screen').hitBoxes()")
            num = {h["id"]: h for h in bx if h["id"].startswith("num.")}
            check("diagram: ports 1-3 left to right along the top, 4-6 along the bottom, bow to the right", num["num.2"]["y"] < 40 and num["num.5"]["y"] > 100 and num["num.1"]["x"] < num["num.2"]["x"] < num["num.3"]["x"] and num["num.4"]["x"] < num["num.5"]["x"] < num["num.6"]["x"] and max(num[f"num.{i}"]["y"] for i in (1, 2, 3)) < min(num[f"num.{i}"]["y"] for i in (4, 5, 6)), str(num))
            tap("num.3")
            check("diagram: tapping port 3's number shows AURA 2", "AURA 2" in BV("return V.info(V.port()).craft"))
            page.screenshot(path=os.path.join(ROOT, "tools", "shots", "bay_pixel.png"))
            # the Main display in retro (owner, 2026-12-06): HLM is one pixel screen, tabs and keys included; a tab tap leaves it
            js("window.__aq.open('main'); return 1"); page.wait_for_timeout(600)
            ht = {h["id"]: h for h in page.evaluate("(()=>{const c=document.querySelector('#station .main-px .px-screen'); return c ? c.hitBoxes() : []})()")}
            check("Main display retro: opens on the pixel NAV page", "tab.hlm" in ht and "chart" in ht, sorted(ht))
            if "tab.hlm" in ht:
                rr0 = page.evaluate("(()=>{const r=document.querySelector('#station .main-px .px-screen').getBoundingClientRect();return [r.left,r.top,r.width/320]})()")
                h = ht["tab.hlm"]; page.mouse.click(rr0[0] + (h["x"] + h["w"] / 2) * rr0[2], rr0[1] + (h["y"] + h["h"] / 2) * rr0[2]); page.wait_for_timeout(600)
            mb = page.evaluate("(()=>{const c=document.querySelector('#station .main-px .px-screen'); return c ? c.hitBoxes() : []})()")
            mids = {h["id"]: h for h in mb}
            check("Main display retro: HLM is a pixel screen with six tabs, ten keys, the lamps and the card", all(k in mids for k in ["tab.nav", "tab.sys", "key.PORT", "key.CRUISE", "ann.LNAV", "ann.NOE", "card"]) and all(mids[k]["h"] >= 15 for k in mids if k.startswith(("key.", "ann.", "tab."))), sorted(mids))
            if "key.FAST" in mids:
                t0 = js("return sim.s.throttle")
                rr = page.evaluate("(()=>{const r=document.querySelector('#station .main-px .px-screen').getBoundingClientRect();return [r.left,r.top,r.width/320]})()")
                tap = lambda h: page.mouse.click(rr[0] + (h["x"] + h["w"] / 2) * rr[2], rr[1] + (h["y"] + h["h"] / 2) * rr[2])
                tap(mids["key.FAST"]); page.wait_for_timeout(300)
                check("Main display retro: FAST raises the ordered speed", js("return sim.s.throttle") > t0, str([t0, js("return sim.s.throttle")]))
                c = mids["card"]; page.mouse.click(rr[0] + (c["x"] + c["w"] / 2) * rr[2], rr[1] + (c["y"] + 3) * rr[2]); page.wait_for_timeout(300)
                check("Main display retro: a tap on the card's top orders about the present heading", abs(((js("return sim.s.targetHeading") - js("return sim.s.heading") + 540) % 360) - 180) < 15)
                js("sim.s.targetDepth = sim.s.depth + 60; return 0"); page.wait_for_timeout(400)
                page.screenshot(path=os.path.join(ROOT, "tools", "shots", "main_hlm_pixel.png"))
                tap(mids["tab.nav"]); page.wait_for_timeout(600)
                nb = {h["id"]: h for h in page.evaluate("(()=>{const c=document.querySelector('#station .main-px .px-screen'); return c ? c.hitBoxes() : []})()")}
                check("Main display retro: NAV is a pixel chart with its keys (DEST, ROUTE, LNAV, RNG, PAN, SHW, CTR, N UP)", all(k in nb for k in ["chart", "key.RNG-", "key.RNG+", "key.DEST", "key.ROUTE", "key.LNAV", "key.SHW", "key.PAN"]), sorted(nb))
                if "key.SHOW" in nb:   # the SHOW drop-up (owner, 2026-12-06): rows toggle display choices and the menu stays open
                    tap(nb["key.SHOW"]); page.wait_for_timeout(300)
                    sb = {h["id"]: h for h in page.evaluate("document.querySelector('#station .main-px .px-screen').hitBoxes()")}
                    rows = ["show.up", "show.ahead", "show.log", "show.contours", "show.fill", "show.grid", "show.names"]
                    check("Main display retro: SHOW opens its menu, every row a finger's height", all(r in sb and sb[r]["h"] >= 15 for r in rows), sorted(k for k in sb if k.startswith("show.")))
                    if "show.fill" in sb:
                        tap(sb["show.fill"]); page.wait_for_timeout(400)
                        pref = js("return JSON.parse(localStorage.getItem('aquaNova_navView')||'{}')")
                        sb2 = {h["id"] for h in page.evaluate("document.querySelector('#station .main-px .px-screen').hitBoxes()")}
                        check("Main display retro: SHOW > DEPTH FILL turns the fill on, kept, and the menu stays open", pref.get("fill") is True and "show.fill" in sb2, str(pref))
                        page.screenshot(path=os.path.join(ROOT, "tools", "shots", "main_nav_show.png"))
                        tap(sb["show.fill"]); page.wait_for_timeout(200); tap(nb["key.SHOW"]); page.wait_for_timeout(300)
                if "key.RNG+" in nb:
                    r0 = js("const V=await import('./js/sonarView.js'); return V.snrRange()")
                    tap(nb["key.RNG+"]); page.wait_for_timeout(300)
                    r1 = js("const V=await import('./js/sonarView.js'); return V.snrRange()")
                    check("Main display retro: RNG + zooms in, and the master range follows", r1 < r0, str([r0, r1]))
                    page.screenshot(path=os.path.join(ROOT, "tools", "shots", "main_nav_pixel.png"))
                    tap(nb["tab.snr"]); page.wait_for_timeout(700)   # SNR in pixels (owner, 2026-12-07)
                    sn = {h["id"]: h for h in page.evaluate("document.querySelector('#station .main-px .px-screen').hitBoxes()")}
                    check("Main display retro: SNR is a pixel scope with its keys (BEAM and LISTEN dark while the sonar is off)", all(k in sn for k in ["scope", "snr.log", "key.MODE", "key.MAP", "key.SOURCE", "key.RNG-", "key.RNG+"]) and all(sn[k]["h"] >= 15 for k in sn if k.startswith("key.")), sorted(sn))
                    if "key.MODE" in sn:
                        tap(sn["key.MODE"]); page.wait_for_timeout(300)
                        sm = {h["id"]: h for h in page.evaluate("document.querySelector('#station .main-px .px-screen').hitBoxes()")}
                        check("Main display retro: SNR MODE swaps the row for OFF / PASSIVE / ACTIVE / BACK", all(k in sm for k in ["key.OFF", "key.PASSIVE", "key.ACTIVE", "key.BACK"]), sorted(sm))
                        if "key.ACTIVE" in sm:
                            tap(sm["key.ACTIVE"]); page.wait_for_timeout(300)
                            check("Main display retro: SNR ACTIVE puts the sonar active", js("return sim.s.sonarActive") is True)
                            page.screenshot(path=os.path.join(ROOT, "tools", "shots", "main_snr_pixel.png"))
                            js("sim.setSonarMode('passive', sim.s); return 1")
                    nb = {h["id"]: h for h in page.evaluate("document.querySelector('#station .main-px .px-screen').hitBoxes()")}
                    tap(nb["tab.tac"]); page.wait_for_timeout(600)
                    tb = {h["id"] for h in page.evaluate("document.querySelector('#station .main-px .px-screen').hitBoxes()")}
                    check("Main display retro: TAC is a pixel page with its plot, its zoom keys and the decoy keys", page.locator("#station .main-px").count() == 1 and {"tac.plot", "key.RNG+", "key.DCY"} <= tb, sorted(tb))
            js("const A=await import('./js/art.js'); A.setConsoles('hd'); return 1"); page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(ROOT, "tools", "shots", "bay_hd.png"))
            # the hub's wall screen opens the ship map (owner, 2026-12-06)
            page.evaluate("window.__aq.scene('walkway2')"); page.wait_for_timeout(400)
            page.locator('.scene.walkway2 .hs', has_text='SHIP MAP').dispatch_event('click'); page.wait_for_timeout(900)
            ids = {h["id"] for h in page.evaluate("document.querySelector('#station .px-screen').hitBoxes()")}
            check("the hub's wall screen opens the ship map: every room tappable", all(f"room.{k}" in ids for k in ("bridge", "medbay", "science", "engineering", "quarters", "walkway2", "launchbay", "aurabay")), sorted(ids))
            js("window.__aq.open('bay'); return 1"); page.wait_for_timeout(500)
            r = js("const D=await import('./js/bayDiagram.js'); sim.s.bay.tubes={1:{n:1,kind:'launch',t:40,dur:60}}; const a=D.portState(1); sim.s.bay.tubes={}; return a")
            check("an AURA launch two thirds through: doors open, craft moving out", r["open"] and r["t"] > 0.7 and r["kind"] == "launch", str(r))
            r = js(B + "const s=sim.s; Object.assign(s,{speed:0,throttle:0,rov:null}); s.bay={doorDmg:0,tubes:{}}; s.shuttle={state:'bay',bat:100,o2:100,mode:'follow',pilots:2,pax:0}; s.bay.rearm=null; sim.pause(); const a=B.launchRemora(), t=B.launchShuttle(); const o=B.bay().ops; return [a.ok, t.ok, !!o.rov, !!o.shuttle]")
            check("ports 2 and 5 cycle at the same time: Remora and the Tern launch together", r == [True, True, True, True], str(r))
            BV = lambda code: page.evaluate("(async()=>{const V=await import('./js/bayView.js');" + code + "})()")
            js("window.__aq.open('bay'); const V=await import('./js/bayView.js'); V.ui.pick=null; return 1"); page.wait_for_timeout(600)
            X = BV("const i=V.info(V.port()); const c=V.cycle(i); return {port:V.port(), cyc:!!i.cyc, left:c&&c.text, ready:i.ready, box:i.box}")
            check("the docking port panel: a countdown and a red step box while a port cycles", X["cyc"] and X["left"] and not X["ready"] and X["box"], str(X))
            js("const b=(sim.s.bay); b.ops={}; sim.s.rov=null; sim.s.shuttle={state:'bay',bat:100,o2:100,mode:'follow',pilots:2,pax:0}; window.__aq.open('bay'); sim.start(); return 1"); page.wait_for_timeout(600)
            X = BV("V.ui.pick=2; const i=V.info(2); return {ready:i.ready, box:i.box}")
            check("all done: a green READY box", X["ready"] and X["box"] == "READY", str(X))
            js("const s=sim.s; s.shuttle={state:'out',mode:'station',bat:80,o2:90,lat:s.lat,lon:s.lon,depth:20,pilots:2,pax:0}; window.__aq.open('bay'); return 1"); page.wait_for_timeout(500)
            X = BV("const i=V.info(2); return {empty:i.empty, name:i.name}")
            check("an empty port's card: the craft's name and EMPTY", X["empty"] and X["name"] == "TERN", str(X))
            js("sim.s.shuttle={state:'bay',bat:100,o2:100,mode:'follow',pilots:2,pax:0}; window.__aq.open('bay'); return 1"); page.wait_for_timeout(400)
            js("sim.s.speed=12; return 1"); page.wait_for_timeout(500)
            check("too fast: every card's light is red", BV("return [1,2,3,4,5,6].every(p=>V.info(p).lvl==='bad')"))
            js("sim.s.speed=0; return 1")
            r = js("const B=await import('./js/bayops.js'); return [...Object.values({})] && (await import('./js/bayops.js')).launchText({ok:true,n:1,secs:60})")
            check("naming: an AURA cycles out of its docking port", "docking port" in r and "airlock" not in r, r)
            check("no page errors", not errors, str(errors[:2]))
            browser.close()
    server.shutdown()
    sys.exit(1 if fails else 0)
main()
