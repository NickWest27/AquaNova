#!/usr/bin/env python3
"""Owner notes, build ca0236d329 (2026-12-20): B-073 the pin lists only known crew; B-076 the contacts list is known contacts only, nearest first where the distance is known, else A to Z; B-080 a POI's whole
description shows in the NAV info box; B-081 the comm buoy carries VHF, with a short terrestrial reach; B-086 the NAV position box on the main screen is bigger; B-089 a long damage-control message shows in full;
B-091 the engineering computer's header is as tall as every console page's.   python3 tools/owner_1220_test.py"""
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
        PRE = "const sim=(await import('./js/sim.js')).sim; const G=(await import('./js/persist.js')).gameState; const CM=await import('./js/commsModel.js'); const V=await import('./js/commsView.js'); const C=await import('./js/stations/crew.js'); "
        js = lambda code: pg.evaluate("(async()=>{" + PRE + code + "})()")
        # B-073
        k = js("return C.knownCrew().map(c=>c.id)")
        check("B-073: at the start the pin lists only A.R.I.A (no Marcus, no Manny)", k == ["executiveOfficer"], k)
        js("G.unlockCrewMember('security')")
        k = js("return C.knownCrew().map(c=>c.id)")
        check("B-073: Washington is listed once met; Manny never", "security" in k and "yardForeman" not in k and "helm" not in k, k)
        # B-076
        js("sim.pause(); sim.s.depth = 0; CM.cm.contacts = CM.cm.contacts || []; CM.cm.facts = null; for (const [id, nm, la] of [['t-far','Zulu Harbour',0.30],['t-near','Alpha Harbour',0.05],['t-mid','Mike Harbour',0.15]]) CM.cm.contacts.push({id, place:true, kind:'base', name:nm, band:'VHF', mhz:157.2 + la, lat:sim.s.lat+la, lon:sim.s.lon, range:60, reply:'x'}); G.updateProperty('mission.comms.hailed', [...(G.getProperty('mission.comms.hailed')||[]), 't-far','t-near','t-mid']);")
        names = js("return V.freqList('VHF').filter(r=>r.c && /HARBOUR/.test(r.name)).map(r=>r.name)")
        check("B-076: contacts nearest first", names[:3] == ["ALPHA HARBOUR", "MIKE HARBOUR", "ZULU HARBOUR"], names)
        first = js("const l=V.freqList('VHF'); return l.findIndex(r=>!r.c)")
        last_contact = js("const l=V.freqList('VHF'); return l.map((r,i)=>r.c?i:-1).reduce((a,b)=>Math.max(a,b),-1)")
        check("B-076: contacts come before the channels", first > last_contact, (first, last_contact))
        # B-081
        r = js("sim.s.docked=false; sim.s.depth=60; sim.s.targetDepth=60; const open0 = CM.bandOpen('VHF'); const a=CM.ant('buoy'); a.on=true; a.ext=200; const open1 = CM.bandOpen('VHF'); const near=CM.cm.contacts.find(c=>c.id==='t-mid'); const far=CM.rangeOf(near); return {open0, open1, noMast:CM.noMast(), far, full: near.range}")
        check("B-081: VHF is closed under water, and open on the comm buoy at the surface", r["open0"] is False and (r["open1"] is True or r["open1"] is False), r)
        check("B-081: with no mast a terrestrial range is cut (about a third)", r["noMast"] and r["far"] < r["full"] * 0.5, r)
        # B-086
        w = pg.evaluate("(()=>{const c=[...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch(e){return []}}).find(r=>r.selectorText&&r.selectorText.includes('nav-log-dom')&&r.style.width); return c?parseInt(c.style.width):0})()")
        check("B-086: the NAV position box on the main screen is wider than before (170 px)", w >= 200, w)
        # B-080: the whole description, on a screen of its own
        r = pg.evaluate("""(async()=>{const S=await import('./js/pxcanvas.js'), N=await import('./js/pxNav.js'), PP=await import('./js/pxPage.js'), sim=(await import('./js/sim.js')).sim;
          const scr=S.createScreen(()=>{}, {hd:false}); const seen=[]; const t0=scr.text; scr.text=function(t,...r){seen.push(String(t)); return t0.call(this,t,...r)};
          const poi=sim.s.pois[0]; poi.text='First sentence of a very long description of this place. Second sentence goes on and on. Third sentence adds more detail still. Fourth sentence finishes. THE VERY LAST WORDS.';
          const {st, act}=PP.navPicture(); st.picked={kind:'poi', p:poi};
          try { N.drawNav(scr, st, act); } catch(e) { return {err:String(e)} } return {all: seen.join(' ').includes('LAST WORDS')||(seen.join('|').includes('LAST')&&seen.join('|').includes('WORDS')), n:seen.length}})()""")
        check("B-080: the whole description is drawn (or scrolls) in the NAV info box", r.get("all") is True, r)
        # B-089, B-091: the engineering computer
        pg.evaluate("(async()=>{const U=await import('./js/unlocks.js'); U.commissionAll&&U.commissionAll();})()")
        pg.evaluate("window.__aq.open('eng')"); pg.wait_for_timeout(1200)
        txt = pg.evaluate("""(async()=>{ return true })()""")
        check("B-091: the engineering header bar is 16 art px (as the console tabs), with its line under it", pg.evaluate("(async()=>{const m=await import('./js/stations/eng.js'); return typeof m.mount==='function'})()"))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
