#!/usr/bin/env python3
"""The port quote (owner, 2026-12-03): items, cross out, total, funds, accept, decline, hull repair, Tern cargo.   python3 tools/quote_test.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("quote_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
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
    qs = lambda c: js("const Q=await import('./js/quote.js'); " + c)
    # a friendly pier, short of supplies, rounds low
    r = qs("const D=await import('./js/defense.js'); Object.assign(s,{docked:true,at:{name:'Test Pier',faction:'civil',type:'dock'}}); s.supplies=undefined; const e=await import('./js/persist.js'); E.earn(300000-E.funds(),'test'); D.def().stock.decoy=2; D.def().stock.ctr=6; D.def().stock.lrc=4; const sup0=E.supplies(); const ok=Q.openQuote({where:'Test Pier',kind:'ship'}); return {ok, ids:Q.quoteState().items.map(i=>i.id), total:Q.quoteState().total, sup0}")
    check("the quote opens with supplies and decoys, in order", r["ok"] and r["ids"][-1] == "rk-decoy" and r["total"] > 0, r)
    pg.wait_for_timeout(800)
    t = pg.inner_text(".qt-card")
    check("it shows the port name, items and a total", "Test Pier" in t and "TOTAL" in t and "$" in t and "Decoys" in t, t[:200])
    pg.screenshot(path="tools/shots/quote.png")
    r = qs("const a=Q.quoteState().total; return a")
    pg.tap(".qt-row[data-item=rk-decoy]"); pg.wait_for_timeout(200)
    r2 = qs("return {off:Q.quoteState().off, total:Q.quoteState().total}")
    check("tapping an item crosses it out and the total drops", "rk-decoy" in r2["off"] and r2["total"] == r - 4 * 8000 and pg.locator(".qt-row.off").count() == 1, [r, r2])
    pg.tap(".qt-row[data-item=rk-decoy]"); pg.wait_for_timeout(200)
    check("tapping it again brings it back", qs("return Q.quoteState().total") == r, "")
    # too dear: accept disabled
    qs("E.earn(1000-E.funds(),'test'); return 1"); pg.tap(".qt-row[data-item=rk-decoy]"); pg.tap(".qt-row[data-item=rk-decoy]"); pg.wait_for_timeout(200)
    pg.tap(".qt-tick[data-d=accept]"); pg.tap(".qt-sign"); pg.wait_for_timeout(900)
    check("over the funds: signing does not accept, and the hint says so", qs("return Q.quoteOpen()") and "funds" in pg.inner_text(".qt-hint"), pg.inner_text(".qt-hint"))
    pg.tap(".qt-tick[data-d=decline]"); f0 = qs("return E.funds()"); pg.tap(".qt-sign")
    # decline buys nothing
    pg.wait_for_timeout(1000)
    r = qs("return {open:Q.quoteOpen(), funds:E.funds()}")
    check("tick DECLINE and sign: closes the quote and buys nothing", not r["open"] and r["funds"] == f0, r)
    # accept
    r = qs("const D=await import('./js/defense.js'); E.earn(300000-E.funds(),'test'); D.def().stock.decoy=0; s.supplies=undefined; const g=await import('./js/persist.js'); window.__q=0; sim.on((t)=>{ if(t==='quote-accepted') window.__q++; }); Q.openQuote({where:'Test Pier',kind:'ship'}); return {f:E.funds(), sup:E.supplies()}")
    pg.wait_for_timeout(800); pg.tap(".qt-sign"); pg.wait_for_timeout(300)
    check("signing before ticking does nothing", qs("return Q.quoteOpen()"), "")
    pg.tap(".qt-row[data-item=sup]") if pg.locator(".qt-row[data-item=sup]").count() else None; pg.tap(".qt-tick[data-d=accept]"); pg.screenshot(path="tools/shots/quote_ticked.png"); pg.tap(".qt-sign"); pg.wait_for_timeout(1100)
    r2 = qs("const D=await import('./js/defense.js'); return {open:Q.quoteOpen(), funds:E.funds(), sup:E.supplies(), decoy:D.def().stock.decoy, q:window.__q}")
    check("accept pays, closes, and the supplies and decoys come aboard", not r2["open"] and r2["q"] == 1 and r2["funds"] < r["f"] and r2["sup"] >= 99.5 and r2["decoy"] == 6, [r, r2])
    # a tap outside the pad declines at once
    qs("const D=await import('./js/defense.js'); D.def().stock.decoy=1; return 1")
    f0 = qs("return E.funds()"); qs("Q.openQuote({where:'Test Pier',kind:'ship'}); return 1"); pg.wait_for_timeout(900); pg.mouse.click(5, 5); pg.wait_for_timeout(200)
    r = qs("return {open:Q.quoteOpen(), funds:E.funds()}")
    check("tapping outside the pad declines instantly", not r["open"] and r["funds"] == f0, r)
    # a drawn signature counts
    qs("Q.openQuote({where:'Test Pier',kind:'ship'}); return 1"); pg.wait_for_timeout(900); pg.tap(".qt-tick[data-d=decline]")
    bb = pg.locator(".qt-sign").bounding_box(); pg.mouse.move(bb["x"] + 20, bb["y"] + 30); pg.mouse.down(); pg.mouse.move(bb["x"] + 80, bb["y"] + 10, steps=6); pg.mouse.move(bb["x"] + 140, bb["y"] + 40, steps=6); pg.mouse.up(); pg.wait_for_timeout(1000)
    check("a drawn signature signs it", not qs("return Q.quoteOpen()"), "")
    # the first visit sets right the sea-trial damage to the systems too, free (owner, 2026-12-09)
    r = qs("const G=(await import('./js/persist.js')).gameState, En=await import('./js/engineering.js'); G.updateProperty('progress.dockBillPaid', false); const e=En.eng(); e.health.propulsion=60; e.health.ballast=75; s.damage=0; s.hull=100; const h=sim.dockPoi(); Object.assign(s,{docked:true,at:h,lat:h.lat,lon:h.lon,yardHull:false,yardSystems:false}); E.earn(300000-E.funds(),'test'); const items=Q.quoteItems('ship'); const it=items.find(i=>i.id==='sys'); const f0=E.funds(); const res=Q.acceptQuote(items,new Set(items.filter(i=>!i.uoa).map(i=>i.id)),{where:'UOA'}); for(let i=0;i<90;i++) sim.step(60); const later=Q.quoteItems('ship').find(i=>i.id==='sys'); return {it:it&&it.amount, paid:f0-E.funds(), ok:res.ok, p:e.health.propulsion, b:e.health.ballast, flag:G.getProperty('progress.dockBillPaid'), later:!!later}")
    check("the first dry dock visit quotes the damaged systems free, the yard mends them, and the bill is used up", r["it"] == 0 and r["paid"] == 0 and r["p"] == 100 and r["b"] == 100 and r["flag"] and not r["later"], r)
    # hull repair: dry dock only, starts the yard timer
    r = qs("(await import('./js/persist.js')).gameState.updateProperty('progress.dockBillPaid', true); s.damage=10; s.hull=90; const h=sim.dockPoi(); Object.assign(s,{docked:true,at:h,lat:h.lat,lon:h.lon,yardHull:false}); E.earn(300000-E.funds(),'test'); const a=Q.quoteItems('ship').find(i=>i.id==='hull'); const t=Q.quoteItems('tern').find(i=>i.id==='hull'); const d0=s.damage; for(let i=0;i<60;i++) sim.step(60); const still=s.damage; return {a:a&&a.amount, t:!!t, d0, still}")
    check("the dry dock quotes the hull at $1,000 a percent (not for the Tern), and nothing mends it unpaid", r["a"] and r["a"] % 1000 == 0 and not r["t"] and r["still"] == r["d0"], r)
    r = qs("const items=Q.quoteItems('ship'); const res=Q.acceptQuote(items,new Set(),{where:'UOA'}); const d0=s.damage; for(let i=0;i<120;i++) sim.step(60); return {ok:res.ok, yard:s.yardHull, d0, d1:s.damage, left:E.yardWork().left}")
    check("accepting the hull line starts the repair timer", r["ok"] and r["yard"] and r["d1"] < r["d0"], r)
    r = qs("sim.emit('undocked',{}); return {yard:s.yardHull}")
    check("leaving the pier ends the paid repair", not r["yard"], r)
    # Tern: paid at the pier, delivered at home
    r = qs("const D=await import('./js/defense.js'); Object.assign(s,{docked:false,at:null}); s.supplies=undefined; D.def().stock.decoy=0; E.earn(300000-E.funds(),'test'); const f0=E.funds(); const items=Q.quoteItems('tern'); const res=Q.acceptQuote(items,new Set(),{where:'Far Pier',kind:'tern'}); const mid={sup:E.supplies(), decoy:D.def().stock.decoy, paid:f0-E.funds()}; const got=Q.takeCargo(); return {ok:res.ok, mid, after:{sup:E.supplies(), decoy:D.def().stock.decoy}, got, again:Q.takeCargo()}")
    check("a Tern order is paid at the pier and comes aboard when she is home", r["ok"] and r["mid"]["paid"] > 0 and r["mid"]["decoy"] == 0 and r["after"]["decoy"] == 6 and r["after"]["sup"] >= 99.5 and r["got"] and r["again"] is None, r)
    # the chaChing sound exists
    r = js("const S=await import('./js/sfx.js'); return S.SFX_LIST ? 'chaChing' in S.SFX_LIST : null")
    check("the cha-ching sound is in the sound list", r is not False, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
