#!/usr/bin/env python3
"""Money, supplies and upgrades (owner, 2026-11-30): funds, grants and contracts; upgrades bought then installed (dry dock or at sea);
related-technology discount; supplies used at sea and bought at a dock; LPI cut in super cruise.   python3 tools/economy_test.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("economy_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const M=await import('./js/sim.js'); const sim=M.sim; const s=sim.s; const E=await import('./js/economy.js'); const Sc=await import('./js/science.js'); const C=await import('./js/commsModel.js');"
                                  "const run=(h)=>{ const n=Math.ceil(h*3600/60); for(let i=0;i<n;i++){ s.clock+=60; for(const f of sim.hooks) f(60/M.TIMESCALE); } };" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    r = js("return {f:E.funds(), s:E.supplies()}")
    check("a new game starts with $200,000 and full supplies", r["f"] == 200000 and r["s"] == 100, r)
    r = js("Object.assign(s,{docked:false,at:null}); const a=Sc.startTopic('aura-drive'); return {a, f:E.funds(), has:Sc.research.has('aura-drive'), res:E.researching().map(j=>j.id)}")
    check("funding AURA drive tuning pays $120,000 and puts it on the lab's research list", r["a"]["ok"] and r["f"] == 80000 and not r["has"] and r["res"] == ["aura-drive"], r)
    r = js("const g=(await import('./js/persist.js')).gameState; const sc=g.getProperty('mission.science'); g.updateProperty('mission.science',{...sc, jobs:[{sample:999,lab:'material',start:s.clock,end:s.clock+99999}]}); run(9); const waiting=E.researching().length===1; g.updateProperty('mission.science',{...g.getProperty('mission.science'), jobs:[]}); return {waiting, left:E.researching()[0]&&E.researching()[0].left}")
    check("research waits while the lab is analysing (analysis first)", r["waiting"] and r["left"] == 8 * 3600, r)
    r = js("run(8.2); return {res:E.researching().length, ins:E.installs().map(j=>j.id), has:Sc.research.has('aura-drive')}")
    check("8 hours of research unlock it; it goes on Engineering's list (not working yet)", r["res"] == 0 and r["ins"] == ["aura-drive"] and not r["has"], r)
    r = js("s.eng.health.water=10; s.eng.repairs=[{id:'water'}]; run(1); const paused=E.installs()[0].paused, left=E.installs()[0].left; s.eng.repairs=[]; const s0=E.supplies(); run(8.2); return {paused, left, has:Sc.research.has('aura-drive'), used:s0-E.supplies(), kt:M.auraBaseKt({n:1})}")
    check("Engineering puts repairs first, then fits it at sea in 8 hours using supplies; then it works", r["paused"] and r["left"] > 7.5 * 3600 and r["has"] and 6 < r["used"] < 10 and r["kt"] == 40, r)
    r = js("E.earn(500000,'test'); Sc.startTopic('aura-battery-12'); run(18); const atSea=Sc.research.has('aura-battery-12'); const home=sim.dockPoi(); Object.assign(s,{docked:true, at:home, lat:home.lat, lon:home.lon}); run(9); return {atSea, home:Sc.research.has('aura-battery-12'), dry:E.atDryDock()}")
    check("dry-dock work waits at sea and is done alongside at the UOA base", r["atSea"] is False and r["home"] and r["dry"], r)
    r = js("const t=Sc.TOPICS.find(x=>x.id==='ship-quiet-cruise'); const before=E.priceOf(t); Sc.startTopic('aura-quiet-cruise'); return {before, after:E.priceOf(t), aura: E.priceOf(Sc.TOPICS.find(x=>x.id==='aura-quiet-cruise'))}")
    check("related technology: AURA quiet super cruise bought, the ship's costs 40% less", r["before"] == 400000 and r["after"] == 240000, r)
    r = js("Object.assign(s,{docked:false,at:null}); const s0=E.supplies(); run(24); return s0-E.supplies()")
    check("a day at sea uses about 5% of supplies", 4 < r < 6.5, r)
    r = js("const f0=E.funds(), s0=E.supplies(); sim.emit('docked-resupply',{where:'Test Port'}); return {paid:f0-E.funds(), got:E.supplies()-s0, now:E.supplies()}")
    check("a dock sells supplies back to 100%, at $1,500 a percent", r["now"] >= 99.5 and abs(r["paid"] - round(r["got"]) * 1500) <= 1500, r)
    r = js("const f0=E.funds(); document.dispatchEvent(new CustomEvent('mission-completed',{detail:{id:'seaTrials'}})); await new Promise(r=>setTimeout(r,300)); return E.funds()-f0")
    check("Sea Trials pays its contract ($250,000)", r == 250000, r)
    r = js("Object.assign(s,{docked:false,depth:100}); const n=C.lpiRange(); s.cruise=true; s.speed=100; const q=C.lpiRange(); const w={n:1,lat:s.lat,lon:s.lon+5/60,super:true,moving:true}; const f=sim.lpiFactor(w); s.cruise=false; s.speed=0; return {n,q,f}")
    check("super cruise cuts LPI to a quarter (25 nm -> 6)", r["n"] == 25 and r["q"] == 6 and r["f"] == 0.25, r)
    r = js("const g=(await import('./js/persist.js')).gameState; const sc=g.getProperty('mission.science'); g.updateProperty('mission.science',{...sc, done:[...sc.done,'aura-fast-ears','ship-fast-ears']}); s.cruise=true; s.speed=100; const f=sim.lpiFactor({super:true,moving:true}); s.cruise=false; s.speed=0; return f")
    check("high-speed hearing on both ends: half", r == 0.5, r)
    r = js("const g=(await import('./js/persist.js')).gameState; const f0=E.funds(); const a=E.grantFor('rock_test_site'), b=E.grantFor('rock_test_site'); return [a,b]")
    check("a new finding pays the full grant, a repeat a token", r == [10000, 1000], r)
    r = js("const En=await import('./js/engineering.js'); const e=En.eng(); Object.assign(s,{docked:false,at:null}); e.health.propulsion=40; e.repairs=[]; E.earn(0,'x'); const a=En.repair('propulsion'); run(4); const h=e.health.propulsion; const b=En.repair('propulsion'); return {a:a.ok, h, b:b.why}")
    check("at sea propulsion can be patched only to 70%; the rest needs a dock", r["a"] and abs(r["h"] - 70) < 0.5 and r["b"] == "cap", r)
    r = js("s.damage=30; const port=s.pois.filter(p=>p.type==='dock' && p.id!==sim.dockPoi().id)[0]; Object.assign(s,{docked:true, at:port, lat:port.lat, lon:port.lon, speed:0, throttle:0}); for(let i=0;i<120;i++) sim.step(60); const other=s.damage; const h=sim.dockPoi(); Object.assign(s,{at:h, lat:h.lat, lon:h.lon}); for(let i=0;i<120;i++) sim.step(60); return {other, home:s.damage}")
    check("the hull is mended only in the dry dock at the UOA base", r["other"] == 30 and r["home"] < 30, r)
    pg.evaluate("(async()=>{const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll();})()"); pg.wait_for_timeout(300)
    pg.evaluate("window.__aq.open('lab')"); pg.wait_for_timeout(500)
    if pg.locator("#station button:text-is('Upgrades')").count(): pg.locator("#station button:text-is('Upgrades')").first.dispatch_event("click"); pg.wait_for_timeout(500)
    t = pg.inner_text("body").lower()
    check("the Lab's Upgrades tab shows funds, supplies and prices", "funds" in t and "supplies" in t and "$" in t and "dry dock" in t, t[:300])
    pg.screenshot(path="tools/shots/economy_lab.png")
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
