#!/usr/bin/env python3
"""TAC page (owner, 2026-12-03): the plot, the contact list, a contact's card with cell pick and SEND, the cell table, and the saved cell state."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
import smoke as sm
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
SHOTS = os.environ.get("TAC_SHOTS")
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(T.traffic.cfg&&!window.__det){window.__det=1;T.traffic.rand=()=>0.5;Object.assign(T.traffic.cfg.sensing,{check_s:0,drop_misses:1});}const S=await import('./js/sonar.js');const D=await import('./js/defense.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:0,targetDepth:0,heading:0,targetHeading:0,auras:[],hull:100}); sim.setSonarMode('passive'); return 1")
    js("const traffic=T.traffic, s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); window.__at=at; const A=at(2.5,0), B2=at(1.5,-1.5); const mk=(id,nm,A,st)=>({id,kind:'raider',faction:'raiders',factionName:'Raiders',stance:st,label:'Raider',size:1,kt:12,A,B:A,L:1,phase:0,boldness:1,ais:true,bias:0,name:nm,mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9}); traffic.cand=[mk('t:1','Test Raider',A,'hostile'),mk('t:2','MV Quiet',B2,'neutral')]; traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); return 1")
    js("for(let i=0;i<3;i++) sim.step(1); return 1"); pg.wait_for_timeout(200)
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(500)
    pg.evaluate("document.querySelector('button.hs[aria-label=\"MAIN DISPLAY\"]').style.pointerEvents='none'")
    tap = lambda t: pg.locator(f'.bbtn:visible:text-is("{t}")').first.dispatch_event("click")
    tap("TAC"); pg.wait_for_timeout(400)
    check("TAC page is no longer a stub", pg.locator(".bd-tac:visible").count() >= 1 and "NOT INSTALLED" not in pg.inner_text("#bridge") if pg.locator("#bridge").count() else pg.locator(".bd-tac:visible").count() >= 1)
    check("the plot is a chamfered box (clip-path) with a canvas", pg.locator(".bd-tac:visible .tac-frame canvas").count() >= 1 and "polygon" in pg.evaluate("getComputedStyle(document.querySelector('.bd-tac .tac-frame')).clipPath"))
    check("the list shows both contacts", pg.locator(".bd-tac:visible .snr-row").count() == 2, pg.inner_text(".bd-tac:visible .tac-list"))
    check("the cell table lists six cells, all ready, with their rounds", pg.locator(".bd-tac:visible .tt-r").count() == 6 and pg.locator(".bd-tac:visible .tt-ready").count() == 6, pg.inner_text(".bd-tac:visible .tac-cells"))
    pg.locator(".bd-tac:visible .snr-row").first.dispatch_event("click"); pg.wait_for_timeout(300)
    check("a tap on a contact opens its card", pg.locator(".bd-tac:visible .tac-card:not([hidden])").count() == 1 and pg.inner_text(".bd-tac:visible .tc-name") != "")
    check("SEND is greyed until a cell is picked", pg.locator(".bd-tac:visible .tc-go").first.is_disabled())
    pg.locator('.bd-tac:visible .tc-cell[data-cell="C1"]').first.dispatch_event("click"); pg.wait_for_timeout(300)
    check("pick CTR 1: SEND is live", not pg.locator(".bd-tac:visible .tc-go").first.is_disabled())
    if SHOTS: pg.screenshot(path=SHOTS + "/tac_card.png")
    pg.locator(".bd-tac:visible .tc-go").first.dispatch_event("click"); pg.wait_for_timeout(300)
    r = js("const d=D.def(); return {st:d.cells.C1.state, stock:d.stock.ctr, left:D.cycleLeft('C1')}")
    check("SEND uses the round and starts the reload (one of six spare rounds gone)", r["st"] == "cycling" and r["stock"] == 5 and r["left"] > 0, str(r))
    check("CTR 1 shows RELOAD in the table", "RELOAD" in pg.inner_text(".bd-tac:visible .tac-cells"))
    js("sim.s.clock+=60; for(let i=0;i<2;i++) sim.step(1); return 1"); pg.wait_for_timeout(300)
    check("after the reload time the cell is ready again", js("return D.def().cells.C1.state") == "ready")
    pg.locator(".bd-tac:visible .tc-close").first.dispatch_event("click"); pg.wait_for_timeout(200)
    check("BACK TO LIST returns to the list", pg.locator(".bd-tac:visible .tac-list:not([hidden])").count() == 1)
    if SHOTS: pg.screenshot(path=SHOTS + "/tac_list.png")
    js("const q=(await import('./js/sonar.js')).contactsFor('ship')[0]; D.send('C2',q); return 1"); r = js("return D.saveDef()")
    check("the saved cell state holds stock and cycling cells", r and r["stock"]["ctr"] == 4 and r["cells"]["C2"]["state"] == "cycling", str(r))
    js("D.loadDef(D.saveDef()); return 1")
    check("loading it back keeps the state", js("return D.def().stock.ctr") == 4)
    check("no page errors", not errs, str(errs))
    b.close()
server.shutdown()
print("\n%d FAILED: %s" % (len(fails), fails) if fails else "\nAll checks passed.")
sys.exit(1 if fails else 0)
