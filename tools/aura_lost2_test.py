#!/usr/bin/env python3
"""Lost-AURA redesign (owner playtest notes 4-11, 2026-12-05): no instant or simultaneous pings, the intercept follows the plotted course and waits at its end,
pings give a noisy fix, the relay reaches toward the ship's estimate, Alex reports, INS wording.   python3 tools/aura_lost2_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots')
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    os.makedirs(SHOTS, exist_ok=True)
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pre = """const T=await import('./js/sim.js'); const sim=T.sim, s=sim.s; Object.assign(s,{docked:false,depth:200,targetDepth:200,speed:20,throttle:1,cruise:false,wpt:null,route:null,fixes:[],sonar:true}); const c=s.pois.find(p=>p.name==='Deep Trench Alpha'); Object.assign(s,{lat:c.lat,lon:c.lon,heading:0,targetHeading:0});"""
        ev = lambda code: pg.evaluate("(async()=>{" + pre + code + "})()")
        # A: four AURAs lost together in super cruise: no ping at the instant of the loss, and none in the same second
        r = ev(""" sim.researched=(id)=>id==='ship-quiet-cruise'; s.auras=[1,2,3,4].map(n=>({n,name:'A'+n,lat:s.lat-0.15*n,lon:s.lon+0.02*n,mode:'escort',bat:100,heading:0})); sim.setCruise ? sim.setCruise(true) : sim.engageCruise();
          const t0=s.clock, lost={}, pings=[]; sim.on((t,d)=>{ if(t==='aura-link-lost') lost[d.n]=s.clock-t0; if(t==='aura-ping') pings.push({n:d.n,t:Math.round(s.clock-t0),beam:!!d.beam}); });
          for(let i=0;i<500;i++) sim.step(0.5); return {lost,pings}""")
        first = {}
        for e in r["pings"]: first.setdefault(e["n"], e["t"])
        gaps = sorted(e["t"] for e in r["pings"])
        check("no AURA pings in its first minute of being lost", all(first[n] - r["lost"][str(n)] >= 58 for n in first) and len(first) >= 2, str(r))
        check("pings from different AURAs are not in the same moment (staggered)", all(b - a >= 10 for a, b in zip(gaps, gaps[1:])), gaps)
        # B: the plotted course counts when it is engaged (not only in super cruise); with no course it runs the heading
        r = ev(""" const k=Math.cos(s.lat*Math.PI/180)*60; s.fixes=[{name:'WP1'}]; s.wpt={lat:s.lat+20/60,lon:s.lon+20/(60*Math.cos(s.lat*Math.PI/180)),name:'WP1'};
          s.route=[{lat:s.lat+20/60,lon:s.lon},{lat:s.lat+20/60,lon:s.lon+20/(60*Math.cos(s.lat*Math.PI/180))}]; s.auras=[{n:1,name:'A1',lat:s.lat-0.5,lon:s.lon,mode:'escort',bat:100,heading:0,known:{lat:s.lat-0.5,lon:s.lon,at:s.clock}}];
          const A=s.lat, O=s.lon; for(let i=0;i<120;i++) sim.step(0.5); const w=s.auras[0]; const hasRoute=!!(w.lostFrom&&w.lostFrom.route&&w.lostFrom.route.length), end=s.route[s.route.length-1], p=sim.shipIntercept(w);
          const pl=sim.planIntercept(w), f=w.lostFrom; return {lost:w.lost, hasRoute, endNm:T.toward(p,end).nm, nearNm:T.toward(pl.p,{lat:f.lat,lon:f.lon}).nm, catchable:pl.catchable}""")
        check("a lost AURA keeps the engaged course (LNAV, not super cruise) as the ship's intent", r["hasRoute"], r)
        check("it cannot catch her on the way, so it goes to the nearest point ON her track and waits there (not the end of the route)", r["nearNm"] < 0.5 and r["endNm"] > 5, r)
        r = ev(""" s.auras=[{n:1,name:'A1',lat:s.lat-0.5,lon:s.lon,mode:'escort',bat:100,heading:0,known:{lat:s.lat-0.5,lon:s.lon,at:s.clock}}]; for(let i=0;i<120;i++) sim.step(0.5); const w=s.auras[0]; return {route:!!(w.lostFrom&&w.lostFrom.route), lost:w.lost}""")
        check("with no course engaged it uses the frozen heading, as before", r["route"] is False, r)
        # C: the ship's estimate of where a lost AURA is
        r = ev(""" s.speed=0; s.throttle=0; s.targetSpeed=0; s.auras=[{n:1,name:'A1',lat:s.lat-0.5,lon:s.lon+0.01,mode:'escort',bat:100,heading:0,known:{lat:s.lat-0.5,lon:s.lon+0.01,at:s.clock}}]; for(let i=0;i<40;i++) sim.step(0.5);
          const w=s.auras[0]; const k0={...sim.auraSeen(w)}; for(let i=0;i<500;i++) sim.step(0.5); const est=T.lostEstimate(w), k=sim.auraSeen(w);
          return {dark:w.dark, lost:w.lost, kn:T.toward(k,w).nm, en:T.toward(est,w).nm, ek:T.toward(est,k).nm}""")
        check("the estimate is nearer the AURA than its stale last-known mark", r["dark"] and r["en"] < r["kn"], r)
        check("but it is only an estimate (not the true position)", r["en"] > 0.001, r)
        # D: a relay reaches out along the line from the ship to where the lost one should be
        r = ev(""" s.speed=0; s.throttle=0; s.targetSpeed=0; s.auras=[{n:1,name:'A1',lat:s.lat-0.5,lon:s.lon+0.01,mode:'escort',bat:100,heading:0,known:{lat:s.lat-0.5,lon:s.lon+0.01,at:s.clock}},{n:2,name:'A2',lat:s.lat+0.02,lon:s.lon,mode:'escort',bat:100,heading:0}];
          for(let i=0;i<80;i++) sim.step(0.5); const lost=s.auras[0]; const ok=sim.reachFor(2,1); for(let i=0;i<1000;i++) sim.step(0.5); const h=s.auras[1], est=T.lostEstimate(lost);
          const dE=T.toward(s,est).nm, dH=T.toward(s,h).nm, bE=T.toward(s,est).brg, bH=T.toward(s,h).brg, off=Math.abs(((bE-bH+540)%360)-180), cross=dH*Math.sin(off*Math.PI/180);
          return {ok, mode:h.mode, dE, dH, off, cross, dark:lost.dark}""")
        check("the relay goes out toward the lost AURA, between it and the ship", r["ok"] and r["mode"] == "reach" and 2 < r["dH"] < r["dE"], r)
        check("and keeps to the ship-to-estimate line (cross-track under 1 nm)", r["cross"] < 1.0, r)
        # E: a ping gives a bearing and a rough range, and the mark goes where those say (not the true position)
        r = ev(""" s.speed=0; s.throttle=0; s.targetSpeed=0; s.auras=[{n:1,name:'A1',lat:s.lat-0.5,lon:s.lon+0.01,mode:'escort',bat:100,heading:0,known:{lat:s.lat-0.5,lon:s.lon+0.01,at:s.clock}}]; const got=[]; sim.on((t,d)=>{ if(t==='aura-ping'&&d.pingHeard) got.push({fix:d.fix,tr:T.toward(s,d),lat:d.lat,lon:d.lon}); });
          s.auras[0].mode='escort'; for(let i=0;i<2800;i++) sim.step(0.5); const w=s.auras[0]; return {n:got.length, g:got[0]||null, kn:w.known}""")
        g = r["g"]
        check("a ping gives a fix", r["n"] >= 1 and g and g["fix"], r)
        if g and g["fix"]:
            d = abs(((g["fix"]["brg"] - g["tr"]["brg"] + 540) % 360) - 180); rr = g["fix"]["nm"] / g["tr"]["nm"]
            check("bearing within 2 degrees and range within 15 per cent of the truth, but not exact", d <= 2.01 and 0.84 <= rr <= 1.16 and (d > 0.001 or abs(rr - 1) > 0.0001), (d, rr))
            check("the mark on the chart is the fix, not the AURA's true position", abs(r["kn"]["lat"] - g["fix"]["lat"]) < 1e-6 and (abs(r["kn"]["lat"] - g["lat"]) > 1e-5 or abs(r["kn"]["lon"] - g["lon"]) > 1e-5), r)
        # E0: the planner uses the speed the AURA will really fly: 120 kt in super cruise against her 100, so a gap of a dozen miles is caught
        r = ev(""" const lat0=s.lat, lon0=s.lon; Object.assign(s,{speed:100,cruise:true}); s.auras=[{n:1,name:'A1',lat:lat0-12/60,lon:lon0,mode:'escort',bat:100,heading:0,dark:true,lost:'return',lostAt:s.clock-60,known:{lat:lat0-12/60,lon:lon0,at:s.clock-60}}]; const w=s.auras[0];
          const mk=(cr)=>{ w.lostFrom={lat:lat0,lon:lon0,heading:0,kt:cr?100:30,at:s.clock-60,cruise:cr,route:null}; const pl=sim.planIntercept(w); return {c:pl.catchable, nm:T.toward({lat:lat0,lon:lon0},pl.p).nm}; };
          return {cruise:mk(true), quiet30:mk(false)}""")
        check("12 nm astern of a ship in super cruise (100 kt), an AURA at 120 kt can catch her", r["cruise"]["c"] is True and 20 < r["cruise"]["nm"] < 90, r)
        check("but a quiet ship at 30 kt outruns its 20 kt base speed", r["quiet30"]["c"] is False, r)
        # E2: waiting ON her track. The AURA flies 120 kt to her 100, so it only fails to catch her when the track is old and the gap is more than it can close in the 2 h it plans over (here her track is 1.5 h old: she is 150 nm on). It sits where she started and pings all round; the ping finds her (the real ship is placed 8 nm off)
        r = ev(""" sim.researched=(id)=>id==='ship-quiet-cruise'; const lat0=s.lat, lon0=s.lon; Object.assign(s,{speed:100,throttle:1,targetSpeed:100,cruise:true}); const A={lat:lat0-0.5,lon:lon0}; s.auras=[{n:1,name:'A1',lat:A.lat,lon:A.lon,mode:'escort',bat:100,heading:0,dark:true,lost:'return',lostAt:s.clock-300,known:{lat:A.lat,lon:A.lon,at:s.clock-300},
          listenAt:s.clock-1, lostFrom:{lat:A.lat,lon:A.lon,heading:0,kt:100,at:s.clock-5400,cruise:true,route:null}, loss:{at:s.clock-300,mode:'escort',steps:['return'],pings:0,said:0,from:{lat:A.lat,lon:A.lon,at:s.clock-300}}}]; Object.assign(s,{lat:A.lat+8.3/60,lon:A.lon});
          const t0=s.clock, ev=[]; sim.on((t,d)=>{ if(t==='aura-ping'&&d.omni) ev.push({t:Math.round(s.clock-t0),hit:d.beamHit}); }); const w=s.auras[0], pl0=sim.planIntercept(w);
          for(let i=0;i<20;i++){ s.clock+=5; sim.step(0.001); } return {ev, catchable:pl0.catchable, nearNm:T.toward(pl0.p,A).nm, fromAt:w.lostFrom?Math.round(w.lostFrom.at-t0):null, lost:w.lost}""")
        check("beside or behind her track it cannot catch her, so it plans to wait at the nearest point ON the track", r["catchable"] is False and r["nearNm"] < 0.5, r)
        check("waiting there it pings all round, and the ping finds her", r["ev"] and r["ev"][0]["hit"], r)
        check("the fix refreshes its picture of her (her real position, course and speed)", r["fromAt"] >= 0, r)
        # E3: the beam points at where she should be NOW, not along the intercept line (which passes in front of her)
        r = ev(""" sim.researched=(id)=>id==='ship-quiet-cruise'; const lat0=s.lat, lon0=s.lon, kx=Math.cos(lat0*Math.PI/180)*60; Object.assign(s,{speed:100,throttle:1,targetSpeed:100,cruise:true}); const A={lat:lat0,lon:lon0-20/kx};
          s.auras=[{n:1,name:'A1',lat:A.lat,lon:A.lon,mode:'escort',bat:100,heading:0,dark:true,lost:'return',lostAt:s.clock-300,known:{lat:A.lat,lon:A.lon,at:s.clock-300},listenAt:s.clock-1,
            lostFrom:{lat:lat0,lon:lon0,heading:0,kt:100,at:s.clock-300,cruise:true,route:null}, loss:{at:s.clock-300,mode:'escort',steps:['return'],pings:0,said:0,from:{lat:A.lat,lon:A.lon,at:s.clock-300}}}]; Object.assign(s,{lat:lat0+8.3/60,lon:lon0});
          const w=s.auras[0], pl=sim.planIntercept(w), bI=T.toward(A,pl.p).brg, bS=T.toward(A,s).brg, off=Math.abs(((bI-bS+540)%360)-180), offNow=Math.abs(((T.toward(A,pl.ship).brg-bS+540)%360)-180);
          const ev=[]; sim.on((t,d)=>{ if(t==='aura-ping'&&d.beam) ev.push({hit:d.beamHit,omni:!!d.omni}); }); for(let i=0;i<10;i++){ Object.assign(s,{cruise:true,speed:100,lat:lat0+8.3/60,lon:lon0}); s.clock+=5; sim.step(0.001); } return {ev, off, offNow}""")
        check("the case discriminates: the intercept line is more than 15 degrees off her, where she should be now is not", r["off"] > 15 and r["offNow"] < 3, r)
        check("so a beam ping finds her", r["ev"] and r["ev"][0]["hit"] and not r["ev"][0]["omni"], r)
        r = ev(""" const lat0=s.lat, lon0=s.lon; s.auras=[{n:1,name:'A1',lat:lat0,lon:lon0-0.2,mode:'escort',bat:100,heading:0}]; const w=s.auras[0];
          w.lostAt=s.clock-600; w.lostFrom={lat:lat0,lon:lon0,heading:90,kt:100,at:s.clock-6800,cruise:true,route:null};   // due east: open water for 190 nm (north would run onto the coast and be snapped back) w.known={lat:lat0,lon:lon0-0.2,at:s.clock-600}; w.lost='return'; w.dark=true;
          const a=sim.planIntercept(w); w.lostFrom.follow=true; const b=sim.planIntercept(w); const exp=100*6800/3600;
          return {aNm:T.toward({lat:lat0,lon:lon0},a.p).nm, bNm:T.toward({lat:lat0,lon:lon0},b.p).nm, exp, aCatch:a.catchable}""")
        check("a ping that hears nothing sends it along the track to where she should be now", abs(r["bNm"] - r["exp"]) < 1.0 and r["aNm"] < 0.5 and not r["aCatch"], r)
        # F: Alex (Sensors), not Nicole, tells the Captain about the link
        pg.evaluate("(async()=>{const g=(await import('./js/persist.js')).gameState; for (const c of ['sensors','communications']) { g.updateProperty('contacts.crew.'+c+'.known', true); g.updateProperty('progress.met.'+c, true); } const N=await import('./js/notify.js'); N.clearHeld();})()")
        ev(""" s.speed=0; s.throttle=0; s.targetSpeed=0; s.auras=[{n:1,name:'A1',lat:s.lat-0.5,lon:s.lon+0.01,mode:'escort',bat:100,heading:0,known:{lat:s.lat-0.5,lon:s.lon+0.01,at:s.clock}}]; for(let i=0;i<120;i++) sim.step(0.5); return 1""")
        pg.wait_for_timeout(600)
        who = pg.evaluate("(async()=>{const N=await import('./js/notify.js'); return {sensors:N.unreadFor('sensors'), comms:N.unreadFor('communications')}})()")
        check("the loss is reported by Sensors (Alex), not Comms", who["sensors"] >= 1 and who["comms"] == 0, who)
        # G: the AURA page says INS, not a GPS fault; and a lost AURA shows no picture and no real position
        ev(""" s.speed=0; s.throttle=0; s.targetSpeed=0; s.depth=200; s.auras=[{n:1,name:'A1',lat:s.lat-0.5,lon:s.lon+0.01,mode:'escort',bat:100,heading:0,known:{lat:s.lat-0.5,lon:s.lon+0.01,at:s.clock}},{n:2,name:'A2',lat:s.lat+0.03,lon:s.lon,mode:'escort',bat:100,heading:0}]; for(let i=0;i<120;i++) sim.step(0.5); return 1""")
        pg.evaluate("window.__aq.open('sensors')"); pg.wait_for_timeout(700)
        pg.locator("#station .tabs .btn", has_text="AURA").first.tap(); pg.wait_for_timeout(900)
        t = pg.inner_text("#station")
        check("the AURA page shows INS, not a GPS fault", "INS" in t and "dead reckoning" not in t.lower() and "No GPS" not in t, t[:300])
        pg.screenshot(path=os.path.join(SHOTS, "aura_lost_all.png"))
        tile = pg.locator("#station .wk-tile").first; tile.tap(); pg.wait_for_timeout(900)
        t = pg.inner_text("#station"); pg.screenshot(path=os.path.join(SHOTS, "aura_lost_one.png"))
        check("a lost AURA says no telemetry and the picture is covered", "NO TELEMETRY" in t and pg.locator("#station .wk-view.nolink").count() == 1, t[:300])
        check("no page errors", not errs, errs)
        b.close()
    server.shutdown()
    print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); return 1 if fails else 0
if __name__ == "__main__": sys.exit(main())
