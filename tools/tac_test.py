#!/usr/bin/env python3
"""TAC page (owner, 2026-12-03; pixel layout 2026-12-08): the plot, the contact list, a contact's card with the cell pick and the guarded SEND
switch (tap lifts the cover; press and hold 3 s sends), the decoy and Destruct keys, and the saved cell state. Drives the Main display's canvas."""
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
# the Main display's canvas: where a hit box is, in CSS pixels
HB = """(id)=>{const cv=document.querySelector('.main-px canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
IDS = "() => document.querySelector('.main-px canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=(await import('./js/traffic.js'));if(T.traffic.cfg&&!window.__det){window.__det=1;T.traffic.rand=()=>0.5;T.traffic.ocean=null;T.traffic.level='expert';Object.assign(T.traffic.cfg.sensing,{check_s:0,drop_misses:1});}const S=await import('./js/sonar.js');const D=await import('./js/defense.js');const V=await import('./js/tacView.js');" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("const s=sim.s, c=s.pois.find(p=>p.type==='dock'); Object.assign(s,{lat:c.lat-0.3,lon:c.lon-0.1,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:0,targetDepth:0,heading:0,targetHeading:0,auras:[],hull:100}); sim.setSonarMode('passive'); return 1")
    js("const traffic=T.traffic, s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60; const at=(n,e)=>({lat:s.lat+n/60,lon:s.lon+e/k}); const A=at(2.5,0), B2=at(1.5,-1.5); const mk=(id,nm,A,st)=>({id,kind:'raider',faction:'raiders',factionName:'Raiders',stance:st,label:'Raider',size:1,kt:12,A,B:A,L:1,phase:0,boldness:1,ais:true,bias:0,name:nm,mhz:156,reply:0,ident:true,alerted:true,dyn:null,hitAt:-1e9}); traffic.cand=[mk('t:1','Test Raider',A,'hostile'),mk('t:2','MV Quiet',B2,'neutral')]; traffic.candKey=(()=>{const c=traffic.cfg.cell_nm;return Math.floor(s.lon/(c/(60*0.82)))+','+Math.floor(s.lat/(c/60))})(); return 1")
    js("for(let i=0;i<3;i++) sim.step(1); return 1"); pg.wait_for_timeout(200)
    pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(500)
    pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(900)
    pg.evaluate("(async()=>{const h=" + HB + "; })()")
    pg.mouse.click(*pg.evaluate(HB, "tab.tac")); pg.wait_for_timeout(700)
    ids = pg.evaluate(IDS)
    n = js("return V.list().length")
    check("the TAC tab opens: the plot, the zoom keys and one DCY key are on the page; no DESELECT key", "tac.plot" in ids and "key.RNG+" in ids and "key.DCY" in ids and "key.DESELECT" not in ids and "key.DCY1" not in ids, str(ids))
    check("the list has a row for every contact", sum(1 for i in ids if i.startswith("tac.list.")) == n and n >= 2, f"{n} contacts")
    check("six cells, all ready, on a fresh start", js("return Object.values(D.def().cells).length") == 6 and js("return Object.values(D.def().cells).every(c=>c.state==='ready')"))
    pg.mouse.click(*pg.evaluate(HB, [i for i in ids if i.startswith("tac.list.")][0])); pg.wait_for_timeout(400)
    ids = pg.evaluate(IDS)
    check("a tap on a contact opens its card: four tube rows, and LAUNCH is dark until a tube is picked", sum(1 for i in ids if i.startswith("tac.row.")) == 4 and "key.LAUNCH" not in ids and not any(i.startswith("tac.list.") for i in ids), str(ids))
    check("the switch is closed until a cell is picked", js("return V.swState().armed") is False and js("return V.swState().enabled") is False)
    pg.mouse.click(*pg.evaluate(HB, "tac.row.C1")); pg.wait_for_timeout(300)
    check("a row pick chooses the cell", js("return D.def().cell") == "C1")
    if SHOTS: pg.screenshot(path=SHOTS + "/tac_pick.png")
    def press(ms):
        x, y = pg.evaluate(HB, "key.LAUNCH"); pg.mouse.move(x, y); pg.mouse.down(); pg.wait_for_timeout(ms); pg.mouse.up(); pg.wait_for_timeout(300)
    press(150)
    check("first tap lifts the guard and sends nothing", js("return V.swState().armed") is True and js("return D.def().cells.C1.state") == "ready")
    press(1000)
    check("a press let go early (1 s) sends nothing and the guard stays up", js("return V.swState().armed") is True and js("return D.def().cells.C1.state") == "ready")
    press(3400)
    check("a press held 3 s sends and the guard drops back", js("return V.swState().armed") is False and js("return D.def().cells.C1.state") == "cycling")
    if SHOTS: pg.screenshot(path=SHOTS + "/tac_card.png")
    js("sim.s.clock+=60; for(let i=0;i<2;i++) sim.step(1); return 1"); pg.wait_for_timeout(300)
    check("after the reload time the cell is ready again", js("return D.def().cells.C1.state") == "ready")
    pg.mouse.click(10, 10); pg.wait_for_timeout(300)   # empty plot water (in art pixels, 320 x 240, mapped to the screen)
    check("a tap on empty water drops the contact back to the list", any(i.startswith("tac.list.") for i in pg.evaluate(IDS)))
    pg.evaluate("(async()=>{const V=await import('./js/tacView.js'); V.tacAct.pick(V.list()[0].id); return 1})()"); pg.wait_for_timeout(300)
    n0 = js("return D.def().stock.decoy")
    pg.mouse.click(*pg.evaluate(HB, "key.DCY")); pg.wait_for_timeout(400)
    check("one DCY key launches a decoy from a ready tube, no contact needed", js("return D.def().stock.decoy") == n0 - 1 and sum(1 for c in js("return Object.values(D.def().cells)") if c['state'] == 'cycling') >= 1, str(n0))
    pg.evaluate("(async()=>{const V=await import('./js/tacView.js'); V.tacAct.deselect(); return 1})()"); pg.wait_for_timeout(200)
    js("const q=V.list()[0]; D.send('C2',q); return 1"); r = js("return D.saveDef()")
    check("the saved cell state holds stock and cycling cells", r and r["stock"]["ctr"] == 4 and r["cells"]["C2"]["state"] == "cycling", str(r))
    js("D.loadDef(D.saveDef()); return 1")
    check("loading it back keeps the state", js("return D.def().stock.ctr") == 4)
    # DESTRUCT (owner, 2026-12-08): only our MAKO that is selected; nothing selected means dark
    js("const q=V.list()[0]; D.send('C1',q); return 1")
    pg.evaluate("(async()=>{const V=await import('./js/tacView.js'); V.tacAct.deselect(); return 1})()"); pg.wait_for_timeout(300)
    check("DESTRUCT is dark with no contact picked", js("return V.tacAct.destructable()") is False)
    tap_id = [i for i in pg.evaluate(IDS) if i.startswith("tac.mako.")]
    check("our MAKO away has a tap area on the plot", len(tap_id) >= 1, str(tap_id))
    n_away = js("return D.roundsAway().length")
    if tap_id:
        pg.mouse.click(*pg.evaluate(HB, tap_id[0])); pg.wait_for_timeout(300)
        check("tapping our MAKO picks the contact it hunts, so DESTRUCT lights", js("return V.tacAct.destructable()") is True)
        pg.mouse.click(*pg.evaluate(HB, "key.DESTRUCT")); pg.wait_for_timeout(300)
        check("first DESTRUCT press arms it (CONFIRM)", js("return V.tacAct.destructArmed()") is True)
        pg.mouse.click(*pg.evaluate(HB, "key.DESTRUCT")); pg.wait_for_timeout(300)
        check("second press destroys only the selected MAKO", js("return D.roundsAway().length") == n_away - 1 and js("return D.def().rounds.filter(x=>x.why==='destruct').length") == 1, str(js("return D.def().rounds.map(x=>[x.state,x.why,x.vid])")))
    check("no page errors after DESTRUCT", not errs, str(errs))
    check("no page errors", not errs, str(errs))
    b.close()
server.shutdown()
print("\n%d FAILED: %s" % (len(fails), fails) if fails else "\nAll checks passed.")
sys.exit(1 if fails else 0)
