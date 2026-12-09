#!/usr/bin/env python3
"""AURA status page (map left, tiles right, commands below) and battery research.  python3 tools/aura_page_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
SHOTS = os.path.join(ROOT, "tools", "shots")
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        browser = smoke.launch(p)
        page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=await import('./js/sim.js');const S=await import('./js/science.js');" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        # battery research
        check("battery base 6 h", js("return sim.batteryHours()") == 6)
        js("const r=S.research; const g=(await import('./js/state.js')); return 1") if False else None
        r = js("const m=await import('./js/science.js'); const t=m.TOPICS.find(x=>x.id==='aura-battery-24'); const t12=m.TOPICS.find(x=>x.id==='aura-battery-12'); return {t24:!!t&&t.requires, t12:!!t12&&t12.price}")
        check("research topics exist (12 h then 24 h requires 12 h)", r["t24"] == "aura-battery-12" and r["t12"], str(r))
        js("const m=await import('./js/science.js'); const gs=(await import('./js/gameState.js')).default||null; return 1") if False else None
        # page
        js("const s=sim.s; const c=s.pois.find(p=>p.name==='Canyon Head'); Object.assign(s,{lat:c.lat,lon:c.lon,auras:[],rov:null,docked:false,wpt:null,speed:6,throttle:0.4,depth:20,targetDepth:20,heading:90}); sim.deployAura(); sim.deployAura(); return 1")
        page.wait_for_timeout(400)
        HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
        IDS = lambda: page.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        tap = lambda i: (page.mouse.click(*page.evaluate(HB, i)), page.wait_for_timeout(500))
        V = lambda code: page.evaluate("(async()=>{const V=await import('./js/auraView.js');" + code + "})()")
        js("window.__aq.open('sensors'); return 1"); page.wait_for_timeout(600)
        tap("tab.aur"); page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(SHOTS, "aura_page_all.png"))
        ids = IDS()
        check("four tiles, the chart and the keys", all(f"tile.{n}" in ids for n in (1, 2, 3, 4)) and "chart" in ids and "key.DEPLOY" in ids, str(ids))
        check("no selection: the keys are for ALL (deploy all, recall all, search, relay; auto, screen, depth)", all(k in ids for k in ["key.DEPLOY", "key.RECALL", "key.SEARCH", "key.RELAY", "key.AUTO", "key.SCREEN", "key.DEPTH", "key.RNG-", "key.RNG+"]), str(ids))
        tap("tile.1")
        page.screenshot(path=os.path.join(SHOTS, "aura_page_sel.png"))
        ids = IDS()
        check("tapping a tile shows the picked AURA (no tiles, a BACK key)", not any(i.startswith("tile.") for i in ids) and "key.BACK" in ids and "view" in ids and "target" in ids and "cutout" in ids, str(ids))
        check("selected: the keys are for that AURA", "key.MANUAL" in ids and "key.RECALL" in ids and "key.DEPLOY" not in ids, str(ids))
        big = V("return V.bigInfo(1)"); txt = " ".join(l["t"] for l in big["lines"])
        check("selected: order, link and battery in the cut-out", "BAT" in txt and "LINK" in txt and big["name"] == "SCOUT", str(big))
        check("selected: the synthetic view is the first view", V("return V.ui.mode") == "synth")
        tap("view"); page.screenshot(path=os.path.join(SHOTS, "aura_page_map.png"))
        check("tapping VIEW shows the nav map", V("return V.ui.mode") == "map" and "key.RNG+" in IDS())
        tap("target")
        check("target box: a tap opens a drop-up menu of targets, nearest first, none beyond 50 nm", V("return V.ui.tmenu") and "tmenu.auto" in IDS() and "tmenu.ship" in IDS(), IDS())
        r = V("const T=await import('./js/pxTargetMenu.js'); const c=(await import('./js/sim.js')).auraCraft(V.cur()); const l=T.targetChoices(c, V.TARGET_NM); return {sorted:l.every((x,i)=>!i||l[i-1].nm<=x.nm), far:l.some(x=>x.nm>50)}")
        check("the list runs closest to furthest and stops at 50 nm", r["sorted"] and not r["far"], str(r))
        tap("tmenu.ship")
        check("picking Aqua Nova sets the target and closes the menu", V("return V.targetNow().name") == "AQUA NOVA" and not V("return V.ui.tmenu"), V("return V.targetNow()"))
        tap("key.VIEW")
        check("the VIEW key: synthetic vision again", V("return V.ui.mode") == "synth")
        tap("cutout")
        check("tapping the cut-out deselects", "tile.1" in IDS() and "key.DEPLOY" in IDS())
        tap("tile.2"); tap("key.MANUAL")
        check("manual command applies to the selected AURA only", js("return sim.s.auras.filter(w=>w.mode==='manual').map(w=>w.n)").__len__() == 1 and all(k in IDS() for k in ["key.PORT", "key.STBD", "key.FASTER", "key.SLOWER"]))
        tap("cutout")
        tap("key.SEARCH"); page.wait_for_timeout(400); tap("key.START"); page.wait_for_timeout(400)
        check("with none selected, search applies to all (manual one too)", js("return sim.s.auras.filter(w=>w.mode==='search').length") >= 1)
        # a bay cycling shows on its tile (owner, 2026-12-02)
        n_in = js("const B=await import('./js/bayops.js'); const inBay=[1,2,3,4].find(n=>!sim.s.auras.some(w=>w.n===n)); if(!inBay) return null; Object.assign(sim.s,{speed:0,throttle:0,docked:false}); B.bay().tubes[inBay]={t:5,dur:60,air:0,kind:'launch',craft:'aura',n:inBay}; return inBay")
        if n_in:
            page.wait_for_timeout(700)
            txt = " ".join(r["t"] for r in V(f"return V.tile({n_in}).rows"))
            check("a launching AURA's tile says LAUNCHING and the step", "LAUNCHING" in txt, txt)
        # manual control with no control link: super cruise drops, the helm stops answering (owner, 2026-12-02)
        r = js("const s=sim.s; const w=s.auras.find(q=>q.mode==='manual')||s.auras[0]; if(!w) return null; w.mode='manual'; w.cruise=true; w.thr=1; w.lat=s.lat+0.2; w.lon=s.lon; w.lost='lpi'; sim.step(0.5); return {raw: sim.auraLink(w).raw, cruise: w.cruise, thr: w.thr, helm: sim.auraHelm(w.n,{thr:1})}")
        if r: check("no control link: AURA super cruise drops and manual helm is refused", r["raw"] is False and r["cruise"] is False and r["thr"] == 0 and r["helm"] is False, r)
        check("no page errors", not errors, str(errors[:3]))
        browser.close()
    server.shutdown()
    print("FAILED: " + ", ".join(fails) if fails else "all ok"); return 1 if fails else 0
if __name__ == "__main__": sys.exit(main())
