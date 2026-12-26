#!/usr/bin/env python3
"""The engineering computer (docs/ENGINEERING.md): healthy = unchanged ship; relays, scrubbers, O2, fusion drive, fire, flooding,
bulkheads, repairs, emergency blow, and the page.   python3 tools/eng_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)

def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    errors = []
    with sync_playwright() as p:
        browser = smoke.launch(p)
        page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        js = lambda code: page.evaluate("(async()=>{const S=await import('./js/sim.js'); const sim=S.sim; const E=await import('./js/engineering.js');" + code + "})()")
        page.goto(base + "?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=15000)
        page.tap("#board-btn"); page.wait_for_timeout(900)
        page.is_visible(".modal .btn") and page.tap(".modal .btn")
        fresh = "const s=sim.s; s.eng=null; S.setTimeScale(1); Object.assign(s,{docked:false,at:null,lat:40.2,lon:-72.0,depth:100,targetDepth:100,speed:0,throttle:0,heading:0,cruise:false,damage:0,oxygen:100,scrubbers:100,battery:100,sonar:true,lights:true,auras:[],rov:null}); E.eng();"
        run = lambda secs: js(f"for(let i=0;i<{int(secs/60)};i++) sim.step(60); return 1")
        # healthy: nothing changes
        js(fresh); run(3600)
        r = js("const s=sim.s, e=E.eng(); return {co2x:e.co2x, tank:e.o2tank, o2:s.oxygen, water:e.water, cabin:e.cabin}")
        check("healthy and on: no extra CO2, O2 tank and air full, water full, cabin at 21 C", r["co2x"] == 0 and r["tank"] == 100 and r["o2"] > 99 and r["water"] == 100 and abs(r["cabin"] - 21) < 0.5, r)
        # relays
        r = js(fresh + "E.setRelay('C', false); sim.step(1); const sonar=s.sonar; E.setRelay('C', true); E.setRelay('A', false); s.throttle=1; for(let i=0;i<30;i++) sim.step(1); const sp=s.speed; E.setRelay('A', true); for(let i=0;i<30;i++) sim.step(1); return {sonar, sp, sp2:s.speed}")
        check("relay C open: the sonar goes off", r["sonar"] is False, r)
        check("relay A open: no propulsion; closed again: she moves", r["sp"] < 0.5 and r["sp2"] > 1, r)
        # scrubbers and O2
        r = js(fresh + "const c0=s.co2; E.setScrub('off'); for(let i=0;i<60;i++) sim.step(60); const c1=s.co2; E.setScrub('normal'); for(let i=0;i<60;i++) sim.step(60); return {c0, c1, c2:s.co2}")
        check("scrubbers off submerged: CO2 climbs about 0.5% an hour; both banks clear it", r["c1"] - r["c0"] > 0.4 and r["c2"] < r["c1"] - 0.3, r)
        r = js(fresh + "E.setOn('o2', false); for(let i=0;i<120;i++) sim.step(60); const t=E.eng().o2tank, o=s.oxygen; return {t, o}")
        check("O2 generator off submerged: the O2 tank goes down first", r["t"] < 90 and r["o"] > 99, r)
        # fusion drive
        r = js(fresh + "E.setOn('fusion', false); const x=sim.setCruise(true); return {why:x.why}")
        check("fusion drive on standby: super cruise refused", r["why"] == "fusion", r)
        # fire
        r = js(fresh + "sim.hurt(10,'test'); sim.step(1); const fire=!!E.eng().fire; for(let i=0;i<25;i++) sim.step(1); return {fire, after:!!E.eng().fire, agent:E.eng().agent}")
        check("a hard hit starts a fire; armed suppression puts it out (agent used)", r["fire"] and not r["after"] and r["agent"] == 75, r)
        r = js(fresh + "for(let i=0;i<31;i++) sim.step(1); E.setArmed(false); sim.hurt(10,'test'); for(let i=0;i<60;i++) sim.step(1); const burning=!!E.eng().fire; const x=E.discharge(); return {burning, ok:x.ok, out:!E.eng().fire}")
        check("disarmed: the fire burns until the Captain discharges", r["burning"] and r["ok"] and r["out"], r)
        # flooding and bulkheads
        r = js(fresh + "for(let i=0;i<31;i++) sim.step(1); E.setArmed(true); sim.hurt(14,'test'); E.standDown('bulkheads'); for(let i=0;i<30;i++) sim.step(1); const e=E.eng(), c=e.leak.fwd?'fwd':'aft'; const d0=s.damage; for(let i=0;i<20;i++) sim.step(1); const d1=s.damage; for(let i=0;i<45;i++) sim.step(1); const auto=!e.bulk[c]; const d2=s.damage; for(let i=0;i<3;i++) sim.step(60); const d3=s.damage; return {leak:e.leak[c], c, d0, d1, d2, d3, auto, bh:e.health.bulkheads}")
        check("a very hard hit opens a leak; with the bulkhead open the hull suffers", r["leak"] and r["d1"] > r["d0"], r)
        check("left open, the damage-control crew close the bulkhead after a minute", r["auto"], r)
        check("closed, the flooding is contained (no more hull loss)", abs(r["d3"] - r["d2"]) < 0.01, r)
        r = js("const e=E.eng(); const x=E.repair('bulkheads'); for(let i=0;i<120;i++) sim.step(60); return {ok:x.ok, leak:e.leak.fwd||e.leak.aft, flood:Math.max(e.flood.fwd,e.flood.aft), hp:e.health.bulkheads}")
        check("repairing Bulkheads seals the leak and the pumps clear the water", r["ok"] and not r["leak"] and r["flood"] == 0 and r["hp"] >= 85, r)   # at sea it is patched to 85% (owner, 2026-11-30); a dock does the rest
        # damage control (owner, 2026-12-08): a team goes to the leak by itself, the sealed compartment is held by the pump, the leak is plugged in minutes, one report
        r = js(fresh + "for(let i=0;i<31;i++) sim.step(1); window.__reps=[]; sim.on((t,d)=>{ if(t==='eng-report') window.__reps.push(d); }); const e=E.eng(); e.health.water=40; sim.hurt(14,'test'); sim.step(1); const c=e.leak.fwd?'fwd':'aft'; const first=e.repairs[0]&&e.repairs[0].id; const iss=E.issues(); const rep=window.__reps.length; for(let i=0;i<70;i++) sim.step(1); const fl1=e.flood[c]; for(let i=0;i<30;i++) sim.step(1); const fl2=e.flood[c]; const open=e.leak[c]; for(let i=0;i<200;i++) sim.step(1); return {first, top:iss[0].kind, rep, closed:!e.bulk[c], fl1, fl2, open, leak:e.leak[c], flood:e.flood[c], list:E.issues().map(x=>x.title)}")
        check("a leak: a team goes to the Bulkheads by itself and the board puts flooding first", r["first"] == "bulkheads" and r["top"] in ("flood", "fire"), r)
        check("one damage report, not three", r["rep"] == 1, r)
        check("sealed off, the flooding falls while the leak is still open", r["closed"] and r["fl2"] < r["fl1"] and r["open"], r)
        check("the team plugs the leak within about four minutes and the pump clears the water", not r["leak"] and r["flood"] < 5, r)
        r = js(fresh + "const e=E.eng(); E.setArmed(true); e.fire={comp:'aft',t:0,ready:false}; const a=E.fireIntensity(); e.fire.t=10; const b=E.fireIntensity(); E.setArmed(false); const c=E.fireIntensity(); e.fire=null; return [a,b,c,E.fireIntensity()]")
        check("fire intensity falls as suppression works, stays full with none, 0 with no fire", r[0] == 1 and 0.4 < r[1] < 0.6 and r[2] == 1 and r[3] == 0, r)
        # general alarm: sounded before the casualty, the crew answer faster; not sounded, the crew sound it themselves
        r = js(fresh + "for(let i=0;i<31;i++) sim.step(1); const a=E.soundAlarm('captain'); const red=document.body.classList.contains('general-alarm'); sim.hurt(10,'test'); for(let i=0;i<9;i++) sim.step(1); return {ok:a.ok, red, out:!E.eng().fire}")
        check("general alarm sounded: red lighting, and a fire is out in 8 s (not 20)", r["ok"] and r["red"] and r["out"], r)
        r = js("const x=E.secureAlarm(); for(let i=0;i<31;i++) sim.step(1); E.eng().casualty=false; const red=document.body.classList.contains('general-alarm'); sim.hurt(10,'test'); for(let i=0;i<9;i++) sim.step(1); return {ok:x.ok, red, on:E.alarmOn(), burning:!!E.eng().fire}")
        check("secured: normal lighting; a new fire sounds the alarm by itself but burns longer", r["ok"] and not r["red"] and r["on"] and r["burning"], r)
        r = js("const e=E.eng(); e.fire={comp:'aft',t:0}; e.casualty=true; E.soundAlarm('captain'); const x=E.secureAlarm(); sim.emit('tick',{}); return {ok:x.ok, cas:x.casualty, on:E.alarmOn(), still:!!e.casualty}")
        check("the alarm can be cancelled during a fire; the casualty stays on record", r["ok"] and r["cas"] and not r["on"] and r["still"], r)
        r = js(fresh + "for(let i=0;i<31;i++) sim.step(1); E.soundAlarm(); sim.hurt(14,'test'); for(let i=0;i<30;i++) sim.step(1); const e=E.eng(), c=e.leak.fwd?'fwd':'aft'; for(let i=0;i<16;i++) sim.step(1); return {leak:e.leak[c], closed:!e.bulk[c]}")
        check("alarm already sounding: damage control close a flooding bulkhead in 15 s", r["leak"] and r["closed"], r)
        # repairs: two teams, 25 an hour
        r = js(fresh + "const e=E.eng(); e.health.water=50; e.health.hvac=50; e.health.air=50; const a=E.repair('water'), b=E.repair('hvac'), c=E.repair('air'); for(let i=0;i<60;i++) sim.step(60); return {a:a.ok, b:b.ok, c:c.why, w:e.health.water}")
        check("two damage-control teams; a third job waits", r["a"] and r["b"] and r["c"] == "teams", r)
        check("a team restores about 25 health an hour", 73 <= r["w"] <= 77, r)
        # emergency blow
        r = js(fresh + "const x=E.blow(); return {ok:x.ok, tgt:s.targetDepth, air:E.eng().air}")
        check("emergency blow: surfaces and uses 60% of the air charge", r["ok"] and r["tgt"] == 0 and r["air"] == 40, r)
        # the page
        js(fresh + "return 1")
        page.evaluate("window.__aq.scene('engineering')"); page.wait_for_timeout(300)
        page.locator('.scene.engineering .hs', has_text='ENGINEERING CONSOLE').dispatch_event('click'); page.wait_for_timeout(700)
        page.wait_for_timeout(500)
        # the page is one 320x240 pixel canvas (owner, 2026-12-06): tap areas are listed by the canvas itself
        def tap(hid):
            boxes = page.evaluate("document.querySelector('#station .px-screen').hitBoxes()")
            b = next((h for h in boxes if h["id"] == hid), None)
            if not b: return False
            r = page.evaluate("(()=>{const r=document.querySelector('#station .px-screen').getBoundingClientRect();return [r.left,r.top,r.width/320]})()")
            page.touchscreen.tap(r[0] + (b["x"] + b["w"] / 2) * r[2], r[1] + (b["y"] + b["h"] / 2) * r[2]); page.wait_for_timeout(250)
            return True
        ids = {h["id"] for h in page.evaluate("document.querySelector('#station .px-screen').hitBoxes()")}
        check("the Engineering console opens the pixel engineering computer: seven group cards",
              all(f"card.{k}" in ids for k in ("life", "ballast", "propulsion", "repairs", "emergency", "reactor", "electronics")), sorted(ids))
        hd = page.evaluate("(()=>{const c=document.querySelector('#station .px-screen'); return [c.width, c.height, c.classList.contains('hd')]})()")
        check("HD is the standard: the engineering computer draws on a 4:3 HD canvas (sized to its box in device pixels since the performance work, 2026-12-14)", hd[2] is True and hd[0] * 3 == hd[1] * 4 and hd[0] >= 640, hd)
        # the whole game is one picture (CLAUDE.md, owner 2026-12-07): 1180x820 at 2x -> n = 6, 960x720 CSS, centred; the console fills it
        pic = page.evaluate("(()=>{const c=document.querySelector('#station .px-screen').getBoundingClientRect(); return [c.left, c.top, c.width, c.height]})()")
        check("the picture is 320x240 times 6 device pixels (960x720), centred, and the console fills it", [round(v) for v in pic] == [110, 50, 960, 720], pic)
        page.evaluate("(async()=>{const A=await import('./js/art.js'); A.setBezel(true);})()"); page.wait_for_timeout(300)
        bz = page.evaluate("(()=>{const b=document.getElementById('bezel'); if (!b || b.hidden) return null; const r=b.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]})()")
        check("Monitor bezel on: the case runs from the picture to every edge of the screen", bz is not None and bz[0] <= 0 and bz[1] <= 0 and bz[2] >= 1180 and bz[3] >= 820, bz)
        page.evaluate("(async()=>{const A=await import('./js/art.js'); A.setBezel(false);})()"); page.wait_for_timeout(300)
        check("bezel off: the case goes", page.evaluate("(()=>{const b=document.getElementById('bezel'); return !b || b.hidden})()"))
        pm = page.evaluate("(()=>{const c=document.querySelector('#station .px-screen').getBoundingClientRect(), t=document.querySelector('#station .st-title'), ins=(e)=>{const r=e.getBoundingClientRect(); return r.left>=c.left && r.top>=c.top && r.right<=c.right && r.bottom<=c.bottom}; return {mode:document.querySelector('#station').classList.contains('px-mode'), title:getComputedStyle(t).display, back:ins(document.querySelector('#station .st-head .btn')), ped:ins(document.querySelector('#ped-btn'))}})()")
        check("a pixel console has no header strip; back and PED float inside the picture", pm["mode"] and pm["title"] == "none" and pm["back"] and pm["ped"], pm)
        # the ship schematic: tapping a part on the ship drives the model
        tap("card.propulsion"); tap("prop.stbd")
        r = js("return {stbd:E.part('prop.stbd'), jf:E.jetFactor()}")
        check("schematic: tapping the starboard jet pump stops it (half thrust)", r["stbd"] is False and abs(r["jf"] - 0.5) < 0.01, r)
        tap("card.reactor"); tap("prop.coolant")
        check("schematic: stopping the coolant pump takes the fusion drive down", js("return E.fusionOk()") is False)
        tap("card.electronics"); tap("relayC")
        check("schematic: tapping relay C opens it", js("return E.eng().relays.C") is False)
        tap("card.life"); tap("tab.scrubbers"); tap("scrub.b")
        check("schematic: a tap on scrubber bank B (on at the start, B-123) shuts it: half rate", js("return E.eng().scrubMode") == "half")
        tap("card.emergency"); tap("tab.bulkheads"); tap("door.fwd")
        check("schematic: tapping the forward door shuts it", js("return E.eng().bulk.fwd") is False)
        js("E.eng().health.water=40; return 1"); tap("card.life"); tap("tab.water"); tap("repair")
        check("strip: REPAIR sends a team to the chosen system", js("return E.eng().repairs.some(r=>r.id==='water')"))
        tap("card.emergency"); tap("alarm")
        check("Emergency: GEN ALARM sounds the alarm", js("return E.alarmOn()"))
        tap("alarm")
        check("Emergency: tapped again, it secures", js("return E.alarmOn()") is False)
        tap("card.repairs")
        check("work list opens in place of the ship", page.evaluate("document.querySelector('#station .px-screen').hitBoxes().every(h=>!h.near)"))
        check("no page errors", not errors, str(errors))
        browser.close()
    server.shutdown()
    print(f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
if __name__ == "__main__":
    main()
