#!/usr/bin/env python3
"""Sonar modes (owner, 2026-11-29): passive focused beam, listen sweep, directed ping, mapping sonar on/off, the loud 8 nm map sweep,
and track designations S1, S2... with the track log.   python3 tools/sonar_modes_test.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("sonar_modes_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import detlab
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(window.__lab) window.__lab.det();const S=await import('./js/sonar.js');const sf=(await import('./js/seafloor.js')).seafloor;const g=(await import('./js/persist.js')).gameState;" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    detlab.install(pg)   # fixed dice, the real sea silenced (tools/detlab.py, T-14)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.6,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:20,targetDepth:20,heading:0,targetHeading:0,auras:[],hull:100}); sim.setSonarMode('passive'); sim.setBeam(null); return 1")
    js("window.__lab.quiet(); window.__lab.noon(); return 1")
    SHIP = "const traffic=T.traffic; const s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); const A=at(%s,%s); traffic.cand=[{id:'t:9',kind:'%s',faction:'x',factionName:'X',stance:'%s',label:'Container ship',size:3,kt:10,A,B:A,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV Test',mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9}]; traffic.known.delete('t:9'); traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); for(let i=0;i<3;i++) sim.step(1); return 1"
    heard = lambda: js("return S.contactsFor('ship').filter(c=>c.id==='ship:t:9' && !c.lost).length") == 1
    js(SHIP % ("18", "0", "cargo", "neutral"))
    check("a loud ship 18 nm north is out of the all-round passive ear", not heard())
    js("sim.setBeam(0); for(let i=0;i<3;i++) sim.step(1); return 1")
    check("focus the beam north: heard", heard())
    js("sim.setBeam(90); for(let i=0;i<4;i++) sim.step(1); return 1")
    js(SHIP % ("10", "0", "cargo", "neutral"))
    check("beam east: a ship 10 nm north is lost (less outside the beam)", not heard())
    js("sim.setBeam(null); for(let i=0;i<3;i++) sim.step(1); return 1")
    check("all round again: heard at 10 nm", heard())
    # listen sweep: a ship 18 nm east is heard once the turning beam has passed 090
    js(SHIP % ("0", "18", "cargo", "neutral"))
    js("sim.startListen(); sim.step(1); sim.step(1); return 1")
    early = heard()
    js("for(let i=0;i<9;i++) sim.step(1); return 1")
    check("listen sweep: heard once the beam has passed its bearing", not early and heard(), f"early={early}")
    # directed ping: only ships inside the beam hear it
    js("sim.s.listen=null; sim.setSonarMode('passive'); return 1")
    js(SHIP % ("0", "20", "poacher", "hostile"))
    r = js("sim.setBeam(0); sim.setSonarMode('active'); sim.step(1); return !!T.traffic.cand[0].spooked")
    check("a ping directed north is not heard by a poacher to the east", r is False)
    r = js("sim.setSonarMode('passive'); sim.setBeam(90); sim.setSonarMode('active'); sim.step(1); return !!T.traffic.cand[0].spooked")
    check("directed east, she hears it and runs", r is True)
    # the loud map sweep
    js("sim.setSonarMode('passive'); sim.setBeam(null); return 1")
    js(SHIP % ("0", "20", "poacher", "hostile"))
    r = js("T.traffic.cand[0].spooked=false; sf.clearChart(); S.setSource('ship'); S.startMapSweep(); const c0=sf.chartedCount(); for(let i=0;i<9;i++) sim.step(1); const c1=sf.chartedCount(); for(let i=0;i<60;i++) sim.step(1); return {sp: !!T.traffic.cand[0].spooked, c0, c1, c2: sf.chartedCount(), sweep: !!S.snr().sweep}")
    check("a full map sweep is loud: a poacher 20 nm off runs", r["sp"] is True, r)
    check("the map sweep charts outward as its pulse radiates (a quarter of the way charts much less than the whole)", r["c0"] < r["c1"] < r["c2"] * 0.5 and not r["sweep"], r)
    js("S.stopSweep(); return 1")
    # mapping on/off
    r = js("sim.setMapping(false); const a=sf.chartedCount(); sim.s.lat+=0.2; sim.step(0.1); const b2=sf.chartedCount(); sim.setMapping(true); sim.s.lat+=0.2; sim.step(0.1); return [a,b2,sf.chartedCount()]")
    check("mapping sonar off: nothing new charted; on: charted again", r[0] == r[1] and r[2] > r[1], r)
    # normal mapping charts its whole ring at once, and never past the dashed ring (owner, 2026-11-30)
    r = js("sim.setSonarMode('passive'); sim.setMapping(true); sim.s.lat-=0.3; sf.clearChart(); sim.step(0.2); const a=sf.chartedCount(); for(let i=0;i<4;i++) sim.step(1); return {a, b: sf.chartedCount()}")
    check("normal mapping charts its ring at once", r["a"] > 0 and r["a"] == r["b"], r)
    # track designations
    js("sim.s.lat-=0.4; sim.setSonarMode('passive'); return 1")
    js("window.__notes=[]; document.addEventListener('notice', e=>window.__notes.push(e.detail.text+'/'+(e.detail.sub||''))); return 1")
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(300)
    js("T.traffic.cand=[]; for(let i=0;i<310;i++) sim.step(1); return 1")   # let the earlier contact fade first, so this one is new
    js(SHIP % ("6", "0", "cargo", "neutral"))   # outside 4 nm: heard but not identified
    r = js("const c=S.contactsFor('ship').find(c=>c.id==='ship:t:9'); return {d: c && c.desig, log: S.trackLog().map(t=>t.d), notes: window.__notes}")
    check("a new contact gets the next Sierra number", r["d"] and r["d"].startswith("S"), r)
    check("the notice names it, with the bearing below", any(n.startswith("NEW CONTACT S") and "/BEARING" in n for n in r["notes"]), r)
    check("it is in the track log", r["d"] in r["log"], r)
    d1 = r["d"]
    r = js("T.traffic.cand=[]; for(let i=0;i<310;i++) sim.step(1); return window.__notes")
    check("when it fades, the notice names the track", any(n.startswith(f"{d1} FADED") for n in r), r[-3:])
    r = js((SHIP % ("6", "0", "cargo", "neutral")).replace("return 1", "const L=S.contactsFor('ship'), held=new Set(L.filter(c=>c.id!=='ship:t:9').map(c=>c.desig)); let n=1; while(held.has('S'+n)) n++; return {d: L.find(c=>c.id==='ship:t:9').desig, want: 'S'+n}"))
    check("a new contact takes the lowest free number (numbers are reused once dropped)", r["d"] == r["want"], r)
    # Target Motion Analysis: a bearing-only contact gains a range from the ship's movement across the bearing
    js("T.traffic.cand=[]; for(let i=0;i<310;i++) sim.step(1); sim.setBeam(null); return 1")
    js(SHIP % ("8", "0", "cargo", "neutral"))
    r = js("for(let i=0;i<150;i++) sim.step(1); const c=S.contactsFor('ship').find(c=>c.id==='ship:t:9'); return {pos: !!(c&&c.pos), t: S.tmaFor('ship:t:9')}")
    check("holding still, bearings alone give no range yet", r["pos"] is False, r)
    r = js("const k=Math.cos(sim.s.lat*Math.PI/180)*60; for(let i=0;i<20;i++){ sim.s.lon += 0.1/k; T.traffic.candKey=(()=>{const c=T.traffic.cfg.cell_nm;return Math.floor(sim.s.lon/(c/(60*0.82)))+','+Math.floor(sim.s.lat/(c/60))})(); sim.step(1); } const c=S.contactsFor('ship').find(c=>c.id==='ship:t:9'); const tw=(await import('./js/sim.js')).toward; return {q: c&&c.pos&&c.pos.tma, est: c&&c.range, real: tw(sim.s, T.traffic.cand[0].A).nm}")
    check("moving 2 nm across the bearing gives a TMA solution", r["q"] and r["q"] >= 0.5, r)
    check("the estimate is near the real range (within 35%)", r["est"] and abs(r["est"] - r["real"]) <= 0.35 * r["real"], r)
    r = js("const k=Math.cos(sim.s.lat*Math.PI/180)*60; for(let i=0;i<30;i++){ sim.s.lon += 0.1/k; T.traffic.candKey=(()=>{const c=T.traffic.cfg.cell_nm;return Math.floor(sim.s.lon/(c/(60*0.82)))+','+Math.floor(sim.s.lat/(c/60))})(); sim.step(1); } const c=S.contactsFor('ship').find(c=>c.id==='ship:t:9'); const tw=(await import('./js/sim.js')).toward; return {q: c.pos.tma, est: c.range, real: tw(sim.s, T.traffic.cand[0].A).nm, log: S.trackLog().find(t=>t.id==='ship:t:9')}")
    check("more movement firms it up (better quality, closer range)", r["q"] > 0.8 and abs(r["est"] - r["real"]) <= 0.15 * r["real"], r)
    check("the track log shows the TMA quality", r["log"] and r["log"].get("tma"), r["log"])
    # the controls
    ACT = {"360°": "beam()", "Passive": "setMode('passive')", "Active": "setMode('active')"}   # the sonar's controls are on the Sensors console (no SNR page on the Captain's desk: owner, B-107)
    tap = lambda t: js("(await import('./js/sonarView.js')).snrAct." + ACT[t] + "; return 1")
    tap("360°"); pg.wait_for_timeout(200)
    check("Beam focuses (on the heading)", js("return sim.s.beam") == 0)
    pg.evaluate("window.__aq.open('sensors')"); pg.wait_for_timeout(700)   # the SONAR page is a canvas page: the scope and the contact list are hit areas
    HB = """([id,fx,fy])=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w*fx)*s,oy+(h.y+h.h*fy)*s]:null}"""
    keys = pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id)")
    check("the Sensors console has Mode, Beam, Map and Source", all(k in keys for k in ["key.MODE", "key.BEAM", "key.MAP", "key.SOURCE"]), keys)
    pg.mouse.click(*pg.evaluate(HB, ["scope", 0.8, 0.5])); pg.wait_for_timeout(300)   # due east of the scope's centre (track up, heading 000)
    b2 = js("return sim.s.beam")
    check("a tap on the scope aims the beam at that bearing", b2 is not None and abs(((b2 - 90 + 540) % 360) - 180) <= 15, str(b2))
    # a tap on a contact with a focused beam selects it AND centres the beam on it; a second tap keeps it (owner, 2026-12-03)
    js(SHIP % ("5", "0", "cargo", "neutral")); pg.wait_for_timeout(400)
    js("sim.setBeam(90); return 1"); pg.wait_for_timeout(500)
    ids = pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
    sc = pg.evaluate("""()=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id==='scope');return {cx:ox+(h.x+h.w/2)*s, cy:oy+(h.y+h.h/2)*s, R:Math.min(h.w,h.h)/2*s*0.9}}""")
    pg.mouse.click(sc["cx"], sc["cy"] - sc["R"] * 0.35); pg.wait_for_timeout(300); r = 1   # the contact is due north: tap along its bearing line
    r2 = js("return {beam: sim.s.beam, sel: S.snr().sel}")
    check("focused: a tap on a contact selects it and centres the beam on it", r and r2["sel"] == "ship:t:9" and abs(((r2["beam"] - 0 + 540) % 360) - 180) <= 8, f"{r} {r2}")
    js("S.select(S.snr().sel); return 1")
    # each AURA runs its own sonar: pick it as Source, then Mode and Beam work on it
    js("T.traffic.cand=[]; sim.setBeam(null); sim.setSonarMode('passive'); const r=sim.deployAura(); S.setSource(r.n||sim.s.auras[0].n); return 1"); pg.wait_for_timeout(400)
    js("for(let i=0;i<120;i++) sim.step(0.5); return 1")   # the AURA eases out to its place in the screen (it no longer jumps: owner B-016)
    tap("Passive"); pg.wait_for_timeout(150); tap("Active"); pg.wait_for_timeout(200)
    r = js("const n=S.snr().src, e=sim.ear(n); return {n, a: e && e.sonarActive, ship: sim.s.sonarActive}")
    check("with an AURA as Source, Active makes that AURA active (not the ship)", r["n"] != "ship" and r["a"] is True and r["ship"] is False, r)
    tap("360°"); pg.wait_for_timeout(200)
    r = js("const e=sim.ear(S.snr().src); return {b: e.beam, ship: sim.s.beam}")
    check("and Beam focuses the AURA's sonar", r["b"] is not None and r["ship"] is None, r)
    # the AURA's own sonar decides what it hears: off, it hears only what is very close
    js("const e=sim.ear(S.snr().src); sim.setSonarMode('passive', e); sim.setBeam(null, e); sim.setSonarMode('off'); return 1")
    js(SHIP % ("3", "0", "cargo", "neutral"))
    byA = lambda: js("const n=S.snr().src, a=T.traffic.active.find(x=>x.v.id==='t:9'); return !!(a && a.lines.some(l=>l.src===n))")
    on = byA()
    js("sim.setSonarMode('off', sim.ear(S.snr().src)); for(let i=0;i<4;i++) sim.step(1); return 1")
    check("an AURA hears a ship 3 nm off when passive, and not with its sonar off", on and not byA(), f"on={on}")
    js("sim.setSonarMode('passive', sim.ear(S.snr().src)); sim.setSonarMode('passive'); return 1")
    pg.screenshot(path="tools/shots/snr_aura_source.png")
    # one shared track file; the letter follows the sensors (owner, 2026-12-03): S sonar only, O optical only, M more than one
    js("const k=Math.cos(sim.s.lat*Math.PI/180)*60, w=sim.s.auras[0]; Object.assign(w,{lat:sim.s.lat+8/60,lon:sim.s.lon,arrived:false}); sim.setSonarMode('passive'); sim.setSonarMode('off', sim.ear(w.n)); return 1")
    js(SHIP % ("5", "0", "cargo", "neutral"))
    d1 = js("return S.desigOf('ship:t:9')")
    check("heard by the ship's sonar only: an S track", bool(d1) and d1.startswith("S"), str(d1))
    js("const w=sim.s.auras[0]; w.lat=sim.s.lat+5/60+0.0001; w.mode='trail'; w.trail={kind:'ship',id:'t:9'}; for(let i=0;i<3;i++) sim.step(1); return 1")
    d2 = js("return S.desigOf('ship:t:9')")
    check("an AURA's camera sees it too: the same number becomes M", bool(d2) and d2 == "M" + d1[1:], f"{d1} -> {d2}")
    js("sim.setSonarMode('off'); for(let i=0;i<3;i++) sim.step(1); return 1")
    d3 = js("return S.desigOf('ship:t:9')")
    check("with the ship's sonar off the AURA beside it still hears and sees it: M, same number (a camera sees tens of metres, inside the AURA's 0.5 nm close hearing, so an optical-only track no longer happens beside an AURA)", bool(d3) and d3 == "M" + d1[1:], f"{d1} -> {d3}")
    js("sim.setSonarMode('passive'); sim.setSonarMode('passive', sim.ear(sim.s.auras[0].n)); return 1")
    r = js("const v={}, L=(o)=>{const k=S.sensorsOf({lines:[],opt:null,v,...o}); return k.length>=2?'M':k[0]}; const a=L({ais:true}), r0=L({radar:true}); S.esmFound([v]); const e=L({}), m=L({ais:true}); v.esmUntil=0; return [a,e,r0,m]")
    check("letters: A for AIS only, E for ESM only, R for radar only, M for AIS plus ESM", r == ["A", "E", "R", "M"], str(r))
    check("no page errors", not errs, str(errs))
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
