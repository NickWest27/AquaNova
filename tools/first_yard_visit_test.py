#!/usr/bin/env python3
"""The first trip back to the dry dock is free (owner, 2026-12-17: "the email said so"): the commissioning mail promises that the yard puts right what the trials found and the Directorate pays
this first visit, and that the next one is billed. Hull, bay doors and systems on the first quote cost nothing and are really repaired; the second visit is billed.  python3 tools/first_yard_visit_test.py"""
import importlib.util, json, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(R, "tools", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
mail = json.load(open(os.path.join(R, "data", "missions", "mysticReef.json")))
txt = " ".join(a["message"]["text"] for a in mail["onComplete"] if a["type"] == "send_message")
check("the commissioning mail promises the free first visit and a bill after it", "the Directorate will pay for this first visit" in txt and "next time the bill is yours" in txt)
server, site = sm.start_server(); url = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(url); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
    JS = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const G=(await import('./js/persist.js')).gameState; const Q=await import('./js/quote.js'); const E=await import('./js/economy.js');" + code + "})()")
    JS("const h=sim.dockPoi(), s=sim.s; Object.assign(s,{lat:h.lat,lon:h.lon,docked:true,at:h,damage:35,hull:65,yardHull:false,yardDoors:false}); G.updateProperty('progress.dockBillPaid', false); sim.step(1); sim.step(1); return 1")
    f0 = JS("return E.funds()")
    items = JS("return Q.quoteItems('ship').filter(i=>['hull','doors','sys'].includes(i.id)).map(i=>({id:i.id, amount:i.amount, uoa:!!i.uoa}))")
    check("the first quote's yard work is free and marked as the Directorate's", items and all(i["amount"] == 0 and i["uoa"] for i in items), items)
    r = JS("const items=Q.quoteItems('ship').filter(i=>['hull','doors','sys'].includes(i.id)); return Q.acceptQuote(items, new Set(), {where:'the dry dock'})")
    check("accepting it costs nothing and is recorded", r["ok"] and r["total"] == 0 and JS("return G.getProperty('progress.dockBillPaid')") is True, r)
    h = JS("let n=0; while (sim.s.hull < 99.5 && n++ < 400) sim.step(60); return {hull:Math.round(sim.s.hull), steps:n, funds:E.funds()}")
    check("the yard really puts the hull right, and no money was taken", h["hull"] == 100 and h["funds"] == f0, [h, f0])
    JS("const s=sim.s; Object.assign(s,{damage:35,hull:65,yardHull:false}); sim.step(1); return 1")
    again = JS("return Q.quoteItems('ship').filter(i=>i.id==='hull').map(i=>({amount:i.amount, uoa:!!i.uoa}))")
    check("the next visit is billed", again and again[0]["amount"] > 0 and not again[0]["uoa"], again)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
