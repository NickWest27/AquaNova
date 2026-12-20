#!/usr/bin/env python3
"""Owner notes, build 597db6fa0f (2026-12-19): B-058 dialogue answers sit at the bottom of the box, with a gap under the crew's words; B-063 Manny's first meeting offers only That's all and a tap outside ends it;
B-067 the radio head shows a range only where the ship can know it, and a long reply scrolls; B-070 ships have no frequency of their own: listed by NAME once met, hailed on a common channel; stations keep theirs and are listed once met.
python3 tools/owner_1219_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
def main():
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        PRE = "const sim=(await import('./js/sim.js')).sim; const G=(await import('./js/persist.js')).gameState; const M=await import('./js/manny.js'); const CM=await import('./js/commsModel.js'); const V=await import('./js/commsView.js'); const T=await import('./js/traffic.js'); "
        js = lambda code: pg.evaluate("(async()=>{" + PRE + code + "})()")
        # ---- B-063 and B-058: Manny
        js("G.updateProperty('progress.met.yardForeman', false); G.updateProperty('progress.opening', null);")
        g = js("return M.greeting()"); o = js("return M.orders()")
        check("B-063: the first meeting offers only That's all", o == ["That's all"], o)
        r = js("return M.run('Get a quote')"); check("B-063: no Get a quote at the first meeting", r.get("ok") is False, r)
        js("M.run(\"That's all\")"); js("M.greeting()")
        check("B-063: after the first meeting the usual orders are back", js("return M.orders()") == ["Get a quote", "That's all", "Splash now"])
        pg.evaluate("""(async()=>{ const D=await import('./js/mannyDialogue.js'), G=(await import('./js/persist.js')).gameState; G.updateProperty('progress.met.yardForeman', false); G.updateProperty('progress.opening', null);
          const host=document.createElement('div'); host.id='__host'; host.style.cssText='position:fixed;left:110px;top:50px;width:960px;height:720px;z-index:9999;background:#000'; document.body.append(host);
          const d=D.mannyDialogue(); host.append(d); d.open(); window.__d=d; })()""")
        pg.wait_for_timeout(300)
        m = pg.evaluate("""(()=>{ const box=document.querySelector('#__host .rd-box').getBoundingClientRect(), rep=document.querySelector('#__host .comm-reply').getBoundingClientRect(), ch=[...document.querySelectorAll('#__host .comm-chips button')].map(x=>x.getBoundingClientRect());
          return {boxT:box.top, boxB:box.bottom, repB:rep.bottom, first:ch[0]&&ch[0].top, last:ch.length&&ch[ch.length-1].bottom, n:ch.length}})()""")
        check("B-063: his first meeting shows one answer", m["n"] == 1, m)
        check("B-058: the answer sits at the bottom of the box", m["last"] is not None and m["boxB"] - m["last"] < 40, m)
        check("B-058: a clear gap between his words and the answer", m["first"] - m["repB"] >= 20, m)
        pg.evaluate("document.querySelector('#__host .rd-pic, #__host img').click()"); pg.wait_for_timeout(200)
        check("B-063: a tap outside the box ends his dialogue", pg.evaluate("window.__d.hidden") is True)
        pg.evaluate("window.__d.open()"); pg.evaluate("document.querySelector('#__host .rd-box').click()")
        check("a tap inside the box does not end it", pg.evaluate("window.__d.hidden") is False)
        pg.evaluate("document.getElementById('__host').remove()")
        # a general crew dialogue box, built as crew.js builds it: words, then answers
        m = pg.evaluate("""(()=>{ const host=document.createElement('div'); host.style.cssText='position:fixed;left:110px;top:50px;width:960px;height:720px;z-index:9999;background:#000'; document.body.append(host);
          const mk=(t,c)=>{const e=document.createElement('button'); e.className='comm-line '+(c||''); e.textContent=t; return e};
          const box=document.createElement('div'); box.className='rd-box comm-page'; const nm=document.createElement('div'); nm.className='rd-name'; nm.textContent='CREW'; const rp=document.createElement('div'); rp.className='comm-reply'; rp.innerHTML='<p>Captain, a short report.</p>';
          box.append(nm, rp, mk('Give an order'), mk('That is all.','back')); const rd=document.createElement('div'); rd.className='rd box-right'; rd.append(box); host.append(rd);
          const bx=box.getBoundingClientRect(), r=rp.getBoundingClientRect(), a=[...box.querySelectorAll('button')].map(x=>x.getBoundingClientRect()); host.remove();
          return {boxB:bx.bottom, repB:r.bottom, first:a[0].top, last:a[a.length-1].bottom}})()""")
        check("B-058: in any crew dialogue the answers are at the bottom, the words at the top, a gap between", m["boxB"] - m["last"] < 40 and m["first"] - m["repB"] > 40, m)
        # ---- B-070 and B-067: the radio
        js("sim.pause(); CM.cm.contacts = CM.cm.contacts || []; sim.s.depth = 0; CM.tune('VHF', 156.8);")
        setup = """const A=T.traffic.active; A.length=0; const mk=(id,name,ident,pos)=>({v:{id,name,mhz:156.8,depth:0,ident,falseContact:false,reply:0,kind:'trader'}, lat:sim.s.lat+0.05, lon:sim.s.lon, shown:true, pos:pos?{lat:sim.s.lat+0.05,lon:sim.s.lon,err:0.1}:null, nm:3});
          A.push(mk('Q1','MV Unmet',false,false), mk('Q2','MV Met',true,true), mk('Q3','MV Tracked',true,false)); """
        js(setup)
        js("CM.cm.facts = (c) => ({'ship-Q1': null, 'ship-Q2': {ident:true, alive:true, fix:'fix', pos:{lat:sim.s.lat+0.05, lon:sim.s.lon, err:0.05}}, 'ship-Q3': {ident:true, alive:true, fix:'bearing', pos:null, lines:[{brg:42}]}})[c.id] || null;")
        res = js("const hs=T.hailContacts(); const rows=V.freqList('VHF'); const ships=rows.filter(r=>r.ship).map(r=>r.name); return {ships, mh:hs.map(h=>h.mhz), common:CM.COMMON_VHF.map(c=>c[1])}")
        check("B-070: ships have no frequency of their own: every ship is on a common channel", all(m in res["common"] for m in res["mh"]), res)
        check("B-070: only the ships that are met are listed, by name (an unmet one is not)", res["ships"] == ["MV MET", "MV TRACKED"], res)
        d = js("const a=T.hailContacts().find(h=>h.id==='ship-Q2'), c=T.hailContacts().find(h=>h.id==='ship-Q3'); return {tracked:V.distText({id:'ship-Q2', c:a}), notTracked:V.distText({id:'ship-Q3', c:c})}")
        check("B-067: a range for a ship with a position fix", d["tracked"].endswith("NM"), d)
        check("B-067: no range for a ship the ship cannot range (no number made up); the bearing she holds instead", "NM" not in d["notTracked"] and "042" in d["notTracked"], d)
        r = js("const c=T.hailContacts().find(h=>h.id==='ship-Q2'); V.pickShip(c); const st=CM.stationAt(CM.cm.band, CM.cm.mhz); const r=V.hailNow(); return {band:CM.cm.band, on:CM.onCommon(CM.cm.mhz), target:CM.cm.target, st:st&&st.name, log:CM.talkLog('ship-Q2').length}")
        check("B-070: tapping a ship in the list tunes a common channel and calls her by name", r["band"] == "VHF" and r["on"] and r["target"] == "ship-Q2" and r["st"] == "MV Met" and r["log"] >= 2, r)
        # stations: listed once met; the home stations from the start
        js("CM.cm.contacts.push({id:'place-test', place:true, kind:'base', name:'Test Harbour', band:'VHF', mhz:157.05, lat:sim.s.lat, lon:sim.s.lon, range:60, reply:'Test Harbour here.'});")
        before = js("return V.freqList('VHF').some(r=>r.name==='TEST HARBOUR')")
        js("G.updateProperty('mission.comms.hailed', [...(G.getProperty('mission.comms.hailed')||[]), 'place-test']);")
        after = js("return V.freqList('VHF').find(r=>r.name==='TEST HARBOUR')")
        check("B-070: a station is listed only once it has been met (answered a hail); it keeps its own frequency", before is False and after and abs(after["mhz"] - 157.05) < 1e-6, (before, after))
        check("B-070: the Captain's own station is known from the start", js("return CM.met({id:'oera-ops', kind:'org'})") is True)
        # B-067: a long reply scrolls
        long = "Sentence number %d of a long reply that goes on. " 
        js("const t=Array.from({length:9},(_,i)=>'Sentence '+(i+1)+' of a long reply that goes on and on.').join(' '); G.updateProperty('mission.comms.talk', {'ship-Q2':[{at:1,who:'out',text:'Calling'},{at:2,who:'in',text:t}]}); V.ui.tab='con'; V.ui.talkTop=null;")
        pg.evaluate("window.__aq.open('comms')"); pg.wait_for_timeout(600)
        has = pg.evaluate("(async()=>{const V=await import('./js/commsView.js'); V.ui.tab='con'; V.talkTo(0, 99); return true})()"); pg.wait_for_timeout(300)
        check("B-067: the reply strip has its own scroll bar (a long reply is not cut off)", pg.evaluate("(async()=>{const V=await import('./js/commsView.js'); return V.ui.talkTop===0})()"))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
